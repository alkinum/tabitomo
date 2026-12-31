import { useEffect, useSyncExternalStore, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ArrowDown, ArrowUp, ArrowUpToLine, ChevronDown, ChevronRight, Circle, CircleCheck, CircleMinus, Compass, Ellipsis, Footprints, History, Map as MapIcon,
  MessagesSquare, Navigation, Pencil, Plus, Route,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../../packages/tabitomo-core/src/languages';
import {
  addDays, blankStop, canAdd, clockLabel, coverFor, currentDay, currentRoute, currentTrip, dayLabel, durationLabel,
  dayDirections, legDetail, mapPoint, MAX_STOPS, MODES, routeSummary, SAMPLES, sampleTrip, stopActions, stopEditor, stopMode, tripDates,
  tripDayIndex, progressCount, today, watchLocalDay, visitDetail, visitLabel, type StopAction, type Visit,
} from '../../packages/tabitomo-core/src/travel';
import { webTravel as travel } from './platform';
import { Progress } from './Progress';
import { TripMap } from './TripMap';
import { modeIcon, useTravel } from './context';
import { MapCredit, MapsLink } from './shared';

function HistoryButton() {
  const { edit } = useTravel();
  return <button type="button" className="tt-icon" title="Travel history" aria-label="Travel history"
    onClick={() => edit({ kind: 'history' })}><History size={21} /></button>;
}

export function StartPlan() {
  const { edit } = useTravel();
  return <div className="tt-home">
    <section className="tt-home-lead">
      <h1>Trips</h1>
      <div className="tt-tools"><HistoryButton />
      <button className="tt-btn tt-primary tt-lead" onClick={() => edit({ kind: 'trip', editing: false })}>
        <Plus size={19} />New trip
      </button></div>
    </section>
    <section>
      <h2>Day trips</h2>
      <p>Choose a day trip to edit the stops and times.</p>
      <div className="tt-samples">
        {SAMPLES.map(sample => <button key={sample.city} className="tt-sample"
          onClick={() => travel.addTrip(sampleTrip(sample))}>
          <img alt="" src={'/travel/' + coverFor(sample.city) + '.jpg'} />
          <span className="tt-postcard">
            <span className="tt-between"><strong><span className="sr-only">Try </span>{sample.city}</strong><ChevronRight size={17} /></span>
            <span>{sample.theme}</span>
            <small>{sample.places.length} stops</small>
          </span>
          <span className="tt-sample-route">{sample.places.map(([name]) => <span key={name}>{name}</span>)}</span>
        </button>)}
      </div>
    </section>
  </div>;
}

const icons = { visit: Footprints, directions: Navigation, guide: Compass, phrases: MessagesSquare, edit: Pencil, up: ArrowUp, down: ArrowDown, next: ArrowUpToLine, skip: CircleMinus };

function StopRow({ visit, index }: { visit: Visit; index: number }) {
  const { state, go, edit } = useTravel();
  const { stop, conflict } = visit;
  const [menuOpen, setMenuOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const scrolledAway = useRef(false);
  useEffect(() => {
    if (!menuOpen || !trigger.current) return;
    scrolledAway.current = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        scrolledAway.current = true;
        setMenuOpen(false);
      }
    });
    observer.observe(trigger.current);
    return () => observer.disconnect();
  }, [menuOpen]);
  const day = currentRoute(state.journal)!;
  const mode = stopMode(stop, day);
  const trip = currentTrip(state.journal)!;
  const date = addDays(trip.firstDate, state.journal.day);
  const visited = visitLabel(stop, date, visit.actualDeparture);
  const reviewVisit = !!stop.visitNote || (!visited && (trip.completed || date < today()));
  const Icon = modeIcon[mode];
  const act = (id: StopAction) => {
    switch (id) {
      case 'up': case 'down': travel.moveStop(index, id === 'up' ? -1 : 1); break;
      case 'next': travel.makeNext(stop.id); break;
      case 'skip': travel.markStop(stop.id, 'skipped'); break;
      case 'visit': edit({ kind: 'visit', id: stop.id, tripId: state.journal.selected! }); break;
      case 'edit': edit(stopEditor(stop)); break;
      case 'directions': edit({ kind: 'leg', index, fromHere: true }); break;
      case 'guide': case 'phrases': travel.setFocus({ kind: 'stop', id: stop.id }); go(id); break;
    }
  };
  return <li className="tt-visit">
    {index > 0 && <button type="button" className="tt-transfer" onClick={() => edit({ kind: 'leg', index: index - 1 })}>
      <span className="sr-only">Travel options to {stop.name}, </span>
      <Icon size={18} /><span><strong>{MODES[mode]}</strong> {legDetail(visit)}</span><ChevronRight size={16} />
    </button>}
    <article className="tt-stop" data-visited={!!visited}>
      <button type="button" className="tt-icon tt-check" aria-pressed={!!visited}
        aria-label={(stop.visitNote ? 'Edit visit, ' : visited ? 'Mark not visited, ' : 'Mark visited, ') + stop.name}
        onClick={() => reviewVisit ? act('visit') : travel.markStop(stop.id, visited ? 'pending' : 'visited')}>
        {visited ? <CircleCheck size={23} /> : <Circle size={23} />}
      </button>
      <div className="tt-visit-row">
        <span className="tt-when" id={'time-' + index}><strong>{clockLabel(visit.arrival)}</strong> <small>{durationLabel(stop.minutes)}</small></span>
        <span className="tt-place">
          <strong id={'place-' + index} dir="auto">{stop.name}</strong>
          <span id={'schedule-' + index} className={'tt-small' + (conflict && !visited ? ' tt-danger' : '')}>{visited ?? visitDetail(visit)}</span>
          {!!stop.address && <span className="tt-small tt-address" dir="auto">{stop.address}</span>}
          {!!stop.note && <span className="tt-note" dir="auto">{stop.note}</span>}
        </span>
        {/* Keep the whole row tappable without turning notes and addresses into the button name. */}
        <button type="button" className="tt-visit-edit" onClick={() => act('edit')}
          aria-labelledby={'edit-' + index + ' place-' + index} aria-describedby={'time-' + index + ' schedule-' + index}>
          <span id={'edit-' + index} className="sr-only">Edit</span>
        </button>
      </div>
      {/* A menu action can open a modal sheet. Let only the sheet lock page interaction. */}
      <DropdownMenu.Root open={menuOpen} onOpenChange={setMenuOpen} modal={false}>
        <DropdownMenu.Trigger ref={trigger} className="tt-icon" aria-label={'More for ' + stop.name}>
          <Ellipsis size={21} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <div role="region" aria-label={'Actions for ' + stop.name}>
            <DropdownMenu.Content className="tt-ui tt-menu" align="end" sideOffset={3} collisionPadding={14}
              onCloseAutoFocus={event => {
                // Escape should return to the button. Scrolling away must not jump back to it.
                if (scrolledAway.current) event.preventDefault();
              }}>
              {stopActions(index, day.stops).map(a => {
                const Symbol = icons[a.id];
                return <DropdownMenu.Item key={a.id} disabled={a.disabled} onSelect={() => act(a.id)}>
                  {a.title}<Symbol size={17} />
                </DropdownMenu.Item>;
              })}
            </DropdownMenu.Content>
          </div>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </article>
  </li>;
}

function RouteCard() {
  const { state, edit } = useTravel();
  const day = currentRoute(state.journal)!;
  const trip = currentTrip(state.journal)!;
  const { routeExpanded: expanded = false, mapVisible: showMap = false } = state.drafts;
  const setShowMap = (mapVisible: boolean) => travel.editDraft({ mapVisible });
  const { visits, departAt, legCount, missing, end, complete, travelMinutes, conflicts } = routeSummary(day, state.legs);
  const pins = day.stops.filter(s => mapPoint(s, travel.maps.renderer)).length;
  const { places, mode, fromHere, mixed, title } = dayDirections(day, trip.completed);
  const cover = coverFor(trip.destination);
  const Mode = modeIcon[day.mode];
  const route = () => { setShowMap(true); void travel.routeDay(); };
  return <aside className="tt-route tt-card" data-open={expanded}>
    {showMap && pins && travel.maps.renderer ?
      <TripMap places={day.stops} legs={state.legs} onStop={index => edit(stopEditor(day.stops[index]))} /> :
      cover && <img alt="" src={'/travel/' + cover + '.jpg'} />}
    <div className="tt-pad">
      <div className="tt-between"><h2>Route</h2>
        <button className="tt-link tt-route-toggle" aria-expanded={expanded} onClick={() => travel.editDraft({ routeExpanded: !expanded })}>
          <Route size={16} />{expanded ? 'Hide route' : 'Route & maps'}<ChevronDown size={14} />
        </button>
        <button className="tt-link" onClick={() => edit({ kind: 'day' })}><span className="sr-only">Day settings, </span><Mode size={17} />{MODES[day.mode]}</button>
      </div>
      <div className="tt-facts">
        <div><small>{departAt !== undefined ? 'Depart' : 'Start'}</small><strong>{departAt !== undefined ? clockLabel(departAt) : day.start}</strong></div>
        <div><small>{missing ? 'Earliest end' : 'Finish'}</small><strong>{end !== undefined ? clockLabel(end) : '—'}</strong></div>
        <div><small>{departAt !== undefined && !trip.completed ? 'Travel left' : 'Travel'}</small><strong>{complete ? durationLabel(travelMinutes) : '—'}</strong></div>
      </div>
      {!expanded && missing > 0 && <p className="tt-small tt-missing">Travel time missing for {missing} of {legCount} {legCount === 1 ? 'leg' : 'legs'}.</p>}
      {conflicts > 0 && <p className="tt-small tt-danger">{conflicts} fixed {conflicts === 1 ? 'stop needs' : 'stops need'} more time.</p>}
      {missing > 0 && <p className="tt-small">Missing travel times are excluded. Select a leg to check options.</p>}
      {visits.length === 0 && <p className="tt-small">Set your start time and preferred transport. Add stops in the order you want to visit.</p>}
      {travel.maps.renderer && pins > 0 && <div className="tt-row">
        <button className="tt-btn" onClick={() => setShowMap(!showMap)}><MapIcon size={17} />{showMap ? 'Hide map' : 'Show map'}</button>
        {pins > 1 && !!travel.maps.modes.length && <button className="tt-btn tt-primary" disabled={!!state.job} onClick={route}><Route size={16} />Check route</button>}
      </div>}
      {visits.length > 0 && <MapsLink className="tt-btn" destination={trip.destination} places={places} mode={mode} fromHere={fromHere}>
        {title}
      </MapsLink>}
      {day.stops.some(s => s.source === 'geoapify') ? <MapCredit saved /> : state.legs.some(Boolean) && <MapCredit />}
      {mixed && <p className="tt-small">For mixed transport, open each leg separately.</p>}
      {pins >= 3 && pins === visits.length && <button className="tt-link" onClick={() => edit({ kind: 'draft', nearby: true })}>
        Group nearby stops
      </button>}
    </div>
  </aside>;
}

export function Plan({ covered }: { covered: boolean }) {
  const { state, edit } = useTravel();
  const trip = currentTrip(state.journal);
  const day = currentRoute(state.journal);
  const days = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = days.current;
    const selected = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !selected) return;
    const container = strip.getBoundingClientRect();
    const bounds = selected.getBoundingClientRect();
    if (bounds.left < container.left || bounds.right > container.right)
      strip.scrollLeft += bounds.left - container.left - 3;
  }, [trip?.id, state.journal.day]);
  useSyncExternalStore(watchLocalDay, today);
  if (!trip || !day) return <StartPlan />;
  const date = addDays(trip.firstDate, state.journal.day);
  const raw = currentDay(state.journal)!;
  const skipped = raw.stops.filter(s => s.skipped);
  const todayIndex = tripDayIndex(trip);
  const { visits } = routeSummary(day, state.legs);
  const addStop = () => edit({ kind: 'stop', stop: blankStop() });
  return <div className="tt-plan">
    <header className="tt-trip-head">
      <div className="tt-between">
        <h1><button className="tt-trip-picker" onClick={() => edit({ kind: 'trips' })}>
          <span className="sr-only">Your trips, </span>{trip.destination}<ChevronDown size={21} />
        </button></h1>
        <div className="tt-tools"><HistoryButton />
          <button className="tt-btn tt-primary" aria-label="Add stop" title="Add stop" disabled={!canAdd(state)} onClick={addStop}>
            <Plus size={19} /><span>Add stop</span>
          </button>
        </div>
      </div>
      <button className="tt-trip-dates" onClick={() => edit({ kind: 'trip', editing: true })}>
        <span className="sr-only">Edit trip, </span>{tripDates(trip)} · {SUPPORTED_LANGUAGES[trip.language]}{trip.completed && ' · Completed'}<ChevronRight size={15} />
      </button>
    </header>
    {trip.days.length > 1 && <div ref={days} className="tt-days" role="group" aria-label="Trip days">
      {trip.days.map((d, i) => <button key={i} aria-pressed={state.journal.day === i}
        onClick={() => travel.selectDay(i)}>
        <strong>Day {i + 1}</strong><span>{todayIndex === i ? 'Today' : dayLabel(addDays(trip.firstDate, i))}</span>
        <span className="sr-only"> · {d.stops.length} {d.stops.length === 1 ? 'stop' : 'stops'}</span>
      </button>)}
    </div>}
    <div className="tt-plan-layout">
      <RouteCard key={trip.id + state.journal.day} />
      <section className="tt-itinerary">
        <div className="tt-between tt-section">
          <h2>Itinerary</h2>
          <div className="tt-row">
            {todayIndex >= 0 && todayIndex !== state.journal.day && <button className="tt-link" onClick={() => travel.selectDay(todayIndex)}>Today</button>}
            {(canAdd(state) || visits.length > 1) && <button className="tt-link" onClick={() => edit({ kind: 'draft' })}>Plan with AI</button>}
          </div>
        </div>
        <div className="tt-card">
          {trip.completed && <div className="tt-pad tt-memory">
            <span className="tt-small">Completed · {progressCount(raw, true).label}</span>
            {trip.memory && <p dir="auto">{trip.memory}</p>}
          </div>}
          {!!raw.stops.length && !trip.completed && <Progress key={trip.id + ':' + date} date={date} covered={covered} />}
          {!raw.stops.length && <div className="tt-blank">
            <h3>No stops yet</h3>
            <p>Add a place, then set how long you’ll stay.</p>
          </div>}
          <ol>{visits.map((v, i) => <StopRow key={v.stop.id} visit={v} index={i} />)}</ol>
          {skipped.map(stop => <div className="tt-between tt-skipped" key={stop.id}>
            <span><small>Skipped{stop.at ? ' · ' + stop.at : ''}</small><strong dir="auto">{stop.name}</strong></span>
            <button className="tt-link" aria-label={'Restore ' + stop.name} onClick={() => travel.markStop(stop.id, 'pending')}>Restore</button>
          </div>)}
          {canAdd(state) ? <button className="tt-add" onClick={addStop}><Plus size={18} />{raw.stops.length ? 'Add another stop' : 'Add first stop'}</button>
            : <p className="tt-small tt-pad">This day has the maximum of {MAX_STOPS} stops.</p>}
        </div>
        <p className="tt-small tt-local-time">{visits.length} {visits.length === 1 ? 'stop' : 'stops'} · Local time</p>
      </section>
    </div>
  </div>;
}
