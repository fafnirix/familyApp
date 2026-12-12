import { LOCALES, type Locale } from '@family/shared';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCurrentFamily } from '@/lib/family';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

export default function MeScreen() {
  const { t, locale, setLocale } = useI18n();
  const { session } = useAuth();
  const { family, role } = useCurrentFamily();

  return (
    <Screen title={t('me.title')}>
      <Card>
        <ThemedText>{session?.user.email}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {family.name} · {role}
        </ThemedText>
      </Card>
      <ThemedText type="smallBold">{t('me.language')}</ThemedText>
      <Row>
        {(Object.keys(LOCALES) as Locale[]).map((code) => (
          <Button
            key={code}
            variant={code === locale ? 'primary' : 'quiet'}
            label={LOCALES[code].name}
            onPress={() => setLocale(code)}
          />
        ))}
      </Row>
      <Button variant="quiet" label={t('common.signOut')} onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
