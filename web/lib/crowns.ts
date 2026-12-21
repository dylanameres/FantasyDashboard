import { unstable_cache } from "next/cache";
import { db } from "./supabase";

// Managers tied for the most championships (nobody if the max is 0). Cached for an hour.
export const getCrownedIds = unstable_cache(
  async (): Promise<string[]> => {
    const { data } = await db().from("manager_alltime").select("manager_id, championships");
    const rows = data ?? [];
    const max = Math.max(0, ...rows.map((r) => Number(r.championships)));
    return max > 0 ? rows.filter((r) => Number(r.championships) === max).map((r) => r.manager_id as string) : [];
  },
  ["crowned-managers"],
  { revalidate: 3600 },
);
