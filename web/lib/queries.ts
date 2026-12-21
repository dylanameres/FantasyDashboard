import { db, fetchAll } from "./supabase";

// Average final placement per manager, using completed seasons only
// (in-progress seasons only have a projected rank).
export async function avgFinishByManager(): Promise<Map<string, { avg: number; seasons: number }>> {
  const sb = db();
  const [teams, { data: seasons }] = await Promise.all([
    fetchAll<{ season: number; manager_id: string; final_rank: number | null }>(
      (f, t) => sb.from("teams").select("season, manager_id, final_rank").range(f, t)),
    sb.from("seasons").select("year, is_complete"),
  ]);
  const complete = new Set((seasons ?? []).filter((s) => s.is_complete).map((s) => s.year as number));
  const acc = new Map<string, { sum: number; n: number }>();
  for (const r of teams) {
    if (!r.final_rank || !complete.has(r.season)) continue;
    const a = acc.get(r.manager_id) ?? { sum: 0, n: 0 };
    a.sum += r.final_rank;
    a.n += 1;
    acc.set(r.manager_id, a);
  }
  return new Map([...acc].map(([id, a]) => [id, { avg: a.sum / a.n, seasons: a.n }]));
}
