# Development

## Requirements

Node 22, pnpm 10 (`npx -y pnpm@10.28.0`), Deno 2 for Edge Functions, optionally Docker with the Supabase CLI for a local database.

## Local run

```bash
pnpm install
npx supabase start                               # local DB, Auth, Realtime
cp apps/mobile/.env.example apps/mobile/.env     # values from `supabase status`
cp apps/admin/.env.example apps/admin/.env.local
pnpm --filter @family/mobile web                 # app in the browser
pnpm --filter @family/admin dev                  # admin on http://localhost:3001
```

## Checks (same as CI)

```bash
pnpm typecheck
pnpm lint
pnpm test                                        # shared helpers + RLS tests on PGlite
cd supabase/functions && deno check */index.ts
pnpm --filter @family/mobile build:web
```

## Conventions

- Work in a branch, open a pull request; CI and Vercel previews must be green before merging (squash merge).
- A schema change is a new file in `supabase/migrations` (`YYYYMMDDHHMMSS_name.sql`) plus tests in `packages/db/test`.
- Every UI text goes into `packages/shared/src/i18n/sk.ts`, `en.ts` and `de.ts` (TypeScript enforces all keys).
- New language: copy `en.ts`, translate, add one line to `LOCALES` in `i18n/index.ts`.
- Permissions are enforced in the database; update `permissions.ts` only to keep the UI in step.
