#!/usr/bin/env python3
"""Import accepted trades from ESPN into Supabase (run after schema.sql has the trades tables).

Usage:
  python import_trades.py            # all seasons
  python import_trades.py 2024 2025  # specific seasons
Prints what ESPN returned so we can see if older seasons have no trade history.
"""
import argparse
import datetime as dt
import os
from collections import defaultdict

import requests

import import_espn as ie


def load_rosters(year):
    """{week: {player_id: team_id}} for weeks >= 1, straight from Supabase."""
    out = defaultdict(dict)
    pos = {}
    frm = 0
    while True:
        r = requests.get(f"{ie.SB_URL}/roster_entries", headers=ie.SB_HEADERS, timeout=60, params={
            "select": "week,team_id,player_id,position", "season": f"eq.{year}", "week": "gt.0",
            "order": "week,team_id,player_id", "offset": frm, "limit": 1000})
        rows = r.json()
        for x in rows:
            out[x["week"]][x["player_id"]] = x["team_id"]
            pos[x["player_id"]] = x.get("position")
        if len(rows) < 1000:
            return out, pos
        frm += 1000


def infer_swap(R, team, week, used):
    """ESPN only shows full trade details when the API user is part of the trade. For the others we see just a
    stub for one team, so rebuild the swap: players that went team -> U while U's players came to team."""
    for a, b in ((week - 1, week), (week, week + 1)):
        if a not in R or b not in R:
            continue
        best = None
        for u in range(1, 31):
            if u == team:
                continue
            out = [p for p, t in R[a].items() if t == team and R[b].get(p) == u and p not in used]
            inn = [p for p, t in R[a].items() if t == u and R[b].get(p) == team and p not in used]
            if out and inn and (best is None or len(out) + len(inn) > best[0]):
                best = (len(out) + len(inn), u, out, inn)
        if best:
            return best + (a, b)
    return None


def trades_for(year):
    data = ie.espn_get(year, ["mTransactions2"])
    txs = (data or {}).get("transactions")
    if len(txs or []) < 100 and data is not None:
        # some seasons only return transactions per scoring period
        by_id = {t["id"]: t for t in (txs or [])}
        for wk in range(0, 19):
            d = ie.espn_get(year, ["mTransactions2"], scoringPeriodId=wk)
            for t in (d or {}).get("transactions") or []:
                by_id[t["id"]] = t
        txs = list(by_id.values())
    return data, txs or []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("years", nargs="*", type=int)
    args = ap.parse_args()
    years = args.years or range(int(os.environ.get("FIRST_YEAR", 2010)), dt.date.today().year + 1)
    for y in years:
        data, txs = trades_for(y)
        if data is None:
            print(f"{y}: no access/data - skipping")
            continue
        ie.save_raw(y, "transactions", 0, {"transactions": txs})
        from collections import Counter
        kinds = Counter((t.get("type"), t.get("status")) for t in txs if "TRADE" in str(t.get("type")))
        print(f"  trade-like types: {dict(kinds)}")
        seen, trades, items = set(), [], []
        for t in txs:
            # A completed trade is a TRADE_ACCEPT with status EXECUTED and its items attached.
            if t.get("type") != "TRADE_ACCEPT" or t.get("status") != "EXECUTED":
                continue
            its = t.get("items") or []
            sig = frozenset((i.get("playerId"), i.get("fromTeamId"), i.get("toTeamId")) for i in its)
            if not sig or sig in seen:
                continue
            seen.add(sig)
            tid = str(t.get("id"))
            players = [i for i in its if (i.get("playerId") or 0) > 0 and (i.get("fromTeamId") or 0) > 0 and (i.get("toTeamId") or 0) > 0]
            ts = t.get("processDate") or t.get("proposedDate")
            trades.append({
                "season": y, "trade_id": tid, "week": t.get("scoringPeriodId") or None,
                "trade_date": dt.datetime.fromtimestamp(ts / 1000, dt.timezone.utc).isoformat() if ts else None,
                "has_picks": len(players) < len(its), "inferred": False,
            })
            items += [{"season": y, "trade_id": tid, "player_id": i["playerId"],
                       "from_team_id": i["fromTeamId"], "to_team_id": i["toTeamId"]} for i in players]
        # trades hidden from us (stub ACCEPT per team, no players): reconstruct from rosters
        known = {t["id"] for t in txs}
        R, POS = load_rosters(y)
        used_by_week = defaultdict(set)  # players already assigned to a trade that week
        wk_of = {t["trade_id"]: t["week"] for t in trades}
        for i in items:
            used_by_week[wk_of.get(i["trade_id"])].add(i["player_id"])
        stubs = sorted(
            (t for t in txs if t.get("type") == "TRADE_ACCEPT" and not t.get("items")
             and t.get("relatedTransactionId") and t["relatedTransactionId"] not in known and (t.get("scoringPeriodId") or 0) >= 2),
            key=lambda t: t.get("proposedDate") or 0)
        inferred = 0
        eff = {}  # trade_id -> roster week the trade actually showed up in
        for t in stubs:
            week = t["scoringPeriodId"]
            res = infer_swap(R, t["teamId"], week, used_by_week[week])
            if not res:
                continue
            _, u, out, inn, wa, wb = res
            eff[t["relatedTransactionId"]] = wb
            key = frozenset([(p, t["teamId"], u) for p in out] + [(p, u, t["teamId"]) for p in inn])
            if key in seen:
                continue
            seen.add(key)
            used_by_week[week].update(out + inn)
            tid = t["relatedTransactionId"]
            ts = t.get("proposedDate")
            trades.append({"season": y, "trade_id": tid, "week": wb, "inferred": True, "has_picks": False,
                           "trade_date": dt.datetime.fromtimestamp(ts / 1000, dt.timezone.utc).isoformat() if ts else None})
            items += [{"season": y, "trade_id": tid, "player_id": p, "from_team_id": t["teamId"], "to_team_id": u} for p in out]
            items += [{"season": y, "trade_id": tid, "player_id": p, "from_team_id": u, "to_team_id": t["teamId"]} for p in inn]
            inferred += 1
        # Leftovers: players who changed teams between two roster weeks but are in no trade yet.
        #  - direct: an inferred trade exists between exactly those two teams -> add him to it
        #  - chain: he passed through a middle team inside the week (X -> Z -> Y) -> add both legs
        # Single-week roster gaps (player missing from one week's data) are bridged first.
        Rf = {w: dict(d) for w, d in R.items()}
        for w in R:
            if w - 1 in R and w + 1 in R:
                for p, tm in R[w + 1].items():
                    if p not in R[w] and p in R[w - 1]:
                        Rf[w][p] = tm
        meta = {t["trade_id"]: t for t in trades}

        def teams_of(tid):
            return {i["from_team_id"] for i in items if i["trade_id"] == tid} | {i["to_team_id"] for i in items if i["trade_id"] == tid}

        for wk in sorted({eff.get(t["trade_id"], t["week"]) for t in trades if (eff.get(t["trade_id"], t["week"]) or 0) >= 2}):
            a, b = wk - 1, wk
            if a not in Rf or b not in Rf:
                continue
            for _ in range(6):  # repeat: new chain trades can unlock more links
                wk_trades = [t["trade_id"] for t in trades if eff.get(t["trade_id"], t["week"]) == wk]
                claimed = {i["player_id"] for i in items if i["trade_id"] in wk_trades}
                left = {p: (Rf[a][p], Rf[b][p]) for p in Rf[a] if p in Rf[b] and Rf[a][p] != Rf[b][p] and p not in claimed
                        and POS.get(p) not in ("K", "D/ST")}
                changed = False
                for p, (x, yy) in list(left.items()):
                    if p not in left:
                        continue
                    direct = next((t2 for t2 in wk_trades if teams_of(t2) == {x, yy}), None)
                    if direct:
                        items.append({"season": y, "trade_id": direct, "player_id": p, "from_team_id": x, "to_team_id": yy})
                        left.pop(p); inferred += 1; changed = True
                        continue
                    cand = [t2 for t2 in wk_trades if yy in teams_of(t2) and len(teams_of(t2)) == 2]
                    cand.sort(key=lambda t2: 0 if any(teams_of(t3) == {x, next(iter(teams_of(t2) - {yy}))}
                                                      for t3 in wk_trades if t3 != t2) else 1)
                    for tid in cand:
                        teams_in = teams_of(tid)
                        z = next(iter(teams_in - {yy}))
                        if z == x:
                            continue
                        xz = next((t2 for t2 in wk_trades if t2 != tid and teams_of(t2) == {x, z}), None)
                        if xz:  # the X<->Z trade is already known: just add the pass-through legs
                            items.append({"season": y, "trade_id": xz, "player_id": p, "from_team_id": x, "to_team_id": z})
                            items.append({"season": y, "trade_id": tid, "player_id": p, "from_team_id": z, "to_team_id": yy})
                            left.pop(p); inferred += 1; changed = True
                            break
                        back = [q for q, (qf, qt) in left.items() if qf == z and qt == x]
                        forth = [q for q, (qf, qt) in left.items() if qf == x and qt == z]
                        if not back or forth:
                            continue
                        chain_id = f"chain-{y}-{wk}-{x}-{z}"
                        trades.append({"season": y, "trade_id": chain_id, "week": wk, "inferred": True, "has_picks": False,
                                       "trade_date": meta[tid].get("trade_date")})
                        eff[chain_id] = wk
                        meta[chain_id] = trades[-1]
                        items.append({"season": y, "trade_id": tid, "player_id": p, "from_team_id": z, "to_team_id": yy})
                        items.append({"season": y, "trade_id": chain_id, "player_id": p, "from_team_id": x, "to_team_id": z})
                        items.extend({"season": y, "trade_id": chain_id, "player_id": q, "from_team_id": z, "to_team_id": x} for q in back)
                        for q in [p] + back:
                            left.pop(q, None)
                        inferred += 1; changed = True
                        break
                if not changed:
                    break
        print(f"{y}: {len(txs)} transactions, {len(trades)} accepted trades, {len(items)} players moved ({inferred} reconstructed from rosters)")
        # replace this season's trades so earlier bad runs don't linger
        ie.requests.delete(f"{ie.SB_URL}/trades", params={"season": f"eq.{y}"}, headers=ie.SB_HEADERS, timeout=60)
        if trades:
            ie.upsert("trades", trades, "season,trade_id")
            ie.upsert("trade_items", items, "season,trade_id,player_id")


if __name__ == "__main__":
    main()
