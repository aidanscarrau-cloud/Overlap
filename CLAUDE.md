# Overlap: working notes

## Always test like a real user (the owner's standing rule)

Whenever you change anything, test it the way a person would before saying it's done, not just the type check
and the automated suite:

1. Start the local stack (a stand-in for Supabase with every database update applied):
   `scripts/local-stack/up.sh <a scratch folder>` (add `--fresh` to start over). It writes `.env.local`.
2. Build and run the app as it runs live: `npx next build`, then `NO_PROXY=localhost,127.0.0.1 npx next start -p 3100`.
3. Run the end-to-end journeys: `NO_PROXY=localhost,127.0.0.1 E2E_BASE_URL=http://localhost:3100 npx playwright test`
   (this also makes a test club), then add a coach and a player: `node scripts/local-stack/people.mjs`.
4. Use the change in a real browser as each role it affects (admin, coach, parent, player), on a phone-sized screen
   and in Sydney time, with screenshots you look at yourself. Check what each role should and should not see.
5. Run the page sweep: `node scripts/local-stack/sweep.mjs` (every page, every role: errors, redraws, sideways
   scrolling).
   Then go deeper: `node scripts/local-stack/deep.mjs` taps every safe button, tab and sheet on every page as each
   role (pass `MATCH=<id> PLAYER=<id>` for the match day and player pages, `WIDTH=1280` for a computer, `DARK=1`
   for dark mode), and `node scripts/local-stack/actions.mjs` does 12 real jobs end to end (post, record a result,
   take attendance, write a review, set up trials...) and checks the other roles see the right thing.
6. Report what you checked, what you found and fixed, and anything you couldn't test (and why).

Notes:
- The local Postgres can stop when the sandbox resets folder permissions; re-run `up.sh` (it restarts what stopped).
- Dates and times shown on pages must use the club's time zone (`APP_TZ`, `todayIso`, `hourNow` in lib/format.ts):
  the server runs on UTC, and a mismatch makes pages redraw on phones.
- Database updates go in `supabase/migrations` (next number), must be safe to run twice, and end with
  `notify pgrst, 'reload schema';`. Give the owner the SQL file to run in the Supabase SQL editor.
