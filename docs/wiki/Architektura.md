# Architektúra

## Prehľad

```
 Android appka (Expo)   iPhone / prehliadač (web appka, PWA)   Admin web (Next.js)
          \                       |                               /
           \__________ Supabase (EÚ): Auth, Postgres + RLS, Realtime, Storage
                                  |
                       Edge Functions (Deno) ── Google Calendar API, ICS
                                  |
                   Expo Push (Android/iOS) · Web Push (VAPID, web/iPhone)
```

Hosting je v EÚ: Supabase pre backend, Vercel pre web appku a admin web, Expo EAS pre Android buildy.

## Repozitár

| Priečinok | Obsah |
| --- | --- |
| `apps/mobile` | Appka pre Android, iOS a web (Expo SDK 58, Expo Router, `src/app`). V `public/` je PWA manifest, ikony a service worker `sw.js`. |
| `apps/admin` | Admin web (Next.js) |
| `packages/shared` | Typy, validácia, matica oprávnení, preklady (`i18n/sk|en|de.ts`), pomocné funkcie kalendára |
| `packages/db` | Testy schémy, RLS pravidiel a logiky funkcií na PGlite (bez Dockeru) |
| `supabase/migrations` | Schéma databázy, RLS pravidlá, triggre, RPC funkcie |
| `supabase/functions` | Edge Functions |
| `supabase/schedules.sql` | pg_cron úlohy (spustiť raz v SQL editore) |

Monorepo: pnpm workspaces + Turborepo, všade TypeScript.

## Bezpečnosť

- Každá tabuľka má Row Level Security. Pomocné funkcie `is_member`, `is_adult`, `is_admin`, `my_role` rozhodujú podľa roly v rodine.
- Klienti používajú rovnakú maticu oprávnení (`packages/shared/src/permissions.ts`) len na skrývanie tlačidiel.
- Udalosti kalendára vidí len ich vlastník; rodina ich číta cez RPC `family_calendar`, ktorá vráti len zverejnené termíny pod názvom pre rodinu.
- Tokeny kalendárov a ICS odkazy sú šifrované (`CALENDAR_SECRET_KEY`).
- Deti majú účty bez e‑mailu, prihlasujú sa jednorazovým kódom alebo QR od dospelého.

## Notifikácie

1. Trigger zapíše riadok do `notification_outbox` (nový odkaz, úloha, položka nákupu, čakajúci člen). Autor nikdy nie je príjemca.
2. Trigger cez pg_net zavolá funkciu `notify`; cron úloha `notify-retry` každú minútu skúša znova, kým sú neodoslané riadky.
3. `notify` číta `push_tokens`:
   - tokeny `android` / `ios` → Expo Push API (FCM V1 kľúč je v EAS). Chyby vracia v `failures`, tokeny s `DeviceNotRegistered` maže.
   - tokeny `web` (JSON PushSubscription) → Web Push s VAPID kľúčmi; subscription s odpoveďou 404/410 maže.
4. Service worker web appky (`public/sw.js`) zobrazí notifikáciu a po ťuknutí otvorí appku.

## Synchronizácia kalendárov

- `google-oauth-start` / `google-oauth-callback`: Google OAuth (len čítanie), tokeny uložené šifrovane.
- `calendar-ics-add`: pridá ICS kalendár.
- `calendar-sync` (každých 15 minút): stiahne udalosti 7 dní dozadu a 60 dní dopredu; voľby *zverejnený* a *názov pre rodinu* zachová.
- Synchronizované udalosti sa v appke meniť nedajú (trigger `guard_synced_event`), vlastné (`source_id is null`) áno.

## Edge Functions

| Funkcia | Kto volá | Účel |
| --- | --- | --- |
| `create-child` | dospelý | založí detský účet bez e‑mailu |
| `child-login-code` | dospelý | jednorazový kód / QR na prihlásenie dieťaťa (10 min) |
| `redeem-child-code` | telefón dieťaťa | vymení kód za prihlásenie |
| `calendar-ics-add` | dospelý | pripojí ICS kalendár |
| `google-oauth-start`, `google-oauth-callback` | dospelý, Google | prepojenie Google Kalendára |
| `calendar-sync` | cron | synchronizácia kalendárov |
| `notify` | trigger, cron | odoslanie notifikácií |
| `web-push-key` | web appka | vráti verejný VAPID kľúč |
