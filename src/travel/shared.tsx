import { t } from '../../packages/tabitomo-core/src/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUpRight, Check, ChevronDown, Copy, LoaderCircle, MapPin, Navigation,
  Square, Trash2, Volume2, X,
} from 'lucide-react';
import {
  focusLabel, hasFocusArea, JOB_LABELS, mapsURL, modelLabel, MODEL_MODES, MODES,
  type GuideResult, type Place, type Transport,
} from '../../packages/tabitomo-core/src/travel';
import { languageOptions, type LanguageCode } from '../../packages/tabitomo-core/src/languages';
import { hasGeneralAISettings, searchCredential } from '../utils/config/settings';
import { speakText, stopSpeaking } from '../utils/audio/speech';
import { webTravel as travel } from './platform';
import { useTravel } from './context';

export function Feedback() {
  const { state: { job, storageError, error, notice } } = useTravel();
  return <>
    {storageError && <div role="alert" className="tt-status tt-alert">{t(storageError)}</div>}
    {(job || error || notice) && <div className={'tt-status' + (error ? ' tt-alert' : '')} role={error ? 'alert' : 'status'}>
      {job && <LoaderCircle size={18} className="animate-spin" />}
      <span>{job ? t(JOB_LABELS[job]) : error || notice}</span>
      {job ? <button className="tt-link" onClick={travel.cancel}>{t('Cancel')}</button>
        : <button aria-label={t('Dismiss')} className="tt-icon" type="button" onClick={travel.clearFeedback}><X size={16} /></button>}
    </div>}
  </>;
}

export function LangField({ title, value, onChange }: {
  title: string; value: LanguageCode; onChange(value: LanguageCode): void;
}) {
  return <label className="tt-field">{title}<select value={value} onChange={e => onChange(e.target.value as LanguageCode)}>
    {languageOptions().map(l => <option value={l.code} key={l.code}>{l.name}</option>)}
  </select></label>;
}
export function ModeField({ title, value, onChange, optional }: {
  title: string; value: Transport | ''; onChange(value: Transport | ''): void; optional?: boolean;
}) {
  return <label className="tt-field">{title}<select value={value} onChange={e => onChange(e.target.value as Transport | '')}>
    {optional && <option value="">{t('Day default')}</option>}
    {Object.entries(MODES).map(([mode, label]) => <option value={mode} key={mode}>{t(label)}</option>)}
  </select></label>;
}
export function MapsLink({ places, destination, mode, fromHere, children, className = 'tt-link' }: {
  places: Place[]; destination: string; mode?: Transport; fromHere?: boolean; children?: ReactNode; className?: string;
}) {
  return <a className={className} href={mapsURL(places, destination, mode, fromHere)} target="_blank" rel="noreferrer">
    {children ?? <><Navigation size={16} />{t('Apple Maps')}</>}<ArrowUpRight size={14} />
  </a>;
}
export function MapCredit({ saved = false }: { saved?: boolean }) {
  if (!saved && travel.maps.provider !== 'Geoapify') return null;
  return <small className="tt-geo-credit">{t('Powered by')} <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a>
    {' · '}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
  </small>;
}

export function AreaButton() {
  const { state, edit } = useTravel();
  return <button className="tt-link tt-area" onClick={() => edit({ kind: 'context' })} aria-label={t('Choose area: {area}', { area: focusLabel(state) })}>
    <MapPin size={17} /><span>{hasFocusArea(state) ? focusLabel(state) : t('Choose an area')}</span><ChevronDown size={14} />
  </button>;
}

export function Sources({ result }: { result: GuideResult }) {
  if (!result.searched) return null;
  return result.sources.length ? <div className="tt-sources">
    <strong>{t('DeepSeek Web Search')}</strong>
    {result.sources.map((s, i) => <a target="_blank" rel="noreferrer" key={s.url} href={s.url}>
      [{i + 1}] {s.title} <ArrowUpRight size={13} />
    </a>)}
  </div> : <p className="tt-small">{t('Web Search found no usable sources. Check details before you go.')}</p>;
}

export function AiOptions({ reply = true }: { reply?: boolean }) {
  const { settings, state, configure } = useTravel();
  return <div className="tt-options">
    {hasGeneralAISettings(settings) && <button type="button" className="tt-service tt-between" onClick={configure} aria-label={t('Model settings')}>
      <span>{t(MODEL_MODES[settings.inference.mode])}</span><span>{modelLabel(settings)}</span>
    </button>}
    {reply && <LangField title={t('Reply in')} value={state.reply} onChange={lang => travel.setReply(lang)} />}
    {searchCredential(settings) ?
      <label className="tt-check"><input type="checkbox" checked={state.search} onChange={e => travel.setSearch(e.target.checked)} />{t('Web Search')}</label> :
      hasGeneralAISettings(settings) && <button className="tt-link" type="button" onClick={configure}>{t('Set up Web Search')}</button>}
  </div>;
}
export function AiAction({ children, onClick, disabled }: { children: ReactNode; onClick(): void; disabled?: boolean }) {
  const { settings, state, connect } = useTravel();
  return hasGeneralAISettings(settings) ?
    <button className="tt-btn tt-primary" disabled={disabled || !!state.job} type="button" onClick={onClick}>{children}</button> :
    <button className="tt-btn tt-primary" type="button" onClick={connect}>{t('Choose a model')}</button>;
}

// Stale completion callbacks from a previous line must not stop the next one.
let playback: (() => void) | undefined;
export function TextActions({ text, language }: { text: string; language: LanguageCode }) {
  const [copied, setCopied] = useState(false);
  const [playing, setPlaying] = useState(false);
  const active = useRef<() => void>(undefined);
  useEffect(() => () => { active.current?.(); }, [text, language]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); }
    catch { travel.report(new Error(t('Clipboard unavailable. Select the text to copy it.'))); }
  };
  const play = () => {
    const stopping = !!active.current;
    playback?.();
    if (stopping) return;
    const finish = () => {
      if (active.current !== cancel) return;
      active.current = playback = undefined;
      setPlaying(false);
    };
    const cancel = () => { finish(); stopSpeaking(); };
    active.current = playback = cancel;
    setPlaying(true);
    try { if (speakText(text, language, finish)) return; } catch { /* unavailable */ }
    finish();
    travel.report(new Error(t('Audio unavailable on this device.')));
  };
  return <div className="tt-tools">
    <button className="tt-icon" type="button" aria-label={playing ? t('Stop audio') : t('Play audio')} onClick={play}>
      {playing ? <Square size={15} /> : <Volume2 size={17} />}
    </button>
    <button className="tt-icon" type="button" aria-label={copied ? t('Copied') : t('Copy text')} onClick={copy}>
      {copied ? <Check size={17} /> : <Copy size={16} />}
    </button>
  </div>;
}

export function ConfirmRemove({ title, description, action }: { title: string; description: string; action(): void }) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <button type="button" className="tt-link tt-danger" onClick={() => setConfirm(true)}>
    <Trash2 size={15} />{title}
  </button>;
  return <div className="tt-confirm">
    <p>{description}</p>
    <div className="tt-row">
      <button type="button" className="tt-btn tt-danger" onClick={action}>{t('Yes, delete')}</button>
      <button type="button" className="tt-btn" onClick={() => setConfirm(false)}>{t('Keep')}</button>
    </div>
  </div>;
}
