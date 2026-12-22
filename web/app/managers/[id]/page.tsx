import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db, fetchAll } from "@/lib/supabase";
import { avgFinishByManager } from "@/lib/queries";
import { idFromParam } from "@/lib/links";
import { pct, pts } from "@/lib/format";
import type { DraftValue, H2H, ManagerStats, Team, TeamGame } from "@/lib/types";
import { Delta, Gold, Section, Table, mgrCell } from "../../components";
import { LeaderBadge } from "../../manager-link";

export const revalidate = 3600;

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-zinc-500">{sub}</div>}
    </div>
  );
}

export default async function ManagerProfile({ params }: { params: Promise<{ id: string }> }) {
  const id = idFromParam((await params).id);
  const sb = db();

  const { data: stat } = await sb.from("manager_alltime").select("*").eq("manager_id", id).maybeSingle();
  if (!stat) notFound();
  const m = stat as ManagerStats;

  const [teams, games, h2h, draft, { data: mgrs }, { data: seasons }, finishMap] = await Promise.all([
    fetchAll<Team>((f, t) => sb.from("teams").select("*").eq("manager_id", id).order("season", { ascending: false }).range(f, t)),
    fetchAll<TeamGame>((f, t) => sb.from("team_games").select("*").eq("manager_id", id).range(f, t)),
    fetchAll<H2H>((f, t) => sb.from("head_to_head").select("*").eq("manager_id", id).range(f, t)),
    fetchAll<DraftValue>((f, t) => sb.from("draft_value").select("*").range(f, t)),
    sb.from("managers").select("id, display_name"),
    sb.from("seasons").select("year, is_complete"),
    avgFinishByManager(),
  ]);
  const names = new Map((mgrs ?? []).map((x) => [x.id as string, x.display_name as string]));
  const complete = new Set((seasons ?? []).filter((s) => s.is_complete).map((s) => s.year as number));
  const who = (oid: string) => names.get(oid) ?? "?";
  const fin = finishMap.get(id);

  // ---- weekly scores
  const played = games.filter((g) => Number(g.points) > 0);
  const best = [...played].sort((a, b) => b.points - a.points).slice(0, 5);
  const worst = [...played].sort((a, b) => a.points - b.points).slice(0, 5);
  const weekRow = (g: TeamGame) => [
    { sv: Number(g.points), d: pts(g.points) },
    `${g.season} wk ${g.week}${g.is_playoff ? " (playoffs)" : ""}`,
    mgrCell(g.opp_manager_id, who(g.opp_manager_id)),
    pts(g.opp_points),
  ];
  const wh = ["Score", "When", "Opponent", "Opp score"];

  // ---- rivalries
  const riv = h2h.map((r) => {
    const n = r.wins + r.losses + r.ties;
    return { ...r, n, wp: (r.wins + r.ties / 2) / n };
  });
  const eligible = riv.filter((r) => r.n >= 3);
  const dominated = [...eligible].sort((a, b) => b.wp - a.wp || b.n - a.n)[0];
  const nemesis = [...eligible].sort((a, b) => a.wp - b.wp || b.n - a.n)[0];
  const recOf = (r: { wins: number; losses: number; ties: number }) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}`;

  // ---- draft
  const mine = new Set(teams.map((t) => `${t.season}-${t.team_id}`));
  const picks = draft.filter((d) => mine.has(`${d.season}-${d.team_id}`) && d.counts_toward_grade && d.value_over_exp !== null);
  const v = (d: DraftValue) => Number(d.value_over_exp);
  const sortedPicks = [...picks].sort((a, b) => v(b) - v(a));
  const avgDraft = picks.length ? picks.reduce((s, d) => s + v(d), 0) / picks.length : null;
  const hit = picks.length ? picks.filter((d) => v(d) > 0).length / picks.length : null;
  const pickRow = (d: DraftValue) => [
    d.season, `${d.round}.${String(d.round_pick).padStart(2, "0")} (#${d.overall_pick})`, d.player_name ?? `#${d.player_id}`, d.position,
    { sv: Number(d.total_points), d: pts(d.total_points) },
    { sv: v(d), d: <Delta v={v(d)} /> },
  ];
  const ph = ["Season", "Pick", "Player", "Pos", "Season pts", "+/-"];

  const totalGames = m.wins + m.losses + m.ties;

  return (
    <>
      <div>
        <Link href="/managers" className="text-sm text-zinc-500 hover:text-zinc-900">← All managers</Link>
        <h1 className="mt-1 text-3xl font-bold">
          <LeaderBadge id={m.manager_id}>{m.display_name}</LeaderBadge>
        </h1>
        <p className="text-sm text-zinc-500">
          {m.seasons} season{m.seasons === 1 ? "" : "s"} · {totalGames} regular-season games
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Championships" value={m.championships ? `🏆 ${m.championships}` : "0"} sub={`${m.playoff_appearances} playoff appearance${m.playoff_appearances === 1 ? "" : "s"}`} />
        <Stat label="Record" value={recOf(m)} sub={`${pct(m.win_pct)} win rate`} />
        <Stat label="Avg finish" value={fin ? fin.avg.toFixed(2) : "—"} sub={m.best_finish ? `Best: ${m.best_finish}` : undefined} />
        <Stat label="Points / season" value={pts(Number(m.points_for) / m.seasons)} sub={`${pts(Number(m.points_for) / Math.max(1, totalGames))} per game`} />
      </div>

      <Section title="Season by season">
        <Table
          ascFirst={["Finish"]}
          head={["Season", "Team", "Record", "PF", "PA", "Finish", "Playoffs"]}
          rows={teams.map((t) => [
            { sv: t.season, d: <Link className="text-blue-600 hover:underline" href={`/seasons/${t.season}`}>{t.season}</Link> },
            { sv: t.name, d: t.is_champion ? <Gold>{t.name}</Gold> : t.name },
            { sv: (t.wins + t.ties / 2) / Math.max(1, t.wins + t.losses + t.ties), d: `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}` },
            { sv: Number(t.points_for), d: pts(t.points_for) },
            { sv: Number(t.points_against), d: pts(t.points_against) },
            { sv: complete.has(t.season) ? t.final_rank : null, d: t.is_champion ? "🏆 Champion" : complete.has(t.season) ? (t.final_rank ?? "—") : "In progress" },
            t.made_playoffs ? "✓" : "",
          ])}
        />
      </Section>

      <Section title="Best & worst weeks">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="min-w-0"><h3 className="mb-2 text-sm font-semibold text-green-700">Highest scores</h3><Table sortable={false} head={wh} rows={best.map(weekRow)} /></div>
          <div className="min-w-0"><h3 className="mb-2 text-sm font-semibold text-red-600">Lowest scores</h3><Table sortable={false} head={wh} rows={worst.map(weekRow)} /></div>
        </div>
      </Section>

      <Section title="Rivalries">
        {(dominated || nemesis) && (
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            {dominated && (
              <Stat
                label="Most dominated"
                value={
                  <Link className="text-blue-700 hover:underline" href={`/compare?a=${encodeURIComponent(id)}&b=${encodeURIComponent(dominated.opp_manager_id)}`}>
                    {who(dominated.opp_manager_id)}
                  </Link>
                }
                sub={`${recOf(dominated)} over ${dominated.n} games`}
              />
            )}
            {nemesis && nemesis.opp_manager_id !== dominated?.opp_manager_id && (
              <Stat
                label="Nemesis"
                value={
                  <Link className="text-blue-700 hover:underline" href={`/compare?a=${encodeURIComponent(id)}&b=${encodeURIComponent(nemesis.opp_manager_id)}`}>
                    {who(nemesis.opp_manager_id)}
                  </Link>
                }
                sub={`${recOf(nemesis)} over ${nemesis.n} games`}
              />
            )}
          </div>
        )}
        <Table
          head={["Opponent", "Games", "Record", "Win %", "Points diff", ""]}
          rows={riv.map((r) => [
            mgrCell(r.opp_manager_id, who(r.opp_manager_id)),
            r.n,
            { sv: r.wp, d: recOf(r) },
            { sv: r.wp, d: pct(r.wp) },
            { sv: Number(r.points_for) - Number(r.points_against), d: <Delta v={Number(r.points_for) - Number(r.points_against)} /> },
            <Link key="c" className="text-blue-600 hover:underline" href={`/compare?a=${encodeURIComponent(id)}&b=${encodeURIComponent(r.opp_manager_id)}`}>Compare →</Link>,
          ])}
        />
        <p className="mt-2 text-xs text-zinc-500">Includes playoff games. Most dominated / nemesis need at least 3 games played.</p>
      </Section>

      <Section title="Drafting">
        {picks.length === 0 ? (
          <p className="text-sm text-zinc-500">No draft data yet.</p>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
              <Stat label="Avg +/- per pick" value={<Delta v={avgDraft} />} sub="QB/RB/WR/TE vs. expectation" />
              <Stat label="Hit rate" value={hit === null ? "—" : `${Math.round(hit * 100)}%`} sub="picks that beat expectation" />
              <Stat label="Picks graded" value={picks.length} />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="min-w-0"><h3 className="mb-2 text-sm font-semibold text-green-700">Best picks</h3><Table sortable={false} head={ph} rows={sortedPicks.slice(0, 5).map(pickRow)} /></div>
              <div className="min-w-0"><h3 className="mb-2 text-sm font-semibold text-red-600">Worst picks</h3><Table sortable={false} head={ph} rows={sortedPicks.slice(-5).reverse().map(pickRow)} /></div>
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              See the full breakdown on <Link className="text-blue-600 hover:underline" href="/draft">Draft Analysis</Link>.
            </p>
          </>
        )}
      </Section>
    </>
  );
}
