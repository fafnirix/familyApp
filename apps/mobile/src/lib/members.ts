import type { FamilyRole } from '@family/shared';

import { supabase } from './supabase';
import { useLiveQuery } from './use-live-query';

export type Member = {
  profile_id: string;
  role: FamilyRole;
  status: 'pending' | 'active';
  profile: { display_name: string; is_child_account: boolean; avatar_emoji: string | null; avatar_color: string | null } | null;
};

export function useMembers(familyId: string) {
  return useLiveQuery<Member>('family_members', familyId, () =>
    supabase
      .from('family_members')
      .select('profile_id, role, status, profile:profiles!family_members_profile_id_fkey(display_name, is_child_account, avatar_emoji, avatar_color)')
      .eq('family_id', familyId)
      .order('joined_at')
      .overrideTypes<Member[], { merge: false }>(),
  );
}
