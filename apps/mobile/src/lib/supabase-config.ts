const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
const key = (process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

function validUrl(value: string): boolean {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
}

if (!validUrl(url) || !key) {
  console.error(
    `Chybná konfigurácia Supabase: EXPO_PUBLIC_SUPABASE_URL="${url}" (očakáva sa https://….supabase.co), ` +
      `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ${key ? 'je nastavený' : 'chýba'} (pozri .env.example).`,
  );
}

export const supabaseConfig = {
  url: validUrl(url) ? url : 'http://127.0.0.1:54321',
  key: key || 'missing-key',
};
