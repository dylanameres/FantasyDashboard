-- Data coverage check. Run in the Supabase SQL editor.
-- Healthy output: every season has weeks_with_rosters >= reg_weeks, team_weeks = teams * weeks,
-- and few draft picks with no_roster_match.
select s.year,
       s.team_count as teams,
       s.regular_season_weeks as reg_weeks,
       (select count(distinct week) from roster_entries r where r.season = s.year and r.week <= s.regular_season_weeks) as weeks_with_rosters,
       (select count(*) from (select distinct week, team_id from roster_entries r where r.season = s.year and r.week <= s.regular_season_weeks) x) as team_weeks,
       s.team_count * s.regular_season_weeks as team_weeks_expected,
       (select count(*) from draft_picks d where d.season = s.year) as draft_picks,
       (select count(*) from draft_picks d where d.season = s.year
          and not exists (select 1 from roster_entries r where r.season = d.season and r.player_id = d.player_id)) as no_roster_match
from seasons s
order by s.year;
