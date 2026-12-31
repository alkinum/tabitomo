import { useState } from 'react';
import { PRIVACY_SECTIONS, PRIVACY_UPDATED } from '../../packages/tabitomo-core/src/legal';
import { webTravel } from '../travel/platform';
import { clearSettings } from '../utils/config/settings';

export function PrivacyControls({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState('');
  return <section className={`privacy-controls${compact ? ' privacy-controls-compact' : ''}`}>
    {!compact && <h3>Privacy</h3>}
    <details><summary>Privacy policy</summary><p>Updated {PRIVACY_UPDATED}</p>{PRIVACY_SECTIONS.map((section) => <div key={section.title}><h4>{section.title}</h4><p>{section.body}</p></div>)}<a href="/privacy.html" target="_blank" rel="noreferrer">Privacy policy website</a></details>
    {!compact && <><a href="/licenses.html" target="_blank" rel="noreferrer">Open-source licenses</a><a href="/support.html" target="_blank" rel="noreferrer">Support</a><button type="button" className="workspace-secondary" onClick={() => {
      if (window.confirm('Delete the saved settings and API keys from this browser? Exported files and downloaded models are not deleted.')) {
        try { clearSettings(); window.location.reload(); } catch { setStatus('Could not delete settings. Clear site data in your browser settings.'); }
      }
    }}>Delete saved settings</button>
      <button type="button" className="workspace-secondary" onClick={async () => {
        if (!window.confirm('Delete all trips, footprints and saved conversations from this browser?')) return;
        await webTravel.load();
        webTravel.clearAll();
        await webTravel.flush();
        setStatus(webTravel.snapshot().storageError || 'Trips, footprints and saved conversations deleted.');
      }}>Delete travel data</button></>}
    {status && <p role="status">{status}</p>}
  </section>;
}
