# Rodinná aplikácia

Aplikácia, v ktorej rodina zdieľa odkazy, nákupný zoznam, úlohy a kalendár. Dospelí aj deti (od 8 rokov, s vlastným telefónom).
Jazyky: slovenčina, nemčina, angličtina.

Plán a architektúra: [Rodinná aplikácia – architektúra a plán MVP](https://claude.ai/artifact/YTrecwfX5CyrtLMc2j2FnL)

## Štruktúra

| Priečinok | Čo obsahuje |
| --- | --- |
| `apps/mobile` | Appka pre iOS, Android a web (Expo SDK 58, Expo Router) |
| `apps/admin` | Admin web pre správu rodiny (Next.js 16) |
| `packages/shared` | Zdieľané typy, validácia (Zod), matica oprávnení a preklady |
| `packages/db` | Testy databázovej schémy a RLS pravidiel nad PGlite |
| `supabase` | Konfigurácia Supabase, migrácie a seed |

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
pnpm test        # vrátane 18 testov RLS pravidiel, Docker netreba
```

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

Fáza 0 (kostra) je hotová: schéma a RLS, prihlásenie e-mailom, rodina a pozvánky, nástenka, nákupné zoznamy, úlohy,
zobrazenie udalostí kalendára a admin web. Ďalej pozri plán: detské účty s QR prihlásením, synchronizácia
Google a ICS kalendárov (iCloud, Outlook), push notifikácie.
