const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  console.warn('Chýba EXPO_PUBLIC_SUPABASE_URL alebo EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (pozri .env.example).');
}

export const supabaseConfig = {
  url: url ?? 'http://127.0.0.1:54321',
  key: key ?? 'missing-key',
};
