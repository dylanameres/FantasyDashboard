import { db, fetchAll } from "@/lib/supabase";
import { ManagerLink, Section, Table, mgrCell } from "../components";
import { pts } from "@/lib/format";

export const revalidate = 3600;

type T = { season: number; team_id: number; manager_id: string; name: string; wins: number; losses: number; ties: number; points_for: number; is_champion: boolean; final_rank: number | null };
type E = { week: number; player_id: number; player_name: string | null; position: string | null; lineup_slot: string; points: number | null };
type M = { season: number; week: number; home_team_id: number; away_team_id: number; home_score: number; away_score: number };

const SLOT_ORDER = ["QB", "RB", "RB/WR", "WR", "WR/TE", "TE", "FLEX", "OP", "D/ST", "K", "BE", "IR"];
const slotRank = (slot: string) => {
  const i = SLOT_ORDER.indexOf(slot);
  return i === -1 ? SLOT_ORDER.length : i;
};
const isBench = (slot: string) => slot === "BE" || slot === "IR";

// Title-game lineup + everyone who scored for the team over the season.
function RosterPanel({ entries, titleWeek }: { entries: E[]; titleWeek: number | null }) {
  if (entries.length === 0) return null;

  const lineup = entries.filter((e) => e.week === titleWeek).sort((a, b) => slotRank(a.lineup_slot) - slotRank(b.lineup_slot) || Number(b.points ?? 0) - Number(a.points ?? 0));
  const starters = lineup.filter((e) => !isBench(e.lineup_slot));
  const bench = lineup.filter((e) => isBench(e.lineup_slot));
  const total = starters.reduce((s, e) => s + Number(e.points ?? 0), 0);

  const byPlayer = new Map<number, { name: string; pos: string | null; started: number; pts: number }>();
  for (const e of entries) {
    if (isBench(e.lineup_slot)) continue;
    const p = byPlayer.get(e.player_id) ?? { name: e.player_name ?? `#${e.player_id}`, pos: e.position, started: 0, pts: 0 };
    p.started += 1;
    p.pts += Number(e.points ?? 0);
    byPlayer.set(e.player_id, p);
  }
  const season = [...byPlayer.values()].sort((a, b) => b.pts - a.pts);

  return (
    <details className="group mt-3 border-t border-zinc-200 pt-3">
      <summary className="cursor-pointer select-none text-sm font-semibold text-purple-700 hover:underline dark:text-purple-300">
        View championship roster
      </summary>
      <div className="mt-3 grid items-start gap-4 md:grid-cols-2">
        {titleWeek && starters.length > 0 && (
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Title game lineup (week {titleWeek})</h4>
            <Table
              sortable={false}
              head={["Slot", "Player", "Pos", "Pts"]}
              rows={[
                ...starters.map((e) => [e.lineup_slot, e.player_name ?? `#${e.player_id}`, e.position, pts(e.points)]),
                [<strong key="t">Total</strong>, "", "", <strong key="p">{pts(total)}</strong>],
              ]}
            />
            {bench.length > 0 && (
              <p className="mt-2 text-xs text-zinc-500">
                <span className="font-medium">Bench: </span>
                {bench.map((e) => `${e.player_name ?? `#${e.player_id}`} (${pts(e.points)})`).join(", ")}
              </p>
            )}
          </div>
        )}
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Full season roster (points scored in the lineup)</h4>
          <Table
            head={["Player", "Pos", "Starts", "Pts"]}
            rows={season.map((p) => [p.name, p.pos, p.started, { sv: p.pts, d: pts(p.pts) }])}
          />
        </div>
      </div>
    </details>
  );
}

export default async function HofWinners() {
  const sb = db();
  const [teams, bracket, { data: seasons }, { data: mgrs }] = await Promise.all([
    fetchAll<T>((f, t) => sb.from("teams").select("season, team_id, manager_id, name, wins, losses, ties, points_for, is_champion, final_rank").range(f, t)),
    fetchAll<M>((f, t) => sb.from("matchups").select("season, week, home_team_id, away_team_id, home_score, away_score").eq("playoff_tier", "WINNERS_BRACKET").range(f, t)),
    sb.from("seasons").select("year, is_complete").order("year", { ascending: false }),
    sb.from("managers").select("id, display_name"),
  ]);
  const name = new Map((mgrs ?? []).map((m) => [m.id as string, m.display_name as string]));
  const team = new Map(teams.map((t) => [`${t.season}-${t.team_id}`, t]));

  // The title game is the champion's last winners-bracket game.
  const rows = (seasons ?? []).map((s) => {
    const champ = teams.find((t) => t.season === s.year && t.is_champion);
    if (!champ) return { year: s.year as number, champ: null, game: null as null | { runnerUp: T; champScore: number; oppScore: number }, titleWeek: null as number | null };
    const games = bracket.filter((m) => m.season === s.year && (m.home_team_id === champ.team_id || m.away_team_id === champ.team_id));
    const last = games.sort((a, b) => b.week - a.week)[0];
    let game = null;
    const titleWeek = last?.week ?? null;
    if (last) {
      const home = last.home_team_id === champ.team_id;
      const runnerUp = team.get(`${s.year}-${home ? last.away_team_id : last.home_team_id}`);
      if (runnerUp) game = { runnerUp, champScore: Number(home ? last.home_score : last.away_score), oppScore: Number(home ? last.away_score : last.home_score) };
    }
    return { year: s.year as number, champ, game, titleWeek };
  });

  // each champion's full roster (every week of their season)
  const rosters = new Map<number, E[]>();
  await Promise.all(
    rows.filter((r) => r.champ).map(async (r) => {
      const { data } = await sb.from("roster_entries")
        .select("week, player_id, player_name, position, lineup_slot, points")
        .eq("season", r.year).eq("team_id", r.champ!.team_id).limit(1000);
      rosters.set(r.year, (data ?? []) as E[]);
    }),
  );

  // titles leaderboard
  const board = new Map<string, { titles: number[]; runnerUps: number[] }>();
  for (const r of rows) {
    if (!r.champ) continue;
    const c = board.get(r.champ.manager_id) ?? { titles: [], runnerUps: [] };
    c.titles.push(r.year);
    board.set(r.champ.manager_id, c);
    if (r.game) {
      const ru = board.get(r.game.runnerUp.manager_id) ?? { titles: [], runnerUps: [] };
      ru.runnerUps.push(r.year);
      board.set(r.game.runnerUp.manager_id, ru);
    }
  }
  const leaders = [...board].sort((a, b) => b[1].titles.length - a[1].titles.length || b[1].runnerUps.length - a[1].runnerUps.length);
  const rec = (t: T) => `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}`;

  return (
    <>
      <Section title="Champions">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          {rows.map(({ year, champ, game, titleWeek }) =>
            champ ? (
              <div key={year} className="min-w-0 rounded-xl border border-purple-300/60 bg-white p-4 shadow-sm sm:has-[details[open]]:col-span-2 dark:border-purple-400/30">
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-bold tabular-nums text-purple-700 dark:text-purple-300">{year}</span>
                  <span className="text-2xl">🏆</span>
                </div>
                <div className="mt-2 text-lg">
                  <ManagerLink id={champ.manager_id} name={name.get(champ.manager_id) ?? "?"} gold />
                </div>
                <div className="text-sm text-zinc-500">{champ.name}</div>
                <div className="mt-2 text-sm text-zinc-600">
                  {rec(champ)} · {pts(champ.points_for)} PF
                </div>
                {game && (
                  <div className="mt-3 border-t border-zinc-200 pt-3 text-sm text-zinc-600">
                    <span className="text-xs uppercase tracking-wide text-zinc-400">Title game</span>
                    <div className="tabular-nums">
                      Beat <ManagerLink id={game.runnerUp.manager_id} name={name.get(game.runnerUp.manager_id) ?? "?"} />{" "}
                      <span className="font-medium">{pts(game.champScore)} – {pts(game.oppScore)}</span>
                    </div>
                  </div>
                )}
                <RosterPanel entries={rosters.get(year) ?? []} titleWeek={titleWeek} />
              </div>
            ) : (
              <div key={year} className="rounded-xl border border-dashed border-zinc-300 p-4 text-zinc-500">
                <span className="text-2xl font-bold tabular-nums">{year}</span>
                <div className="mt-1 text-sm">Season in progress — champion to be crowned</div>
              </div>
            ),
          )}
        </div>
      </Section>

      <Section title="Championship leaderboard">
        <Table
          mobileHide={[]}
          head={["Manager", "Titles", "Title years", "Title game losses"]}
          rows={leaders.map(([id, v]) => [
            mgrCell(id, name.get(id) ?? "?", v.titles.length > 0),
            { sv: v.titles.length, d: v.titles.length ? `🏆 ${v.titles.length}` : "0" },
            { sv: v.titles.length ? Math.max(...v.titles) : 0, d: v.titles.sort().join(", ") || "—" },
            { sv: v.runnerUps.length, d: v.runnerUps.length ? `${v.runnerUps.length} (${v.runnerUps.sort().join(", ")})` : "0" },
          ])}
        />
      </Section>
    </>
  );
}
