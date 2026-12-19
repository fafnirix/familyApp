# Setup and deployment

> Never commit or paste secrets (database password, service role key, CRON_SECRET, OAuth client secret, VAPID private key). Set them with `supabase secrets set` from your own terminal.

## 1. Supabase (EU region)

```bash
npx -y supabase@latest login
npx -y supabase@latest link --project-ref <project-ref>
npx -y supabase@latest db push --remote          # apply migrations
npx -y supabase@latest functions deploy <names> --use-api --project-ref <project-ref>
```

Then run `supabase/schedules.sql` once in the SQL editor (pg_cron, pg_net; set the same `CRON_SECRET` there).

Auth → URL configuration: Site URL = the web app URL; redirect URLs = web app, admin web, `familyapp://`.

### Edge Function secrets

| Secret | What |
| --- | --- |
| `CALENDAR_SECRET_KEY` | 32 random bytes, base64 (`openssl rand -base64 32`) |
| `OAUTH_STATE_SECRET` | `openssl rand -hex 32` |
| `CRON_SECRET` | header `x-cron-secret` for `calendar-sync` and `notify` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth web client |
| `APP_REDIRECT_URLS` | comma‑separated allowed return URLs, e.g. `familyapp://,https://<web-app>` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push keys (`npx -y web-push generate-vapid-keys`) |
| `VAPID_SUBJECT` | optional, `mailto:` or `https:` contact |
| `EXPO_ACCESS_TOKEN` | optional, Expo push security |

Generate and store VAPID keys without showing them:

```bash
npx -y web-push generate-vapid-keys --json > /tmp/vapid.json && \
npx -y supabase@latest secrets set --project-ref <project-ref> \
  VAPID_PUBLIC_KEY=$(node -p "require('/tmp/vapid.json').publicKey") \
  VAPID_PRIVATE_KEY=$(node -p "require('/tmp/vapid.json').privateKey") && rm /tmp/vapid.json
```

### Migration workflow

Run `db push --remote` from the PR branch before merging. With two pending migration PRs, merge the first before pushing the second, otherwise the CLI reports "Remote migration versions not found". Never use `migration repair` or `db pull` to "fix" this.

## 2. Google Calendar

1. Google Cloud Console → new project → enable **Google Calendar API**.
2. Google Auth Platform → audience **External**, status **Testing**, add parents as test users.
3. Clients → **Web application**, redirect URI `https://<project-ref>.supabase.co/functions/v1/google-oauth-callback`.
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_REDIRECT_URLS`.

Publishing to other families later needs Google app verification.

## 3. Vercel

Two projects from the same repo:

| Project | Root | Env |
| --- | --- | --- |
| web app | `apps/mobile` (build `pnpm build:web`, output `dist`) | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| admin web | `apps/admin` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |

Every PR gets preview deployments; `main` deploys to production. Never put a secret (service role) key into Vercel.

## 4. Android (EAS)

```bash
cd apps/mobile
npx -y eas-cli@latest build -p android --profile preview
```

Needs the EAS project (`extra.eas.projectId` in `app.json`), the FCM V1 service account key uploaded to EAS, `google-services.json` and the preview environment variables (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) in EAS. Install the APK from the printed link or QR code.

## 5. iPhone

- **Free:** web app added to the home screen (PWA) with Web Push (iOS 16.4+).
- **Native app:** requires the paid Apple Developer Program; then `eas device:create` and `eas build -p ios --profile preview`.
