import { db } from "@/lib/supabase";
import { avgFinishByManager } from "@/lib/queries";
import { pct } from "@/lib/format";
import type { ManagerStats } from "@/lib/types";
import { Section, Table, mgrCell } from "../components";

export const revalidate = 3600;

export default async function Managers() {
  const { data } = await db().from("manager_alltime").select("*").order("display_name");
  const finish = await avgFinishByManager();
  const rows = (data ?? []) as ManagerStats[];
  return (
    <Section title="Managers">
      <Table
        ascFirst={["Avg Finish"]}
        head={["Manager", "Seasons", "Titles", "Record", "Win %", "Avg Finish", "Playoffs"]}
        rows={rows.map((m) => [
          mgrCell(m.manager_id, m.display_name, m.championships > 0), m.seasons, m.championships,
          { sv: Number(m.win_pct ?? 0), d: `${m.wins}-${m.losses}${m.ties ? `-${m.ties}` : ""}` },
          { sv: Number(m.win_pct ?? 0), d: pct(m.win_pct) },
          { sv: finish.get(m.manager_id)?.avg ?? null, d: finish.get(m.manager_id)?.avg.toFixed(2) ?? "—" },
          m.playoff_appearances,
        ])}
      />
    </Section>
  );
}
