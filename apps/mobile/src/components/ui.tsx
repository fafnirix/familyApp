import type { PropsWithChildren, ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

export function Screen({ title, children, right }: PropsWithChildren<{ title: string; right?: ReactNode }>) {
  return (
    <ThemedView style={styles.fill}>
      <SafeAreaView edges={['top']} style={styles.fill}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <ThemedText type="subtitle">{title}</ThemedText>
            {right}
          </View>
          {children}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

export function Field(props: TextInputProps) {
  const theme = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.textSecondary}
      {...props}
      style={[styles.field, { color: theme.text, backgroundColor: theme.backgroundElement }, props.style]}
    />
  );
}

export function Button({
  label,
  onPress,
  disabled,
  variant = 'primary',
  color,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'quiet' | 'onNote';
  /** Vlastná farba pozadia (napr. farba nákupného zoznamu). */
  color?: string;
}) {
  const theme = useTheme();
  const primary = variant === 'primary';
  const onNote = variant === 'onNote';
  const bg = color ?? (primary ? '#208AEF' : onNote ? 'rgba(0,0,0,0.08)' : theme.backgroundElement);
  const fg = color || primary ? '#ffffff' : onNote ? '#1B1B1F' : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
      ]}>
      <ThemedText type="smallBold" style={{ color: fg }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/**
 * Malé okrúhle tlačidlo s ikonkou (znakom/emoji) pre kompaktné zoznamy.
 * `label` sa nezobrazuje, slúži pre čítačky obrazovky a ako tooltip na webe.
 */
export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  color,
  active,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Farba znaku (napr. zelená fajka, červené X). */
  color?: string;
  /** Zvýraznené pozadie, napr. keď je položka kúpená. */
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      // @ts-expect-error title funguje len na webe (tooltip)
      title={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [
        styles.icon,
        { backgroundColor: active ? 'rgba(127,127,127,0.22)' : 'rgba(127,127,127,0.12)', opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
      ]}>
      <Text style={[styles.iconText, color ? { color } : undefined]}>{icon}</Text>
    </Pressable>
  );
}

export const ICON_COLORS = { ok: '#1E8E3E', danger: '#D93025', muted: '#9AA0A6' } as const;

/**
 * Vybavená položka (kúpené / splnené): sivé, obyčajné písmo, dvojito prečiarknuté.
 * Dvojitú čiaru vie web a iOS; Android ju kreslí jednoducho.
 */
export const DONE_TEXT = {
  color: '#8A8F98',
  fontWeight: 400,
  textDecorationLine: 'line-through',
  textDecorationStyle: 'double',
} as const;

export function Card({
  children,
  onPress,
  color,
  accent,
}: PropsWithChildren<{ onPress?: () => void; color?: string; accent?: string }>) {
  const body = (
    <ThemedView
      type="backgroundElement"
      style={[styles.card, color && { backgroundColor: color }, accent && { borderLeftWidth: 6, borderLeftColor: accent }]}>
      {children}
    </ThemedView>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

export function Row({ children, wrap }: PropsWithChildren<{ wrap?: boolean }>) {
  return <View style={[styles.row, wrap && { flexWrap: 'wrap' }]}>{children}</View>;
}

/** Kruh na výber farby. */
export function Swatch({ color, selected, onPress, label }: { color: string; selected: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.swatch, { backgroundColor: color, borderColor: selected ? '#1B1B1F' : 'transparent' }]}
    />
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
      {text}
    </ThemedText>
  );
}

export function ErrorText({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <ThemedText type="small" style={{ color: '#D93025' }}>
      {text}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: {
    padding: Spacing.three,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.two },
  field: { borderRadius: Spacing.three, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 4, fontSize: 16, flex: 1 },
  button: { borderRadius: Spacing.three, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 4, alignItems: 'center' },
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 17, fontWeight: 700, lineHeight: 20 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 3 },
  empty: { textAlign: 'center', paddingVertical: Spacing.four },
});
