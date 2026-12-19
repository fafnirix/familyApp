# Rodinná aplikácia

Aplikácia, v ktorej rodina zdieľa odkazy, nákupný zoznam, úlohy a kalendár. Dospelí aj deti (od 8 rokov, s vlastným telefónom).
Jazyky: slovenčina, nemčina, angličtina.

Dokumentácia (EN/SK): [wiki](https://github.com/fafnirix/familyApp/wiki), zdroj v `docs/wiki`.

Plán a architektúra: [Rodinná aplikácia – architektúra a plán MVP](https://claude.ai/artifact/YTrecwfX5CyrtLMc2j2FnL)

## Štruktúra

| Priečinok | Čo obsahuje |
| --- | --- |
| `apps/mobile` | Appka pre iOS, Android a web (Expo SDK 58, Expo Router) |
| `apps/admin` | Admin web pre správu rodiny (Next.js 16) |
| `packages/shared` | Zdieľané typy, validácia (Zod), matica oprávnení a preklady |
| `packages/db` | Testy databázovej schémy a RLS pravidiel (PGlite) a logiky Edge Functions |
| `supabase` | Konfigurácia Supabase, migrácie, seed a `schedules.sql` |
| `supabase/functions` | Edge Functions (Deno): detské účty, kalendáre, notifikácie |

## Rýchly štart

Potrebuješ Node 22, pnpm 10 a pre lokálnu databázu Docker so [Supabase CLI](https://supabase.com/docs/guides/local-development).

```bash
pnpm install
npx supabase start          # lokálna databáza, Auth a Realtime; vypíše URL a publishable key
cp apps/mobile/.env.example apps/mobile/.env   # doplň hodnoty zo `supabase status`
cp apps/admin/.env.example apps/admin/.env.local
pnpm --filter @family/mobile web   # appka v prehliadači
pnpm --filter @family/admin dev    # admin na http://localhost:3001
```

Mobil: `pnpm --filter @family/mobile start` a naskenuj QR kód v Expo Go.

## Kontroly

```bash
pnpm typecheck
pnpm lint
pnpm test        # RLS pravidlá, ICS a Google parsovanie, šifrovanie; Docker netreba
cd supabase/functions && deno check */index.ts
```

## Edge Functions

| Funkcia | Kto volá | Čo robí |
| --- | --- | --- |
| `create-child` | dospelý | založí dieťaťu účet bez e-mailu; od admina je hneď aktívny, inak čaká na schválenie |
| `child-login-code` | dospelý | vygeneruje jednorazový kód a QR na prihlásenie dieťaťa (platí 10 minút) |
| `redeem-child-code` | telefón dieťaťa | vymení kód za prihlásenie |
| `calendar-ics-add` | dospelý | pripojí kalendár cez ICS odkaz (iCloud, Outlook, Google), len čítanie |
| `google-oauth-start`, `google-oauth-callback` | dospelý, Google | prepojenie Google Kalendára (len čítanie) |
| `calendar-sync` | plánovač, každých 15 minút | stiahne udalosti na 7 dní dozadu a 60 dní dopredu |
| `notify` | webhook a plánovač | odošle push notifikácie z fronty `notification_outbox` (Expo aj Web Push) |
| `web-push-key` | web appka | vráti verejný VAPID kľúč pre Web Push |

Nasadenie:

```bash
cp supabase/functions/.env.example supabase/functions/.env   # doplň tajomstvá
npx supabase secrets set --env-file supabase/functions/.env
npx supabase functions deploy
# potom raz spusti supabase/schedules.sql v SQL editore (pg_cron, pg_net)
```

Push notifikácie potrebujú EAS projekt (`npx eas-cli init` v `apps/mobile`, doplní `extra.eas.projectId`)
a vývojársky alebo produkčný build appky; v Expo Go na Androide nefungujú.

## Nový člen rodiny

Kto prijme pozvánku, čaká na schválenie adminom (v appke Ja → Čakajú na schválenie alebo v admin webe).
Dieťa, ktoré založí dospelý (nie admin), tiež čaká na schválenie. Čakajúci člen nevidí nič okrem názvu rodiny.

## Roly

Oprávnenia vynucuje databáza (Row Level Security v `supabase/migrations`). Klienti používajú rovnakú maticu
z `packages/shared/src/permissions.ts` len na skrývanie tlačidiel.

| Rola | Môže |
| --- | --- |
| admin | všetko vrátane pozvánok, zmeny rolí a odobratia člena |
| adult | odkazy (aj pripnúť a mazať cudzie), zoznamy, úlohy pre kohokoľvek, schvaľovanie úloh, prepojenie kalendára |
| child | písať odkazy, pridávať a odškrtávať nákup, vytvárať si vlastné úlohy a označiť ich za hotové |

## Nový jazyk

1. Skopíruj `packages/shared/src/i18n/en.ts` do nového súboru, napríklad `cs.ts`, a prelož texty (TypeScript vynúti všetky kľúče).
2. Pridaj jeden riadok do `LOCALES` v `packages/shared/src/i18n/index.ts`.

## Stav

- Fáza 0: schéma a RLS, prihlásenie e-mailom, rodina a pozvánky, nástenka, nákupné zoznamy, úlohy, admin web.
- Fáza 1: schvaľovanie členov adminom, detské účty s QR prihlásením, kalendáre Google a ICS (iCloud, Outlook),
  push notifikácie, priradenie úloh a termíny, schvaľovanie splnených úloh detí.
