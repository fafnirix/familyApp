"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
const rawKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "").trim();

function validUrl(value: string): boolean {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Popis chybnej konfigurácie pre obrazovku, alebo null ak je všetko v poriadku. */
export const configError: string | null = !validUrl(rawUrl)
  ? `NEXT_PUBLIC_SUPABASE_URL chýba alebo nie je platná adresa (očakáva sa https://….supabase.co, je "${rawUrl}")`
  : !rawKey
    ? "Chýba NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
    : null;

let client: SupabaseClient | null = null;

/** Supabase klient v prehliadači; všetky oprávnenia vynucujú RLS pravidlá v databáze. */
export function getSupabase(): SupabaseClient {
  if (!client) {
    // Pri chybnej konfigurácii build nespadne; aplikácia zobrazí configError.
    client = createBrowserClient(configError ? "http://127.0.0.1:54321" : rawUrl, rawKey || "missing-key");
  }
  return client;
}
