#!/usr/bin/env python3
"""Import all available ESPN fantasy football seasons for one league into Supabase.

Usage:
  python import_espn.py                 # all seasons FIRST_YEAR..current
  python import_espn.py 2023 2024       # specific seasons
  python import_espn.py --skip-rosters  # faster: no weekly roster/boxscore calls
"""
import argparse
import datetime as dt
import json
import os
import sys
import time

import requests
from dotenv import load_dotenv

load_dotenv()

LEAGUE_ID = os.environ["ESPN_LEAGUE_ID"]
COOKIES = {"espn_s2": os.environ.get("ESPN_S2", ""), "SWID": os.environ.get("ESPN_SWID", "")}
SB_URL = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1"
SB_HEADERS = {
    "apikey": os.environ["SUPABASE_SERVICE_ROLE_KEY"],
    "Authorization": "Bearer " + os.environ["SUPABASE_SERVICE_ROLE_KEY"],
    "Content-Type": "application/json",
}
ALIASES = {k: v for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "manager_aliases.json"))).items()
           if not k.startswith("_")}
TEAM_OVERRIDES = {k: v for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "team_overrides.json"))).items()
                  if not k.startswith("_")}
ESPN = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl"

POSITIONS = {1: "QB", 2: "RB", 3: "WR", 4: "TE", 5: "K", 16: "D/ST"}
SLOTS = {0: "QB", 2: "RB", 4: "WR", 6: "TE", 16: "D/ST", 17: "K", 20: "BE", 21: "IR", 23: "FLEX",
         3: "RB/WR", 5: "WR/TE", 7: "OP", 24: "ER", 25: "Rookie"}


# ---------------------------------------------------------------- ESPN
def espn_get(year, views, headers=None, **extra):
    params = [("view", v) for v in views] + list(extra.items())
    if year >= 2018:
        url = f"{ESPN}/seasons/{year}/segments/0/leagues/{LEAGUE_ID}"
    else:
        url = f"{ESPN}/leagueHistory/{LEAGUE_ID}"
        params.append(("seasonId", year))
    last = None
    for attempt in range(5):
        try:
            r = requests.get(url, params=params, cookies=COOKIES, headers=headers, timeout=60)
        except requests.RequestException as e:
            last = e
            time.sleep(2 * (attempt + 1))
            continue
        if r.status_code in (401, 403, 404):
            return None
        if r.ok:
            data = r.json()
            return data[0] if isinstance(data, list) else data
        last = RuntimeError(f"ESPN {r.status_code}")
        time.sleep(2 * (attempt + 1))
    raise last


def fetch_player_names(year, ids):
    """Resolve player ids -> (name, position) straight from ESPN for ids we haven't seen on a roster."""
    found = {}
    ids = sorted(ids)
    for i in range(0, len(ids), 50):
        chunk = ids[i:i + 50]
        flt = {"players": {"filterIds": {"value": chunk}}}
        data = espn_get(year, ["kona_player_info"], headers={"x-fantasy-filter": json.dumps(flt)})
        for item in (data or {}).get("players", []):
            p = item.get("player", {})
            found[item["id"]] = (p.get("fullName"), POSITIONS.get(p.get("defaultPositionId")))
    return found


# ---------------------------------------------------------------- Supabase
def upsert(table, rows, conflict):
    for i in range(0, len(rows), 500):
        body = json.dumps(rows[i:i + 500])
        for attempt in range(6):
            try:
                r = requests.post(
                    f"{SB_URL}/{table}?on_conflict={conflict}",
                    headers={**SB_HEADERS, "Prefer": "resolution=merge-duplicates,return=minimal"},
                    data=body, timeout=120,
                )
            except requests.RequestException as e:  # SSL resets, timeouts, etc.
                if attempt == 5:
                    raise
                print(f"\n  retrying {table} after network error: {type(e).__name__}")
                time.sleep(2 * (attempt + 1))
                continue
            if r.status_code >= 500 and attempt < 5:
                time.sleep(2 * (attempt + 1))
                continue
            if not r.ok:
                sys.exit(f"Supabase error on {table}: {r.status_code} {r.text}")
            break


def save_raw(year, view, period, payload):
    upsert("raw_responses", [{"season": year, "view": view, "scoring_period": period, "payload": payload}],
           "season,view,scoring_period")


# ---------------------------------------------------------------- import
def import_season(year, skip_rosters):
    views = ["mTeam", "mSettings", "mStandings", "mMatchupScore", "mDraftDetail", "mRoster"]
    data = espn_get(year, views)
    if not data or not data.get("teams"):
        print(f"{year}: no data (not in league or no access) - skipping")
        return False
    print(f"{year}: importing")
    save_raw(year, "season", 0, data)

    status = data.get("status", {})
    settings = data.get("settings", {})
    sched_settings = settings.get("scheduleSettings", {})
    schedule = data.get("schedule", [])
    max_week = max((m["matchupPeriodId"] for m in schedule), default=0)
    latest = status.get("latestScoringPeriod", max_week)
    final_period = status.get("finalScoringPeriod", max_week)
    complete = year < dt.date.today().year or not status.get("isActive", True)

    upsert("seasons", [{
        "year": year, "league_name": settings.get("name"), "team_count": len(data["teams"]),
        "regular_season_weeks": sched_settings.get("matchupPeriodCount"),
        "playoff_team_count": sched_settings.get("playoffTeamCount"),
        "current_week": latest, "is_complete": bool(complete),
    }], "year")

    # managers
    members = {m["id"]: m for m in data.get("members", [])}
    mgr_rows = {}
    for t in data["teams"]:
        mid = t.get("primaryOwner") or (t.get("owners") or [None])[0]
        override = TEAM_OVERRIDES.get(f"{year}:{t['id']}")
        if override:
            # Someone else ran this team that year; the real owner already exists as a manager row.
            t["_manager"] = override
            continue
        mid = ALIASES.get(mid, mid)
        t["_manager"] = mid
        m = members.get(mid) or members.get(t.get("primaryOwner")) or {}
        full = " ".join(filter(None, [m.get("firstName"), m.get("lastName")])).strip() or None
        # Show the real name; fall back to the ESPN username if ESPN has no name for them.
        mgr_rows[mid] = {"id": mid, "display_name": full or m.get("displayName") or mid, "full_name": full}
    upsert("managers", list(mgr_rows.values()), "id")

    # who made the winners bracket
    playoff_teams = set()
    for m in schedule:
        if m.get("playoffTierType") == "WINNERS_BRACKET":
            for side in ("home", "away"):
                if side in m:
                    playoff_teams.add(m[side]["teamId"])

    team_rows = []
    for t in data["teams"]:
        rec = t.get("record", {}).get("overall", {})
        final_rank = t.get("rankCalculatedFinal") or t.get("currentProjectedRank")
        team_rows.append({
            "season": year, "team_id": t["id"], "manager_id": t["_manager"],
            "name": t.get("name") or f"{t.get('location', '')} {t.get('nickname', '')}".strip(),
            "wins": rec.get("wins", 0), "losses": rec.get("losses", 0), "ties": rec.get("ties", 0),
            "points_for": rec.get("pointsFor", 0), "points_against": rec.get("pointsAgainst", 0),
            "regular_rank": t.get("playoffSeed") or None,
            "playoff_seed": t.get("playoffSeed") or None,
            "final_rank": final_rank,
            "made_playoffs": t["id"] in playoff_teams,
            "is_champion": bool(complete and final_rank == 1),
        })
    upsert("teams", team_rows, "season,team_id")

    # matchups (decided games with two sides only)
    per_week = {}
    match_rows = []
    for m in schedule:
        if "home" not in m or "away" not in m or m.get("winner") in (None, "UNDECIDED"):
            continue
        wk = m["matchupPeriodId"]
        per_week[wk] = per_week.get(wk, 0) + 1
        match_rows.append({
            "season": year, "week": wk, "matchup_id": per_week[wk],
            "playoff_tier": m.get("playoffTierType", "NONE"),
            "home_team_id": m["home"]["teamId"], "away_team_id": m["away"]["teamId"],
            "home_score": m["home"].get("totalPoints", 0), "away_score": m["away"].get("totalPoints", 0),
        })
    upsert("matchups", match_rows, "season,week,matchup_id")

    # weekly rosters (also gives us a player id -> name lookup)
    players = {}
    roster_rows = []

    def collect(entries, wk, team_id):
        for e in entries or []:
            p = e.get("playerPoolEntry", {}).get("player", {})
            pid = e["playerId"]
            pos = POSITIONS.get(p.get("defaultPositionId"))
            players[pid] = (p.get("fullName"), pos)
            if wk:
                roster_rows.append({
                    "season": year, "week": wk, "team_id": team_id, "player_id": pid,
                    "player_name": p.get("fullName"), "position": pos,
                    "lineup_slot": SLOTS.get(e.get("lineupSlotId"), str(e.get("lineupSlotId"))),
                    "points": e.get("playerPoolEntry", {}).get("appliedStatTotal"),
                })

    for t in data["teams"]:
        collect(t.get("roster", {}).get("entries"), 0, t["id"])
    if not skip_rosters:
        for wk in range(1, min(max_week, latest) + 1):
            box = espn_get(year, ["mMatchupScore", "mBoxscore"], scoringPeriodId=wk)
            if not box:
                continue
            save_raw(year, "boxscore", wk, box)
            for m in box.get("schedule", []):
                if m["matchupPeriodId"] != wk:
                    continue
                for side in ("home", "away"):
                    if side in m:
                        collect(m[side].get("rosterForCurrentScoringPeriod", {}).get("entries"),
                                wk, m[side]["teamId"])
            print(f"  week {wk} rosters done", end="\r")
        print()
        upsert("roster_entries", roster_rows, "season,week,team_id,player_id")

    # draft (look up names for anyone not seen on a roster)
    draft = data.get("draftDetail", {}).get("picks", [])
    missing = {p["playerId"] for p in draft if p.get("playerId") not in players}
    if missing:
        players.update(fetch_player_names(year, missing))
    picks = []
    for p in draft:
        name, pos = players.get(p.get("playerId"), (None, None))
        picks.append({
            "season": year, "overall_pick": p["overallPickNumber"], "round": p["roundId"],
            "round_pick": p["roundPickNumber"], "team_id": p["teamId"],
            "player_id": p.get("playerId"), "player_name": name, "position": pos,
            "keeper": bool(p.get("keeper")),
        })
    if picks:
        upsert("draft_picks", picks, "season,overall_pick")
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("years", nargs="*", type=int)
    ap.add_argument("--skip-rosters", action="store_true")
    args = ap.parse_args()
    years = args.years or range(int(os.environ.get("FIRST_YEAR", 2010)), dt.date.today().year + 1)
    for y in years:
        import_season(y, args.skip_rosters)
    # drop manager rows that were merged into another manager
    for alias in ALIASES:
        requests.delete(f"{SB_URL}/managers", params={"id": f"eq.{alias}"}, headers=SB_HEADERS, timeout=60)


if __name__ == "__main__":
    main()
