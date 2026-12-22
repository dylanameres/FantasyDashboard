import { db, fetchAll } from "@/lib/supabase";
import { pts } from "@/lib/format";
import type { DraftValue } from "@/lib/types";
import { Delta, Section, Table, mgrCell } from "../../components";

export const revalidate = 3600;

type Params = { params: Promise<{ year: string }> };

export default async function Season({ params }: Params) {
  const year = Number((await params).year);
  const sb = db();

  const [{ data: teams }, { data: picks }, matchups] = await Promise.all([
    sb.from("teams").select("*, managers(display_name)").eq("season", year),
    sb.from("draft_value").select("*").eq("season", year).order("overall_pick"),
    fetchAll<{ week: number; playoff_tier: string; home_team_id: number; away_team_id: number; home_score: number; away_score: number }>(
      (f, t) => sb.from("matchups").select("*").eq("season", year).order("week").range(f, t)),
  ]);

  const name = new Map((teams ?? []).map((t) => [t.team_id, t.name as string]));
  const standings = [...(teams ?? [])].sort((a, b) => b.wins - a.wins || b.points_for - a.points_for);

  const weeks = [...new Set(matchups.map((m) => m.week))];

  return (
    <>
      <h1 className="text-2xl font-bold">{year} Season</h1>
      <Section title="Standings">
        <Table
          ascFirst={["Final"]}
          head={["Team", "Manager", "Record", "PF", "PA", "Playoffs", "Final"]}
          rows={standings.map((t) => [
            t.name,
            mgrCell(t.manager_id, t.managers?.display_name ?? "?", t.is_champion),
            { sv: (t.wins + t.ties / 2) / Math.max(1, t.wins + t.losses + t.ties), d: `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}` },
            { sv: Number(t.points_for), d: pts(t.points_for) },
            { sv: Number(t.points_against), d: pts(t.points_against) },
            { sv: t.made_playoffs ? 1 : 0, d: t.made_playoffs ? "✓" : "" },
            { sv: t.final_rank, d: t.is_champion ? "🏆 Champion" : t.final_rank ?? "" },
          ])}
        />
      </Section>

      <Section title="Draft">
        <p className="mb-3 text-sm text-zinc-500">
          Season pts = regular-season points while rostered. +/- compares that to what players drafted at a similar spot
          (same position) typically score. <a className="text-blue-600 hover:underline" href="/draft">More draft analysis →</a>
        </p>
        <Table
          ascFirst={["Pick", "Rd"]}
          stickyCol={3}
          head={["Pick", "Rd", "Team", "Player", "Pos", "Season pts", "Expected", "+/-", "PPG"]}
          rows={((picks ?? []) as DraftValue[]).map((p) => [
            p.overall_pick, p.round, name.get(p.team_id), p.player_name ?? `#${p.player_id}`, p.position,
            { sv: Number(p.total_points), d: pts(p.total_points) },
            { sv: p.expected_points === null ? null : Number(p.expected_points), d: p.expected_points === null ? "—" : <span title={`Based on ${p.comparison_n ?? 0} similar picks`}>{pts(p.expected_points)}</span> },
            { sv: p.value_over_exp === null ? null : Number(p.value_over_exp), d: <Delta v={p.value_over_exp === null ? null : Number(p.value_over_exp)} /> },
            { sv: p.ppg === null ? null : Number(p.ppg), d: p.ppg === null ? "—" : pts(p.ppg) },
          ])}
        />
      </Section>

      <Section title="Matchups">
        <div className="space-y-4">
          {weeks.map((w) => (
            <details key={w} className="rounded-lg border border-zinc-200 bg-white p-3">
              <summary className="cursor-pointer font-medium">Week {w}</summary>
              <div className="mt-2">
                <Table
                  sortable={false}
                  head={["Home", "", "", "Away", "Type"]}
                  rows={matchups.filter((m) => m.week === w).map((m) => [
                    name.get(m.home_team_id), pts(m.home_score), pts(m.away_score), name.get(m.away_team_id),
                    m.playoff_tier === "NONE" ? "" : m.playoff_tier === "WINNERS_BRACKET" ? "Playoff" : "Consolation",
                  ])}
                />
              </div>
            </details>
          ))}
        </div>
      </Section>
    </>
  );
}
