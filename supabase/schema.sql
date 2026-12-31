-- Run this in the Supabase SQL editor (or `supabase db push`). Safe to re-run.

create table if not exists raw_responses (
  id bigserial primary key,
  season int not null,
  view text not null,            -- e.g. 'mTeam', 'mBoxscore'
  scoring_period int not null default 0,
  payload jsonb not null,
  fetched_at timestamptz not null default now(),
  unique (season, view, scoring_period)
);

create table if not exists seasons (
  year int primary key,
  league_name text,
  team_count int,
  regular_season_weeks int,
  playoff_team_count int,
  current_week int,
  is_complete boolean not null default false
);

create table if not exists managers (
  id text primary key,           -- ESPN member GUID (stable across seasons)
  display_name text not null,
  full_name text
);

create table if not exists teams (
  season int references seasons(year) on delete cascade,
  team_id int,
  manager_id text references managers(id),
  name text not null,
  wins int not null default 0,
  losses int not null default 0,
  ties int not null default 0,
  points_for numeric not null default 0,
  points_against numeric not null default 0,
  regular_rank int,
  final_rank int,
  playoff_seed int,
  made_playoffs boolean not null default false,
  is_champion boolean not null default false,
  primary key (season, team_id)
);

create table if not exists matchups (
  season int,
  week int,
  matchup_id int,                -- index within the week
  playoff_tier text not null default 'NONE', -- NONE | WINNERS_BRACKET | LOSERS_CONSOLATION_LADDER
  home_team_id int not null,
  away_team_id int not null,
  home_score numeric not null,
  away_score numeric not null,
  primary key (season, week, matchup_id),
  foreign key (season, home_team_id) references teams(season, team_id) on delete cascade,
  foreign key (season, away_team_id) references teams(season, team_id) on delete cascade
);

create table if not exists draft_picks (
  season int,
  overall_pick int,
  round int not null,
  round_pick int not null,
  team_id int not null,
  player_id bigint,
  player_name text,
  position text,
  keeper boolean not null default false,
  primary key (season, overall_pick),
  foreign key (season, team_id) references teams(season, team_id) on delete cascade
);

create table if not exists roster_entries (
  season int,
  week int,
  team_id int,
  player_id bigint,
  player_name text,
  position text,
  lineup_slot text,
  points numeric,
  primary key (season, week, team_id, player_id),
  foreign key (season, team_id) references teams(season, team_id) on delete cascade
);

create index if not exists matchups_season_idx on matchups (season);
create index if not exists roster_player_idx on roster_entries (player_id);
create index if not exists draft_player_idx on draft_picks (player_id);

-- ---------------------------------------------------------------- views
-- One row per team per game (consolation bracket excluded).
create or replace view team_games with (security_invoker = true) as
select m.season, m.week, m.playoff_tier <> 'NONE' as is_playoff,
       t.team_id, t.manager_id, t.name as team_name,
       o.team_id as opp_team_id, o.manager_id as opp_manager_id,
       m.home_score as points, m.away_score as opp_points
from matchups m
join teams t on t.season = m.season and t.team_id = m.home_team_id
join teams o on o.season = m.season and o.team_id = m.away_team_id
where m.playoff_tier in ('NONE','WINNERS_BRACKET')
union all
select m.season, m.week, m.playoff_tier <> 'NONE',
       t.team_id, t.manager_id, t.name,
       o.team_id, o.manager_id,
       m.away_score, m.home_score
from matchups m
join teams t on t.season = m.season and t.team_id = m.away_team_id
join teams o on o.season = m.season and o.team_id = m.home_team_id
where m.playoff_tier in ('NONE','WINNERS_BRACKET');

create or replace view manager_alltime with (security_invoker = true) as
with rec as (
  select manager_id,
    count(*) filter (where not is_playoff and points > opp_points) as wins,
    count(*) filter (where not is_playoff and points < opp_points) as losses,
    count(*) filter (where not is_playoff and points = opp_points) as ties,
    sum(points) filter (where not is_playoff) as points_for,
    sum(opp_points) filter (where not is_playoff) as points_against,
    count(*) filter (where is_playoff and points > opp_points) as playoff_wins,
    count(*) filter (where is_playoff and points < opp_points) as playoff_losses
  from team_games group by manager_id
), tm as (
  select manager_id,
    count(distinct season) as seasons,
    count(*) filter (where is_champion) as championships,
    count(*) filter (where made_playoffs) as playoff_appearances,
    min(final_rank) as best_finish
  from teams group by manager_id
)
select g.id as manager_id, g.display_name,
  tm.seasons, coalesce(rec.wins,0) wins, coalesce(rec.losses,0) losses, coalesce(rec.ties,0) ties,
  round((coalesce(rec.wins,0) + 0.5*coalesce(rec.ties,0))::numeric
        / nullif(coalesce(rec.wins,0)+coalesce(rec.losses,0)+coalesce(rec.ties,0),0), 4) as win_pct,
  coalesce(rec.points_for,0) points_for, coalesce(rec.points_against,0) points_against,
  coalesce(rec.playoff_wins,0) playoff_wins, coalesce(rec.playoff_losses,0) playoff_losses,
  tm.championships, tm.playoff_appearances, tm.best_finish
from managers g
join tm on tm.manager_id = g.id
left join rec on rec.manager_id = g.id;

create or replace view head_to_head with (security_invoker = true) as
select manager_id, opp_manager_id,
  count(*) filter (where points > opp_points) as wins,
  count(*) filter (where points < opp_points) as losses,
  count(*) filter (where points = opp_points) as ties,
  sum(points) as points_for, sum(opp_points) as points_against
from team_games
where manager_id <> opp_manager_id
group by manager_id, opp_manager_id;

-- ---------------------------------------------------------------- draft analysis
-- One row per player per season: points while rostered by ANY team, regular season only.
create or replace view player_seasons with (security_invoker = true) as
with wk as (
  select r.season, r.week, r.player_id,
         max(r.player_name) as player_name, max(r.position) as position,
         max(r.points) as points
  from roster_entries r
  join seasons s on s.year = r.season
  where r.week <= coalesce(s.regular_season_weeks, 14)
  group by r.season, r.week, r.player_id
)
select season, player_id,
       max(player_name) as player_name, max(position) as position,
       coalesce(sum(points), 0) as total_points,
       count(*) filter (where coalesce(points, 0) <> 0) as games_played,
       round(coalesce(sum(points), 0) / nullif(count(*) filter (where coalesce(points, 0) <> 0), 0), 2) as ppg
from wk
group by season, player_id;

-- Each pick vs. what that draft slot "should" produce.
--   slot            = how deep in the draft, in rounds (comparable across 12/14-team leagues)
--   expected        = a local linear fit of season points vs. draft slot, per position, using OTHER picks
--                     within +/-1.5 rounds, evaluated at this pick's slot, scaled to this season's scoring.
--                     (A plain neighborhood average is biased low for the first picks and high for the
--                     last ones, because the window is one-sided there; the linear fit removes that.)
--                     Falls back to the plain average when fewer than 6 comparison picks exist.
--   comparison_n    = number of comparison picks behind the expected value
--   value_over_exp  = actual points - expected points (positive = steal, negative = bust)
-- K and D/ST are shown but flagged counts_toward_grade = false (mostly luck).
drop view if exists draft_value;
create view draft_value with (security_invoker = true) as
with picks as (
  select d.season, d.overall_pick, d.round, d.round_pick, d.team_id, d.player_id,
         coalesce(ps.player_name, d.player_name) as player_name,
         coalesce(ps.position, d.position) as position,
         (d.overall_pick - 1)::numeric / s.team_count as slot,
         coalesce(ps.total_points, 0) as total_points,
         coalesce(ps.games_played, 0) as games_played,
         ps.ppg
  from draft_picks d
  join seasons s on s.year = d.season
  left join player_seasons ps on ps.season = d.season and ps.player_id = d.player_id
), scaled as (
  select p.*,
         avg(total_points) filter (where position in ('QB','RB','WR','TE')) over (partition by season) as season_avg
  from picks p
), norm as (
  select s.*, s.total_points / nullif(s.season_avg, 0) as norm_points from scaled s
), expct as (
  select a.season, a.overall_pick,
         count(*) as comparison_n,
         avg(b.norm_points) as avg_norm,
         regr_intercept(b.norm_points, b.slot - a.slot) as fit_norm
  from norm a
  join norm b on b.position = a.position
             and abs(b.slot - a.slot) <= 1.5
             and (b.season, b.overall_pick) <> (a.season, a.overall_pick)
  group by a.season, a.overall_pick
), fitted as (
  select season, overall_pick, comparison_n,
         case when comparison_n >= 6 and fit_norm is not null then greatest(fit_norm, 0)::numeric else avg_norm end as expected_norm
  from expct
)
select n.season, n.overall_pick, n.round, n.round_pick, n.team_id, n.player_id,
       n.player_name, n.position, n.games_played, n.ppg,
       e.comparison_n,
       round(n.total_points, 2) as total_points,
       round(e.expected_norm * n.season_avg, 2) as expected_points,
       round(n.total_points - e.expected_norm * n.season_avg, 2) as value_over_exp,
       n.position in ('QB','RB','WR','TE') as counts_toward_grade
from norm n
left join fitted e on e.season = n.season and e.overall_pick = n.overall_pick;

-- ---------------------------------------------------------------- security
-- Public read-only on processed data. Writes only via the service-role key (importer).
-- raw_responses has RLS on with no policy => private.
do $$
declare t text;
begin
  foreach t in array array['seasons','managers','teams','matchups','draft_picks','roster_entries'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "public read" on %I', t);
    execute format('create policy "public read" on %I for select to anon, authenticated using (true)', t);
  end loop;
end $$;
alter table raw_responses enable row level security;

-- ---------------------------------------------------------------- grants
-- Newer Supabase projects don't auto-grant privileges on new tables.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select on seasons, managers, teams, matchups, draft_picks, roster_entries,
                team_games, manager_alltime, head_to_head, player_seasons, draft_value to anon, authenticated;

-- ---------------------------------------------------------------- trades
create table if not exists trades (
  season int,
  trade_id text,
  week int,                       -- scoring period the trade took effect
  trade_date timestamptz,
  has_picks boolean not null default false,  -- draft picks/other non-player assets were included (not rated)
  inferred boolean not null default false,   -- ESPN hides trade details unless the API user is in the trade; these were reconstructed from weekly rosters
  primary key (season, trade_id),
  foreign key (season) references seasons(year) on delete cascade
);
alter table trades add column if not exists inferred boolean not null default false;

create table if not exists trade_items (
  season int,
  trade_id text,
  player_id bigint,
  from_team_id int not null,
  to_team_id int not null,
  primary key (season, trade_id, player_id),
  foreign key (season, trade_id) references trades(season, trade_id) on delete cascade,
  foreign key (season, from_team_id) references teams(season, team_id) on delete cascade,
  foreign key (season, to_team_id) references teams(season, team_id) on delete cascade
);

alter table trades enable row level security;
alter table trade_items enable row level security;
drop policy if exists "public read" on trades;
drop policy if exists "public read" on trade_items;
create policy "public read" on trades for select using (true);
create policy "public read" on trade_items for select using (true);
grant select on trades, trade_items to anon, authenticated;
grant all on trades, trade_items to service_role;

-- Per traded player: rest-of-season production, regardless of who rosters him afterwards
-- (later trades/drops don't change a deal's grade).
--   ros_points = points in the games he played (points > 0) from the trade week on, this season
--   value      = games * softplus(ppg - replacement_ppg), with a 1.5 ppg smoothing width.
--                Replacement = the Nth best ppg at his position that season (QB 13, RB 30, WR 36, TE 13,
--                K 13, D/ST 13), so QBs don't look better just because they score more.
--                softplus ~ (ppg - replacement) for good players, but never goes below 0: a below-replacement
--                player is worth a little (better scrubs still rank above worse ones) and never hurts a side.
drop view if exists trade_item_values;
create view trade_item_values with (security_invoker = true) as
with pw as (
  select season, week, player_id, max(points) as points, max(position) as position
  from roster_entries where week > 0 and points is not null
  group by season, week, player_id
),
season_ppg as (
  select season, player_id, position, avg(points) filter (where points > 0) as ppg
  from pw group by season, player_id, position
  having count(*) filter (where points > 0) >= 4
),
ranked as (
  select *, row_number() over (partition by season, position order by ppg desc) as rk from season_ppg
),
repl as (
  select r.season, r.position, r.ppg as repl_ppg
  from ranked r
  join (values ('QB', 13), ('RB', 30), ('WR', 36), ('TE', 13), ('K', 13), ('D/ST', 13)) v(pos, n)
    on v.pos = r.position and v.n = r.rk
)
select ti.season, ti.trade_id, ti.player_id,
       coalesce(
         (select r.player_name from roster_entries r where r.player_id = ti.player_id and r.player_name is not null limit 1),
         (select d.player_name from draft_picks d where d.player_id = ti.player_id and d.player_name is not null limit 1)
       ) as player_name,
       coalesce(
         (select r.position from roster_entries r where r.player_id = ti.player_id and r.position is not null limit 1),
         (select d.position from draft_picks d where d.player_id = ti.player_id and d.position is not null limit 1)
       ) as position,
       ti.from_team_id, ti.to_team_id,
       coalesce(sum(pw.points) filter (where pw.points > 0), 0) as ros_points,
       count(*) filter (where pw.points > 0) as games,
       case when count(*) filter (where pw.points > 0) = 0 then 0 else
         count(*) filter (where pw.points > 0) * 1.5 * ln(1 + exp((
           sum(pw.points) filter (where pw.points > 0) / count(*) filter (where pw.points > 0) - coalesce(max(rp.repl_ppg), 0)
         ) / 1.5))
       end as value
from trade_items ti
join trades t on t.season = ti.season and t.trade_id = ti.trade_id
left join pw on pw.season = ti.season and pw.player_id = ti.player_id and pw.week >= coalesce(t.week, 1)
left join repl rp on rp.season = pw.season and rp.position = pw.position
group by ti.season, ti.trade_id, ti.player_id, ti.from_team_id, ti.to_team_id;
grant select on trade_item_values to anon, authenticated, service_role;
