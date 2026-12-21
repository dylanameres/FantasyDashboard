import { db, fetchAll } from "@/lib/supabase";
import { pts } from "@/lib/format";
import { Section, Table } from "../../components";

export const revalidate = 3600;

type Params = { params: Promise<{ year: string }> };

export default async function Season({ params }: Params) {
  const year = Number((await params).year);
  const sb = db();

  const [{ data: teams }, { data: picks }, matchups, roster] = await Promise.all([
    sb.from("teams").select("*, managers(display_name)").eq("season", year),
    sb.from("draft_picks").select("*").eq("season", year).order("overall_pick"),
    fetchAll<{ week: number; playoff_tier: string; home_team_id: number; away_team_id: number; home_score: number; away_score: number }>(
      (f, t) => sb.from("matchups").select("*").eq("season", year).order("week").range(f, t)),
    fetchAll<{ team_id: number; player_id: number; lineup_slot: string; points: number | null }>(
      (f, t) => sb.from("roster_entries").select("team_id, player_id, lineup_slot, points").eq("season", year).range(f, t)),
  ]);

  const name = new Map((teams ?? []).map((t) => [t.team_id, t.name as string]));
  const standings = [...(teams ?? [])].sort((a, b) => b.wins - a.wins || b.points_for - a.points_for);

  // Season points a drafted player produced while in a starting slot (for any team).
  const started = new Map<number, number>();
  for (const r of roster) {
    if (r.lineup_slot === "BE" || r.lineup_slot === "IR") continue;
    started.set(r.player_id, (started.get(r.player_id) ?? 0) + Number(r.points ?? 0));
  }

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
            t.managers?.display_name,
            { sv: (t.wins + t.ties / 2) / Math.max(1, t.wins + t.losses + t.ties), d: `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}` },
            { sv: Number(t.points_for), d: pts(t.points_for) },
            { sv: Number(t.points_against), d: pts(t.points_against) },
            { sv: t.made_playoffs ? 1 : 0, d: t.made_playoffs ? "✓" : "" },
            { sv: t.final_rank, d: t.is_champion ? "🏆 Champion" : t.final_rank ?? "" },
          ])}
        />
      </Section>

      <Section title="Draft">
        <Table
          ascFirst={["Pick", "Rd"]}
          head={["Pick", "Rd", "Team", "Player", "Pos", "Season pts (started)"]}
          rows={(picks ?? []).map((p) => [
            p.overall_pick, p.round, name.get(p.team_id), p.player_name ?? `#${p.player_id}`, p.position,
            { sv: started.has(p.player_id) ? started.get(p.player_id)! : null, d: started.has(p.player_id) ? pts(started.get(p.player_id)) : "—" },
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
