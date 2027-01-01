import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Platform, Settings } from 'react-native';
import {
  addMessages, getLocale, hasMessages, readLocalePreference, resolveLocale, setLocale, subscribeLocale,
  type Locale, type LocalePreference, type Messages,
} from '@tabitomo/core';

/** Device preference. It is not part of the exported or synced AI settings. */
export const LOCALE_KEY = 'tabitomo.mobile.locale.v1';
// Bundled, but only the language in use is evaluated.
/* eslint-disable @typescript-eslint/no-require-imports */
const catalogs: Record<Exclude<Locale, 'en'>, () => unknown> = {
  zh: () => require('@tabitomo/core/messages/zh.json'),
  'zh-Hant': () => require('@tabitomo/core/messages/zh-Hant.json'),
  ja: () => require('@tabitomo/core/messages/ja.json'),
  ko: () => require('@tabitomo/core/messages/ko.json'),
  fr: () => require('@tabitomo/core/messages/fr.json'),
  es: () => require('@tabitomo/core/messages/es.json'),
};
/* eslint-enable @typescript-eslint/no-require-imports */
let chosen: LocalePreference | undefined;

// The first screen needs the language, so every read here is synchronous.
function readSaved(): unknown {
  if (Platform.OS === 'ios') return Settings.get(LOCALE_KEY);
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(LOCALE_KEY);
  return SecureStore.getItem(LOCALE_KEY);
}

function save(preference: LocalePreference) {
  if (Platform.OS === 'ios') Settings.set({ [LOCALE_KEY]: preference });
  else if (Platform.OS === 'web') globalThis.localStorage?.setItem(LOCALE_KEY, preference);
  else SecureStore.setItem(LOCALE_KEY, preference);
}

function systemLanguages(): string[] {
  // Includes the language chosen for this app in the iOS Settings app.
  const apple: unknown = Platform.OS === 'ios' ? Settings.get('AppleLanguages') : undefined;
  if (Array.isArray(apple) && apple.length) return apple.map(String);
  if (Platform.OS === 'web' && globalThis.navigator?.languages?.length) return [...globalThis.navigator.languages];
  return [Intl.DateTimeFormat().resolvedOptions().locale];
}

export function localePreference(): LocalePreference {
  if (!chosen) {
    try { chosen = readLocalePreference(readSaved()); } catch { chosen = 'system'; }
  }
  return chosen;
}

function apply() {
  const next = resolveLocale(localePreference(), systemLanguages());
  if (next !== 'en' && !hasMessages(next)) addMessages(next, catalogs[next]() as Messages);
  setLocale(next);
  if (Platform.OS === 'web' && globalThis.document) globalThis.document.documentElement.lang = next;
}

export function chooseLocale(preference: LocalePreference) {
  chosen = preference;
  apply();
  try { save(preference); } catch { /* The choice lasts until the app closes. */ }
}

export const installLocale = apply;
export const useLocale = () => useSyncExternalStore(subscribeLocale, getLocale, getLocale);
