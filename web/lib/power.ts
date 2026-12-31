export type PGame = { week: number; home_team_id: number; away_team_id: number; home_score: number; away_score: number };
export type PowerRow = {
  team_id: number;
  rank: number;
  prev: number | null; // rank through the previous week
  score: number; // 0-100
  wins: number; losses: number; ties: number;
  ppg: number;
  allPlay: number; // season all-play win %
  form: number; // last-N-weeks all-play win %
  luck: number; // actual wins - expected wins (all-play)
};

export const WEIGHTS = { allPlay: 0.35, form: 0.25, record: 0.2, scoring: 0.2 };
export const FORM_WEEKS = 3;

type Res = { week: number; team: number; pts: number; opp: number; oppPts: number };

function expand(games: PGame[]): Res[] {
  return games.flatMap((g) => [
    { week: g.week, team: g.home_team_id, pts: Number(g.home_score), opp: g.away_team_id, oppPts: Number(g.away_score) },
    { week: g.week, team: g.away_team_id, pts: Number(g.away_score), opp: g.home_team_id, oppPts: Number(g.home_score) },
  ]);
}

// All-play: each week, a team "plays" every other team's score that week.
function allPlayPct(res: Res[], team: number, weeks: Set<number>) {
  let w = 0, n = 0;
  for (const wk of weeks) {
    const week = res.filter((r) => r.week === wk);
    const mine = week.find((r) => r.team === team);
    if (!mine) continue;
    for (const o of week) {
      if (o.team === team) continue;
      n++;
      w += mine.pts > o.pts ? 1 : mine.pts === o.pts ? 0.5 : 0;
    }
  }
  return n ? w / n : 0;
}

function compute(all: Res[], teamIds: number[], upTo: number) {
  const res = all.filter((r) => r.week <= upTo);
  const weeks = [...new Set(res.map((r) => r.week))].sort((a, b) => a - b);
  const formWeeks = new Set(weeks.slice(-FORM_WEEKS));
  const seasonWeeks = new Set(weeks);

  const base = teamIds.map((id) => {
    const mine = res.filter((r) => r.team === id);
    const wins = mine.filter((r) => r.pts > r.oppPts).length;
    const losses = mine.filter((r) => r.pts < r.oppPts).length;
    const ties = mine.length - wins - losses;
    const ppg = mine.length ? mine.reduce((s, r) => s + r.pts, 0) / mine.length : 0;
    const allPlay = allPlayPct(res, id, seasonWeeks);
    const form = allPlayPct(res, id, formWeeks);
    const games = Math.max(1, mine.length);
    const expWins = allPlay * mine.length;
    return { team_id: id, wins, losses, ties, ppg, allPlay, form, record: (wins + ties / 2) / games, luck: wins + ties / 2 - expWins };
  });

  const lo = Math.min(...base.map((b) => b.ppg));
  const hi = Math.max(...base.map((b) => b.ppg));
  return base.map((b) => ({
    ...b,
    score: 100 * (WEIGHTS.allPlay * b.allPlay + WEIGHTS.form * b.form + WEIGHTS.record * b.record +
      WEIGHTS.scoring * (hi === lo ? 0.5 : (b.ppg - lo) / (hi - lo))),
  })).sort((a, b) => b.score - a.score || b.ppg - a.ppg);
}

export function powerRankings(games: PGame[], teamIds: number[]): { rows: PowerRow[]; weeksPlayed: number } {
  const all = expand(games);
  const weeks = [...new Set(all.map((r) => r.week))].sort((a, b) => a - b);
  if (!weeks.length) return { rows: [], weeksPlayed: 0 };
  const last = weeks[weeks.length - 1];
  const now = compute(all, teamIds, last);
  const prevRank = new Map<number, number>();
  if (weeks.length > 1) compute(all, teamIds, weeks[weeks.length - 2]).forEach((r, i) => prevRank.set(r.team_id, i + 1));
  return {
    weeksPlayed: weeks.length,
    rows: now.map((r, i) => ({ ...r, rank: i + 1, prev: prevRank.get(r.team_id) ?? null })),
  };
}
