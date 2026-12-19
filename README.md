# FantasyDashboard

Public, read-only history dashboard for an ESPN fantasy football league.

```
ESPN API --(Python importer, private creds)--> Supabase Postgres --(anon key, RLS read-only)--> Next.js on Vercel
```

- `supabase/schema.sql` – tables, all-time stat views, RLS (public read; `raw_responses` private)
- `importer/` – Python script that pulls every season and stores raw JSON + normalized rows
- `web/` – Next.js dashboard (All-Time, Seasons + draft + matchups, Compare/H2H, Records)

## Setup

1. **Supabase**: create a free project, paste `supabase/schema.sql` into the SQL editor and run it.
2. **ESPN cookies**: log in to fantasy.espn.com, copy the `espn_s2` and `SWID` cookies (browser dev tools → Application → Cookies). League ID is in the league URL (`leagueId=`).
3. **Import**:
   ```bash
   cd importer
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   cp .env.example .env   # fill in values (service-role key from Supabase → Settings → API)
   python import_espn.py --skip-rosters 2024   # quick test on one season
   python import_espn.py                       # everything (weekly rosters make it slower)
   ```
4. **Web**:
   ```bash
   cd web
   cp .env.example .env.local   # SUPABASE_URL + anon key
   npm run dev
   ```
5. **Deploy**: import the repo on Vercel, set root directory to `web`, add `SUPABASE_URL` and `SUPABASE_ANON_KEY`.

## Security

- ESPN cookies and the Supabase service-role key live only in `importer/.env` (gitignored), never in the web app.
- The website uses the anon key; RLS only permits `select`, and only on processed tables.

## Notes

- Re-running the importer is idempotent (upserts). Re-run weekly during the season; pages revalidate hourly.
- Managers are keyed on ESPN member ID, so a renamed team or display name stays one manager.
- Drafted-player names are resolved from roster data; picks of players never rostered in a week may show as `#id`.
- Consolation-bracket games are stored but excluded from all-time stats.
