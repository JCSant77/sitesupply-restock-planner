# SiteSupply Restock Run Planner — Improvement Plan

This tracks what shipped in the current version and what would come next
in a longer-running version of this project. Each phase ends with a
quality check gate — nothing in the next phase starts until the current
phase's gate is checked off.

## Phase 1 — Usability polish

- [x] Hero section with a clear "Start planning" call to action
- [x] Site cards with par level, editable on-hand input, restock quantity,
      and color-coded status (OK / Low / Critical)
- [x] Responsive layout — tables collapse into stacked cards on narrow
      screens
- [x] Accessible labels on every input, `scope` attributes on table
      headers, visible focus states
- [x] Light/dark theme toggle with a persisted preference
- [x] Navy/red/white visual identity throughout

**Quality check gate — Phase 1**
- [x] Manually reviewed layout and data flow at desktop and mobile widths
- [x] Verified every on-hand input has an associated label
- [x] Confirmed theme toggle and localStorage persistence don't throw in
      the browser console

## Phase 2 — Data export & history

- [ ] Export a site's inventory (or a truck run's pick list) as a CSV
      download, not just copy-to-clipboard
- [ ] Keep a simple on-device history of on-hand snapshots (e.g. last 5
      saves per site) so a user can see trend direction, not just the
      current count
- [ ] Add a "last updated" timestamp per site, shown on the card
- [ ] Add unit tests for the par/status/priority-score calculations

**Quality check gate — Phase 2**
- [ ] CSV output opens cleanly in Excel/Google Sheets with correct columns
- [ ] History doesn't grow `localStorage` unbounded (old snapshots are
      pruned)
- [ ] Calculation unit tests pass in CI before merge

## Phase 3 — Accounts & shared data (Supabase)

- [ ] Add Supabase auth (email/password or magic link) so each dispatcher
      has their own login
- [ ] Move on-hand counts from `localStorage` to a Supabase table, keyed
      by user and site, so counts sync across devices
- [ ] Add row-level security so a user only reads/writes their own
      organization's data
- [ ] Add a basic audit trail (who changed what count, and when)

**Quality check gate — Phase 3**
- [ ] Auth flow tested end-to-end (sign up, sign in, sign out, session
      refresh)
- [ ] RLS policies verified by attempting cross-account reads and
      confirming they're denied
- [ ] Confirmed the app still degrades gracefully (read-only sample data)
      if Supabase is unreachable

## Phase 4 — Voice / agent integration

- [ ] Add a phone-in agent (e.g. a VAPI voice agent) that lets a site
      foreman call in and log a restock request or report an on-hand count
      by voice
- [ ] Agent writes logged requests into the same Supabase table from
      Phase 3, tagged with the calling site
- [ ] Add a dispatcher-facing "incoming voice requests" queue in the UI
      for review before counts are applied
- [ ] Explore a chat-based agent mode for text-based restock requests as a
      lower-cost alternative to voice

**Quality check gate — Phase 4**
- [ ] Voice agent correctly identifies site and item in test calls across
      a range of phrasings
- [ ] Logged voice requests require dispatcher review before they affect
      live par/restock calculations (no unreviewed auto-apply)
- [ ] Reviewed call data handling for the minimum needed retention and
      privacy
