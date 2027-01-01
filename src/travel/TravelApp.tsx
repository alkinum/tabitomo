import { t } from '../../packages/tabitomo-core/src/i18n';
import { Activity, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { watchTrips } from './browserJournal';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronDown, Compass, Languages, MessagesSquare, Settings } from 'lucide-react';
import { useKeyboardViewport } from '../hooks/useKeyboardViewport';
import { type AISettings } from '../utils/config/settings';
import {
  translationControl, TRAVEL_PAGES, type TranslationService, type TravelEditor, type TravelPage,
} from '../../packages/tabitomo-core/src/travel';
import { discoverMaps, webTravel as travel } from './platform';
import { TravelContext } from './context';
import { Feedback } from './shared';
import { Plan } from './Plan';
import { Guide, Phrases } from './Companion';
import { Editors } from './Editors';
import './travel.css';

const icons = { plan: CalendarDays, guide: Compass, phrases: MessagesSquare, translate: Languages };
const paths = { plan: '/app', guide: '/app/guide', phrases: '/app/phrases', translate: '/app/translate' };
const pages = Object.keys(paths) as TravelPage[];
export function TravelApp({ covered, settings, task, onConnect, onSettings, children }: {
  covered: boolean; settings: AISettings; task: TranslationService; onConnect(): void; onSettings(target?: TranslationService): void; children: ReactNode;
}) {
  useKeyboardViewport();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const page = pages.find(key => paths[key] === pathname.replace(/\/$/, '')) ?? 'plan';
  const state = useSyncExternalStore(travel.subscribe, travel.snapshot);
  const [usedTranslator, rememberTranslator] = useState(page === 'translate');
  const [editor, setEditor] = useState<TravelEditor>();
  const [stale, setStale] = useState(false);
  const editing = !!editor;
  useEffect(() => watchTrips(travel, editing, () => flushSync(() => setEditor(undefined)), setStale), [editing]);
  const offsets = useRef<Partial<Record<TravelPage, number>>>({});
  // Tab switches return to the same part of a trip. Opening a specific stop
  // or changing days should show the new destination from the top.
  useLayoutEffect(() => {
    offsets.current = {};
  }, [state.journal.selected, state.journal.day]);
  useLayoutEffect(() => {
    const save = () => { offsets.current[page] = Math.max(0, window.scrollY); };
    window.scrollTo({ top: offsets.current[page] ?? 0, behavior: 'instant' });
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, [page, state.journal.selected, state.journal.day]);
  const close = () => {
    travel.cancel(); travel.clearPlaces(); setEditor(undefined);
  };
  const edit = (next: TravelEditor) => {
    travel.clearFeedback(); travel.clearPlaces(); setEditor(next);
  };
  useEffect(() => {
    const controller = new AbortController();
    const discover = () => { void discoverMaps(controller.signal); };
    discover();
    window.addEventListener('online', discover);
    return () => {
      controller.abort();
      window.removeEventListener('online', discover);
      travel.cancel();
    };
  }, []);
  useEffect(() => {
    if (page === 'translate') rememberTranslator(true);
    setEditor(undefined); travel.clearPlaces(); travel.clearFeedback();
  }, [page]);
  const pageTitle = t(TRAVEL_PAGES[page]);
  useEffect(() => { document.title = pageTitle + ' · tabitomo'; }, [pageTitle]);
  const lastSettings = useRef<AISettings | undefined>(undefined);
  useEffect(() => {
    travel.resetModel(lastSettings.current, settings);
    lastSettings.current = settings;
  }, [settings]);
  const control = translationControl(settings, task);
  const go = (key: TravelPage) => {
    offsets.current[key] = 0;
    navigate(paths[key]);
  };
  const configure = () => { close(); onSettings(); };
  const connect = () => { close(); onConnect(); };
  return <TravelContext.Provider value={{ state, settings, close, edit, configure, connect, go }}>
    <div className="tt-ui tt-app">
      <header className="tt-bar">
        <div className="tt-inner">
          <Link to="/app" className="tt-brand"><img alt="" src="/icons/buddy.png" />tabitomo</Link>
          <nav className="tt-tabs" aria-label={t('Travel tools')}>
            {pages.map(key => {
              const Icon = icons[key];
              return <Link to={paths[key]} key={key} aria-current={page === key ? 'page' : undefined}
                onClick={event => {
                  if (page === key && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                    event.preventDefault();
                    window.scrollTo(0, 0);
                  }
                }}>
                <Icon size={19} />{t(TRAVEL_PAGES[key])}
              </Link>;
            })}
          </nav>
          <div className="tt-account">
            {page === 'translate' && <button className="tt-model" type="button" onClick={() => control.target === 'setup' ? connect() : onSettings(control.target)}
              title={control.title}>
              <span>{control.title}</span>{control.target !== 'setup' && <ChevronDown size={15} />}
            </button>}
            <button className="tt-icon" type="button" aria-label={t('Settings')} onClick={configure}><Settings size={20} /></button>
          </div>
        </div>
      </header>
      {(usedTranslator || page === 'translate') &&
        <Activity mode={page === 'translate' ? 'visible' : 'hidden'}>
          <div className="tt-inner tt-translate">{children}</div>
        </Activity>}
      {page !== 'translate' && <main className="tt-inner tt-body">
          {!editor && <Feedback />}
          {!state.ready ? <p role="status">{t('Opening your trips…')}</p> :
            page === 'plan' ? <Plan covered={covered || editing} /> : page === 'guide' ? <Guide /> : <Phrases />}
        </main>}
      {editor && <Editors key={editor.kind} editor={editor} stale={stale} />}
    </div>
  </TravelContext.Provider>;
}
