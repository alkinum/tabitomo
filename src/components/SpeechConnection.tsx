import { t } from '../../packages/tabitomo-core/src/i18n';
import { ASR_SERVER_MODELS } from '../../packages/tabitomo-core/src/providerPresets';
import type { AISettings } from '../utils/config/settings';

export function SpeechConnection({ settings, onChange, setup }: {
  settings: AISettings; onChange(settings: AISettings): void; setup?: boolean;
}) {
  const speech = settings.speechRecognition;
  const patch = (change: Partial<typeof speech>) => onChange({ ...settings, speechRecognition: { ...speech, ...change } });
  const key = setup ? 'setup-speech-key' : 'speechApiKey';
  const model = setup ? 'setup-speech-model' : 'speechModelName';
  return <div className="tt-ai">
    <div className="translation-connection-field">
      <label htmlFor="speechEndpoint">{t('Speech endpoint')}</label>
      <input id="speechEndpoint" value={speech.endpoint || ''} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        onChange={e => patch({ endpoint: e.target.value, apiKey: '' })} placeholder="https://api.example.com/v1" />
    </div>
    <div className="translation-connection-field">
      <label htmlFor={model}>{t('Model')}</label>
      <input id={model} value={speech.modelName || ''} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        onChange={e => patch({ modelName: e.target.value })} placeholder={t('Transcription model ID')} />
    </div>
    <div className="settings-choice-grid">
      {ASR_SERVER_MODELS.map(({ id, label }) => <button key={id} type="button" aria-pressed={speech.modelName === id}
        onClick={() => patch({ modelName: id })}>{label}</button>)}
    </div>
    <div className="translation-connection-field">
      <label htmlFor={key}>{t('API key')}</label>
      <input id={key} type="password" autoComplete="off" value={speech.apiKey || ''}
        onChange={e => patch({ apiKey: e.target.value })} placeholder={t('Optional for local servers')} />
    </div>
  </div>;
}
