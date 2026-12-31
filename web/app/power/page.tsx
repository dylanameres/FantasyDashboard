import { db, fetchAll } from "@/lib/supabase";
import { pts } from "@/lib/format";
import { FORM_WEEKS, WEIGHTS, powerRankings, type PGame } from "@/lib/power";
import { Delta, Section, Table, mgrCell } from "../components";

export const revalidate = 3600;

export default async function Power() {
  const sb = db();
  const { data: latest } = await sb.from("seasons").select("year, is_complete").order("year", { ascending: false }).limit(1).single();
  const year = latest?.year as number;

  const [{ data: teams }, matchups] = await Promise.all([
    sb.from("teams").select("team_id, name, manager_id, managers(display_name)").eq("season", year),
    fetchAll<PGame & { home_score: number; away_score: number }>((f, t) =>
      sb.from("matchups").select("week, home_team_id, away_team_id, home_score, away_score")
        .eq("season", year).eq("playoff_tier", "NONE").order("week").range(f, t)),
  ]);

  // Skip weeks that haven't been played yet (0-0 placeholders).
  const played = matchups.filter((m) => Number(m.home_score) > 0 || Number(m.away_score) > 0);
  const { rows, weeksPlayed } = powerRankings(played, (teams ?? []).map((t) => t.team_id));
  const info = new Map((teams ?? []).map((t) => [t.team_id, t]));

  const move = (prev: number | null, rank: number) => {
    if (prev === null) return { sv: 0, d: <span className="text-zinc-400">—</span> };
    const d = prev - rank;
    return { sv: d, d: d === 0 ? <span className="text-zinc-400">—</span> : <span className={`font-medium ${d > 0 ? "text-green-700" : "text-red-600"}`}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}</span> };
  };

  return (
    <>
      <h1 className="text-2xl font-bold">{year} Power Rankings</h1>
      <p className="text-sm text-zinc-500">
        {weeksPlayed === 0
          ? "No games played yet this season."
          : `Based on ${weeksPlayed} regular-season week${weeksPlayed === 1 ? "" : "s"}${latest?.is_complete ? " (final)" : ""}. Movement compares to the rankings one week earlier.`}
      </p>

      <Section title="Rankings">
        <Table
          ascFirst={["#"]}
          stickyCol={1}
          head={["#", "Team", "Manager", "Power", "Move", "Record", "PPG", "All-play", `Last ${FORM_WEEKS}`, "Luck"]}
          mobileHide={["Manager"]}
          rows={rows.map((r) => {
            const t = info.get(r.team_id);
            const m = (t as unknown as { managers: { display_name: string } | null })?.managers;
            return [
              r.rank,
              t?.name ?? `Team ${r.team_id}`,
              mgrCell(t?.manager_id ?? "", m?.display_name ?? "?"),
              { sv: r.score, d: r.score.toFixed(1) },
              move(r.prev, r.rank),
              { sv: (r.wins + r.ties / 2) / Math.max(1, r.wins + r.losses + r.ties), d: `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}` },
              { sv: r.ppg, d: pts(r.ppg) },
              { sv: r.allPlay, d: `${(r.allPlay * 100).toFixed(0)}%` },
              { sv: r.form, d: `${(r.form * 100).toFixed(0)}%` },
              { sv: r.luck, d: <Delta v={r.luck} /> },
            ];
          })}
        />
      </Section>

      <Section title="How it works">
        <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-600">
          <li><b>All-play</b> ({WEIGHTS.allPlay * 100}%): win % if every team played every other team every week. Takes schedule luck out.</li>
          <li><b>Last {FORM_WEEKS}</b> ({WEIGHTS.form * 100}%): all-play win % over the most recent {FORM_WEEKS} weeks, so hot and cold streaks count.</li>
          <li><b>Record</b> ({WEIGHTS.record * 100}%): actual win %.</li>
          <li><b>PPG</b> ({WEIGHTS.scoring * 100}%): points per game, scaled from the lowest to the highest team.</li>
          <li><b>Luck</b>: actual wins minus wins expected from all-play. Positive means the schedule has been kind.</li>
        </ul>
      </Section>
    </>
  );
}
