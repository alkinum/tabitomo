import { useSyncExternalStore } from 'react';
import {
  addMessages, getLocale, hasMessages, localeTag, readLocalePreference, resolveLocale, setLocale, subscribeLocale,
  type Locale, type LocalePreference, type Messages,
} from '../packages/tabitomo-core/src/i18n';

/** Device preference. It is not part of the exported or synced AI settings. */
export const LOCALE_KEY = 'tabitomo.web.locale.v1';
const catalogs: Record<Exclude<Locale, 'en'>, () => Promise<{ default: unknown }>> = {
  zh: () => import('../packages/tabitomo-core/src/i18n/messages/zh.json'),
  'zh-Hant': () => import('../packages/tabitomo-core/src/i18n/messages/zh-Hant.json'),
  ja: () => import('../packages/tabitomo-core/src/i18n/messages/ja.json'),
  ko: () => import('../packages/tabitomo-core/src/i18n/messages/ko.json'),
  fr: () => import('../packages/tabitomo-core/src/i18n/messages/fr.json'),
  es: () => import('../packages/tabitomo-core/src/i18n/messages/es.json'),
};
let request = 0;
// Keeps the choice for this visit when private browsing blocks storage.
let chosen: LocalePreference | undefined;

export function localePreference(): LocalePreference {
  if (chosen) return chosen;
  try { return readLocalePreference(localStorage.getItem(LOCALE_KEY)); } catch { return 'system'; }
}

/** Load a catalog before switching, so the interface never shows a mixture. */
async function apply(preference: LocalePreference) {
  const current = ++request;
  const next = resolveLocale(preference, navigator.languages ?? [navigator.language]);
  if (next !== 'en' && !hasMessages(next)) addMessages(next, (await catalogs[next]()).default as Messages);
  if (current !== request) return;
  setLocale(next);
  document.documentElement.lang = localeTag();
}

export async function chooseLocale(preference: LocalePreference) {
  await apply(preference);
  chosen = preference;
  try { localStorage.setItem(LOCALE_KEY, preference); } catch { /* The choice lasts for this visit. */ }
}

/** Resolves before the first render. English remains readable if a catalog cannot load. */
export async function installLocale() {
  const refresh = () => void apply(localePreference()).catch(() => {});
  window.addEventListener('languagechange', refresh);
  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage || (event.key !== null && event.key !== LOCALE_KEY)) return;
    chosen = undefined;
    refresh();
  });
  await apply(localePreference()).catch(() => {});
}

export const useLocale = () => useSyncExternalStore(subscribeLocale, getLocale);
