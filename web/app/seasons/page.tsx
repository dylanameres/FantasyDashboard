import Link from "next/link";
import { db } from "@/lib/supabase";
import { Gold, ManagerLink, Section, Table } from "../components";

export const revalidate = 3600;

export default async function Seasons() {
  const { data: seasons } = await db().from("seasons").select("*").order("year", { ascending: false });
  const { data: champs } = await db()
    .from("teams").select("season, name, manager_id, managers(display_name)").eq("is_champion", true);
  const champBy = new Map((champs ?? []).map((c) => [c.season, c as unknown as { name: string; manager_id: string; managers: { display_name: string } | null }]));

  return (
    <Section title="Seasons">
      <Table
        head={["Season", "Teams", "Champion"]}
        rows={(seasons ?? []).map((s) => {
          const c = champBy.get(s.year);
          return [
            { sv: s.year, d: <Link className="text-blue-600 hover:underline" href={`/seasons/${s.year}`}>{s.year}</Link> },
            s.team_count,
            c ? <span key="c">🏆 <Gold><ManagerLink id={c.manager_id} name={c.managers?.display_name ?? "?"} /></Gold> ({c.name})</span> : s.is_complete ? "—" : "In progress",
          ];
        })}
      />
    </Section>
  );
}
