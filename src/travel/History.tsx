import { plural, t } from '../../packages/tabitomo-core/src/i18n';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronRight, Crosshair, Map as MapIcon, MapPin, Plus } from 'lucide-react';
import {
  coordinateLabel, findStop, footprintDraft, footprintEditor, footprintFields, historyList,
  historyMonths, historyView, monthKeys, today, tripDates, visitFields, watchLocalDay,
  type HistoryEditor, type HistoryView, type VisitRecord,
} from '../../packages/tabitomo-core/src/travel';
import { useLocale } from '../locale';
import { useTravel } from './context';
import { webTravel as travel } from './platform';
import { ConfirmRemove, MapCredit } from './shared';
import { PinPicker, TripMap } from './TripMap';

export function History({ initial }: { initial?: HistoryView }) {
  const { state, edit, close } = useTravel();
  const [view, set] = useState(() => initial ?? historyView());
  const current = useSyncExternalStore(watchLocalDay, today);
  const locale = useLocale();
  const { groups, count, limit, more, empty, isTrips, action, pins, years, filtered } =
    useMemo(() => ({ locale, ...historyList(state.journal, view, travel.maps.renderer, current) }), [state.journal, view, current, locale]);
  const months = historyMonths();
  const patch = (change: Partial<HistoryView>) => set({ ...view, limit: undefined, ...change });
  const open = (record?: VisitRecord) => edit(footprintEditor(view, record));
  return <div className="tt-stack tt-history">
    <div className="tt-history-tabs" role="group" aria-label={t('Show history')}>
      <button type="button" aria-pressed={isTrips} onClick={() => patch({ tab: 'trips' })}>{t('Trips')}</button>
      <button type="button" aria-pressed={!isTrips} onClick={() => patch({ tab: 'footprints' })}>{t('Footprints')}</button>
    </div>
    {(years.length > 0 || filtered) && <>
      <label className="tt-field"><span className="sr-only">{t('Search history')}</span>
        <input type="search" value={view.query} maxLength={120} placeholder={isTrips ? t('Search trips and places') : t('Search places and notes')}
          onChange={e => patch({ query: e.target.value })} /></label>
      <div className="tt-pair">
        <label className="tt-field">{t('Year')}<select value={view.year} onChange={e => patch({ year: e.target.value })}>
          <option value="">{t('All years')}</option>{years.map(y => <option key={y}>{y}</option>)}
        </select></label>
        <label className="tt-field">{t('Month')}<select value={view.month} onChange={e => patch({ month: e.target.value })}>
          <option value="">{t('All months')}</option>{monthKeys.map(m => <option key={m} value={m}>{months[m]}</option>)}
        </select></label>
      </div>
    </>}
    <div className="tt-between tt-history-actions">
      <span aria-live="polite" className="tt-small">{count}</span>
      <div className="tt-row">
        {filtered && <button className="tt-link" onClick={() => set(historyView(view.tab))}>{t('Reset')}</button>}
        <button className="tt-link" onClick={() => isTrips ? edit({ kind: 'trip', editing: false, from: view }) : open()}>
          <Plus size={16} />{action}</button>
      </div>
    </div>
    {!!pins.length && <div className="tt-history-map">
      <button className="tt-btn" aria-expanded={view.map} onClick={() => set({ ...view, map: !view.map })}>
        <MapIcon size={17} />{view.map ? t('Hide map') : t('Show map')} · {plural(pins.length, '{n} pin', '{n} pins')}
      </button>
      {view.map && <TripMap label={t('Footprint map')} places={pins} onStop={index => open(pins[index])} />}
    </div>}
    {!groups.length && <div className="tt-blank"><p>{empty}</p></div>}
    {groups.map(group => <section key={group.title}>
      <h3>{group.title}</h3>
      {group.items.map(row => <button type="button" className="tt-listitem" key={row.id} onClick={() => {
        if (row.record) open(row.record);
        else if (row.tripId) { travel.selectTrip(row.tripId, row.day); close(); }
      }}>
        <span><strong dir="auto">{row.title}</strong><small>{row.detail}</small>
          {row.note && <small dir="auto" className="tt-memory-line">{row.note}</small>}</span>
        <ChevronRight size={18} />
      </button>)}
    </section>)}
    {more && <button className="tt-link" onClick={() => set({ ...view, limit: limit + 40 })}>{t('Show more')}</button>}
    {pins.some(pin => pin.source === 'geoapify') && <MapCredit saved />}
  </div>;
}

function When({ fields, patch, optional }: {
  fields: { date: string; time: string; note: string }; patch(change: Partial<typeof fields>): void; optional?: boolean;
}) {
  return <>
    <div className="tt-pair tt-when-fields">
      <label className="tt-field">{t('Visit date')}<input type="date" value={fields.date} min="1900-01-01" max={today()} required
        onChange={e => patch({ date: e.target.value })} /></label>
      <label className="tt-field">{t('Visit time')}<input type="time" value={fields.time} required={!optional}
        onChange={e => patch({ time: e.target.value })} /></label>
    </div>
    <label className="tt-field">{t('Visit note')}<textarea dir="auto" value={fields.note} rows={3} maxLength={1000}
      placeholder={t('What do you remember?')} onChange={e => patch({ note: e.target.value })} /></label>
  </>;
}

export function VisitForm({ editor }: { editor: Extract<HistoryEditor, { kind: 'visit' }> }) {
  const { state, edit, close } = useTravel();
  const { trip, day, stop } = findStop(state.journal, editor.tripId, editor.id);
  const [form, set] = useState(() => visitFields(trip, day, stop));
  const save = (fields?: typeof form) => {
    try {
      travel.recordVisit(trip.id, stop.id, fields);
      if (editor.from) edit({ kind: 'history', view: editor.from });
      else close();
    } catch (error) { travel.report(error); }
  };
  return <form id="tt-editor" className="tt-stack" onSubmit={e => { e.preventDefault(); save(form); }}>
    <div><h3 dir="auto">{stop.name}</h3><p className="tt-small">{trip.destination} · {tripDates(trip)}</p>
      {stop.address && <p className="tt-small" dir="auto">{stop.address}</p>}</div>
    <When fields={form} patch={values => set({ ...form, ...values })} />
    {editor.from && <button type="button" className="tt-link" onClick={() => { travel.selectTrip(trip.id, day); close(); }}>{t('Open trip day')}</button>}
    {stop.visitedAt && <ConfirmRemove title={t('Delete visit')} description={t('Remove the visit time and note? The stop will stay in the itinerary.')}
      action={() => save()} />}
  </form>;
}

export function FootprintForm({ editor }: { editor: Extract<HistoryEditor, { kind: 'footprint' }> }) {
  const { state, edit } = useTravel();
  const [form, set] = useState(() => footprintFields(state.journal.footprints.find(v => v.id === editor.id)));
  const patch = (values: Partial<typeof form>) => {
    if (('pin' in values && state.job === 'locating') ||
      (('name' in values || 'area' in values || 'pin' in values) && (state.job === 'finding' || state.results.length)))
      travel.clearPlaces();
    set(old => ({ ...old, ...values }));
  };
  const save = (remove = false) => {
    if (!remove && travel.snapshot().job) return;
    try {
      if (remove && editor.id) travel.removeFootprint(editor.id);
      else travel.saveFootprint(footprintDraft(form), editor.id);
      edit({ kind: 'history', view: editor.id ? editor.from : historyView('footprints') });
    } catch (error) { travel.report(error); }
  };
  const locate = async () => {
    const pin = await travel.footprintLocation();
    if (pin) patch({ pin, source: undefined, address: '' });
  };
  if (state.pinCenter || state.pinOverview) return <PinPicker center={state.pinCenter} destination={form.area} back={t('Back to footprint')}
    onClose={pin => { if (pin) patch({ pin, source: undefined, address: '' }); travel.clearPlaces(); }} />;
  return <form id="tt-editor" className="tt-stack" onSubmit={e => { e.preventDefault(); save(); }}>
    <label className="tt-field">{t('Place name')}<input dir="auto" autoCorrect="off" value={form.name} required maxLength={120}
      placeholder={t('A shop, a trail or a landmark')} onChange={e => patch({ name: e.target.value })} /></label>
    <div className="tt-inline">
      <label className="tt-field">{t('City or area')}<input value={form.area} maxLength={100} onChange={e => patch({ area: e.target.value })} /></label>
      {travel.maps.search && <button type="button" className="tt-btn" disabled={!form.name.trim() || !!state.job}
        onClick={() => void travel.findPlaces(form.name, true, form.area)}>{t('Find pin')}</button>}
    </div>
    {state.results.length > 0 && <div className="tt-results">{state.results.map((place, i) =>
      <button type="button" className="tt-listitem" key={i} onClick={() => {
        patch({ name: place.name, address: place.address ?? '', pin: coordinateLabel(place.coordinate), source: place.source });
        travel.clearPlaces();
      }}><MapPin size={16} /><span>{place.name}<small>{place.address}</small></span></button>)}</div>}
    {form.source === 'geoapify' ? <MapCredit saved /> : state.results.length > 0 && <MapCredit />}
    {form.address && <p dir="auto" className="tt-small">{form.address}</p>}
    <When fields={form} patch={patch} optional />
    <div className="tt-stack">
      <label className="tt-field">{t('Map pin')}<input value={form.pin} placeholder={t('Latitude, longitude (optional)')}
        onChange={e => patch({ pin: e.target.value, source: undefined, address: '' })} /></label>
      <div className="tt-row tt-history-actions">
        {travel.maps.canLocate && <button type="button" className="tt-link" disabled={!!state.job} onClick={() => void locate()}>
          <Crosshair size={16} />{t('Use my location')}</button>}
        {travel.maps.renderer && <button type="button" className="tt-link" disabled={!!state.job}
          onClick={() => void travel.pickOnMap(form.source === 'apple' && travel.maps.renderer === 'maplibre' ? '' : form.pin, undefined, form.area)}>
          <MapIcon size={16} />{t('Pick on map')}</button>}
      </div>
    </div>
    {editor.id && <ConfirmRemove title={t('Delete footprint')} description={t('Remove {place} from your footprints?', { place: form.name })} action={() => save(true)} />}
  </form>;
}
