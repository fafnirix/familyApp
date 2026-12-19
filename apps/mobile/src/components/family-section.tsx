import { can, childAccountSchema, isAdult, type FamilyRole } from '@family/shared';
import { useState } from 'react';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Row } from '@/components/ui';
import { callFunction } from '@/lib/functions';
import { useI18n } from '@/lib/i18n';
import { useMembers, type Member } from '@/lib/members';
import { supabase } from '@/lib/supabase';

type LoginCode = { childId: string; code: string; expiresAt: string };

/** Členovia rodiny: schvaľovanie (admin), detské účty a ich prihlásenie cez QR (dospelí). */
export function FamilySection({ familyId, role }: { familyId: string; role: FamilyRole }) {
  const { t, intl } = useI18n();
  const members = useMembers(familyId);
  const [nickname, setNickname] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [login, setLogin] = useState<LoginCode | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isAdult(role)) return null;
  const isAdmin = can(role, 'family.manage');
  const pending = members.rows.filter((m) => m.status === 'pending');
  const children = members.rows.filter((m) => m.role === 'child' && m.status === 'active' && m.profile?.is_child_account);

  async function approve(m: Member, ok: boolean) {
    const q = supabase.from('family_members');
    const { error } = ok
      ? await q.update({ status: 'active' }).eq('family_id', familyId).eq('profile_id', m.profile_id)
      : await q.delete().eq('family_id', familyId).eq('profile_id', m.profile_id);
    setError(error?.message ?? null);
    members.refresh();
  }

  async function createChild() {
    const parsed = childAccountSchema.omit({ pin: true }).safeParse({ nickname, birth_year: Number(birthYear) });
    if (!parsed.success) return setError(t('family.childInvalid'));
    setBusy(true);
    const { data, error } = await callFunction<{ status: string }>('create-child', { family_id: familyId, ...parsed.data });
    setBusy(false);
    setError(error);
    if (data) {
      setNickname('');
      setBirthYear('');
      setInfo(data.status === 'pending' ? t('family.childPending') : null);
      members.refresh();
    }
  }

  async function showLogin(childId: string) {
    setBusy(true);
    const { data, error } = await callFunction<{ code: string; expires_at: string }>('child-login-code', {
      family_id: familyId,
      child_id: childId,
    });
    setBusy(false);
    setError(error);
    if (data) setLogin({ childId, code: data.code, expiresAt: data.expires_at });
  }

  return (
    <View style={{ gap: 12 }}>
      {isAdmin && pending.length > 0 && (
        <>
          <ThemedText type="smallBold">{t('family.pending')}</ThemedText>
          {pending.map((m) => (
            <Card key={m.profile_id}>
              <ThemedText>
                {m.profile?.display_name ?? t('common.familyMember')} · {t(`role.${m.role}`)}
              </ThemedText>
              <Row>
                <Button label={t('family.approve')} onPress={() => approve(m, true)} />
                <Button variant="quiet" label={t('family.reject')} onPress={() => approve(m, false)} />
              </Row>
            </Card>
          ))}
        </>
      )}

      <ThemedText type="smallBold">{t('family.children')}</ThemedText>
      {children.map((c) => (
        <Card key={c.profile_id}>
          <Row>
            <Avatar profile={c.profile} />
            <ThemedText>{c.profile?.display_name}</ThemedText>
          </Row>
          {login?.childId === c.profile_id ? (
            <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}>
              <View style={{ backgroundColor: '#fff', padding: 12, borderRadius: 12 }}>
                <QRCode value={`familyapp://child-login?code=${login.code}`} size={200} />
              </View>
              <ThemedText type="subtitle">{login.code}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {t('family.codeHint', { time: new Date(login.expiresAt).toLocaleTimeString(intl) })}
              </ThemedText>
              <Button variant="quiet" label={t('family.hideCode')} onPress={() => setLogin(null)} />
            </View>
          ) : (
            <Button variant="quiet" label={t('family.loginOnPhone')} onPress={() => showLogin(c.profile_id)} disabled={busy} />
          )}
        </Card>
      ))}

      <Card>
        <ThemedText type="smallBold">{t('family.addChild')}</ThemedText>
        <Field placeholder={t('family.nickname')} value={nickname} onChangeText={setNickname} />
        <Field placeholder={t('family.birthYear')} value={birthYear} onChangeText={setBirthYear} keyboardType="number-pad" maxLength={4} />
        <Button label={t('family.createChild')} onPress={createChild} disabled={busy || !nickname.trim() || birthYear.length !== 4} />
        {info && <ThemedText type="small">{info}</ThemedText>}
      </Card>
      <ErrorText text={error} />
    </View>
  );
}
