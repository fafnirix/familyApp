import { FAMILY_ROLES, type FamilyRole, type Invitation } from '@family/shared';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Share, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Row } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

async function fetchInvites(familyId: string) {
  const { data, error } = await supabase
    .from('invitations')
    .select('*')
    .eq('family_id', familyId)
    .is('used_by', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });
  return { data: (data ?? []) as Invitation[], error };
}

/** Pozvánky do rodiny (len admin): vytvorenie kódu, zdieľanie a zrušenie. */
export function InviteSection({ familyId }: { familyId: string }) {
  const { t, intl } = useI18n();
  const [role, setRole] = useState<FamilyRole>('adult');
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      fetchInvites(familyId).then(({ data, error }) => {
        setError(error?.message ?? null);
        setInvites(data);
      }),
    [familyId],
  );

  useEffect(() => {
    let active = true;
    fetchInvites(familyId).then(({ data, error }) => {
      if (!active) return;
      setError(error?.message ?? null);
      setInvites(data);
    });
    return () => {
      active = false;
    };
  }, [familyId]);

  async function create() {
    setBusy(true);
    setInfo(null);
    const { data, error } = await supabase
      .from('invitations')
      .insert({ family_id: familyId, role })
      .select('*')
      .single();
    setBusy(false);
    setError(error?.message ?? null);
    await load();
    if (data) await share(data as Invitation);
  }

  async function remove(id: string) {
    const { error } = await supabase.from('invitations').delete().eq('id', id);
    setError(error?.message ?? null);
    load();
  }

  async function share(inv: Invitation) {
    const message = t('family.inviteMessage', {
      code: inv.code,
      date: new Date(inv.expires_at).toLocaleDateString(intl),
    });
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.share) {
        await navigator.clipboard.writeText(message);
        setInfo(t('family.inviteCopied'));
        return;
      }
      await Share.share({ message });
    } catch {
      // Zdieľanie zrušené alebo nedostupné: kód zostáva viditeľný v zozname nižšie.
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">{t('family.invite')}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {t('family.inviteHint')}
      </ThemedText>
      <Row wrap>
        {FAMILY_ROLES.map((r) => (
          <Button key={r} variant={r === role ? 'primary' : 'quiet'} label={t(`role.${r}`)} onPress={() => setRole(r)} />
        ))}
      </Row>
      <Button label={t('family.createInvite')} onPress={create} disabled={busy} />
      {info && <ThemedText type="small">{info}</ThemedText>}

      {invites.length > 0 && <ThemedText type="smallBold">{t('family.activeInvites')}</ThemedText>}
      {invites.map((inv) => (
        <View key={inv.id} style={{ gap: 6 }}>
          <ThemedText type="subtitle" selectable>
            {inv.code}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t(`role.${inv.role}`)} · {t('family.inviteValid', { date: new Date(inv.expires_at).toLocaleDateString(intl) })}
          </ThemedText>
          <Row>
            <Button variant="quiet" label={t('family.share')} onPress={() => share(inv)} />
            <Button variant="quiet" label={t('common.delete')} onPress={() => remove(inv.id)} />
          </Row>
        </View>
      ))}
      <ErrorText text={error} />
    </Card>
  );
}
