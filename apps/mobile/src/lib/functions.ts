import { FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from './supabase';

/** Zavolá Edge Function a chybu vráti ako text z odpovede ({ error }). */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body });
  if (!error) return { data, error: null };
  if (error instanceof FunctionsHttpError) {
    const payload = (await error.context.json().catch(() => null)) as { error?: string } | null;
    return { data: null, error: payload?.error ?? error.message };
  }
  return { data: null, error: error.message };
}
