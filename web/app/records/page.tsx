import { db, fetchAll } from "@/lib/supabase";
import { pts } from "@/lib/format";
import type { Team, TeamGame } from "@/lib/types";
import { Section, Table } from "../components";

export const revalidate = 3600;

export default async function Records() {
  const sb = db();
  const [games, teams, { data: mgrs }] = await Promise.all([
    fetchAll<TeamGame>((f, t) => sb.from("team_games").select("*").range(f, t)),
    fetchAll<Team>((f, t) => sb.from("teams").select("*").range(f, t)),
    sb.from("managers").select("id, display_name"),
  ]);
  const mname = new Map((mgrs ?? []).map((m) => [m.id as string, m.display_name as string]));
  const who = (id: string) => mname.get(id) ?? id;

  const byPts = [...games].sort((a, b) => b.points - a.points);
  const scored = games.filter((g) => Number(g.points) > 0); // ignore forfeits / empty weeks
  const lows = [...scored].sort((a, b) => a.points - b.points);
  const margin = [...games].filter((g) => g.points > g.opp_points)
    .sort((a, b) => b.points - b.opp_points - (a.points - a.opp_points));
  // one row per game (winner's perspective; ties de-duplicated), skip unplayed 0-0 games
  const closest = games
    .filter((g) => (g.points > g.opp_points || (g.points === g.opp_points && g.team_id < g.opp_team_id)) && Number(g.points) > 0)
    .sort((a, b) => a.points - a.opp_points - (b.points - b.opp_points));
  const seasonHigh = [...teams].sort((a, b) => b.points_for - a.points_for);
  const seasonLow = [...teams].filter((t) => t.points_for > 0).sort((a, b) => a.points_for - b.points_for);

  const gameRow = (g: TeamGame) => [
    who(g.manager_id), g.team_name, { sv: Number(g.points), d: pts(g.points) }, `vs ${who(g.opp_manager_id)} (${pts(g.opp_points)})`, `${g.season} wk ${g.week}`,
  ];
  const closeRow = (g: TeamGame) => {
    const m = Math.abs(Number(g.points) - Number(g.opp_points));
    return [
      { sv: m, d: pts(m) },
      who(g.manager_id), `${pts(g.points)} – ${pts(g.opp_points)}`, who(g.opp_manager_id),
      `${g.season} wk ${g.week}${g.is_playoff ? " (playoffs)" : ""}`,
    ];
  };
  const gh = ["Manager", "Team", "Score", "Opponent", "When"];
  const sh = ["Manager", "Team", "Points", "Record", "Season"];
  const seasonRow = (t: Team) => [who(t.manager_id), t.name, { sv: Number(t.points_for), d: pts(t.points_for) }, `${t.wins}-${t.losses}`, t.season];

  return (
    <>
      <Section title="Highest weekly scores"><Table head={gh} rows={byPts.slice(0, 10).map(gameRow)} /></Section>
      <Section title="Lowest weekly scores"><Table head={gh} rows={lows.slice(0, 10).map(gameRow)} /></Section>
      <Section title="Closest matchups">
        <Table head={["Margin", "Winner", "Score", "Loser", "When"]} rows={closest.slice(0, 10).map(closeRow)} />
      </Section>
      <Section title="Biggest blowouts"><Table head={gh} rows={margin.slice(0, 10).map(gameRow)} /></Section>
      <Section title="Highest scoring seasons"><Table head={sh} rows={seasonHigh.slice(0, 10).map(seasonRow)} /></Section>
      <Section title="Lowest scoring seasons"><Table head={sh} rows={seasonLow.slice(0, 10).map(seasonRow)} /></Section>
    </>
  );
}
