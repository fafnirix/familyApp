"use client";

import { matchLocale, translate, LOCALES, type Locale, type MessageKey } from "@family/shared";
import { useSyncExternalStore } from "react";

const KEY = "family-admin-locale";
const listeners = new Set<() => void>();

function read(): Locale {
  if (typeof window === "undefined") return "sk";
  return matchLocale(window.localStorage.getItem(KEY) ?? navigator.language);
}

export function setLocale(locale: Locale) {
  window.localStorage.setItem(KEY, locale);
  listeners.forEach((l) => l());
}

export function useI18n() {
  const locale = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "sk" as Locale,
  );
  return {
    locale,
    intl: LOCALES[locale].intl,
    t: (key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params),
  };
}
