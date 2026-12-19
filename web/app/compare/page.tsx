import { db } from "@/lib/supabase";
import { pct, pts } from "@/lib/format";
import type { H2H, ManagerStats } from "@/lib/types";
import { Section, Table } from "../components";

export const revalidate = 3600;

export default async function Compare({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const a = typeof sp.a === "string" ? sp.a : "";
  const b = typeof sp.b === "string" ? sp.b : "";
  const sb = db();
  const { data } = await sb.from("manager_alltime").select("*").order("display_name");
  const managers = (data ?? []) as ManagerStats[];
  const ma = managers.find((m) => m.manager_id === a);
  const mb = managers.find((m) => m.manager_id === b);

  let h2h: H2H | null = null;
  if (ma && mb) {
    const r = await sb.from("head_to_head").select("*").eq("manager_id", a).eq("opp_manager_id", b).maybeSingle();
    h2h = r.data as H2H | null;
  }

  const rec = (m: ManagerStats) => `${m.wins}-${m.losses}${m.ties ? `-${m.ties}` : ""}`;
  const sel = "rounded border border-zinc-300 bg-white px-2 py-1";

  return (
    <Section title="Compare Managers">
      <form className="mb-6 flex flex-wrap gap-3">
        {[["a", a], ["b", b]].map(([n, v]) => (
          <select key={n} name={n} defaultValue={v} className={sel}>
            <option value="">Select manager…</option>
            {managers.map((m) => <option key={m.manager_id} value={m.manager_id}>{m.display_name}</option>)}
          </select>
        ))}
        <button className="rounded bg-zinc-900 px-3 py-1 text-white">Compare</button>
      </form>

      {ma && mb && (
        <div className="space-y-6">
          <Table
            sortable={false}
            head={["", ma.display_name, mb.display_name]}
            rows={[
              ["Seasons", ma.seasons, mb.seasons],
              ["Record", rec(ma), rec(mb)],
              ["Win %", pct(ma.win_pct), pct(mb.win_pct)],
              ["Points for", pts(ma.points_for), pts(mb.points_for)],
              ["Points / season", pts(Number(ma.points_for) / ma.seasons), pts(Number(mb.points_for) / mb.seasons)],
              ["Championships", ma.championships, mb.championships],
              ["Playoff appearances", ma.playoff_appearances, mb.playoff_appearances],
              ["Best finish", ma.best_finish ?? "—", mb.best_finish ?? "—"],
            ]}
          />
          <p className="text-sm text-zinc-600">
            {a === b
              ? "Pick two different managers."
              : h2h
              ? `Head-to-head: ${ma.display_name} ${h2h.wins}-${h2h.losses}${h2h.ties ? `-${h2h.ties}` : ""} vs ${mb.display_name} (${pts(h2h.points_for)} – ${pts(h2h.points_against)} points, playoffs included).`
              : "These managers have never faced each other."}
          </p>
        </div>
      )}
    </Section>
  );
}
