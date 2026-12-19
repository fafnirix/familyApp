import { type FamilyRole, type Invitation } from '@family/shared';
import { useState } from 'react';
import { Platform, Share } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Row } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useLiveQuery } from '@/lib/use-live-query';
import { supabase } from '@/lib/supabase';

/** Rola, ktorú môže dostať pozvaný dospelý. Deti majú vlastný postup (účet + QR). */
const INVITE_ROLES: FamilyRole[] = ['adult', 'admin'];

/** Adresa web appky, kde sa pozvaný zaregistruje. */
function appUrl() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  return process.env.EXPO_PUBLIC_WEB_URL ?? 'https://familyapp-mobile.vercel.app';
}

/** Pozvánky do rodiny priamo v appke: len pre admina (RLS to aj tak vynúti). */
export function InvitationsSection({ familyId, familyName }: { familyId: string; familyName: string }) {
  const { t, intl } = useI18n();
  const [role, setRole] = useState<FamilyRole>('adult');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const invitations = useLiveQuery<Invitation>('invitations', familyId, () =>
    supabase
      .from('invitations')
      .select('*')
      .eq('family_id', familyId)
      .is('used_by', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }),
  );

  async function create() {
    setBusy(true);
    setInfo(null);
    const { data, error } = await supabase
      .from('invitations')
      .insert({ family_id: familyId, role })
      .select('*')
      .single<Invitation>();
    setBusy(false);
    setError(error?.message ?? null);
    await invitations.refresh();
    if (data) await share(data);
  }

  async function remove(id: string) {
    const { error } = await supabase.from('invitations').delete().eq('id', id);
    setError(error?.message ?? null);
    invitations.refresh();
  }

  async function share(inv: Invitation) {
    const message = t('family.inviteMessage', { family: familyName, url: appUrl(), code: inv.code });
    setInfo(null);
    try {
      if (Platform.OS === 'web') {
        const nav = typeof navigator !== 'undefined' ? navigator : undefined;
        if (nav?.share) {
          await nav.share({ text: message });
        } else if (nav?.clipboard) {
          await nav.clipboard.writeText(message);
          setInfo(t('family.inviteCopied'));
        }
      } else {
        await Share.share({ message });
      }
    } catch {
      // Zrušené zdieľanie nie je chyba; kód ostáva v zozname.
    }
  }

  return (
    <Card>
      <ThemedText type="smallBold">{t('family.invitations')}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {t('family.inviteHint')}
      </ThemedText>
      <Row wrap>
        {INVITE_ROLES.map((r) => (
          <Button key={r} variant={r === role ? 'primary' : 'quiet'} label={t(`role.${r}`)} onPress={() => setRole(r)} />
        ))}
      </Row>
      <Button label={t('family.inviteCreate')} onPress={create} disabled={busy} />
      {invitations.rows.map((inv) => (
        <Card key={inv.id}>
          <ThemedText type="subtitle">{inv.code}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('family.inviteValid', {
              role: t(`role.${inv.role}`),
              date: new Date(inv.expires_at).toLocaleDateString(intl),
            })}
          </ThemedText>
          <Row>
            <Button label={t('family.inviteShare')} onPress={() => share(inv)} />
            <Button variant="quiet" label={t('common.delete')} onPress={() => remove(inv.id)} />
          </Row>
        </Card>
      ))}
      {info && <ThemedText type="small">{info}</ThemedText>}
      <ErrorText text={error ?? invitations.error} />
    </Card>
  );
}
