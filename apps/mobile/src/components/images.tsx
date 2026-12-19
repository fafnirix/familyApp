import { Image } from 'expo-image';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useI18n } from '@/lib/i18n';
import { pickImage, useImageUrl, type PickedImage } from '@/lib/images';

import { IconButton, IconColors } from './ui';

/** Obrázok uložený pri položke; ťuknutím sa otvorí v plnej veľkosti. */
export function Attachment({ path, height = 180 }: { path: string | null | undefined; height?: number }) {
  const url = useImageUrl(path);
  if (!path) return null;
  return (
    <Pressable accessibilityRole="imagebutton" onPress={() => url && Linking.openURL(url)}>
      <View style={[styles.frame, { height }]}>{url && <Image source={{ uri: url }} style={styles.fill} contentFit="cover" />}</View>
    </Pressable>
  );
}

/** Výber obrázka pred uložením: tlačidlo, náhľad a zrušenie výberu. */
export function ImageChooser({
  value,
  onChange,
  variant = 'quiet',
  hasExisting = false,
}: {
  value: PickedImage | null;
  onChange: (img: PickedImage | null) => void;
  variant?: 'quiet' | 'onNote';
  hasExisting?: boolean;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.row}>
      <IconButton
        icon="🖼️"
        label={value || hasExisting ? t('common.changeImage') : t('common.image')}
        active={variant === 'onNote' || !!value}
        onPress={() => pickImage().then((img) => img && onChange(img))}
      />
      {value && (
        <>
          <Image source={{ uri: value.uri }} style={styles.thumb} contentFit="cover" />
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.removeImage')} onPress={() => onChange(null)}>
            <Text style={[styles.x, { color: IconColors.delete }]}>✕</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: 12, overflow: 'hidden', backgroundColor: 'rgba(127,127,127,0.15)' },
  fill: { width: '100%', height: '100%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  thumb: { width: 44, height: 44, borderRadius: 8 },
  x: { fontSize: 16, paddingHorizontal: 6, opacity: 0.7 },
});
