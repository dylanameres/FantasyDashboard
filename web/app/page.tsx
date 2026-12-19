import { db } from "@/lib/supabase";
import { pct, pts } from "@/lib/format";
import type { ManagerStats } from "@/lib/types";
import { Section, Table } from "./components";

export const revalidate = 3600;

export default async function Home() {
  const { data, error } = await db().from("manager_alltime").select("*").order("win_pct", { ascending: false });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as ManagerStats[];

  return (
    <Section title="All-Time Standings (regular season)">
      <Table
        head={["#", "Manager", "Seasons", "Record", "Win %", "PF", "PF / Season", "PA", "Titles", "Playoffs", "Playoff W-L"]}
        rows={rows.map((m, i) => [
          i + 1,
          { sv: m.display_name, d: <span className="font-medium">{m.display_name}</span> },
          m.seasons,
          { sv: Number(m.win_pct ?? 0), d: `${m.wins}-${m.losses}${m.ties ? `-${m.ties}` : ""}` },
          { sv: Number(m.win_pct ?? 0), d: pct(m.win_pct) },
          { sv: Number(m.points_for), d: pts(m.points_for) },
          { sv: Number(m.points_for) / m.seasons, d: pts(Number(m.points_for) / m.seasons) },
          { sv: Number(m.points_against), d: pts(m.points_against) },
          { sv: m.championships, d: m.championships ? "🏆".repeat(Math.min(m.championships, 5)) + ` ${m.championships}` : 0 },
          m.playoff_appearances,
          { sv: m.playoff_wins - m.playoff_losses, d: `${m.playoff_wins}-${m.playoff_losses}` },
        ])}
      />
    </Section>
  );
}
