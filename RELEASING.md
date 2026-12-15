# Releasing Overlap safely

Two rules:

1. **Nothing goes live without the checks passing.**
2. **Database updates go to a test copy (staging) first, never straight to the live database.**

## The checks (automatic)

Every push to GitHub runs `.github/workflows/checks.yml`:

- the code checker (`npm run lint`)
- the type check (`npm run typecheck`)
- a production build
- the end-to-end journeys (`e2e/`) in a real browser. These run against a fresh Supabase with **every file in `supabase/migrations` applied in order**, so a broken database update fails here before it reaches anyone.

A red ✗ next to a commit on GitHub means something broke. Open it to see which step failed. If the journeys failed, download the `e2e-report` file from that run to see screenshots.

Run the journeys yourself against a running app:

```bash
E2E_BASE_URL=http://localhost:3000 npm run test:e2e
```

They need `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` for a **test** database. Never point them at the live database: they create test accounts and a test club.

## Database updates

Each update is a numbered file in `supabase/migrations` (e.g. `0049_rate_limits.sql`). The Supabase command-line tool (CLI) keeps a record in each database of which files have been applied, so nothing runs twice and nothing gets missed.

### One-time setup

1. Create a second Supabase project called **overlap-staging** (free plan is fine), in Sydney.
2. Install the CLI:

   ```bash
   npm install -g supabase
   ```

3. Tell the CLI about the live database. It already has updates 1–49 that were pasted in by hand, so record them as done without running them again:

   ```bash
   supabase login
   ```

   ```bash
   supabase link --project-ref <live project ref>
   ```

   ```bash
   supabase migration repair --status applied $(ls supabase/migrations | sed 's/_.*//' | tr '\n' ' ')
   ```

4. Set up staging the same way, but let the CLI build it from scratch:

   ```bash
   supabase link --project-ref <staging project ref>
   ```

   ```bash
   supabase db push
   ```

5. In Vercel, point **Preview** deployments at staging: set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` for the Preview environment to the staging project's values. Production keeps the live values.

### Every update after that

1. Add the new numbered file to `supabase/migrations` and push. Wait for the checks to go green.
2. Apply it to **staging**:

   ```bash
   supabase link --project-ref <staging project ref>
   ```

   ```bash
   supabase db push
   ```

3. Try the change on the Preview deployment (it uses staging).
4. Apply it to **live**:

   ```bash
   supabase link --project-ref <live project ref>
   ```

   ```bash
   supabase db push
   ```

`supabase db push` shows which updates it's about to run and asks before running them. If it lists something you didn't expect, stop.

### Backups

Upgrade the live project to **Supabase Pro** for daily backups, before relying on it for real club data. Before any risky update, also take a manual backup (Supabase dashboard → Database → Backups).

## Optional services (set in Vercel)

| What | Settings | Notes |
|---|---|---|
| Error alerts | `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN` | Free Sentry project (Next.js). No personal data is sent. |
| "Are you human?" check | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Free Cloudflare Turnstile widget, on the trial and contact forms. |

## Instant notifications (update 62)

The database calls the website the moment notifications are created (`push_hook` table, using Supabase's
`pg_net`). It points at the live site. On a **staging** project, point it at the staging site instead:

```sql
update public.push_hook set url = 'https://<your staging site>/api/push/hook' where id = 1;
```

If the site's address ever changes (a custom domain), update the live row the same way.
