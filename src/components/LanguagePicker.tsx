import { useState } from 'react';
import { Globe } from 'lucide-react';
import { LOCALES, UI_LANGUAGES, t, type LocalePreference } from '../../packages/tabitomo-core/src/i18n';
import { chooseLocale, localePreference, useLocale } from '../locale';

/** Applies immediately. Each language keeps its own name so anyone can find theirs. */
export function LanguagePicker() {
  useLocale();
  const [pending, setPending] = useState<LocalePreference>();
  const [failed, setFailed] = useState(false);
  const choose = async (preference: LocalePreference) => {
    setPending(preference);
    setFailed(false);
    try { await chooseLocale(preference); } catch { setFailed(true); } finally { setPending(undefined); }
  };
  return <div className="language-picker">
    <label>
      <Globe size={17} aria-hidden="true" />
      <span>{t('App language')}</span>
      <select value={pending ?? localePreference()} disabled={!!pending}
        onChange={event => void choose(event.target.value as LocalePreference)}>
        <option value="system">{t('System language')}</option>
        {LOCALES.map(code => <option key={code} value={code} lang={code}>{UI_LANGUAGES[code]}</option>)}
      </select>
    </label>
    {failed && <p role="alert">{t('Could not load this language. Check your connection and try again.')}</p>}
  </div>;
}
