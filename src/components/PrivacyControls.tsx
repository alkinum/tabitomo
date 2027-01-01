import { getLocale, t } from '../../packages/tabitomo-core/src/i18n';
import { useState } from 'react';
import { PRIVACY_SECTIONS, PRIVACY_UPDATED } from '../../packages/tabitomo-core/src/legal';
import { webTravel } from '../travel/platform';
import { clearSettings } from '../utils/config/settings';

export function PrivacyControls({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState('');
  return <section className={`privacy-controls${compact ? ' privacy-controls-compact' : ''}`}>
    {!compact && <h3>{t('Privacy')}</h3>}
    <details><summary>{t('Privacy policy')}</summary>{getLocale() !== 'en' && <p>{t('This policy is in English.')}{getLocale().startsWith('zh') && <>{' '}<a href="/privacy.zh-CN.html" target="_blank" rel="noreferrer" lang="zh-CN">中文版隐私政策</a></>}</p>}
      <div lang="en"><p>Updated {PRIVACY_UPDATED}</p>{PRIVACY_SECTIONS.map((section) => <div key={section.title}><h4>{section.title}</h4><p>{section.body}</p></div>)}</div><a href="/privacy.html" target="_blank" rel="noreferrer">{t('Privacy policy website')}</a></details>
    {!compact && <><a href="/licenses.html" target="_blank" rel="noreferrer">{t('Open-source licenses')}</a><a href="/support.html" target="_blank" rel="noreferrer">{t('Support')}</a><button type="button" className="workspace-secondary" onClick={() => {
      if (window.confirm(t('Delete the saved settings and API keys from this browser? Exported files and downloaded models are not deleted.'))) {
        try { clearSettings(); window.location.reload(); } catch { setStatus(t('Could not delete settings. Clear site data in your browser settings.')); }
      }
    }}>{t('Delete saved settings')}</button>
      <button type="button" className="workspace-secondary" onClick={async () => {
        if (!window.confirm(t('Delete all trips, footprints and saved conversations from this browser?'))) return;
        await webTravel.load();
        webTravel.clearAll();
        await webTravel.flush();
        setStatus(t(webTravel.snapshot().storageError ?? 'Trips, footprints and saved conversations deleted.'));
      }}>{t('Delete travel data')}</button></>}
    {status && <p role="status">{status}</p>}
  </section>;
}
