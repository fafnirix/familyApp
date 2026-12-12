import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Field, Screen } from '@/components/ui';
import { callFunction } from '@/lib/functions';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

/** Z QR kódu "familyapp://child-login?code=ABCD-EFGH" alebo z textu vytiahne kód. */
function extractCode(raw: string): string {
  const match = raw.match(/code=([A-Za-z0-9-]+)/);
  return (match?.[1] ?? raw).trim();
}

export default function ChildLoginScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(params.code ?? '');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);

  const redeem = useCallback(
    async (value: string) => {
      const clean = extractCode(value);
      if (!clean) return;
      setBusy(true);
      setError(null);
      const { data, error } = await callFunction<{ token_hash: string }>('redeem-child-code', { code: clean });
      if (error || !data) {
        setBusy(false);
        setError(error ?? t('childLogin.failed'));
        handled.current = false;
        return;
      }
      const res = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' });
      setBusy(false);
      if (res.error) setError(res.error.message);
      // Po prihlásení navigáciu prepne ochrana v _layout.tsx.
    },
    [t],
  );

  // Otvorené z QR kódu (deep link) s kódom v adrese.
  useEffect(() => {
    if (params.code && !handled.current) {
      handled.current = true;
      void redeem(params.code);
    }
  }, [params.code, redeem]);

  async function startScan() {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) return setError(t('childLogin.noCamera'));
    }
    setScanning(true);
  }

  return (
    <Screen title={t('childLogin.title')}>
      <ThemedText themeColor="textSecondary">{t('childLogin.hint')}</ThemedText>
      {Platform.OS !== 'web' &&
        (scanning ? (
          <View style={styles.camera}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                if (handled.current) return;
                handled.current = true;
                setScanning(false);
                setCode(extractCode(data));
                void redeem(data);
              }}
            />
          </View>
        ) : (
          <Button label={t('childLogin.scan')} onPress={startScan} disabled={busy} />
        ))}
      <Field placeholder="ABCD-EFGH" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
      <Button variant="quiet" label={t('childLogin.submit')} onPress={() => redeem(code)} disabled={busy || !code.trim()} />
      <ErrorText text={error} />
      <Button variant="quiet" label={t('childLogin.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/sign-in'))} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  camera: { height: 320, borderRadius: 16, overflow: 'hidden' },
});
