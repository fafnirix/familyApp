import { createFamilySchema } from '@family/shared';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Screen } from '@/components/ui';
import { useFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

export default function OnboardingScreen() {
  const { reload, pending } = useFamily();
  const { t } = useI18n();
  const [familyName, setFamilyName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError(null);
    const { error } = await fn();
    setBusy(false);
    if (error) setError(error.message);
    else await reload();
  }

  const createFamily = () => {
    const parsed = createFamilySchema.safeParse({ name: familyName });
    if (!parsed.success) return setError(t('onboarding.nameRequired'));
    run(() => supabase.rpc('create_family', { family_name: parsed.data.name, family_timezone: parsed.data.timezone }));
  };

  return (
    <Screen title={t('onboarding.title')}>
      {pending.map((m) => (
        <Card key={m.family.id}>
          <ThemedText type="smallBold">{m.family.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('onboarding.pending')}
          </ThemedText>
          <Button variant="quiet" label={t('onboarding.checkAgain')} onPress={() => reload()} />
        </Card>
      ))}
      <Card>
        <ThemedText type="smallBold">{t('onboarding.create')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t('onboarding.createHint')}
        </ThemedText>
        <Field placeholder={t('onboarding.namePlaceholder')} value={familyName} onChangeText={setFamilyName} />
        <Button label={t('onboarding.createButton')} onPress={createFamily} disabled={busy} />
      </Card>
      <Card>
        <ThemedText type="smallBold">{t('onboarding.invite')}</ThemedText>
        <Field placeholder={t('onboarding.code')} value={code} onChangeText={setCode} autoCapitalize="none" />
        <Button
          label={t('onboarding.join')}
          onPress={() => run(() => supabase.rpc('accept_invitation', { invite_code: code.trim() }))}
          disabled={busy || !code.trim()}
        />
      </Card>
      <ErrorText text={error} />
      <Button variant="quiet" label={t('common.signOut')} onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
