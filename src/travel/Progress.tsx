import { t } from '../../packages/tabitomo-core/src/i18n';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Crosshair, LocateFixed, Navigation, Plus } from 'lucide-react';
import {
  type Place, type Transport, canAdd, currentDay, currentTrip, ideaLabel, navigationURL, nearbyEditor, PlanMonitor,
} from '../../packages/tabitomo-core/src/travel';
import { useTravel } from './context';
import { webTravel as travel } from './platform';
import { MapCredit } from './shared';

function Navigate({ place, mode, quiet }: { place: Place; mode: Transport; quiet?: boolean }) {
  const { state } = useTravel();
  const url = navigationURL(place, currentTrip(state.journal)!.destination, mode);
  return <a className={quiet ? 'tt-link' : 'tt-btn tt-primary'} aria-label={t('Navigate to {place}', { place: place.name })}
    href={url} target="_blank" rel="noreferrer"><Navigation size={16} />{t('Navigate')}</a>;
}

export function Progress({ date, covered }: { date: string; covered: boolean }) {
  const { state, edit } = useTravel();
  const [monitor] = useState(() => PlanMonitor.forDay(travel, date));
  useSyncExternalStore(monitor.subscribe, monitor.snapshot);
  const day = currentDay(state.journal)!;
  const view = monitor.view(day, date, state.legs);
  const { next, nearby, idea, match, adjust } = view;
  useEffect(() => {
    const show = () => monitor.setVisible(!covered && !document.hidden);
    const hide = () => monitor.setVisible(false);
    show();
    document.addEventListener('visibilitychange', show);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      hide();
      document.removeEventListener('visibilitychange', show);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [monitor, covered]);
  useEffect(() => { if (!view.canLocate) monitor.setTracking(false); }, [monitor, view.canLocate]);

  return <section className="tt-progress" aria-label={t('Day progress')}>
    <div className="tt-between tt-count">
      <span className="tt-small" aria-live="polite">{view.label}</span>
      {adjust && !next && <button type="button" className="tt-link" onClick={() => edit(adjust)}>{t('Adjust times')}</button>}
      {view.canLocate && <button type="button" className="tt-link" aria-pressed={view.tracking}
        onClick={() => monitor.setTracking(!view.tracking)}>
        {view.tracking ? <LocateFixed size={16} /> : <Crosshair size={16} />}
        {view.tracking ? t('Stop using location') : t('Use location')}
      </button>}
    </div>
    {next && <>
      <div className="tt-between tt-next">
        <div aria-live="polite" aria-atomic="true">
          <span className="tt-small">{view.title} · {next.route}</span>
          <h3 dir="auto">{next.stop.name}</h3>
          <span className="tt-small">{next.timing}</span>
        </div>
        <Navigate place={next.stop} mode={next.mode} />
      </div>
      {view.locating && <p className="tt-small" role="status">{t('Finding your location…')}</p>}
      {view.issue && <p className="tt-small" role="status">{view.issue}</p>}
      {view.etaLabel && <p className="tt-small" role="status">{view.etaLabel}</p>}
      {(adjust || view.canCheck || idea) && <div className="tt-row tt-live-tools">
        {adjust && <button type="button" className="tt-link" onClick={() => edit(adjust)}>{t('Adjust times')}</button>}
        {view.canCheck && <button type="button" className="tt-link" disabled={view.checking}
          onClick={() => void monitor.checkEta(next)}>{view.etaLabel && !view.checking ? t('Refresh ETA') : t('Check ETA')}</button>}
        {idea && <button type="button" className="tt-link" disabled={view.searching}
          onClick={() => void monitor.findNearby(idea.category)}>{ideaLabel(idea.category)}</button>}
      </div>}
      {view.searchLabel && <p role="status" className="tt-small">{view.searchLabel}</p>}
      {nearby && <div className="tt-detour">
        <div aria-live="polite"><small>{t('Also nearby')} · {nearby.location!.distance}</small>
          <strong dir="auto">{nearby.stop.name}</strong></div>
        <div className="tt-row">
          <Navigate place={nearby.stop} mode={nearby.mode} quiet />
          <button className="tt-link" onClick={() => travel.makeNext(nearby.stop.id)}>{t('Make next stop')}</button>
        </div>
      </div>}
      {match && idea && <div className="tt-detour">
        <div aria-live="polite"><small>{t('Nearby')} · {match.distance}</small>
          <strong dir="auto">{match.place.name}</strong>
          {match.place.address && <small dir="auto">{match.place.address}</small>}</div>
        <div className="tt-row">
          <Navigate place={match.place} mode="walking" quiet />
          {canAdd(state) && <button className="tt-link" onClick={() => edit(nearbyEditor(day, match.place, idea))}>
            <Plus size={16} />{t('Add to day')}
          </button>}
        </div>
      </div>}
      {view.credited && <MapCredit />}
    </>}
  </section>;
}
