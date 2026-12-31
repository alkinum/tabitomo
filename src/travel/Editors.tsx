import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Check, ChevronRight, Crosshair, Map as MapIcon, MapPin, Pencil, Plus, Search, ChevronLeft, X } from 'lucide-react';
import { ModalSurface } from '../components/ui/ModalSurface';
import { useBackdropClose } from '../hooks/useBackdropClose';
import {
  departureDates, departureFields, departureNow, departurePreview, departureStop,
  changeDay, changePosition, placementOptions, START_OF_DAY, stopPosition, connectionTiming, currentDay, currentRoute, currentTrip, editorAction, fastestMode, dayLabel, dayOptions, directionsFromHere, routeLabel, durationLabel, focusLabel, planPreview,
  mapPoint, MAX_DAYS, MAX_STOPS, MODE_LIST, MODES, SCENES, stopDraft, stopEditor, removeStopDescription, stopFields, stopMode, travelTitle,
  tripDates, tripDraft, tripFields, type Place, type Scene, type Transport, type TravelEditor,
} from '../../packages/tabitomo-core/src/travel';
import { PinPicker } from './TripMap';
import { History, FootprintForm, VisitForm } from './History';
import { webTravel as travel } from './platform';
import { modeIcon, useTravel } from './context';
import { AiAction, AiOptions, ConfirmRemove, Feedback, LangField, MapCredit, MapsLink, ModeField, Sources } from './shared';

export function Editors({ editor, stale }: { editor: TravelEditor; stale: boolean }) {
  const { close, edit, state } = useTravel();
  const from = 'from' in editor ? editor.from : undefined;
  const backdrop = useBackdropClose<HTMLDivElement>({ onClose: close });
  const choosingPin = state.pinCenter || state.pinOverview;
  const title = choosingPin ? 'Choose a pin' : travelTitle(editor);
  const action = !choosingPin && editorAction(editor);
  return <ModalSurface title={title} onClose={close}>
    <div className="tt-ui tt-backdrop" {...backdrop}>
      <section className="tt-sheet">
        <header>
          {from && !stale && !choosingPin ? <button aria-label="Back" className="tt-icon" type="button"
            onClick={() => edit({ kind: 'history', view: from })}><ChevronLeft size={21} /></button> :
            <button aria-label="Close" className="tt-icon" type="button" onClick={close}><X size={19} /></button>}
          <h2>{title}</h2>
          {action && <button disabled={stale || (editor.kind === 'footprint' && !!state.job)} aria-label={action} title={action} type="submit" form="tt-editor" className="tt-icon tt-primary"><Check size={21} /></button>}
        </header>
        <div className="tt-scroll">
          {stale && <p role="alert" className="tt-status tt-alert">Trips changed in another tab. Copy any edits and close this sheet to load the latest trips.</p>}
          <Feedback />
          <fieldset disabled={stale} className="tt-editor-fields">
          {editor.kind === 'trip' && <TripForm editing={editor.editing} first={editor.first} area={editor.area} recording={!!editor.from} />}
          {editor.kind === 'trips' && <TripList />}
          {editor.kind === 'history' && <History initial={editor.view} />}
          {editor.kind === 'footprint' && <FootprintForm editor={editor} />}
          {editor.kind === 'visit' && <VisitForm editor={editor} />}
          {editor.kind === 'day' && <DayForm />}
          {editor.kind === 'departure' && <DepartureForm editor={editor} />}
          {editor.kind === 'stop' && <StopForm editor={editor} />}
          {editor.kind === 'leg' && <LegForm index={editor.index} fromHere={editor.fromHere} />}
          {editor.kind === 'draft' && <Draft nearby={editor.nearby} />}
          {editor.kind === 'context' && <AreaForm />}
          </fieldset>
        </div>
      </section>
    </div>
  </ModalSurface>;
}

function useCommit() {
  const { close } = useTravel();
  return (action: () => void) => {
    try { action(); close(); } catch (error) { travel.report(error); }
  };
}
function TripList() {
  const { state: { journal }, edit, close } = useTravel();
  return <div className="tt-stack">
    {journal.trips.map(trip => <button key={trip.id} className="tt-listitem" onClick={() => {
      travel.selectTrip(trip.id); close();
    }}>
      <span><strong>{trip.destination}</strong><small>{tripDates(trip)}</small></span>
      {trip.id === journal.selected ? <Check size={19} /> : <ChevronRight size={19} />}
    </button>)}
    <button className="tt-link" onClick={() => edit({ kind: 'history' })}>Travel history</button>
    <button className="tt-btn tt-primary" onClick={() => edit({ kind: 'trip', editing: false })}><Plus size={18} />New trip</button>
  </div>;
}
function TripForm({ editing, first, area, recording }: { editing: boolean; recording: boolean; first?: Place; area?: string }) {
  const { go, state } = useTravel();
  const trip = editing ? currentTrip(state.journal) : undefined;
  const [form, set] = useState(() => tripFields(trip, area, recording));
  const commit = useCommit();
  return <form id="tt-editor" className="tt-stack" onSubmit={e => {
    e.preventDefault(); commit(() => { travel.saveTrip(tripDraft(form), editing, first); if (first) go('plan'); });
  }}>
    {first && <p className="tt-small">First stop · {first.name}</p>}
    <label className="tt-field">Destination<input autoCorrect="off" spellCheck={false} value={form.destination} placeholder="City, region or trip name"
      onChange={e => set({ ...form, destination: e.target.value })} required maxLength={100} /></label>
    <div className="tt-pair tt-date">
      <label className="tt-field">First day<input type="date" value={form.firstDate} min="1900-01-01" max="2199-12-31"
        onChange={e => set({ ...form, firstDate: e.target.value })} required /></label>
      <label className="tt-field">Days<input type="number" inputMode="numeric" min={1} max={MAX_DAYS}
        value={form.dayCount} onChange={e => set({ ...form, dayCount: e.target.value })} required /></label>
    </div>
    <LangField title="Local language" value={form.language} onChange={language => set({ ...form, language })} />
    {(trip || recording) && <>
      {!recording && <label className="tt-check"><input type="checkbox" checked={form.completed}
        onChange={e => set({ ...form, completed: e.target.checked })} />Trip completed</label>}
      <label className="tt-field">Trip notes<textarea dir="auto" maxLength={1600} rows={3} value={form.memory}
        placeholder="What would you like to remember?" onChange={e => set({ ...form, memory: e.target.value })} /></label>
    </>}
    <p className="tt-small">{recording ? 'This trip will be saved as completed. You can add visits later.' : 'Times use your destination’s local clock. Trips stay in this browser.'}</p>
    {trip && <ConfirmRemove title="Delete trip" description={'Delete all days and linked visits in ' + trip.destination + '? Saved conversations will stay in Phrases.'}
      action={() => commit(() => travel.deleteTrip(trip.id))} />}
  </form>;
}
function DayForm() {
  const { state } = useTravel();
  const day = currentRoute(state.journal)!;
  const [start, setStart] = useState(day.start);
  const [mode, setMode] = useState(day.mode);
  const commit = useCommit();
  return <form id="tt-editor" className="tt-stack" onSubmit={e => { e.preventDefault(); commit(() => travel.setDay(start, mode)); }}>
    <label className="tt-field">Start time<input type="time" required value={start} onChange={e => setStart(e.target.value)} /></label>
    <ModeField title="Default travel mode" value={mode} onChange={value => value && setMode(value)} />
    <p className="tt-small">Each leg can have its own travel mode. Fixed bookings keep their time.</p>
  </form>;
}

function DepartureForm({ editor }: { editor: Extract<TravelEditor, { kind: 'departure' }> }) {
  const { state } = useTravel();
  const day = currentDay(state.journal)!;
  const origin = departureStop(day);
  const [fields, set] = useState(() => departureFields(day, editor.date));
  const { time, dayOffset } = fields;
  const preview = departurePreview(day, state.legs, editor.id, time, dayOffset);
  const setCurrentTime = () => {
    const current = departureNow(editor.date);
    if (current) set(current);
    else travel.report(new Error('Choose a departure date and time for this itinerary.'));
  };
  const commit = useCommit();
  return <form id="tt-editor" className="tt-stack" onSubmit={e => {
    e.preventDefault(); commit(() => travel.adjustDeparture(editor.id, time, dayOffset));
  }}>
    <h3 dir="auto">Leave {origin?.name}</h3>
    <div className="tt-inline">
      <label className="tt-field">Depart at
        <input type="time" value={time} onChange={e => set({ ...fields, time: e.target.value })} />
      </label>
      {departureNow(editor.date) && <button className="tt-btn" type="button" onClick={setCurrentTime}>Now</button>}
    </div>
    <label className="tt-field">Departure date<select value={dayOffset} onChange={e => set({ ...fields, dayOffset: Number(e.target.value) })}>
      {Object.entries(departureDates(editor.date)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    {origin?.departAt !== undefined && time && <button type="button" className="tt-link"
      onClick={() => set({ ...fields, time: '' })}>Restore planned departure</button>}
    {!time && <p className="tt-small">Using the planned departure.</p>}
    <div className="tt-results" aria-live="polite">{preview?.changes.map(row =>
      <div key={row.id} className="tt-listitem"><span dir="auto">{row.name}
        <small className={row.late ? 'tt-danger' : undefined}>{row.detail}</small></span></div>)}
    </div>
    {preview?.incomplete && <p className="tt-small">Earliest arrivals exclude missing travel times.</p>}
  </form>;
}

function StopForm({ editor }: { editor: Extract<TravelEditor, { kind: 'stop' }> }) {
  const { state } = useTravel();
  const trip = currentTrip(state.journal)!;
  const [form, set] = useState(() => stopFields(editor.stop, state.journal.day,
    editor.afterId ?? stopPosition(trip.days[state.journal.day], editor.id)));
  const commit = useCommit();
  const patch = (values: Partial<typeof form>) => set({ ...form, ...values });
  const pick = (place: Place) => {
    const { address, pin, name } = stopFields({ ...editor.stop, ...place }, form.day);
    patch({ address, pin, name, source: place.source }); travel.clearPlaces();
  };
  if (state.pinCenter || state.pinOverview) return <PinPicker center={state.pinCenter} destination={trip.destination} onClose={pin => {
    if (pin) patch({ pin, source: undefined });
    travel.clearPlaces();
  }} />;
  const positions = placementOptions(trip.days[form.day], editor.id);
  const canMove = Object.keys(positions).length > 1;
  const incoming = canMove && form.afterId !== START_OF_DAY;
  return <form id="tt-editor" className="tt-stack" onSubmit={e => {
    e.preventDefault(); commit(() => travel.saveStop(stopDraft(form), editor.id, form.day, form.enteredTime, form.afterId));
  }}>
    <div className="tt-inline">
      <label className="tt-field">Place name<input autoCorrect="off" spellCheck={false} required maxLength={120} value={form.name} placeholder="Museum, hotel, café…"
        onChange={e => patch({ name: e.target.value })} /></label>
      {!!travel.maps.search && <button type="button" className="tt-btn" onClick={() => void travel.findPlaces(form.name || form.address, true)}
        disabled={!form.name.trim() && !form.address.trim()}><Search size={16} />Find pin</button>}
    </div>
    {state.results.length > 0 && <div className="tt-results">{state.results.map((place, i) =>
      <button type="button" className="tt-listitem" key={i} onClick={() => pick(place)}>
        <MapPin size={17} /><span>{place.name}<small>{place.address}</small></span>
      </button>)}</div>}
    {form.source === 'geoapify' ? <MapCredit saved /> : state.results.length > 0 && <MapCredit />}
    <label className="tt-field">Address<input autoCorrect="off" spellCheck={false} maxLength={250} value={form.address}
      placeholder="Optional" onChange={e => patch({ address: e.target.value })} /></label>
    <label className="tt-field">Map pin<input value={form.pin} placeholder="Latitude, longitude (optional)"
      onChange={e => patch({ pin: e.target.value, source: undefined })} /></label>
    {!!travel.maps.renderer && <button type="button" className="tt-link" disabled={!!state.job}
      onClick={() => void travel.pickOnMap(form.source === 'apple' && travel.maps.renderer === 'maplibre' ? '' : form.pin, form.day)}><MapIcon size={16} />Pick on map</button>}
    <div className={trip.days.length > 1 ? "tt-pair" : "tt-stack"}>
      {trip.days.length > 1 && <label className="tt-field">Day<select value={form.day} onChange={e => set(changeDay(form, Number(e.target.value)))}>
        {dayOptions(trip).map(({ name, value }) => <option key={value} value={value}>{name.replace(/\w+, /, '')}</option>)}
      </select></label>}
      <label className="tt-field">Scene<select value={form.scene} onChange={e => patch({ scene: e.target.value as Scene })}>
        {Object.entries(SCENES).map(([scene, name]) => <option key={scene} value={scene}>{name}</option>)}
      </select></label>
    </div>
    <div className="tt-pair">
      <label className="tt-field">Stay (min)<input type="number" min={1} max={1440} inputMode="numeric"
        required value={form.minutes} onChange={e => patch({ minutes: e.target.value })} /></label>
      <label className="tt-field">Fixed time<input type="time" value={form.at} onChange={e => patch({ at: e.target.value })} /></label>
    </div>
    {canMove && <label className="tt-field">{editor.id ? 'Move after' : 'Add after'}
      <select value={form.afterId} onChange={e => set(changePosition(form, e.target.value))}>
        {Object.entries(positions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}
    {incoming && <div className="tt-pair">
      <ModeField title="Arrive by" optional value={form.via} onChange={via => patch({ via })} />
      <label className="tt-field">Travel (min)<input type="number" min={0} max={1440} inputMode="numeric"
        placeholder="Optional" value={form.transfer} onChange={e => patch({ transfer: e.target.value, enteredTime: true })} /></label>
    </div>}
    <label className="tt-field">Notes<textarea rows={2} value={form.note} maxLength={600} placeholder="Tickets, meet-up point…"
      onChange={e => patch({ note: e.target.value })} /></label>
    {editor.id && <ConfirmRemove title="Delete stop" description={removeStopDescription(editor.stop)}
      action={() => commit(() => travel.removeStop(editor.id!))} />}
  </form>;
}

function LegForm({ index, fromHere = false }: { index: number; fromHere?: boolean }) {
  const { state, edit } = useTravel();
  const day = currentRoute(state.journal)!;
  const destination = currentTrip(state.journal)!.destination;
  const from = day.stops[index];
  const to = day.stops[fromHere ? index : index + 1];
  const active = stopMode(to, day);
  const [manual, setManual] = useState(false);
  const [modeChoice, chooseMode] = useState(active);
  const [minutes, setMinutes] = useState(to.transfer?.toString() || '');
  const options = state.comparison?.index === index && state.comparison.fromHere === fromHere ? state.comparison.routes : undefined;
  const fastest = !state.job && fastestMode(options);
  const start = mapPoint(from, travel.maps.renderer);
  const end = mapPoint(to, travel.maps.renderer);
  const available = !!travel.maps.modes.length && (fromHere ? travel.maps.canLocate : start) && end;
  const commit = useCommit();
  const use = (mode: Transport) => commit(() => travel.useMode(index, mode));
  return <div className="tt-stack">
    <h3>{fromHere ? 'My location' : from.name} → {to.name}</h3>
    {manual ? <>
      <div className="tt-pair">
        <ModeField title="Travel mode" value={modeChoice} onChange={mode => mode && chooseMode(mode)} />
        <label className="tt-field">Travel (min)<input type="number" min={0} max={1440} inputMode="numeric"
          value={minutes} onChange={e => setMinutes(e.target.value)} placeholder="Minutes" /></label>
      </div>
      <button className="tt-btn tt-primary" disabled={!minutes.trim()}
        onClick={() => commit(() => travel.manualConnection(index, modeChoice, minutes))}>Save travel time</button>
      <button className="tt-link" onClick={() => setManual(false)}>Show travel options</button>
    </> : <>
    {available && <button className="tt-btn tt-primary" disabled={!!state.job} onClick={() => void travel.compare(index, fromHere)}>
      Compare travel times
    </button>}
    <p className="tt-small">{available ? travel.maps.provider === 'Geoapify'
      ? 'Estimates exclude live traffic. Check departures and transfers in Apple Maps.'
      : 'Live estimates are for leaving now. See Apple Maps for schedules.'
      : fromHere ? 'Choose a mode to open directions from your current location in Apple Maps.'
      : travel.maps.modes.length ? 'Add pins to both stops for estimates. You can also check Apple Maps.'
      : 'Check directions and travel times in Apple Maps. Enter a duration to include it in your day.'}</p>
    {!fromHere && to.transfer !== undefined && <p className="tt-small">Choosing a mode replaces your manual {durationLabel(to.transfer)}.</p>}
    <div className="tt-legs">{MODE_LIST.map(mode => {
      const Icon = modeIcon[mode];
      const option = options?.[mode] !== undefined ? options[mode] : !fromHere && mode === active ? state.legs[index] : undefined;
      const timing = !fromHere && option ? connectionTiming(day, state.legs, index, option) : undefined;
      const description = routeLabel(option, mode === active ? to.transfer : undefined, fromHere);
      return <div key={mode} className="tt-leg-row">
        {fromHere ? <a className="tt-listitem tt-here" href={directionsFromHere(to, destination, mode)}
          target="_blank" rel="noreferrer" aria-label={MODES[mode] + ' from here'}>
          <Icon size={20} /><span><strong>{MODES[mode]}{fastest === mode && " · Fastest"}</strong>
            <small>{description}</small></span>
          <ArrowUpRight size={17} />
        </a> : <>
          <button aria-pressed={mode === active} className="tt-listitem" onClick={() => use(mode)}>
            <Icon size={20} /><span><strong>{MODES[mode]}{fastest === mode && " · Fastest"}</strong>
              {description && <small>{description}</small>}
              {timing && <small className={timing.late ? 'tt-danger' : ''}>{timing.text}</small>}</span>
            {mode === active && <Check size={17} />}
          </button>
          <MapsLink places={[from, to]} destination={destination} mode={mode}>Maps</MapsLink>
        </>}
        {!!option?.steps?.length && <details><summary>{option.name || 'Directions'}</summary>
          <ol>{option.steps.map((step, i) => <li key={i}>{step}</li>)}</ol></details>}
      </div>;
    })}</div>
    {(options || state.legs[index]) && <MapCredit />}
    {fromHere ? <MapsLink places={[to]} destination={destination}>View place in Maps</MapsLink> :
      <button className="tt-btn" onClick={() => { travel.cancel(); setManual(true); }}><Pencil size={16} />Enter travel time</button>}
    {!!travel.maps.renderer && !end && <button className="tt-link" onClick={() => edit(stopEditor(to))}>Add a pin for {to.name}</button>}
    {!fromHere && !!travel.maps.renderer && !start && <button className="tt-link" onClick={() => edit(stopEditor(from))}>Add a pin for {from.name}</button>}
    </>}
  </div>;
}

function Draft({ nearby = false }: { nearby?: boolean }) {
  const { state, settings, close } = useTravel();
  const trip = currentTrip(state.journal)!;
  const [prompt, setPrompt] = useState('');
  const [excluded, setExcluded] = useState<number[]>([]);
  const [pin, setPin] = useState<number>();
  const remaining = MAX_STOPS - currentDay(state.journal)!.stops.length;
  const result = nearby ? undefined : state.plan;
  const [arrange, setArrange] = useState(nearby || !!result?.order || remaining === 0);
  const preview = planPreview(state, excluded, nearby);
  const changeMode = (next: boolean) => {
    if (next === arrange) return;
    travel.dismissPlan(); setArrange(next); setExcluded([]); setPin(undefined);
  };
  const ask = () => {
    setExcluded([]); setPin(undefined);
    void travel.generate(arrange ? 'arrange' : 'plan', prompt, settings);
  };
  const toggle = (i: number) => setExcluded(old => old.includes(i) ? old.filter(v => v !== i) : [...old, i]);
  const lookup = (i: number, name: string) => { setPin(i); void travel.findPlaces(name, true); };
  const commit = useCommit();
  return <div className="tt-stack">
    <h3>{trip.destination} · Day {state.journal.day + 1}</h3>
    {!nearby && <>
      {currentRoute(state.journal)!.stops.length >= 2 && <div className="tt-row">
        <button className="tt-chip" disabled={!remaining} aria-pressed={!arrange} onClick={() => changeMode(false)}>New stops</button>
        <button className="tt-chip" aria-pressed={arrange} onClick={() => changeMode(true)}>My stops</button>
      </div>}
      <label className="tt-field">What would make a good day?<textarea value={prompt} rows={3} maxLength={1200}
        onChange={e => setPrompt(e.target.value)} placeholder={arrange ? 'Start at the station and keep walks short…'
          : 'A slow morning, a food market and an easy riverside walk…'} /></label>
      <AiOptions />
      <AiAction onClick={ask}>{arrange ? 'Arrange my stops' : 'Suggest stops'}</AiAction>
    </>}
    {preview && <>
      {result?.answer && <p>{result.answer}</p>}
      {preview.distanceChange && <strong>{preview.distanceChange}</strong>}
      {preview.rows.map(({ stop, selected, detail, conflict }, i) => <div className="tt-results" key={i}>
        <label className="tt-listitem">
          {arrange ? <strong>{i + 1}</strong> : <input type="checkbox" checked={selected} onChange={() => toggle(i)} />}
          <span><strong>{stop.name}</strong><small className={conflict ? 'tt-danger' : ''}>{detail}</small>
            {!arrange && <small>{stop.note}</small>}</span>
        </label>
        {!arrange && !!travel.maps.search && selected && <button className="tt-link" disabled={!!state.job}
          onClick={() => lookup(i, stop.name)}><MapPin size={15} />{stop.coordinate ? stop.address || 'Change pin' : 'Find pin'}</button>}
        {pin === i && state.results.map((place, n) =>
          <button key={n} className="tt-listitem" onClick={() => travel.pinSuggestion(i, place)}>
            <MapPin size={16} /><span>{place.name}<small>{place.address}</small></span>
          </button>)}
      </div>)}
      {(state.results.length > 0 || preview.rows.some(({ stop }) => stop.source === 'geoapify')) && <MapCredit />}
      {result && <Sources result={result} />}
      <p className="tt-small">{preview.hint} {!arrange && remaining + ' spaces left.'}</p>
      {arrange ? <button className="tt-btn tt-primary" disabled={preview.unchanged || !!state.job}
        onClick={() => commit(() => travel.applyOrder(preview.order))}>{preview.unchanged ? 'Already in this order' : 'Apply order'}</button> :
        <button className="tt-btn tt-primary" disabled={!preview.selected.length || remaining < preview.selected.length || !!state.job}
          onClick={() => commit(() => travel.applyPlan(preview.selected))}><Plus size={17} />Add selected ({preview.selected.length})</button>}
      {nearby && <button className="tt-btn" onClick={close}>Keep current order</button>}
    </>}
  </div>;
}

function AreaForm() {
  const { state, close } = useTravel();
  const [area, setArea] = useState(state.focus.kind === 'area' ? state.focus.name : '');
  const trip = currentTrip(state.journal);
  const day = currentRoute(state.journal);
  const choose = (e: FormEvent) => {
    e.preventDefault();
    if (area.trim()) { travel.setFocus({ kind: 'area', name: area.trim() }); close(); }
  };
  return <div className="tt-stack">
    <form onSubmit={choose} className="tt-inline">
      <label className="tt-field">City or neighborhood<input autoCorrect="off" spellCheck={false} value={area} maxLength={150} onChange={e => setArea(e.target.value)}
        placeholder="Gion, Kyoto" /></label>
      <button className="tt-btn tt-primary" disabled={!area.trim()}>Use area</button>
    </form>
    {travel.maps.canLocate && <button type="button" className="tt-btn" onClick={async () => {
      if (await travel.locate()) close();
    }} disabled={!!state.job}><Crosshair size={18} />Use current location</button>}
    <p className="tt-small">Current area · {focusLabel(state)}. Changing area starts a fresh conversation.</p>
    <button className="tt-listitem" onClick={() => { travel.setFocus({ kind: 'trip' }); close(); }}>
      <MapPin size={18} /><span>{trip ? trip.destination + ' · Day ' + (state.journal.day + 1) : 'Clear location'}
        {trip && <small>{dayLabel(trip.firstDate, true)} · Trip start</small>}</span>
      {state.focus.kind === 'trip' && <Check size={16} />}
    </button>
    {day?.stops.map((stop, i) => <button key={stop.id} className="tt-listitem" onClick={() => {
      travel.setFocus({ kind: 'stop', id: stop.id }); close();
    }}><span>{i + 1}. {stop.name}</span>{state.focus.kind === 'stop' && state.focus.id === stop.id && <Check size={16} />}</button>)}
  </div>;
}
