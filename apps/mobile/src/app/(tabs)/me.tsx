import { can, LOCALES, type Locale } from '@family/shared';

import { AvatarPicker } from '@/components/avatar';
import { CalendarConnect } from '@/components/calendar-connect';
import { FamilySection } from '@/components/family-section';
import { InvitationsSection } from '@/components/invitations-section';
import { OwnEvents } from '@/components/own-events';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Row, Screen } from '@/components/ui';
import { WebPushSection } from '@/components/web-push';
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
          {family.name} · {t(`role.${role}`)}
        </ThemedText>
      </Card>
      {session && <AvatarPicker userId={session.user.id} />}
      {session && <WebPushSection userId={session.user.id} />}
      {session && can(role, 'calendar.connect') && <OwnEvents familyId={family.id} userId={session.user.id} />}
      {can(role, 'calendar.connect') && <CalendarConnect familyId={family.id} onSynced={() => {}} />}
      {can(role, 'family.manage') && <InvitationsSection familyId={family.id} familyName={family.name} />}
      <FamilySection familyId={family.id} role={role} />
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
