import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Row } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { callFunction } from '@/lib/functions';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useLiveQuery } from '@/lib/use-live-query';

type Source = {
  id: string;
  name: string;
  visible: boolean;
  last_synced_at: string | null;
  connection: { id: string; provider: string; account_label: string; profile_id: string };
};

/** Prepojenie kalendárov dospelého: Google (OAuth) alebo ICS odkaz z iCloudu, Outlooku či Googlu. */
export function CalendarConnect({ familyId, onSynced }: { familyId: string; onSynced: () => void }) {
  const { t } = useI18n();
  const { session } = useAuth();
  const me = session?.user.id;
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showIcs, setShowIcs] = useState(false);

  const sources = useLiveQuery<Source>('calendar_sources', familyId, () =>
    supabase
      .from('calendar_sources')
      .select('id, name, visible, last_synced_at, connection:calendar_connections!inner(id, provider, account_label, profile_id)')
      .eq('family_id', familyId)
      .order('name')
      .overrideTypes<Source[], { merge: false }>(),
  );
  const mine = sources.rows.filter((s) => s.connection.profile_id === me);

  async function connectGoogle() {
    setError(null);
    const returnTo = Linking.createURL('calendar');
    const { data, error } = await callFunction<{ url: string }>('google-oauth-start', { family_id: familyId, return_to: returnTo });
    if (error || !data) return setError(error);
    const res = await WebBrowser.openAuthSessionAsync(data.url, returnTo);
    if (res.type === 'success' && res.url.includes('calendar=error')) setError(t('calendar.connectFailed'));
    sources.refresh();
    onSynced();
  }

  async function addIcs() {
    setBusy(true);
    setError(null);
    const { error } = await callFunction('calendar-ics-add', { family_id: familyId, url, name });
    setBusy(false);
    if (error) return setError(error);
    setUrl('');
    setName('');
    setShowIcs(false);
    sources.refresh();
    onSynced();
  }

  async function toggle(s: Source) {
    const { error } = await supabase.from('calendar_sources').update({ visible: !s.visible }).eq('id', s.id);
    setError(error?.message ?? null);
    sources.refresh();
  }

  async function disconnect(connectionId: string) {
    const { error } = await supabase.from('calendar_connections').delete().eq('id', connectionId);
    setError(error?.message ?? null);
    sources.refresh();
    onSynced();
  }

  const connections = [...new Map(mine.map((s) => [s.connection.id, s.connection])).values()];

  return (
    <View style={{ gap: 12 }}>
      <ThemedText type="smallBold">{t('calendar.myCalendars')}</ThemedText>
      {connections.map((c) => (
        <Card key={c.id}>
          <Row>
            <ThemedText style={{ flex: 1 }}>
              {c.provider === 'google' ? 'Google' : 'ICS'} · {c.account_label}
            </ThemedText>
            <Button variant="quiet" label={t('calendar.disconnect')} onPress={() => disconnect(c.id)} />
          </Row>
          {mine
            .filter((s) => s.connection.id === c.id)
            .map((s) => (
              <Row key={s.id}>
                <ThemedText type="small" style={{ flex: 1 }}>
                  {s.name}
                </ThemedText>
                <Button variant={s.visible ? 'primary' : 'quiet'} label={s.visible ? t('calendar.shown') : t('calendar.hidden')} onPress={() => toggle(s)} />
              </Row>
            ))}
        </Card>
      ))}
      <Row>
        <Button label={t('calendar.connectGoogle')} onPress={connectGoogle} />
        <Button variant="quiet" label={t('calendar.addIcs')} onPress={() => setShowIcs(!showIcs)} />
      </Row>
      {showIcs && (
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            {t('calendar.icsHelp')}
          </ThemedText>
          <Field placeholder={t('calendar.icsName')} value={name} onChangeText={setName} />
          <Field placeholder="webcal://… / https://….ics" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} />
          <Button label={t('calendar.icsSubmit')} onPress={addIcs} disabled={busy || !url.trim() || !name.trim()} />
        </Card>
      )}
      <ErrorText text={error} />
    </View>
  );
}
