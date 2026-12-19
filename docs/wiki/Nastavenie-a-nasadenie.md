# Nastavenie a nasadenie

> Tajomstvá (heslo k databáze, service role kľúč, CRON_SECRET, OAuth client secret, súkromný VAPID kľúč) nikdy necommituj ani nikam nevkladaj. Nastav ich cez `supabase secrets set` vo vlastnom termináli.

## 1. Supabase (región EÚ)

```bash
npx -y supabase@latest login
npx -y supabase@latest link --project-ref <project-ref>
npx -y supabase@latest db push --remote          # migrácie
npx -y supabase@latest functions deploy <funkcie> --use-api --project-ref <project-ref>
```

Potom raz spusti `supabase/schedules.sql` v SQL editore (pg_cron, pg_net; nastav v ňom rovnaký `CRON_SECRET`).

Auth → URL configuration: Site URL = adresa web appky; redirect URL = web appka, admin web, `familyapp://`.

### Tajomstvá Edge Functions

| Tajomstvo | Čo |
| --- | --- |
| `CALENDAR_SECRET_KEY` | 32 náhodných bajtov v base64 (`openssl rand -base64 32`) |
| `OAUTH_STATE_SECRET` | `openssl rand -hex 32` |
| `CRON_SECRET` | hlavička `x-cron-secret` pre `calendar-sync` a `notify` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth web klient |
| `APP_REDIRECT_URLS` | povolené návratové adresy oddelené čiarkou, napr. `familyapp://,https://<web-appka>` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | kľúče pre Web Push (`npx -y web-push generate-vapid-keys`) |
| `VAPID_SUBJECT` | voliteľné, kontakt `mailto:` alebo `https:` |
| `EXPO_ACCESS_TOKEN` | voliteľné, zabezpečenie Expo push |

VAPID kľúče vygeneruješ a uložíš bez zobrazenia:

```bash
npx -y web-push generate-vapid-keys --json > /tmp/vapid.json && \
npx -y supabase@latest secrets set --project-ref <project-ref> \
  VAPID_PUBLIC_KEY=$(node -p "require('/tmp/vapid.json').publicKey") \
  VAPID_PRIVATE_KEY=$(node -p "require('/tmp/vapid.json').privateKey") && rm /tmp/vapid.json
```

### Postup pri migráciách

`db push --remote` spusti z vetvy PR pred zlúčením. Ak čakajú dve PR s migráciou, najprv zlúč prvú a až potom nahraj druhú, inak CLI hlási „Remote migration versions not found“. Na „opravu“ nepoužívaj `migration repair` ani `db pull`.

## 2. Google Kalendár

1. Google Cloud Console → nový projekt → zapni **Google Calendar API**.
2. Google Auth Platform → audience **External**, stav **Testing**, rodičov pridaj ako testovacích používateľov.
3. Clients → **Web application**, redirect URI `https://<project-ref>.supabase.co/functions/v1/google-oauth-callback`.
4. Nastav `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_REDIRECT_URLS`.

Na zverejnenie pre iné rodiny bude neskôr treba overenie appky Googlom.

## 3. Vercel

Dva projekty z jedného repozitára:

| Projekt | Koreň | Premenné |
| --- | --- | --- |
| web appka | `apps/mobile` (build `pnpm build:web`, výstup `dist`) | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| admin web | `apps/admin` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |

Každá PR dostane náhľad; `main` sa nasadí do produkcie. Tajný (service role) kľúč nikdy nedávaj do Vercelu.

## 4. Android (EAS)

```bash
cd apps/mobile
npx -y eas-cli@latest build -p android --profile preview
```

Potrebuje EAS projekt (`extra.eas.projectId` v `app.json`), FCM V1 kľúč nahratý v EAS, `google-services.json` a premenné preview prostredia (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) v EAS. APK nainštaluješ z vypísaného odkazu alebo QR kódu.

## 5. iPhone

- **Zadarmo:** web appka pridaná na plochu (PWA) s Web Push (iOS 16.4+).
- **Natívna appka:** potrebuje platený Apple Developer Program; potom `eas device:create` a `eas build -p ios --profile preview`.
