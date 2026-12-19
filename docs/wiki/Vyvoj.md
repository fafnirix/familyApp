# Vývoj

## Požiadavky

Node 22, pnpm 10 (`npx -y pnpm@10.28.0`), Deno 2 pre Edge Functions, voliteľne Docker so Supabase CLI pre lokálnu databázu.

## Lokálne spustenie

```bash
pnpm install
npx supabase start                               # lokálna DB, Auth, Realtime
cp apps/mobile/.env.example apps/mobile/.env     # hodnoty zo `supabase status`
cp apps/admin/.env.example apps/admin/.env.local
pnpm --filter @family/mobile web                 # appka v prehliadači
pnpm --filter @family/admin dev                  # admin na http://localhost:3001
```

## Kontroly (rovnaké ako v CI)

```bash
pnpm typecheck
pnpm lint
pnpm test                                        # zdieľané funkcie + RLS testy na PGlite
cd supabase/functions && deno check */index.ts
pnpm --filter @family/mobile build:web
```

## Zásady

- Pracuj vo vetve a otvor pull request; CI a náhľady na Verceli musia byť zelené pred zlúčením (squash merge).
- Zmena schémy je nový súbor v `supabase/migrations` (`YYYYMMDDHHMMSS_nazov.sql`) a testy v `packages/db/test`.
- Každý text v appke patrí do `packages/shared/src/i18n/sk.ts`, `en.ts` a `de.ts` (TypeScript vynúti všetky kľúče).
- Nový jazyk: skopíruj `en.ts`, prelož, pridaj jeden riadok do `LOCALES` v `i18n/index.ts`.
- Oprávnenia vynucuje databáza; `permissions.ts` uprav len kvôli rozhraniu.
