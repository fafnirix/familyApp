import de from './de';
import en from './en';
import sk, { type MessageKey, type Messages } from './sk';

/**
 * Registrované jazyky. Nový jazyk = nový súbor s prekladmi (typ Messages vynúti všetky kľúče)
 * a jeden riadok tu.
 */
export const LOCALES = {
  sk: { name: 'Slovenčina', intl: 'sk-SK', messages: sk },
  de: { name: 'Deutsch', intl: 'de-DE', messages: de },
  en: { name: 'English', intl: 'en-GB', messages: en },
} as const satisfies Record<string, { name: string; intl: string; messages: Messages }>;

export type Locale = keyof typeof LOCALES;
export type { MessageKey, Messages };
export const DEFAULT_LOCALE: Locale = 'sk';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(LOCALES, value);
}

/** Vyberie podporovaný jazyk podľa jazykového kódu zariadenia, napr. "de-AT" → "de". */
export function matchLocale(tag: string | null | undefined): Locale {
  const base = tag?.toLowerCase().split(/[-_]/)[0];
  return isLocale(base) ? base : DEFAULT_LOCALE;
}

export function translate(locale: Locale, key: MessageKey, params?: Record<string, string | number>): string {
  const text: string = LOCALES[locale].messages[key] ?? sk[key];
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}
