import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { callFunction } from '@/lib/functions';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

type State = 'loading' | 'unsupported' | 'ios-browser' | 'denied' | 'off' | 'on';

function supported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

function keyToBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function detect(): Promise<State> {
  if (Platform.OS !== 'web') return 'unsupported';
  if (!supported()) return isIos() && !isStandalone() ? 'ios-browser' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.register('/sw.js');
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Web appka: zapnutie Web Push notifikácií pre toto zariadenie (aj iPhone s appkou na ploche). */
export function WebPushSection({ userId }: { userId: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    detect()
      .then(setState)
      .catch((e) => {
        setError(String(e));
        setState('unsupported');
      });
  }, []);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      // iOS vyžaduje žiadosť o povolenie priamo po ťuknutí, preto ide ako prvá.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off');
        return;
      }
      const { data, error: keyError } = await callFunction<{ publicKey: string }>('web-push-key', {});
      if (keyError || !data) throw new Error(keyError ?? 'VAPID');
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(data.publicKey) }));
      const { error: dbError } = await supabase
        .from('push_tokens')
        .upsert({ profile_id: userId, expo_token: JSON.stringify(sub.toJSON()), platform: 'web' }, { onConflict: 'profile_id,expo_token' });
      if (dbError) throw dbError;
      setState('on');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await supabase.from('push_tokens').delete().eq('profile_id', userId).eq('expo_token', JSON.stringify(sub.toJSON()));
        await sub.unsubscribe();
      }
      setState('off');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (Platform.OS !== 'web' || state === 'loading') return null;

  return (
    <Card>
      <ThemedText type="smallBold">{t('push.title')}</ThemedText>
      {state === 'ios-browser' && <ThemedText type="small">{t('push.iosHint')}</ThemedText>}
      {state === 'unsupported' && <ThemedText type="small" themeColor="textSecondary">{t('push.unsupported')}</ThemedText>}
      {state === 'denied' && <ThemedText type="small">{t('push.denied')}</ThemedText>}
      {state === 'off' && (
        <>
          <ThemedText type="small" themeColor="textSecondary">{t('push.hint')}</ThemedText>
          <Button label={t('push.enable')} onPress={enable} disabled={busy} />
        </>
      )}
      {state === 'on' && (
        <>
          <ThemedText type="small">{t('push.on')}</ThemedText>
          <Button variant="quiet" label={t('push.disable')} onPress={disable} disabled={busy} />
        </>
      )}
      <ErrorText text={error} />
    </Card>
  );
}
