import { db, fetchAll } from "@/lib/supabase";
import { pts } from "@/lib/format";
import type { DraftValue, Team } from "@/lib/types";
import { Delta, Section, Table, mgrCell } from "../components";

export const revalidate = 3600;

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const POSITIONS = ["QB", "RB", "WR", "TE"];

export default async function DraftAnalysis({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const season = one(sp.season);
  const pos = one(sp.pos);
  const sb = db();

  const [all, teams, { data: mgrs }] = await Promise.all([
    fetchAll<DraftValue>((f, t) => sb.from("draft_value").select("*").range(f, t)),
    fetchAll<Pick<Team, "season" | "team_id" | "manager_id">>((f, t) => sb.from("teams").select("season, team_id, manager_id").range(f, t)),
    sb.from("managers").select("id, display_name"),
  ]);
  const mname = new Map((mgrs ?? []).map((m) => [m.id as string, m.display_name as string]));
  const teamBy = new Map(teams.map((t) => [`${t.season}-${t.team_id}`, t]));
  const drafterId = (d: DraftValue) => teamBy.get(`${d.season}-${d.team_id}`)?.manager_id ?? "";
  const drafter = (d: DraftValue) => mname.get(drafterId(d)) ?? "?";
  const seasons = [...new Set(all.map((d) => d.season))].sort((a, b) => b - a);

  // graded picks only (skill positions with a computed expectation), after filters
  const picks = all.filter(
    (d) => d.counts_toward_grade && d.value_over_exp !== null &&
      (!season || d.season === Number(season)) && (!pos || d.position === pos),
  );
  const v = (d: DraftValue) => Number(d.value_over_exp);
  const byValue = [...picks].sort((a, b) => v(b) - v(a));

  const pickRow = (d: DraftValue) => [
    `${d.season}`, `${d.round}.${String(d.round_pick).padStart(2, "0")} (#${d.overall_pick})`,
    mgrCell(drafterId(d), drafter(d)), d.player_name ?? `#${d.player_id}`, d.position,
    { sv: Number(d.total_points), d: pts(d.total_points) },
    { sv: Number(d.expected_points ?? 0), d: <span title={`Based on ${d.comparison_n ?? 0} similar picks`}>{pts(d.expected_points)}</span> },
    { sv: v(d), d: <Delta v={v(d)} /> },
  ];
  const ph = ["Season", "Pick", "Drafted by", "Player", "Pos", "Season pts", "Expected", "+/-"];

  // manager draft grades
  const by = new Map<string, DraftValue[]>();
  const idByName = new Map<string, string>();
  for (const d of picks) {
    const k = drafter(d);
    idByName.set(k, drafterId(d));
    by.set(k, [...(by.get(k) ?? []), d]);
  }
  const grades = [...by].map(([name, ds]) => {
    const sorted = [...ds].sort((a, b) => v(b) - v(a));
    const total = ds.reduce((s, d) => s + v(d), 0);
    return { name, n: ds.length, total, avg: total / ds.length, hit: ds.filter((d) => v(d) > 0).length / ds.length, best: sorted[0], worst: sorted[sorted.length - 1] };
  });

  // by round
  const rounds = new Map<number, DraftValue[]>();
  for (const d of picks) rounds.set(d.round, [...(rounds.get(d.round) ?? []), d]);
  const roundRows = [...rounds].sort((a, b) => a[0] - b[0]).map(([r, ds]) => [
    r, ds.length,
    { sv: ds.reduce((s, d) => s + Number(d.total_points), 0) / ds.length, d: pts(ds.reduce((s, d) => s + Number(d.total_points), 0) / ds.length) },
    { sv: ds.reduce((s, d) => s + v(d), 0) / ds.length, d: <Delta v={ds.reduce((s, d) => s + v(d), 0) / ds.length} /> },
    { sv: ds.filter((d) => v(d) > 0).length / ds.length, d: `${Math.round((ds.filter((d) => v(d) > 0).length / ds.length) * 100)}%` },
  ]);

  const sel = "w-full rounded border border-zinc-300 bg-white px-2 py-2 sm:w-auto sm:py-1";
  const pickLabel = (d?: DraftValue) => (d ? `${d.player_name} ${d.season} (${v(d) > 0 ? "+" : "−"}${Math.abs(v(d)).toFixed(0)})` : "—");

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">Draft Analysis</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Each pick is compared with what players of the same position drafted at a similar spot typically score
          (a fitted trend line, scaled to that season; hover Expected to see how many picks it is based on). +/- is season points above (+) or below (−) that expectation. QB/RB/WR/TE only —
          kickers and defenses are mostly luck. Picks who never reached a roster count as 0 points.
        </p>
      </div>

      <form className="flex flex-wrap gap-3">
        <select name="season" defaultValue={season} className={sel}>
          <option value="">All seasons</option>
          {seasons.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select name="pos" defaultValue={pos} className={sel}>
          <option value="">All positions</option>
          {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <button className="w-full rounded bg-zinc-900 px-3 py-2 text-white sm:w-auto sm:py-1">Filter</button>
      </form>

      <Section title="Best steals">
        <Table stickyCol={3} head={ph} rows={byValue.slice(0, 15).map(pickRow)} />
      </Section>
      <Section title="Biggest busts">
        <Table stickyCol={3} head={ph} rows={byValue.slice(-15).reverse().map(pickRow)} />
      </Section>

      <Section title="Manager draft grades">
        <Table
          head={["Manager", "Picks", "Avg +/- per pick", "Total +/-", "Hit rate", "Best pick", "Worst pick"]}
          rows={grades.map((g) => [
            mgrCell(idByName.get(g.name) ?? "", g.name), g.n,
            { sv: g.avg, d: <Delta v={g.avg} /> },
            { sv: g.total, d: <Delta v={g.total} /> },
            { sv: g.hit, d: `${Math.round(g.hit * 100)}%` },
            pickLabel(g.best), pickLabel(g.worst),
          ])}
        />
        <p className="mt-2 text-xs text-zinc-500">Hit rate = share of picks that beat expectation.</p>
      </Section>

      <Section title="By round">
        <Table ascFirst={["Round"]} head={["Round", "Picks", "Avg season pts", "Avg +/-", "Hit rate"]} rows={roundRows} />
      </Section>
    </>
  );
}
