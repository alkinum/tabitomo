import { t } from '../../packages/tabitomo-core/src/i18n';
import { useId, useState } from 'react';
import { getOCRMode, selectOCRMode, OCR_MODE_OPTIONS, VISION_SOURCES, VISION_LABELS, visionSource, selectVisionSource } from '../../packages/tabitomo-core/src/inputOptions';
import { DASHSCOPE_OCR_ENDPOINT, DASHSCOPE_OCR_INTL_ENDPOINT, type AISettings } from '../utils/config/settings';

export function VisionSource({ settings, onChange }: { settings: AISettings; onChange: (settings: AISettings) => void }) {
  const source = visionSource(settings.vlm);
  return <div className="settings-choice-grid settings-three" role="group" aria-label={t('Image translation source')}>
    {VISION_SOURCES.map(mode => <button type="button" key={mode} aria-pressed={source === mode}
      onClick={() => onChange({ ...settings, vlm: { ...settings.vlm, ...selectVisionSource(mode) } })}>
      {t(VISION_LABELS[mode])}
    </button>)}
  </div>;
}

export function OCRSettings({ settings, onChange }: { settings: AISettings; onChange: (settings: AISettings) => void }) {
  const id = useId();
  const ocr = settings.imageOCR;
  const mode = getOCRMode(ocr);
  const [advanced, setAdvanced] = useState(false);
  const update = (patch: Partial<AISettings['imageOCR']>) => onChange({ ...settings, imageOCR: { ...ocr, ...patch } });
  return <div className="ocr-settings">
    <div className="settings-choice-grid">{OCR_MODE_OPTIONS.map(({ value, label }) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => { setAdvanced(false); onChange({ ...settings, imageOCR: selectOCRMode(settings, value) }); }}>{t(label)}</button>)}</div>
    {mode === 'jina' && <>
      <label htmlFor={`${id}-jina-key`}>{t('Jina API key')}</label>
      <input id={`${id}-jina-key`} type="password" autoComplete="off" value={ocr.apiKey} onChange={(e) => update({ apiKey: e.target.value })} placeholder="jina_…" />
      <a className="ocr-settings-link" href="https://jina.ai/" target="_blank" rel="noreferrer">{t('Get API key')}</a>
    </>}
    {(mode === 'qwen' || mode === 'custom') && <>
      {mode === 'qwen' && <div className="settings-choice-grid"><button type="button" aria-pressed={ocr.endpoint === DASHSCOPE_OCR_ENDPOINT} onClick={() => update({ endpoint: DASHSCOPE_OCR_ENDPOINT, apiKey: '' })}>{t('Beijing')}</button><button type="button" aria-pressed={ocr.endpoint === DASHSCOPE_OCR_INTL_ENDPOINT} onClick={() => update({ endpoint: DASHSCOPE_OCR_INTL_ENDPOINT, apiKey: '' })}>{t('Singapore')}</button></div>}
      <label htmlFor={`${id}-key`}>{mode === 'qwen' ? t('Alibaba Model Studio API key') : t('OCR API key')}</label><input id={`${id}-key`} type="password" autoComplete="off" value={ocr.apiKey} onChange={(e) => update({ apiKey: e.target.value })} placeholder={mode === 'qwen' ? t('DashScope API key') : t('Optional for local servers')} />
      {mode === 'qwen' && <button type="button" className="ocr-settings-link" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>{advanced ? t('Fewer options') : t('More options')}</button>}
      {(mode === 'custom' || advanced) && <>
      <label htmlFor={`${id}-endpoint`}>{mode === 'qwen' ? t('Alibaba OCR endpoint') : t('Custom OCR endpoint')}</label><input id={`${id}-endpoint`} value={ocr.endpoint} onChange={(e) => update({ endpoint: e.target.value, apiKey: '' })} placeholder={mode === 'qwen' ? DASHSCOPE_OCR_INTL_ENDPOINT : 'https://api.example.com/v1'} />
      <label htmlFor={`${id}-model`}>{t('OCR model')}</label><input id={`${id}-model`} value={ocr.modelName || ''} onChange={(e) => update({ modelName: e.target.value })} placeholder={mode === 'qwen' ? 'qwen3.5-ocr' : t('Vision model ID')} />
      </>}
    </>}
  </div>;
}
