export type ManagerStats = {
  manager_id: string; display_name: string; seasons: number;
  wins: number; losses: number; ties: number; win_pct: number | null;
  points_for: number; points_against: number;
  playoff_wins: number; playoff_losses: number;
  championships: number; playoff_appearances: number; best_finish: number | null;
};
export type Team = {
  season: number; team_id: number; manager_id: string; name: string;
  wins: number; losses: number; ties: number; points_for: number; points_against: number;
  final_rank: number | null; playoff_seed: number | null; made_playoffs: boolean; is_champion: boolean;
  managers?: { display_name: string } | null;
};
export type TeamGame = {
  season: number; week: number; is_playoff: boolean; team_id: number; manager_id: string; team_name: string;
  opp_team_id: number; opp_manager_id: string; points: number; opp_points: number;
};
export type H2H = {
  manager_id: string; opp_manager_id: string; wins: number; losses: number; ties: number;
  points_for: number; points_against: number;
};
export type DraftValue = {
  season: number; overall_pick: number; round: number; round_pick: number; team_id: number;
  player_id: number; player_name: string | null; position: string | null;
  games_played: number; ppg: number | null; total_points: number;
  expected_points: number | null; comparison_n: number | null; value_over_exp: number | null; counts_toward_grade: boolean;
};
