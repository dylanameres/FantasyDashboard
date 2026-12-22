import { db, fetchAll } from "@/lib/supabase";
import { pts } from "@/lib/format";
import type { Team, TeamGame } from "@/lib/types";
import { Section, Table, mgrCell } from "../components";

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
    mgrCell(g.manager_id, who(g.manager_id)), g.team_name, { sv: Number(g.points), d: pts(g.points) }, `vs ${who(g.opp_manager_id)} (${pts(g.opp_points)})`, `${g.season} wk ${g.week}`,
  ];
  const closeRow = (g: TeamGame) => {
    const m = Math.abs(Number(g.points) - Number(g.opp_points));
    return [
      { sv: m, d: pts(m) },
      mgrCell(g.manager_id, who(g.manager_id)), `${pts(g.points)} – ${pts(g.opp_points)}`, mgrCell(g.opp_manager_id, who(g.opp_manager_id)),
      `${g.season} wk ${g.week}${g.is_playoff ? " (playoffs)" : ""}`,
    ];
  };
  const gh = ["Manager", "Team", "Score", "Opponent", "When"];
  const sh = ["Manager", "Team", "Points", "Record", "Season"];
  const seasonRow = (t: Team) => [mgrCell(t.manager_id, who(t.manager_id)), t.name, { sv: Number(t.points_for), d: pts(t.points_for) }, `${t.wins}-${t.losses}`, t.season];

  const sections = [
    { id: "highest-scores", title: "Highest weekly scores", head: gh, hide: ["Team"], rows: byPts.slice(0, 10).map(gameRow) },
    { id: "lowest-scores", title: "Lowest weekly scores", head: gh, hide: ["Team"], rows: lows.slice(0, 10).map(gameRow) },
    { id: "blowouts", title: "Biggest blowouts", head: gh, hide: ["Team"], rows: margin.slice(0, 10).map(gameRow) },
    { id: "closest", title: "Closest matchups", head: ["Margin", "Winner", "Score", "Loser", "When"], rows: closest.slice(0, 10).map(closeRow) },
    { id: "season-high", title: "Highest scoring seasons", head: sh, hide: ["Team"], rows: seasonHigh.slice(0, 10).map(seasonRow) },
    { id: "season-low", title: "Lowest scoring seasons", head: sh, hide: ["Team"], rows: seasonLow.slice(0, 10).map(seasonRow) },
  ];

  return (
    <>
      {/* Sub tab bar: sticky, full-bleed, sits just under the main header */}
      <nav className="sticky top-0 z-10 -mt-5 sm:-mt-8 mx-[calc(50%-50vw)] border-b border-zinc-200 bg-white/95 px-[calc(50vw-50%)] backdrop-blur">
        <div className="flex gap-4 overflow-x-auto py-1 text-sm sm:gap-5 sm:py-2">
          {sections.map((x) => (
            <a key={x.id} href={`#${x.id}`} className="whitespace-nowrap py-2 text-zinc-600 hover:text-zinc-900 sm:py-0">
              {x.title}
            </a>
          ))}
        </div>
      </nav>
      {sections.map((x) => (
        <Section key={x.id} id={x.id} title={x.title}>
          <Table head={x.head} rows={x.rows} mobileHide={x.hide} />
        </Section>
      ))}
    </>
  );
}
