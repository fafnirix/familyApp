# Architecture

## Overview

```
 Android app (Expo)   iPhone / browser (web app, PWA)   Admin web (Next.js)
          \                     |                            /
           \__________ Supabase (EU): Auth, Postgres + RLS, Realtime, Storage
                                 |
                      Edge Functions (Deno) ── Google Calendar API, ICS feeds
                                 |
                  Expo Push (Android/iOS) · Web Push (VAPID, web/iPhone)
```

Hosting is in the EU: Supabase for the backend, Vercel for the web app and the admin web, Expo EAS for Android builds.

## Repository

| Folder | Content |
| --- | --- |
| `apps/mobile` | App for Android, iOS and web (Expo SDK 58, Expo Router, `src/app`). `public/` holds the PWA manifest, icons and the service worker `sw.js`. |
| `apps/admin` | Admin web (Next.js) |
| `packages/shared` | Types, validation, permission matrix, translations (`i18n/sk|en|de.ts`), calendar helpers |
| `packages/db` | Tests of the schema, RLS rules and function logic on PGlite (no Docker needed) |
| `supabase/migrations` | Database schema, RLS policies, triggers, RPC functions |
| `supabase/functions` | Edge Functions |
| `supabase/schedules.sql` | pg_cron jobs (run once in the SQL editor) |

Monorepo: pnpm workspaces + Turborepo, TypeScript everywhere.

## Security model

- Every table has Row Level Security. Helper functions `is_member`, `is_adult`, `is_admin`, `my_role` decide access by the user's role in the family.
- Clients use the same permission matrix (`packages/shared/src/permissions.ts`) only to hide buttons.
- Calendar events are readable only by their owner; the family reads them through the RPC `family_calendar`, which returns only shared events under the family title.
- Calendar tokens and ICS links are encrypted (`CALENDAR_SECRET_KEY`).
- Children have accounts without email; they sign in with a one‑time code or QR from an adult.

## Notifications

1. A trigger writes a row into `notification_outbox` (new note, task, shopping item, pending member). The author is never a recipient.
2. The trigger calls the `notify` Edge Function via pg_net; the `notify-retry` cron job retries every minute while unsent rows exist.
3. `notify` reads `push_tokens`:
   - `android` / `ios` tokens → Expo Push API (FCM V1 key stored in EAS). Ticket errors are returned in `failures`; `DeviceNotRegistered` tokens are deleted.
   - `web` tokens (a JSON PushSubscription) → Web Push with VAPID keys; 404/410 subscriptions are deleted.
4. The web app's service worker (`public/sw.js`) shows the notification and opens the app on tap.

## Calendar sync

- `google-oauth-start` / `google-oauth-callback`: Google OAuth (read‑only scopes), tokens stored encrypted.
- `calendar-ics-add`: adds an ICS feed.
- `calendar-sync` (every 15 minutes): downloads events 7 days back and 60 days ahead; keeps each event's *shared* and *family title* choices across syncs.
- Synced events cannot be edited in the app (trigger `guard_synced_event`); own events (`source_id is null`) can.

## Edge Functions

| Function | Called by | Purpose |
| --- | --- | --- |
| `create-child` | adult | create a child account without email |
| `child-login-code` | adult | one‑time code / QR for the child's sign‑in (10 min) |
| `redeem-child-code` | child's phone | exchange the code for a session |
| `calendar-ics-add` | adult | connect an ICS calendar |
| `google-oauth-start`, `google-oauth-callback` | adult, Google | connect Google Calendar |
| `calendar-sync` | cron | sync calendars |
| `notify` | trigger, cron | send push notifications |
| `web-push-key` | web app | return the public VAPID key |
