import { db, fetchAll } from "@/lib/supabase";
import { pts } from "@/lib/format";
import { Delta, Section, Table, mgrCell } from "../components";
import { ManagerLink } from "../manager-link";

export const revalidate = 3600;

type Trade = { season: number; trade_id: string; week: number | null; trade_date: string | null; has_picks: boolean; inferred?: boolean };
type Item = { season: number; trade_id: string; player_id: number; player_name: string | null; position: string | null; from_team_id: number; to_team_id: number; ros_points: number; games: number; value: number };
type Team = { season: number; team_id: number; name: string; manager_id: string };

export default async function Trades() {
  const sb = db();
  const [trades, items, teams, { data: mgrs }] = await Promise.all([
    fetchAll<Trade>((f, t) => sb.from("trades").select("*").range(f, t)),
    fetchAll<Item>((f, t) => sb.from("trade_item_values").select("*").range(f, t)),
    fetchAll<Team>((f, t) => sb.from("teams").select("season, team_id, name, manager_id").range(f, t)),
    sb.from("managers").select("id, display_name"),
  ]);
  const who = new Map((mgrs ?? []).map((m) => [m.id as string, m.display_name as string]));
  const teamBy = new Map(teams.map((t) => [`${t.season}-${t.team_id}`, t]));

  // Net value per side = points the side's incoming players scored for it - points its outgoing players scored for the other side.
  const rated = trades.map((t) => {
    const its = items.filter((i) => i.season === t.season && i.trade_id === t.trade_id);
    const ids = [...new Set(its.flatMap((i) => [i.from_team_id, i.to_team_id]))];
    const sides = ids.map((id) => {
      const got = its.filter((i) => i.to_team_id === id);
      const gave = its.filter((i) => i.from_team_id === id);
      const net = got.reduce((s, i) => s + Number(i.value), 0) - gave.reduce((s, i) => s + Number(i.value), 0);
      return { id, team: teamBy.get(`${t.season}-${id}`), got, gave, net };
    }).sort((a, b) => b.net - a.net);
    return { t, sides, margin: sides.length ? sides[0].net - sides[sides.length - 1].net : 0 };
  }).filter((r) => r.sides.length >= 2)
    .sort((a, b) => b.t.season - a.t.season || (b.t.week ?? 0) - (a.t.week ?? 0));

  const names = (xs: Item[]) =>
    xs.length === 0 ? "—" : xs.map((i, k) => (
      <span key={i.player_id} title={`${pts(i.ros_points)} pts in ${i.games} games after the trade`}>
        {k > 0 ? ", " : ""}{i.player_name ?? `#${i.player_id}`} {i.position ? `(${i.position}) ` : ""}
        <span className={Number(i.value) >= 0 ? "text-green-700" : "text-red-600"}>{Number(i.value) >= 0 ? "+" : "−"}{pts(Math.abs(Number(i.value)))}</span>
      </span>
    ));

  // Manager leaderboard: total net across all their trades.
  const byMgr = new Map<string, { n: number; wins: number; net: number }>();
  for (const r of rated) {
    r.sides.forEach((s, idx) => {
      if (!s.team) return;
      const e = byMgr.get(s.team.manager_id) ?? { n: 0, wins: 0, net: 0 };
      e.n++; e.net += s.net; if (idx === 0 && r.margin > 0) e.wins++;
      byMgr.set(s.team.manager_id, e);
    });
  }

  if (!rated.length) {
    return (
      <>
        <h1 className="text-2xl font-bold">Trade Rater</h1>
        <p className="text-sm text-zinc-500">No trades imported yet.</p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Trade Rater</h1>
      <p className="text-sm text-zinc-500">
        Each player is valued by what he scored the rest of that season (from the trade on), no matter who owned him afterwards, so later trades or drops never change a deal&apos;s grade.
        Points are measured against a replacement-level player at the same position (the 13th QB/TE/K/D-ST, 30th RB, 36th WR by points per game),
        so a QB isn&apos;t rated higher just because QBs score more. A player below replacement is worth only a little (a slightly better scrub still ranks above a worse one) and never counts against his side. A side&apos;s total is what it got minus what it gave up.
        ESPN only gives full trade details for trades involving the account that runs the importer, so the rest are matched from weekly rosters (marked “from rosters”).
      </p>

      <Section title="Best trade-makers">
        <Table
          head={["Manager", "Trades", "Won", "Net value"]}
          rows={[...byMgr].map(([id, e]) => [
            mgrCell(id, who.get(id) ?? "?"), e.n, { sv: e.wins, d: `${e.wins}` }, { sv: e.net, d: <Delta v={e.net} /> },
          ])}
        />
      </Section>

      <Section title="All trades">
        <div className="space-y-3">
          {rated.map(({ t, sides, margin }) => (
            <div key={`${t.season}-${t.trade_id}`} className="rounded-lg border border-zinc-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">{t.season}{t.week ? ` · wk ${t.week}` : ""}{t.has_picks ? " · includes picks" : ""}{t.inferred ? <span title="ESPN hides trade details for trades you are not part of, so the players were matched from weekly rosters" className="text-zinc-400"> · from rosters</span> : null}</span>
                <span className="text-zinc-500">
                  {margin < 0.1 ? "Even trade" : <>Winner: <b>{who.get(sides[0].team?.manager_id ?? "") ?? "?"}</b> by {pts(margin)} pts</>}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {sides.map((s, i) => (
                  <div key={s.id} className={`min-w-0 rounded-md border p-2 text-sm ${i === 0 && margin >= 0.1 ? "border-green-300" : "border-zinc-200"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0">{s.team ? <ManagerLink id={s.team.manager_id} name={who.get(s.team.manager_id) ?? "?"} /> : "?"}</span>
                      <Delta v={s.net} />
                    </div>
                    <p className="mt-1 text-zinc-600"><b>Got:</b> {names(s.got)}</p>
                    <p className="text-zinc-600"><b>Gave:</b> {names(s.gave)}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
