import { createClient } from '@supabase/supabase-js';

import { supabaseConfig } from './supabase-config';

// V prehliadači stačí štandardný localStorage.
export const supabase = createClient(supabaseConfig.url, supabaseConfig.key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
