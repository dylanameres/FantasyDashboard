import type { ReactNode } from "react";
import { db, fetchAll } from "@/lib/supabase";
import { avgFinishByManager } from "@/lib/queries";
import { pct, pts } from "@/lib/format";
import type { ManagerStats, TeamGame } from "@/lib/types";
import { ManagerLink, Section, Table } from "../components";

export const revalidate = 3600;

type SP = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const rec = (w: number, l: number, t: number) => `${w}-${l}${t ? `-${t}` : ""}`;

function Tile({ label, a, b }: { label: string; a: ReactNode; b: ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm tabular-nums sm:text-base">
        <span className="font-semibold text-blue-700">{a}</span>
        <span className="font-semibold text-orange-600">{b}</span>
      </div>
    </div>
  );
}

export default async function Compare({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const a = one(sp.a);
  const b = one(sp.b);
  const sb = db();

  const { data } = await sb.from("manager_alltime").select("*").order("display_name");
  const managers = (data ?? []) as ManagerStats[];
  const ma = managers.find((m) => m.manager_id === a);
  const mb = managers.find((m) => m.manager_id === b);
  const ready = ma && mb && a !== b;

  let games: TeamGame[] = [];
  let finish = new Map<string, { avg: number; seasons: number }>();
  if (ready) {
    [games, finish] = await Promise.all([
      fetchAll<TeamGame>((f, t) =>
        sb.from("team_games").select("*").eq("manager_id", a).eq("opp_manager_id", b)
          .order("season").order("week").range(f, t)),
      avgFinishByManager(),
    ]);
  }

  const sel = "w-full rounded border border-zinc-300 bg-white px-2 py-2 sm:w-auto sm:py-1";

  return (
    <Section title="Compare Managers">
      <form className="mb-6 flex flex-wrap items-center gap-3">
        {[["a", a, "text-blue-700"], ["b", b, "text-orange-600"]].map(([n, v, c]) => (
          <select key={n} name={n} defaultValue={v} className={`${sel} font-medium ${c}`}>
            <option value="">Select manager…</option>
            {managers.map((m) => <option key={m.manager_id} value={m.manager_id}>{m.display_name}</option>)}
          </select>
        ))}
        <button className="w-full rounded bg-zinc-900 px-3 py-2 text-white sm:w-auto sm:py-1">Compare</button>
      </form>

      {ma && mb && a === b && <p className="text-sm text-zinc-500">Pick two different managers.</p>}

      {ready && (() => {
        const w = games.filter((g) => g.points > g.opp_points).length;
        const l = games.filter((g) => g.points < g.opp_points).length;
        const t = games.length - w - l;
        const decided = w + l;
        const aShare = decided ? (w / decided) * 100 : 50;
        const pfA = games.reduce((s, g) => s + Number(g.points), 0);
        const pfB = games.reduce((s, g) => s + Number(g.opp_points), 0);
        const n = games.length || 1;
        const best = (mine: boolean) => {
          const wins = games.filter((g) => (mine ? g.points > g.opp_points : g.points < g.opp_points));
          return wins.sort((x, y) => Math.abs(y.points - y.opp_points) - Math.abs(x.points - x.opp_points))[0];
        };
        const bigA = best(true);
        const bigB = best(false);
        const marg = (g?: TeamGame) => (g ? `${pts(Math.abs(g.points - g.opp_points))} pts (${g.season} wk ${g.week})` : "—");

        // current streak, from the most recent meeting backwards
        const last = games[games.length - 1];
        let streak = 0;
        let streakOwner: "a" | "b" | null = null;
        for (let i = games.length - 1; i >= 0; i--) {
          const g = games[i];
          const o = g.points > g.opp_points ? "a" : g.points < g.opp_points ? "b" : null;
          if (!o) break;
          if (streakOwner === null) streakOwner = o;
          if (o !== streakOwner) break;
          streak++;
        }

        const leader = w === l ? null : w > l ? ma : mb;
        return (
          <div className="space-y-6">
            {/* Scoreboard */}
            <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-6">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center sm:gap-4">
                <div>
                  <div className="break-words text-base font-semibold sm:text-lg"><ManagerLink id={ma.manager_id} name={ma.display_name} /></div>
                  <div className="text-5xl font-bold tabular-nums text-blue-700 sm:text-6xl">{w}</div>
                </div>
                <div className="text-sm text-zinc-400">
                  <div className="text-2xl font-light">vs</div>
                  {t > 0 && <div>{t} tie{t > 1 ? "s" : ""}</div>}
                </div>
                <div>
                  <div className="break-words text-base font-semibold sm:text-lg"><ManagerLink id={mb.manager_id} name={mb.display_name} /></div>
                  <div className="text-5xl font-bold tabular-nums text-orange-600 sm:text-6xl">{l}</div>
                </div>
              </div>
              <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-zinc-100">
                <div className="bg-blue-600" style={{ width: `${aShare}%` }} />
                <div className="bg-orange-500" style={{ width: `${100 - aShare}%` }} />
              </div>
              <p className="mt-4 text-center text-sm text-zinc-600">
                {games.length === 0
                  ? "These managers have never faced each other."
                  : <>
                      {leader ? <><strong>{leader.display_name}</strong> leads the series {Math.max(w, l)}-{Math.min(w, l)}</> : <strong>Series tied {w}-{l}</strong>}
                      {" "}over {games.length} game{games.length > 1 ? "s" : ""} (playoffs included).
                    </>}
              </p>
            </div>

            {games.length > 0 && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Tile label="Total points" a={pts(pfA)} b={pts(pfB)} />
                  <Tile label="Avg score per game" a={pts(pfA / n)} b={pts(pfB / n)} />
                  <Tile label="Avg margin" a={`${pfA >= pfB ? "+" : "−"}${pts(Math.abs(pfA - pfB) / n)}`} b={`${pfB >= pfA ? "+" : "−"}${pts(Math.abs(pfA - pfB) / n)}`} />
                  <Tile label="Biggest win" a={marg(bigA)} b={marg(bigB)} />
                  <Tile
                    label="Current streak"
                    a={streakOwner === "a" ? `${streak} W` : "—"}
                    b={streakOwner === "b" ? `${streak} W` : "—"}
                  />
                  <Tile
                    label="Last meeting"
                    a={last.points > last.opp_points ? `Won ${last.season} wk ${last.week}` : last.points === last.opp_points ? "Tie" : "—"}
                    b={last.points < last.opp_points ? `Won ${last.season} wk ${last.week}` : "—"}
                  />
                </div>

                <div>
                  <h3 className="mb-2 font-semibold">Game-by-game</h3>
                  <Table
                    head={["Season", "Week", `${ma.display_name}`, `${mb.display_name}`, "Winner", "Margin", "Type"]}
                    rows={[...games].reverse().map((g) => {
                      const m = Math.abs(Number(g.points) - Number(g.opp_points));
                      const win = g.points > g.opp_points ? ma.display_name : g.points < g.opp_points ? mb.display_name : "Tie";
                      return [
                        g.season, g.week,
                        { sv: Number(g.points), d: <span className={g.points > g.opp_points ? "font-semibold text-blue-700" : ""}>{pts(g.points)}</span> },
                        { sv: Number(g.opp_points), d: <span className={g.points < g.opp_points ? "font-semibold text-orange-600" : ""}>{pts(g.opp_points)}</span> },
                        win,
                        { sv: m, d: pts(m) },
                        g.is_playoff ? "Playoffs" : "Regular season",
                      ];
                    })}
                  />
                </div>
              </>
            )}

            {/* Overall career comparison */}
            <div>
              <h3 className="mb-2 font-semibold">Career comparison</h3>
              <Table
                sortable={false}
                head={["", ma.display_name, mb.display_name]}
                rows={[
                  ["Seasons", ma.seasons, mb.seasons],
                  ["Record", rec(ma.wins, ma.losses, ma.ties), rec(mb.wins, mb.losses, mb.ties)],
                  ["Win %", pct(ma.win_pct), pct(mb.win_pct)],
                  ["Points for", pts(ma.points_for), pts(mb.points_for)],
                  ["Points / season", pts(Number(ma.points_for) / ma.seasons), pts(Number(mb.points_for) / mb.seasons)],
                  ["Avg finish", finish.get(a)?.avg.toFixed(2) ?? "—", finish.get(b)?.avg.toFixed(2) ?? "—"],
                  ["Championships", ma.championships, mb.championships],
                  ["Playoff appearances", ma.playoff_appearances, mb.playoff_appearances],
                  ["Best finish", ma.best_finish ?? "—", mb.best_finish ?? "—"],
                ]}
              />
            </div>
          </div>
        );
      })()}
    </Section>
  );
}
