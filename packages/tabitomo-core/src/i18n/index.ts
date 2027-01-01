/**
 * Interface language shared by the Web and native apps.
 *
 * English source text is the message key, so a missing translation is still
 * readable. Model prompts never go through this module. They stay in English
 * and name the reply language explicitly.
 */
export const UI_LANGUAGES = {
  en: 'English',
  zh: '简体中文',
  'zh-Hant': '繁體中文',
  ja: '日本語',
  ko: '한국어',
  fr: 'Français',
  es: 'Español',
} as const;

export type Locale = keyof typeof UI_LANGUAGES;
/** "system" follows the browser or device and is the default on every install. */
export type LocalePreference = Locale | 'system';
export const LOCALES = Object.keys(UI_LANGUAGES) as Locale[];

/** A plural entry holds the singular and general forms, in that order. */
export type Messages = Readonly<Record<string, string | readonly [one: string, other: string]>>;
export type MessageValues = Readonly<Record<string, string | number>>;

/** BCP 47 tags for dates, text layout and the document language. */
export const LOCALE_TAGS: Record<Locale, string> = {
  en: 'en-US', zh: 'zh-CN', 'zh-Hant': 'zh-TW', ja: 'ja-JP', ko: 'ko-KR', fr: 'fr-FR', es: 'es-ES',
};

const catalogs: Partial<Record<Locale, Messages>> = { en: {} };
const listeners = new Set<() => void>();
let locale: Locale = 'en';

export const getLocale = () => locale;
export const localeTag = () => LOCALE_TAGS[locale];
export const hasMessages = (value: Locale) => !!catalogs[value];

export function subscribeLocale(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function addMessages(value: Locale, messages: Messages) { catalogs[value] = messages; }

export function setLocale(value: Locale) {
  if (value === locale) return;
  locale = value;
  listeners.forEach(listener => listener());
}

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(UI_LANGUAGES, value);

export const readLocalePreference = (value: unknown): LocalePreference => isLocale(value) ? value : 'system';

/** Honor the order of the user's language list. Do not fall back from an
 * unsupported first choice to English while a supported one is still listed. */
export function matchLocale(tags: readonly (string | null | undefined)[]): Locale {
  for (const tag of tags) {
    const parts = (tag ?? '').trim().toLowerCase().replace(/_/g, '-').split('-');
    const [language, ...rest] = parts;
    if (language === 'yue') return rest.includes('hans') ? 'zh' : 'zh-Hant';
    if (language === 'zh') {
      if (rest.includes('hans')) return 'zh';
      return rest.some(part => ['hant', 'tw', 'hk', 'mo'].includes(part)) ? 'zh-Hant' : 'zh';
    }
    if (isLocale(language)) return language;
  }
  return 'en';
}

export const resolveLocale = (preference: LocalePreference, system: readonly (string | null | undefined)[]) =>
  preference === 'system' ? matchLocale(system) : preference;

export function interpolate(text: string, values?: MessageValues) {
  return values ? text.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match) : text;
}

const singular = (value: Locale, count: number) => value === 'fr' ? count >= 0 && count < 2 : count === 1;

/** Mark text that is translated where it is displayed. Returns the English source. */
export const msg = <T extends string>(text: T): T => text;

/** Translate into one language, even if the interface uses another one. */
export function translate(value: Locale, text: string, values?: MessageValues) {
  const catalog = catalogs[value];
  const entry = catalog && Object.prototype.hasOwnProperty.call(catalog, text) ? catalog[text] : text;
  return interpolate(typeof entry === 'string' ? entry : entry[1], values);
}

export const t = (text: string, values?: MessageValues) => translate(locale, text, values);

/** `{n}` is the count. The general English form is the message key. */
export function plural(count: number, one: string, other: string, values?: MessageValues) {
  const catalog = catalogs[locale];
  const entry = catalog && Object.prototype.hasOwnProperty.call(catalog, other) ? catalog[other] : undefined;
  const forms = entry === undefined ? [one, other] as const : typeof entry === 'string' ? [entry, entry] as const : entry;
  return interpolate(forms[singular(locale, count) ? 0 : 1], { n: count, ...values });
}

/** Translate the labels of a fixed option list while keeping its keys. */
export function labels<K extends string>(options: Readonly<Record<K, string>>): Record<K, string> {
  return Object.fromEntries(Object.entries<string>(options).map(([key, text]) => [key, t(text)])) as Record<K, string>;
}

/** Chinese and Japanese put no space between sentences. */
export const sentences = (parts: readonly (string | number | false | null | undefined)[]) =>
  parts.filter(Boolean).join(locale === 'zh' || locale === 'zh-Hant' || locale === 'ja' ? '' : ' ');

export function decimal(value: number, digits = 1) {
  const text = value.toFixed(digits);
  return locale === 'fr' || locale === 'es' ? text.replace('.', ',') : text;
}

/** Calendar dates are wall dates. Format them in UTC to keep the same day everywhere. */
export function formatDate(date: string, options: Intl.DateTimeFormatOptions) {
  return new Date(date + 'T12:00:00Z').toLocaleDateString(localeTag(), { timeZone: 'UTC', ...options });
}

/** The message of a caught error, including errors from native modules and workers. */
export function errorText(error: unknown, fallback: string) {
  return t(error instanceof Error && error.message ? error.message : fallback);
}
