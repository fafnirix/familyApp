import { router } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Screen } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

export default function SignInScreen() {
  const { t } = useI18n();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    setInfo(null);
    const res =
      mode === 'in'
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim() } } });
    setBusy(false);
    if (res.error) setError(res.error.message);
    else if (mode === 'up' && !res.data.session) setInfo(t('signUp.checkEmail'));
  }

  return (
    <Screen title={mode === 'in' ? t('signIn.title') : t('signUp.title')}>
      {mode === 'up' && <Field placeholder={t('signIn.name')} value={name} onChangeText={setName} autoComplete="name" />}
      <Field
        placeholder={t('signIn.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
      />
      <Field placeholder={t('signIn.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
      <ErrorText text={error} />
      {info && <ThemedText type="small">{info}</ThemedText>}
      <Button label={mode === 'in' ? t('signIn.submit') : t('signUp.submit')} onPress={submit} disabled={busy || !email || !password} />
      <Button
        variant="quiet"
        label={mode === 'in' ? t('signIn.noAccount') : t('signUp.haveAccount')}
        onPress={() => setMode(mode === 'in' ? 'up' : 'in')}
      />
      <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: 16 }}>
        {t('signIn.childHint')}
      </ThemedText>
      <Button variant="quiet" label={t('childLogin.open')} onPress={() => router.push('/child-login')} />
    </Screen>
  );
}
