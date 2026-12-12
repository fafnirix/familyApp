import { supabase } from './supabase';

/**
 * Zmaže riadok podľa id a overí, že sa naozaj zmazal.
 * RLS pri chýbajúcom oprávnení nevráti chybu, len nič nezmaže, preto to kontrolujeme.
 * Vráti text chyby alebo null.
 */
export async function deleteById(table: string, id: string, notAllowed: string): Promise<string | null> {
  const { data, error } = await supabase.from(table).delete().eq('id', id).select('id');
  if (error) return error.message;
  return data && data.length > 0 ? null : notAllowed;
}
