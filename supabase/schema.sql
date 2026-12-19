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
    count(*) as seasons,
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
                team_games, manager_alltime, head_to_head to anon, authenticated;
