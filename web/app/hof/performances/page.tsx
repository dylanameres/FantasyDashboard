import { db, fetchAll } from "@/lib/supabase";
import { pts } from "@/lib/format";
import type { Team, TeamGame } from "@/lib/types";
import { Section, Table, mgrCell } from "../../components";

export const revalidate = 3600;

type Entry = { season: number; week: number; team_id: number; player_name: string | null; position: string | null; lineup_slot: string; points: number };
const POSITIONS = ["QB", "RB", "WR", "TE", "K", "D/ST"];

export default async function HofPerformances() {
  const sb = db();
  const starters = () =>
    sb.from("roster_entries").select("season, week, team_id, player_name, position, lineup_slot, points")
      .not("lineup_slot", "in", "(BE,IR)").not("points", "is", null);

  const [overall, byPos, bestTeamGames, teams, { data: mgrs }] = await Promise.all([
    starters().order("points", { ascending: false }).limit(15),
    Promise.all(POSITIONS.map((p) => starters().eq("position", p).order("points", { ascending: false }).limit(5))),
    sb.from("team_games").select("*").order("points", { ascending: false }).limit(10),
    fetchAll<Team>((f, t) => sb.from("teams").select("*").range(f, t)),
    sb.from("managers").select("id, display_name"),
  ]);
  const name = new Map((mgrs ?? []).map((m) => [m.id as string, m.display_name as string]));
  const teamBy = new Map(teams.map((t) => [`${t.season}-${t.team_id}`, t]));
  const ownerOf = (e: Entry) => {
    const t = teamBy.get(`${e.season}-${e.team_id}`);
    return t ? mgrCell(t.manager_id, name.get(t.manager_id) ?? "?") : "?";
  };

  const eh = ["Player", "Pos", "Points", "Manager", "When"];
  const entryRow = (e: Entry) => [
    e.player_name ?? "?", e.position, { sv: Number(e.points), d: pts(e.points) }, ownerOf(e), `${e.season} wk ${e.week}`,
  ];

  const bestSeasons = [...teams]
    .filter((t) => t.wins + t.losses + t.ties > 0)
    .sort((a, b) => (b.wins + b.ties / 2) / (b.wins + b.losses + b.ties) - (a.wins + a.ties / 2) / (a.wins + a.losses + a.ties) || b.points_for - a.points_for)
    .slice(0, 10);

  return (
    <>
      <Section title="Greatest individual games">
        <p className="mb-3 text-sm text-zinc-500">Best single-game scores by a player in a starting lineup spot.</p>
        <Table stickyCol={0} head={eh} rows={((overall.data ?? []) as Entry[]).map(entryRow)} />
      </Section>

      <Section title="Best game by position">
        <div className="grid gap-6 lg:grid-cols-2">
          {POSITIONS.map((p, i) => (
            <div key={p} className="min-w-0">
              <h3 className="mb-2 text-sm font-semibold text-purple-700 dark:text-purple-300">{p}</h3>
              <Table sortable={false} head={["Player", "Points", "Manager", "When"]}
                rows={((byPos[i].data ?? []) as Entry[]).map((e) => [e.player_name ?? "?", { sv: Number(e.points), d: pts(e.points) }, ownerOf(e), `${e.season} wk ${e.week}`])} />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Greatest team performances">
        <p className="mb-3 text-sm text-zinc-500">Highest weekly scores by a team.</p>
        <Table
          head={["Manager", "Team", "Score", "When"]}
          mobileHide={["Team"]}
          rows={((bestTeamGames.data ?? []) as TeamGame[]).map((g) => [
            mgrCell(g.manager_id, name.get(g.manager_id) ?? "?"), g.team_name, { sv: Number(g.points), d: pts(g.points) },
            `${g.season} wk ${g.week}${g.is_playoff ? " (playoffs)" : ""}`,
          ])}
        />
      </Section>

      <Section title="Greatest seasons">
        <p className="mb-3 text-sm text-zinc-500">Best regular-season records (ties broken by points scored).</p>
        <Table
          ascFirst={["Finish"]}
          mobileHide={["Team"]}
          head={["Manager", "Team", "Season", "Record", "PF", "Finish"]}
          rows={bestSeasons.map((t) => [
            mgrCell(t.manager_id, name.get(t.manager_id) ?? "?", t.is_champion), t.name, t.season,
            { sv: (t.wins + t.ties / 2) / (t.wins + t.losses + t.ties), d: `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}` },
            { sv: Number(t.points_for), d: pts(t.points_for) },
            { sv: t.final_rank, d: t.is_champion ? "🏆 Champion" : (t.final_rank ?? "—") },
          ])}
        />
      </Section>
    </>
  );
}
