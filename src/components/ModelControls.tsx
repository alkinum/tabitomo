import { t } from '../../packages/tabitomo-core/src/i18n';
import { useEffect, useState } from 'react';
import { Cloud, Cpu, MonitorSmartphone } from 'lucide-react';
import { deviceTextStatus, prepareDeviceText } from '../../packages/tabitomo-core/src/device';
import { GENERAL_AI_PRESETS } from '../../packages/tabitomo-core/src/providerPresets';
import { SERVICE_DISCLOSURE } from '../../packages/tabitomo-core/src/legal';
import { MODEL_MODES } from '../../packages/tabitomo-core/src/travel';
import {
  isLocalProviderEndpoint, searchCredential, type AISettings, type GeneralAISettings, type ModelMode,
} from '../utils/config/settings';
import { AIConnection } from './AIConnection';

const modeIcons = { provider: Cloud, local: MonitorSmartphone, device: Cpu };
type Status = Awaited<ReturnType<typeof deviceTextStatus>> | 'checking' | 'failed';

export function ModelControls({ settings, onChange, setup = false }: {
  settings: AISettings; onChange(settings: AISettings): void; setup?: boolean;
}) {
  const [status, setStatus] = useState<Status>('checking');
  const { inference } = settings;
  const local = inference.mode === 'local';
  const profile = local ? inference.local : settings.generalAI;
  const update = (next: GeneralAISettings) => {
    const value = next.endpoint.trim() !== profile.endpoint.trim() ? { ...next, apiKey: '' } : next;
    onChange(local ? { ...settings, inference: { ...inference, local: value } } : { ...settings, generalAI: value });
  };
  useEffect(() => {
    let live = true;
    void deviceTextStatus().then(value => { if (live) setStatus(value); });
    return () => { live = false; };
  }, []);
  const prepare = async () => {
    setStatus('checking');
    try { setStatus(await prepareDeviceText()); } catch { setStatus('failed'); }
  };
  const preset = GENERAL_AI_PRESETS.find(p => p.endpoint === profile.endpoint);
  const directSearch = !!searchCredential({ ...settings, inference: { ...inference, searchKey: '' } });
  const mode = inference.mode;
  const invalidLocal = local && !isLocalProviderEndpoint(profile.endpoint);
  const ids = setup ? ['setup-endpoint', 'setup-api-key', 'setup-model'] : ['generalEndpoint', 'generalApiKey', 'generalModel'];
  return <div className="tt-ai">
    <div className="tt-ai-modes" role="group" aria-label={t('Model location')}>
      {(Object.keys(MODEL_MODES) as ModelMode[]).map(key => {
        const Icon = modeIcons[key];
        return <button key={key} type="button" aria-pressed={mode === key}
          disabled={key === 'device' && mode !== 'device' && status !== 'ready'}
          title={key === 'device' && status === 'unavailable' ? t('On-device AI isn’t available in this browser.') : undefined}
          onClick={() => onChange({ ...settings, inference: { ...inference, mode: key } })}>
          <Icon size={18} />{t(MODEL_MODES[key])}
        </button>;
      })}
    </div>
    {mode === 'device' && status === 'unavailable' && <p>{t('On-device AI isn’t available in this browser.')}</p>}
    {status === 'checking' && <p role="status">{t('Checking the browser model…')}</p>}
    {(status === 'download' || status === 'failed') && <button type="button" className="workspace-secondary" onClick={prepare}>
      {status === 'failed' ? t('Retry browser model') : t('Download browser model')}
    </button>}
    {mode === 'device' ? <p>{t('Photos need a separate model.')}</p> :
      <>
        <AIConnection key={mode} value={profile} onChange={update} scope={mode}>
          <div className="translation-connection-field">
            <label htmlFor={ids[0]}>{t('Endpoint')}</label>
            <input id={ids[0]} value={profile.endpoint} autoCapitalize="none" autoCorrect="off" spellCheck={false}
              onChange={e => update({ ...profile, endpoint: e.target.value })}
              placeholder={local ? 'http://localhost:11434/v1' : 'https://api.example.com/v1'} />
            {invalidLocal && <p role="alert">{t('Enter a loopback or private network address.')}</p>}
          </div>
          <div className="translation-connection-field">
            <label htmlFor={ids[1]}>{local ? t('API key (optional)') : t('API key')}</label>
            <input id={ids[1]} type="password" autoComplete="off" placeholder={t('Provider API key')} value={profile.apiKey}
              onChange={e => update({ ...profile, apiKey: e.target.value })} />
          </div>
          <div className="translation-connection-field">
            <label htmlFor={ids[2]}>{t('Model')}</label>
            <input id={ids[2]} placeholder={t('Model ID')} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={profile.modelName}
              onChange={e => update({ ...profile, modelName: e.target.value })} />
            {local && /(?:^|[-:])cloud$/i.test(profile.modelName.trim()) && <p role="alert">{t('Choose an installed model, or use Remote.')}</p>}
          </div>
          {preset?.id === 'deepseek' && <div className="settings-choice-grid">
            {preset.models.map(model => <button type="button" aria-pressed={profile.modelName === model.id} key={model.id}
              onClick={() => update({ ...profile, modelName: model.id })}>{model.label}</button>)}
          </div>}
        </AIConnection>
      </>}
    <div className="translation-connection-field">
      <label htmlFor="tt-search-key">{t('DeepSeek Web Search')}</label>
      <input id="tt-search-key" type="password" autoComplete="off" value={inference.searchKey}
        placeholder={directSearch ? t('Uses your DeepSeek API key') : t('Optional DeepSeek API key')}
        onChange={e => onChange({ ...settings, inference: { ...inference, searchKey: e.target.value } })} />
    </div>
    <p>{t(SERVICE_DISCLOSURE)}</p>
  </div>;
}
