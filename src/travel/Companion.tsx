import { plural, t } from '../../packages/tabitomo-core/src/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, ChevronRight, Compass, MapPin, MessagesSquare, Plus, Search, Trash2 } from 'lucide-react';
import { languageInText, languageName } from '../../packages/tabitomo-core/src/languages';
import {
  canAdd, currentTrip, localLanguage, placeDraft, suggestedPosition, sameDialogue, SCENES, starterDialogues,
  STARTERS, tripContext, answerPlaces, guideLookupLabel, walkLabel, type Dialogue, type GuidePlace, type GuideResult, type SavedDialogue, type Scene,
} from '../../packages/tabitomo-core/src/travel';
import { hasGeneralAISettings } from '../utils/config/settings';
import { webTravel as travel } from './platform';
import { useTravel } from './context';
import { TripMap } from './TripMap';
import { AiAction, AiOptions, AreaButton, LangField, MapCredit, MapsLink, Sources, TextActions } from './shared';

function PlaceRow({ place, onward, index }: { place: GuidePlace; onward?: string; index?: number }) {
  const { state, edit } = useTravel();
  const trip = currentTrip(state.journal);
  return <div className="tt-place-row">
    <span><strong>{index !== undefined && (index + 1) + '. '}{place.name}</strong>{place.address && <small>{place.address}</small>}
      {place.walkMinutes !== undefined && <small>{walkLabel(place, onward)}</small>}</span>
    <div className="tt-row">
      <MapsLink places={[place]} destination={tripContext(state).area}>{t('Maps')}</MapsLink>
      {!!travel.maps.search && !place.coordinate && <button className="tt-link" onClick={() => void travel.findPlaces(place.name)}>{t('Find pin')}</button>}
      {trip ? <button className="tt-link" disabled={!canAdd(state)} onClick={() => edit({ kind: 'stop', stop: placeDraft(place), afterId: suggestedPosition(state, place.extraWalkMinutes !== undefined ? onward : undefined) })}>
        <Plus size={15} />{t('Day {n}', { n: state.journal.day + 1 })}
      </button> : <button className="tt-link" onClick={() => edit({ kind: 'trip', editing: false, first: place, area: tripContext(state).area })}>{t('New trip')}</button>}
    </div>
  </div>;
}
function Places({ results, answer }: { results?: GuidePlace[]; answer?: GuideResult }) {
  const places = useMemo(() => answer ? answerPlaces(answer) : results || [], [answer, results]);
  const [selected, select] = useState<number>();
  if (!places.length) return null;
  const mapped = !!travel.maps.renderer && places.every(p => p.coordinate);
  const active = mapped && selected !== undefined ? places[selected] : undefined;
  return <div className="tt-places">
    {mapped && <button className="tt-link" aria-expanded={!!active}
      onClick={() => select(active ? undefined : 0)}>
      <MapPin size={16} />{active ? t('Show list') : t('Show on map')}
    </button>}
    {active ? <>
      <TripMap label={t('Nearby places')} places={places} onStop={select} />
      <div aria-live="polite"><PlaceRow place={active} onward={answer?.onward} index={selected} /></div>
    </> : places.map((place, i) => <PlaceRow key={i} place={place} onward={answer?.onward} />)}
  </div>;
}

function FindNearby() {
  const setTerm = (place: string) => travel.editDraft({ place });
  const { state } = useTravel();
  const term = state.drafts.place;
  const available = !!travel.maps.search;
  const area = tripContext(state).area;
  return <div className="tt-find">
    <h3><MapPin size={17} />{t('Find nearby')}</h3>
    <form className="tt-inline" onSubmit={e => {
      e.preventDefault(); if (available && term.trim()) void travel.findPlaces(term);
    }}>
      <label className="tt-field"><input autoCorrect="off" spellCheck={false} aria-label={t('Search for places')} maxLength={160} value={term}
        onChange={e => setTerm(e.target.value)} placeholder={t('Cafés, parks, stations…')} /></label>
      {available ? <button className="tt-btn" aria-label={t('Find places')} disabled={!term.trim() || !!state.job}><Search size={18} /></button>
        : <MapsLink className="tt-btn" places={term.trim() ? [{ name: term.trim() }] : []} destination={area}>{t('Maps')}</MapsLink>}
    </form>
    {!!state.results.length && <MapCredit />}
    <Places results={state.results} />
  </div>;
}

export function Guide() {
  const { state, settings, connect } = useTravel();
  const prompt = state.drafts.question;
  const setPrompt = (question: string) => travel.editDraft({ question });
  const { answers } = state;
  const latest = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const lastMessage = answers[answers.length - 1];
  const seen = useRef(lastMessage);
  useEffect(() => {
    if (lastMessage && lastMessage !== seen.current) latest.current?.scrollIntoView({ block: 'nearest' });
    seen.current = lastMessage;
  }, [lastMessage]);
  const send = async () => {
    if (!prompt.trim() || state.job) return;
    if (!hasGeneralAISettings(settings)) return connect();
    await travel.generate('ask', prompt, settings);
  };
  return <section className="tt-companion">
    <div className="tt-between tt-pagehead"><h1>{t('Guide')}</h1><AreaButton /></div>
    <div className="tt-columns">
      <div className="tt-card tt-pad tt-assist-side">
        <div className="tt-stack">
          <h2>{t('Ask a question')}</h2>
          <textarea className="tt-prompt" aria-label={t('Ask your guide')} rows={4} maxLength={1200}
            value={prompt} ref={input} onChange={e => setPrompt(e.target.value)}
            placeholder={t('Ask about places, food or getting around…')}
            onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void send(); } }} />
          {!!state.results.length && <div className="tt-between"><small>{plural(state.results.length, 'Includes {n} place from {source}', 'Includes {n} places from {source}', { source: travel.maps.provider || t('Maps') })}</small>
            <button className="tt-link" onClick={() => travel.clearPlaces()}>{t('Clear places')}</button></div>}
          <AiOptions />
          <AiAction disabled={!prompt.trim()} onClick={() => void send()}>{t('Ask guide')}</AiAction>
        </div>
        <FindNearby />
      </div>
      <div className="tt-stack">
        {!answers.length ? <article className="tt-card tt-guide-start">
          <h2>{t('Suggestions')}</h2>
          <div className="tt-stack">{STARTERS.map(question => <button key={question} className="tt-listitem" onClick={() => {
            setPrompt(t(question)); input.current?.focus();
          }}>{t(question)}<ChevronRight size={18} /></button>)}</div>
        </article> : <>
          <div className="tt-between"><h2>{t('Conversation')}</h2>
            <button className="tt-link" onClick={() => travel.clearChat()}><Trash2 size={14} />{t('Clear')}</button>
          </div>
          {answers.map((answer, i) => <article key={i} ref={i === answers.length - 1 ? latest : undefined}
            className="tt-card tt-pad tt-reply" aria-live="polite">
            <h3>{answer.question}</h3>
            <div className="tt-between">
              <span className="tt-answer-title"><Compass size={16} />{answer.title || t('Guide')}</span>
              <TextActions text={answer.answer} language={state.reply} />
            </div>
            <p dir="auto">{answer.answer}</p>
            <Places answer={answer} />
            {answer.lookup && <div>
              {(answer.lookup !== 'places' || travel.maps.provider !== 'Geoapify') &&
                <small>{guideLookupLabel(answer.lookup, travel.maps.provider)}</small>}
              <MapCredit />
            </div>}
            <p className="tt-small">{t('AI suggestion · Verify places and hours before you go.')}</p>
            <Sources result={answer} />
          </article>)}
        </>}
      </div>
    </div>
  </section>;
}

function Conversation({ dialogue, saved }: { dialogue: Dialogue; saved?: SavedDialogue }) {
  const { state } = useTravel();
  const language = saved?.language ?? state.spoken;
  const stored = saved || state.journal.saved.find(item => item.language === language && sameDialogue(item, dialogue));
  return <article className="tt-card tt-conversation">
    <header className="tt-between">
      <div>{saved && <small>{saved.place} · {languageName(language)}</small>}<h3>{dialogue.title}</h3></div>
      <button type="button" className="tt-icon" aria-pressed={!!stored}
        aria-label={t(stored ? 'Remove saved {title}' : 'Save {title}', { title: dialogue.title })} onClick={() => {
          if (stored) travel.removeDialogue(stored.id); else travel.saveDialogue(dialogue);
        }}><Bookmark size={19} fill={stored ? 'currentColor' : 'none'} /></button>
    </header>
    {dialogue.lines.map((line, i) => <div className={'tt-line tt-' + line.speaker} key={i}>
      <div>
        <span className="tt-speaker">{line.speaker === 'you' ? t('You') : t('Local speaker')}</span>
        <strong lang={language} dir="auto">{line.text}</strong>
        {line.reading && line.reading !== line.text && <em>{line.reading}</em>}
        {line.meaning !== line.text && <p dir="auto">{line.meaning}</p>}
      </div>
      <TextActions text={line.text} language={language} />
    </div>)}
  </article>;
}

export function Phrases() {
  const { state } = useTravel();
  const saved = state.drafts.saved;
  const showSaved = (saved: boolean) => travel.editDraft({ saved });
  return <section className="tt-companion">
    <div className="tt-between tt-pagehead">
      <h1>{saved ? t('Saved') : t('Phrases')}</h1>
      <button className="tt-link" aria-pressed={saved} onClick={() => showSaved(!saved)}>
        {saved ? <><MessagesSquare size={16} />{t('Practice')}</> : <><Bookmark size={16} />{t('Saved ({n})', { n: state.journal.saved.length })}</>}
      </button>
    </div>
    {saved ? state.journal.saved.length ?
      <div className="tt-library">{state.journal.saved.map(item => <Conversation key={item.id} dialogue={item} saved={item} />)}</div> :
      <div className="tt-blank"><Bookmark size={34} /><h2>{t('No saved conversations')}</h2>
        <p>{t('Use the bookmark on a conversation to keep it here offline.')}</p>
        <button className="tt-btn" onClick={() => showSaved(false)}>{t('Browse conversations')}</button></div> :
      <Practice />}
  </section>;
}

function Practice() {
  const { state, settings } = useTravel();
  const prompt = state.drafts.situation;
  const setPrompt = (situation: string) => travel.editDraft({ situation });
  const trip = currentTrip(state.journal);
  const dialogues = state.phrases?.dialogues || starterDialogues(state.scene, state.spoken, state.reply);
  const local = localLanguage(trip);
  const custom = state.drafts.customizing;
  const setCustom = (customizing: boolean) => travel.editDraft({ customizing });
  return <div className="tt-columns">
    <div className="tt-card tt-pad tt-stack tt-assist-side">
      <AreaButton />
      <div className="tt-preferences">
        <label className="tt-field">{t('Scene')}<select value={state.scene} onChange={e => travel.setScene(e.target.value as Scene)}>
          {(Object.keys(SCENES) as Scene[]).map(scene => <option key={scene} value={scene}>{t(SCENES[scene])}</option>)}
        </select></label>
        <LangField title={t('Say in')} value={state.spoken} onChange={lang => travel.setSpoken(lang)} />
        <LangField title={t('Meaning')} value={state.reply} onChange={lang => travel.setReply(lang)} />
      </div>
      <div className="tt-between tt-custom">
      {local !== 'en' && <button className="tt-link" onClick={() => travel.setSpoken(state.spoken === local ? 'en' : local)}>
        {t('Practice in {language}', { language: languageInText(state.spoken === local ? 'en' : local) })}
      </button>}
        <button className="tt-link" aria-expanded={custom} onClick={() => setCustom(!custom)}>{t('Customize')}</button>
      </div>
      <div className="tt-stack tt-customize" data-open={custom}>
      <label className="tt-field">{t('Your situation')}<textarea rows={2} value={prompt} maxLength={1200} onChange={e => setPrompt(e.target.value)}
        placeholder={t('I’d like to ask about a window seat…')} /></label>
      <AiOptions reply={false} />
      <AiAction onClick={() => void travel.generate('phrases', prompt, settings)}>
        {t('Generate conversations')}
      </AiAction>
      </div>
    </div>
    <div className="tt-stack">
      <div className="tt-between">
        <h2>{t('Conversations')}</h2>
        <span className="tt-small">{state.phrases ? t('AI examples') : t('Offline')}</span>
      </div>
      {state.phrases && <Sources result={state.phrases} />}
      {!dialogues.length && <p className="tt-card tt-pad">{t('Generate examples for this language or choose English, Japanese, French or Chinese for offline practice.')}</p>}
      {dialogues.map((dialogue, i) => <Conversation key={dialogue.title + i} dialogue={dialogue} />)}
    </div>
  </div>;
}
