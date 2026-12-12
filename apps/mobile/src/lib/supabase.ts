import 'expo-sqlite/localStorage/install';

import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { supabaseConfig } from './supabase-config';

// Na mobile sa session ukladá cez localStorage z expo-sqlite (odporúčanie Expo).
export const supabase = createClient(supabaseConfig.url, supabaseConfig.key, {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
