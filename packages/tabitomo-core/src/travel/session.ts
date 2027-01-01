import { getLocale, msg, plural, sentences, subscribeLocale, t } from '../i18n';
import { activeModel, searchCredential, type AISettings } from '../settings';
import type { LanguageCode } from '../languages';
import {
  MapServiceUnavailable, START_OF_DAY, pickedPin, textField, validTime, validDate, clockLabel, today, replaceRoute, stopPosition, addDays, arrangeDay, parseCoordinate, mapPoint, matchingLegs, reconcileTransfers, buildStop, buildTrip, MAX_STOPS, moveItem, nearbyDistances, newId, SCENES, validCoordinate, validateDay,
  type Coordinate, type Day, type MapServices, type Place, type RouteLeg, type Scene, type Stop, type StopDraft,
  type Transport, type Trip, type TripDraft,
} from './itinerary';
import { cleanPlaces, guideCandidates, guideLookupLabel, guidePlaces, languageHelp, nearbyIntent, optionalMapLookup, placeCategory, type LocalResults } from './nearby';
import { currentDay, currentRoute, currentTrip, emptyJournal, JournalConflict, putTrip, readJournal, removeTrip, type Journal, type JournalStore } from './journal';
import { areaLabel, guideProfile, runGuide, type GuideContext, type GuideRequest, type GuideResult } from './guide';
import { reliableFix, withDeparture } from './progress';
import { buildFootprint, findStop, type FootprintDraft } from './history';
import { walkingLimits } from './walking';
import { sameDialogue, type Dialogue } from './phrases';

export type TravelPage = 'plan' | 'guide' | 'phrases' | 'translate';
export const TRAVEL_PAGES = { plan: msg('Plan'), guide: msg('Guide'), phrases: msg('Phrases'), translate: msg('Translate') } as const;
export type Focus = { kind: 'trip' } | { kind: 'stop'; id: string } | { kind: 'area'; name: string }
  | { kind: 'near'; point: Coordinate; name: string };
export type Comparison = { index: number; fromHere: boolean; routes: Partial<Record<Transport, RouteLeg | null>> };
type Job = 'locating' | 'routing' | 'comparing' | 'finding' | 'search' | 'generate';
export interface TravelState {
  ready: boolean;
  journal: Journal;
  storageError?: string;
  job?: Job;
  error?: string;
  notice?: string;
  // None of these ephemeral fields is serialized.
  drafts: {
    question: string; place: string; situation: string; customizing: boolean; saved: boolean;
    routeExpanded?: boolean; mapVisible?: boolean;
  };
  focus: Focus;
  scene: Scene;
  reply: LanguageCode;
  spoken: LanguageCode;
  search: boolean;
  answers: GuideResult[];
  plan?: GuideResult;
  phrases?: GuideResult;
  legs: (RouteLeg | undefined)[];
  comparison?: Comparison;
  results: Place[];
  pinCenter?: Coordinate;
  /** No known local center. Wait for an explicit pick instead of saving an arbitrary default. */
  pinOverview?: boolean;
}
const emptyDrafts = () => ({ question: '', place: '', situation: '', customizing: false, saved: false });
/** The language spoken at the destination. Without a trip, suggest one that
 * differs from the interface language to keep the phrase meanings useful. */
export const localLanguage = (trip?: Trip): LanguageCode => trip?.language ?? (getLocale() === 'ja' ? 'en' : 'ja');

export const initialTravelState = (): TravelState => ({
  ready: false, journal: emptyJournal(), drafts: emptyDrafts(), focus: { kind: 'trip' }, scene: 'sightseeing',
  reply: getLocale(), spoken: localLanguage(), pinCenter: undefined, pinOverview: false, search: false, answers: [], legs: [], results: [],
});

export function tripContext(state: TravelState, wholeDay = false): GuideContext {
  const { journal, focus } = state;
  const trip = currentTrip(journal);
  const day = currentRoute(journal);
  if (!wholeDay && focus.kind === 'near') return { area: focus.name, near: focus.point };
  if (!wholeDay && focus.kind === 'area') return { area: focus.name };
  if (!trip || !day) return { area: '' };
  const selected = !wholeDay && focus.kind === 'stop' ? day.stops.find(s => s.id === focus.id) : undefined;
  return {
    area: [selected?.name, trip.destination].filter(Boolean).join(', '),
    date: addDays(trip.firstDate, journal.day),
    start: day.start, mode: day.mode,
    stops: day.stops.map((s, i) => ({ name: s.name, minutes: s.minutes, time: s.at, visited: s.visitedAt ? true : undefined,
      via: i ? s.via || day.mode : undefined,
      travelMinutes: i ? s.transfer ?? (state.legs[i - 1] ? Math.ceil(state.legs[i - 1]!.seconds / 60) : undefined) : undefined,
    })),
  };
}
export const hasFocusArea = (state: TravelState) => !!areaLabel(tripContext(state));
export const focusLabel = (state: TravelState) => areaLabel(tripContext(state)) || t('No location');

export function travelError(error: unknown) {
  if (error instanceof Error && !(error instanceof SyntaxError) && !(error instanceof TypeError)
    && !/(?:https?:\/\/|bearer |sk-|api_key|authorization|file:\/\/)/i.test(error.message)) {
    return t(error.message).slice(0, 250);
  }
  return t('Unable to complete the request. Check the connection and try again.');
}

function checkedLeg(value: RouteLeg) {
  if (!value || !Number.isFinite(value.seconds) || value.seconds < 0 || !Number.isFinite(value.meters)
    || value.meters < 0 || !Array.isArray(value.line) || !value.line.every(validCoordinate)
    || value.parts?.some(line => line.length < 2 || !line.every(validCoordinate)))
    throw new Error(t('Invalid route. Try a different travel mode.'));
  return value;
}

/** One state machine shared by the two renderers. Only explicit actions can start work.
 * Commits to the local store are serialized. Superseded requests cannot publish results. */
export class TravelSession {
  private state = initialTravelState();
  private listeners = new Set<() => void>();
  private current?: AbortController;
  private writes = Promise.resolve();
  private locked = false;
  private lostEdit = false;
  private replyChosen = false;
  private loading?: Promise<void>;

  constructor(public maps: MapServices, private readonly store: JournalStore) {
    // Guide replies and phrase meanings follow the interface language until
    // the traveler picks another one. Existing answers keep their language.
    subscribeLocale(() => {
      const followed = !this.replyChosen && !this.state.answers.length && !this.state.job;
      const trip = currentTrip(this.state.journal);
      this.patch({ error: undefined, notice: undefined, ...(followed ? { reply: getLocale(), phrases: undefined, plan: undefined,
        ...(!trip && this.state.spoken === getLocale() ? { spoken: localLanguage() } : {}) } : {}) });
    });
  }
  /** Adding Web services after same-origin discovery must not interrupt editing. */
  enableMapServices(services: MapServices) {
    if (services.renderer !== this.maps.renderer || this.maps.provider) return;
    this.maps = services;
    this.patch({});
  }
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private patch(change: Partial<TravelState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach(listener => listener());
  }
  load() {
    if (!this.loading) this.loading = this.read();
    return this.loading;
  }
  private async read() {
    try {
      const stored = await this.store.read();
      if (this.state.ready) return; // A reset finished while the disk read was pending.
      this.replaceStoredJournal(stored);
    } catch {
      if (this.state.ready) return;
      this.locked = true;
      this.patch({ ready: true, storageError: msg('Cannot read saved trips. Changes will stay in memory until you reset travel data.') });
    }
  }
  /** The storage adapter calls this only after local writes have drained.
   * Discard transient locations and invalidate every in-flight operation.
   * Never enqueue a write in response to another window's write. */
  replaceStoredJournal(data: string | null) {
    const journal = readJournal(data);
    this.cancel();
    const previous = this.state;
    this.locked = false;
    this.state = initialTravelState();
    const keepDrafts = data !== null && previous.journal.selected === journal.selected && previous.journal.day === journal.day;
    const error = this.lostEdit ? t('Trips changed in another tab. Your edit was not saved. The latest trips are shown.') : undefined;
    this.lostEdit = false;
    this.patch({ ready: true, journal, error, spoken: localLanguage(currentTrip(journal)),
      ...(keepDrafts ? { drafts: { ...previous.drafts, saved: false }, reply: previous.reply } : {}) });
  }
  private persist(journal: Journal, clear = false, merged = false) {
    if (!this.state.ready) throw new Error(t('Wait for your trips to load.'));
    if (this.store.prepare && !merged && !clear) journal = this.store.prepare(this.state.journal, journal);
    this.patch({ journal });
    this.writes = this.writes.then(async () => {
      try {
        if (clear) {
          await this.store.remove();
          this.locked = false;
        } else if (!this.locked) {
          await this.store.write(JSON.stringify(journal));
        } else return;
        this.lostEdit = false;
        if (this.state.journal === journal) this.patch({ storageError: undefined });
      } catch (error) {
        this.lostEdit = error instanceof JournalConflict;
        this.patch({ storageError: this.lostEdit
          ? msg('Trips changed in another tab. This edit was not saved. Reload to see the latest trips.')
          : clear ? msg('Could not erase saved travel data. Try again.')
          : msg('Not saved. Check device storage before closing the app.') });
      }
    });
  }
  flush() { return this.writes; }
  clearAll() {
    this.cancel();
    this.loading = Promise.resolve();
    this.patch({ ...initialTravelState(), ready: true, error: undefined, notice: undefined,
      phrases: undefined, comparison: undefined, plan: undefined });
    this.persist(emptyJournal(), true);
  }
  cancel = () => {
    this.current?.abort();
    this.current = undefined;
    if (this.state.job) this.patch({ job: undefined });
  };
  clearFeedback = () => this.patch({ notice: undefined, error: undefined });
  report(error: unknown) { this.patch({ error: travelError(error), notice: undefined }); }
  private async work(job: Job, task: (signal: AbortSignal) => Promise<Partial<TravelState>>, timeoutMs = job === 'locating' ? 20000 : 90000) {
    this.cancel();
    const controller = new AbortController();
    this.current = controller;
    this.patch({ job, error: undefined, notice: undefined });
    const timeout = setTimeout(() => {
      if (controller === this.current) {
        this.cancel();
        this.patch({ error: t('The request timed out. Try again or use manual entry.') });
      }
    }, timeoutMs);
    // Native geolocation, search and on-device generation can outlive their
    // AbortSignal. Settle the UI action even if the provider never calls back.
    let stop!: () => void;
    const cancelled = new Promise<void>(resolve => { stop = resolve; });
    controller.signal.addEventListener('abort', stop, { once: true });
    try {
      if (controller.signal.aborted) return false;
      const change = await Promise.race([task(controller.signal), cancelled]);
      if (!change || controller.signal.aborted) return false;
      this.patch(change);
      return true;
    } catch (error) {
      if (!controller.signal.aborted) this.report(error);
      return false;
    } finally {
      controller.signal.removeEventListener('abort', stop);
      clearTimeout(timeout);
      if (controller === this.current) {
        this.current = undefined;
        this.patch({ job: undefined });
      }
    }
  }
  private select(journal: Journal, options: { reset?: boolean; notice?: string; merged?: boolean } = {}) {
    this.cancel();
    const previous = this.state;
    const trip = currentTrip(journal);
    const newContext = options.reset || journal.selected !== previous.journal.selected || journal.day !== previous.journal.day;
    const focused = previous.focus;
    const keepFocus = focused.kind !== 'stop' || currentRoute(journal)?.stops.some(s => s.id === focused.id);
    const languageChanged = trip?.language !== currentTrip(previous.journal)?.language;
    const preserveDraft = options.merged && (newContext || languageChanged)
      && (previous.drafts.question || previous.drafts.place || previous.drafts.situation);
    const before = currentRoute(previous.journal);
    const after = currentRoute(journal);
    const legs = newContext || !before || !after ? [] : matchingLegs(before, after, previous.legs);
    const oldStop = focused.kind === 'stop' ? before?.stops.find(s => s.id === focused.id) : undefined;
    const newStop = focused.kind === 'stop' ? after?.stops.find(s => s.id === focused.id) : undefined;
    const scheduleChanged = (focused.kind === 'stop' || focused.kind === 'trip') && before && after
      && (before.start !== after.start || before.mode !== after.mode || before.stops.length !== after.stops.length
        || before.stops.some((s, i) => {
          const t = after.stops[i];
          return s.id !== t.id || s.name !== t.name || s.visitedAt !== t.visitedAt || s.departAt !== t.departAt || s.minutes !== t.minutes || s.at !== t.at
            || s.via !== t.via || s.transfer !== t.transfer || s.coordinate?.latitude !== t.coordinate?.latitude
            || s.coordinate?.longitude !== t.coordinate?.longitude;
        }));
    const changedStop = oldStop?.name !== newStop?.name || oldStop?.scene !== newStop?.scene
      || oldStop?.coordinate?.latitude !== newStop?.coordinate?.latitude
      || oldStop?.coordinate?.longitude !== newStop?.coordinate?.longitude;
    this.patch({
      error: undefined, notice: preserveDraft ? t('Your trip changed on another device. Check the new context before sending your draft.') : options.notice,
      results: [], pinCenter: undefined, pinOverview: false, legs, comparison: undefined, plan: undefined,
      ...(scheduleChanged || changedStop ? { answers: [], phrases: undefined } : {}),
      ...(changedStop ? { scene: newStop?.scene ?? 'sightseeing' } : {}),
      ...(!keepFocus || newContext || languageChanged ? {
        ...(newContext || languageChanged ? { drafts: preserveDraft ? {
          ...emptyDrafts(), question: previous.drafts.question, place: previous.drafts.place,
          situation: previous.drafts.situation, customizing: previous.drafts.customizing,
        } : emptyDrafts() } : {}),
        focus: { kind: 'trip' }, answers: [], phrases: undefined, scene: 'sightseeing',
        spoken: localLanguage(trip),
      } : {}),
    });
    this.persist(journal, false, options.merged);
  }
  /** A conditional native sync commit shares the same serialized writer as local edits.
   * Keep a newer in-memory change and retry the merge if a request raced the user. */
  acceptSyncedJournal(expected: Journal, journal: Journal) {
    if (!this.state.ready || this.state.job || this.state.storageError || this.locked || this.state.journal !== expected) return false;
    if (JSON.stringify(expected) === JSON.stringify(journal)) return true;
    const selected = currentTrip(expected);
    if (JSON.stringify(selected) === JSON.stringify(currentTrip(journal)) && expected.day === journal.day)
      this.persist(journal, false, true);
    else this.select(journal, { merged: true });
    return true;
  }
  selectTrip(id: string, day = 0) {
    const trip = this.state.journal.trips.find(t => t.id === id);
    if (trip) this.select(putTrip(this.state.journal, trip, day), { reset: true });
  }
  selectDay(day: number) {
    if (currentTrip(this.state.journal)?.days[day] && day !== this.state.journal.day)
      this.select({ ...this.state.journal, day });
  }
  addTrip(trip: Trip) { this.select(putTrip(this.state.journal, trip, 0), { reset: true }); }
  saveTrip(input: TripDraft, editing: boolean, first?: Place) {
    const journal = this.state.journal;
    const previous = editing ? currentTrip(journal) : undefined;
    const trip = buildTrip(input, previous);
    if (trip.completed && trip.firstDate > today() && (!previous?.completed || trip.firstDate !== previous.firstDate))
      throw new Error(t('A completed trip cannot start in the future.'));
    if (!editing && first) {
      trip.days[0].stops = [buildStop({ ...first, scene: 'sightseeing', minutes: 60, note: '' })];
    }
    this.select(putTrip(journal, trip, previous ? journal.day : 0), { reset: true });
  }
  deleteTrip(id: string) { this.select(removeTrip(this.state.journal, id), { reset: true }); }
  private updateDay(fn: (day: Day) => Day, notice?: string) {
    const { journal } = this.state;
    const trip = currentTrip(journal);
    if (!trip) throw new Error(t('Create a trip first.'));
    const before = trip.days[journal.day];
    const updated = reconcileTransfers(before, validateDay(fn(before)));
    const days = trip.days.map((day, index) => index === journal.day ? updated.day : day);
    if (updated.cleared) notice = sentences([notice, t('Travel times cleared for changed connections.')]);
    this.select(putTrip(journal, { ...trip, days }, journal.day), { notice });
  }
  setDay(start: string, mode: Transport) {
    this.updateDay(day => ({ ...day, start, mode }));
  }
  saveStop(draft: StopDraft, id?: string, toDay = this.state.journal.day, connectionEntered = false, afterId?: string) {
    const { journal } = this.state;
    const trip = currentTrip(journal);
    if (!trip?.days[toDay]) throw new Error(t('Create a trip and choose a day first.'));
    const stop = buildStop(draft, id);
    const original = id ? trip.days[journal.day].stops.find(s => s.id === id) : undefined;
    if (id && (!original || original.skipped)) throw new Error(t('This stop is no longer on the route.'));
    if (original?.visitedAt) {
      stop.visitedAt = original.visitedAt;
      stop.visitNote = original.visitNote;
    }
    const moving = !!id && toDay !== journal.day;
    if (original?.departAt !== undefined && !moving) stop.departAt = original.departAt;
    let cleared = false;
    const days = trip.days.map((day, index) => {
      if (index === toDay) {
        const sameSlot = id && !moving && (afterId === undefined || stopPosition(day, id) === afterId);
        const stops = [...day.stops];
        if (sameSlot) stops[stops.findIndex(s => s.id === id)] = stop;
        else {
          if (id && !moving) stops.splice(stops.findIndex(s => s.id === id), 1);
          if (afterId === START_OF_DAY) stops.unshift(stop);
          else if (afterId) {
            const anchor = stops.findIndex(s => s.id === afterId && !s.skipped);
            if (anchor < 0) throw new Error(t('The preceding stop changed. Choose another position.'));
            stops.splice(anchor + 1, 0, stop);
          } else stops.push(stop);
        }

        const slot = stops.indexOf(stop);
        const from = stops.slice(0, slot).reverse().find(s => !s.skipped);
        const bypass = from !== stops[slot - 1];
        if (!from || (moving && !connectionEntered && stop.transfer !== undefined)) {
          cleared = stop.transfer !== undefined;
          stop.transfer = undefined;
          stop.via = undefined;
        }
        if (from && bypass && stop.transfer !== undefined && (connectionEntered || !id))
          stop.transferFrom = from.id;
        else if (original && sameSlot && !connectionEntered) {
          // An edit to the place or note must not erase a time hidden by a skip.
          if (!from && bypass) stop.via = original.via;
          if (bypass || original.transferFrom) stop.transfer = original.transfer;
          if (stop.transfer !== undefined) stop.transferFrom = original.transferFrom;
        }
        const updated = reconcileTransfers(day, validateDay({ ...day, stops }), connectionEntered ? stop.id : undefined);
        cleared ||= !!updated.cleared;
        return updated.day;
      }
      if (index === journal.day && id) {
        const updated = reconcileTransfers(day, { ...day, stops: day.stops.filter(s => s.id !== id) });
        cleared ||= !!updated.cleared;
        return updated.day;
      }
      return day;
    });
    this.select(putTrip(journal, { ...trip, days }, toDay), {
      notice: cleared ? t('Travel times cleared for changed connections.') : undefined,
    });
  }
  removeStop(id: string) {
    this.updateDay(day => ({ ...day, stops: day.stops.filter(s => s.id !== id) }));
  }
  markStop(id: string, status: 'visited' | 'pending' | 'skipped', now = new Date()) {
    const stop = currentDay(this.state.journal)?.stops.find(s => s.id === id);
    if (!stop || (status === 'visited' && stop.visitedAt) || (status === 'skipped' && stop.skipped)) return;
    const updated = { ...stop };
    delete updated.skipped;
    delete updated.visitedAt;
    delete updated.visitNote;
    delete updated.departAt;
    if (status === 'visited') {
      if (!Number.isFinite(+now)) throw new Error(t('Check the device clock and try again.'));
      updated.visitedAt = today(now) + 'T' + clockLabel(now.getHours() * 60 + now.getMinutes());
    } else if (status === 'skipped') updated.skipped = true;
    this.updateDay(day => ({ ...day, stops: day.stops.map(s => s.id === id ? updated : s) }));
  }
  saveFootprint(input: FootprintDraft, id?: string, now = new Date()) {
    const { journal } = this.state;
    const record = buildFootprint(input, id);
    if (record.date > today(now)) throw new Error(t('Choose today or an earlier visit date.'));
    if (id && !journal.footprints.some(v => v.id === id)) throw new Error(t('This footprint is no longer available.'));
    const footprints = id ? journal.footprints.map(v => v.id === id ? record : v) : [record, ...journal.footprints];
    this.persist({ ...journal, footprints });
  }
  removeFootprint(id: string) {
    const { journal } = this.state;
    this.persist({ ...journal, footprints: journal.footprints.filter(v => v.id !== id) });
  }
  /** Editing history must not switch the open itinerary or day. */
  recordVisit(tripId: string, id: string, fields?: { date: string; time: string; note: string }, now = new Date()) {
    const { journal } = this.state;
    const { day, trip, stop } = findStop(journal, tripId, id);
    const updated = { ...stop };
    if (fields) {
      if (!validDate(fields.date) || fields.date < '1900-01-01' || fields.date > today(now))
        throw new Error(t('Choose today or an earlier visit date.'));
      if (!validTime(fields.time)) throw new Error(t('Enter a 24-hour time (HH:MM).'));
      updated.visitedAt = fields.date + 'T' + fields.time;
      updated.visitNote = textField(fields.note, 1000, msg('visit note')) || undefined;
    } else {
      delete updated.visitedAt;
      delete updated.visitNote;
      delete updated.departAt;
    }
    const days = trip.days.map((d, i) => i !== day ? d : { ...d, stops: d.stops.map(s => s.id === id ? updated : s) });
    const trips = journal.trips.map(t => t.id === tripId ? { ...trip, days } : t);
    this.select({ ...journal, trips });
  }
  moveStop(index: number, by: number) {
    this.updateDay(day => replaceRoute(day, moveItem(day.stops.filter(s => !s.skipped), index, index + by)));
  }
  adjustDeparture(id: string, time: string, dayOffset: number) {
    this.updateDay(day => withDeparture(day, id, time, dayOffset));
  }
  makeNext(id: string) {
    const day = currentDay(this.state.journal);
    if (!day) return;
    const pending = day.stops.filter(s => !s.skipped && !s.visitedAt);
    const index = pending.findIndex(s => s.id === id);
    if (index <= 0) return;
    const order = moveItem(pending, index, 0);
    let next = 0;
    this.updateDay(d => ({ ...d, stops: d.stops.map(s => s.skipped || s.visitedAt ? s : order[next++]) }));
  }
  applyOrder(order = this.state.plan?.order) {
    if (!order) throw new Error(t('Request a new order first.'));
    this.updateDay(day => arrangeDay(day, order), t('Updated your order. Check the new connections.'));
  }
  pinSuggestion(index: number, place: Place) {
    const plan = this.state.plan;
    if (!plan?.suggestions[index] || !this.state.results.includes(place) || !validCoordinate(place.coordinate)) return;
    const suggestions = plan.suggestions.map((stop, i) => i !== index ? stop : {
      ...stop, source: place.source, name: place.name.slice(0, 120), address: place.address?.slice(0, 250), coordinate: place.coordinate,
    });
    this.patch({ plan: { ...plan, suggestions }, results: [], notice: undefined });
  }
  applyPlan(stops: StopDraft[]) {
    if (!stops.length) return;
    this.updateDay(day => ({ ...day, stops: [...day.stops, ...stops.map(s => buildStop(s))] }),
      plural(stops.length, 'Added {n} stop. Confirm its location and opening time before visiting.',
        'Added {n} stops. Confirm each location and opening time before visiting.'));
  }
  dismissPlan() { this.cancel(); this.patch({ plan: undefined, results: [], error: undefined, notice: undefined }); }
  // Hand off only the typed question. The Guide keeps its own reply language,
  // location, draft and search preference and waits for an explicit submission.
  stageGuideQuestion(source: string): string | undefined {
    const question = source.trim();
    if (!question) return;
    if (question.length > 1200) return t('Shorten the question to 1,200 characters before opening it in Guide.');
    const existing = this.state.drafts.question.trim();
    if (existing && existing !== question) return t('Finish or clear your draft in Guide first.');
    if (!existing) this.editDraft({ question });
  }

  editDraft(values: Partial<TravelState['drafts']>) {
    this.patch({ drafts: { ...this.state.drafts, ...values } });
  }
  setFocus(focus: Focus) {
    this.cancel();
    const stop = focus.kind === 'stop' ? currentRoute(this.state.journal)?.stops.find(s => s.id === focus.id) : undefined;
    this.patch({ focus, answers: [], phrases: undefined, error: undefined, notice: undefined, results: [],
      ...(stop ? { scene: stop.scene, drafts: { ...this.state.drafts, saved: false } } : {}) });
  }
  setReply(reply: LanguageCode) { this.replyChosen = true; this.cancel(); this.patch({ reply, answers: [], phrases: undefined, plan: undefined }); }
  setSpoken(spoken: LanguageCode) { this.cancel(); this.patch({ spoken, phrases: undefined }); }
  setScene(scene: Scene) { this.cancel(); this.patch({ scene, phrases: undefined }); }
  setSearch(search: boolean) { this.cancel(); this.patch({ search, error: undefined }); }
  clearChat() { this.cancel(); this.patch({ answers: [], error: undefined }); }
  resetModel(previous?: AISettings, next?: AISettings) {
    if (previous && next) {
      const from = activeModel(previous);
      const to = activeModel(next);
      if (from.endpoint === to.endpoint && from.apiKey === to.apiKey && from.apiFormat === to.apiFormat
        && from.modelName === to.modelName && previous.inference.mode === next.inference.mode
        && searchCredential(previous) === searchCredential(next)) return;
    }
    // Never replay old messages automatically to a new provider.
    this.cancel();
    this.patch({ answers: [], plan: undefined, phrases: undefined, error: undefined, search: false });
  }
  saveDialogue(dialogue: Dialogue) {
    const { journal, spoken, scene } = this.state;
    const existing = journal.saved.find(item => item.language === spoken && sameDialogue(item, dialogue));
    if (existing) return this.removeDialogue(existing.id);
    const saved = { ...dialogue, id: newId(), language: spoken, scene,
      place: this.state.focus.kind === 'near' ? this.state.focus.name || t('Nearby') : focusLabel(this.state) };
    this.persist({ ...journal, saved: [saved, ...journal.saved] });
  }
  removeDialogue(id: string) {
    const { journal } = this.state;
    this.persist({ ...journal, saved: journal.saved.filter(s => s.id !== id) });
  }
  locate() {
    return this.work('locating', async signal => {
      const { point, area } = await this.maps.locate(signal);
      if (!validCoordinate(point)) throw new Error(t('Location unavailable. Enter a city or neighborhood instead.'));
      const coarse = { latitude: Number(point.latitude.toFixed(2)), longitude: Number(point.longitude.toFixed(2)) };
      let name = area;
      if (!name && this.maps.area && !signal.aborted) {
        // A slow reverse lookup cannot stop the user from using the coordinates.
        name = await optionalMapLookup(signal, 3500, child => this.maps.area!(coarse, child));
      }
      return { focus: { kind: 'near', name: name?.trim().slice(0, 150) || '', point }, answers: [], phrases: undefined, results: [] };
    });
  }
  clearPlaces() {
    this.cancel();
    this.patch({ results: [], pinCenter: undefined, pinOverview: false, comparison: undefined, error: undefined });
  }
  async footprintLocation() {
    let pin: string | undefined;
    const done = await this.work('locating', async signal => {
      const fix = await this.maps.locate(signal, 'progress');
      if (!reliableFix({ point: fix.point, accuracy: fix.accuracy ?? Infinity, timestamp: fix.timestamp ?? Date.now() }, Date.now()))
        throw new Error(t('The location is too approximate. Try again or add a map pin.'));
      pin = pickedPin(fix.point);
      return { results: [] };
    });
    return done ? pin : undefined;
  }
  pickOnMap(pin: string, day?: number, area?: string) {
    this.clearPlaces();
    return this.work('finding', async signal => {
      const trip = currentTrip(this.state.journal);
      if (!this.maps.renderer) throw new Error(t('Check map availability.'));
      if (day === undefined) {
        const point = parseCoordinate(pin);
        if (point) return { pinCenter: point };
        // Start from the typed area when available. An independent footprint
        // must never inherit the current trip or silently ask for GPS.
        if (area?.trim() && this.maps.search) {
          try {
            const places = await this.maps.search(area.trim(), undefined, signal);
            const pinCenter = places.find(place => validCoordinate(place.coordinate))?.coordinate;
            if (pinCenter) return { pinCenter };
          } catch (error) { if (signal.aborted) throw error; }
        }
        return { pinOverview: true };
      }
      if (!trip) throw new Error(t('Choose a trip and check map availability.'));
      // An explicit pin takes precedence. A previous stop or the destination is
      // a useful starting area. This editor never requests the device location.
      const point = (p: Place) => mapPoint(p, this.maps.renderer);
      const previous = trip.days[day]?.stops.slice().reverse().find(point);
      const existing = parseCoordinate(pin) || mapPoint(previous, this.maps.renderer);
      if (existing) return { pinCenter: existing };
      const otherDay = mapPoint(trip.days.flatMap(d => d.stops).find(point), this.maps.renderer);
      if (otherDay) return { pinCenter: otherDay };
      if (this.maps.search) {
        try {
          const matches = await this.maps.search(trip.destination, undefined, signal);
          const pinCenter = matches.find(place => validCoordinate(place.coordinate))?.coordinate;
          if (pinCenter) return { pinCenter };
        } catch (error) {
          if (this.maps.renderer !== 'maplibre' || signal.aborted) throw error;
        }
      }
      if (this.maps.renderer === 'maplibre') return { pinOverview: true };
      throw new Error(t('Cannot center the map. Find a place by name or enter a pin.'));
    });
  }
  findPlaces(terms: string, forStop = false, areaOverride?: string) {
    this.patch({ results: [] });
    return this.work('finding', async signal => {
      const { journal, focus } = this.state;
      const day = currentRoute(journal);
      const selected = !forStop && focus.kind === 'stop' ? day?.stops.find(s => s.id === focus.id) : undefined;
      const center = !forStop && focus.kind === 'near' ? focus.point : mapPoint(selected, this.maps.renderer);
      const area = forStop ? areaOverride ?? currentTrip(journal)?.destination : tripContext(this.state).area;
      const query = [terms.trim(), center ? '' : area].filter(Boolean).join(', ');
      if (!query) throw new Error(t('Enter a place name or category.'));
      if (!this.maps.search) throw new Error(t('Place search is unavailable. Add a map pin or enter the place manually.'));
      const category = !forStop && placeCategory(terms, true);
      const results = cleanPlaces(category && this.maps.nearby && (center || area)
        ? await this.maps.nearby(category, area ?? '', center, signal, 'manual')
        : await this.maps.search(query, center, signal), this.maps.provider);
      return { results, notice: results.length ? undefined : t('No matches. Try a street address or save the place manually.') };
    });
  }
  generate(kind: GuideRequest['kind'], prompt: string, settings: AISettings) {
    const state = this.state;
    const planning = kind === 'plan' || kind === 'arrange';
    const ctx = tripContext(state, planning);
    if (kind === 'arrange') ctx.nearbyKm = nearbyDistances(currentRoute(state.journal)?.stops ?? []);
    if (planning && !currentTrip(state.journal)) throw new Error(t('Create a trip before suggesting a day.'));
    if (planning) this.patch({ plan: undefined, results: [] });
    const question = prompt.trim() || (kind === 'arrange' ? 'Arrange my stops to reduce backtracking.' : kind === 'plan' ? 'Suggest a relaxed day of highlights.' :
      kind === 'phrases' ? 'Practice common ' + SCENES[state.scene].toLowerCase() + ' conversations.' : '');
    return this.work('generate', async signal => {
      let local: LocalResults = { places: [] };
      if (kind === 'ask' && question && !languageHelp(question) &&
          (state.results.length || walkingLimits(question) || (this.maps.nearby && nearbyIntent(question)))) {
        // Validate before contacting a map provider on behalf of an unusable Guide.
        guideProfile(settings, state.search);
        const anchor = state.focus;
        const stops = currentRoute(state.journal)?.stops ?? [];
        const index = anchor.kind === 'stop' ? stops.findIndex(stop => stop.id === anchor.id) : -1;
        const origin = anchor.kind === 'near' ? anchor.point : mapPoint(stops[index], this.maps.renderer);
        const onward = index >= 0 ? stops.slice(index + 1).find(stop => !stop.visitedAt) : undefined;
        this.patch({ job: 'finding' });
        local = await guidePlaces(this.maps, question, state.results, ctx.area, origin,
          mapPoint(onward, this.maps.renderer) ? onward : undefined, signal);
        if (signal.aborted) return {};
        // A strict time limit needs actual directions. Never ask a model to
        // invent a substitute if there is no qualifying route.
        if (local.limits && !local.places.length) throw new Error(guideLookupLabel(local.lookup, this.maps.provider));
        ctx.candidates = guideCandidates(local.places, origin);
        ctx.onward = local.onward;
        ctx.lookup = local.lookup;
        ctx.limits = local.limits;
      }
      const result = await runGuide({ kind, prompt: question, context: ctx, language: state.reply,
        phraseLanguage: state.spoken, scene: state.scene, search: state.search, history: state.answers },
      settings, signal, job => { if (!signal.aborted) this.patch({ job }); });
      if (kind === 'ask') {
        const matched = local.places.filter(place => result.places.includes(place.name) &&
          local.places.filter(p => p.name === place.name).length === 1);
        const drafts = this.state.drafts;
        return { answers: [...state.answers, { ...result, matched, lookup: local.lookup, onward: local.onward }].slice(-10),
          ...(drafts.question === prompt ? { drafts: { ...drafts, question: '' } } : {}) };
      }
      if (planning) return { plan: result };
      const drafts = this.state.drafts;
      return { phrases: result, ...(drafts.situation === prompt ? { drafts: { ...drafts, customizing: false } } : {}) };
    });
  }
  async routeDay() {
    const day = currentRoute(this.state.journal);
    if (!day || day.stops.length < 2 || !this.maps.route || !this.maps.modes.length) return;
    const legs: TravelState['legs'] = [];
    this.patch({ comparison: undefined, legs: [] });
    return this.work('routing', async signal => {
      let missing = 0;
      let unsupported = 0;
      let failed = 0;
      // Serial requests bound provider load and preserve the exact user-defined order.
      for (let i = 1; i < day.stops.length && !signal.aborted; i++) {
        const from = mapPoint(day.stops[i - 1], this.maps.renderer);
        const to = mapPoint(day.stops[i], this.maps.renderer);
        const mode = day.stops[i].via || day.mode;
        if (!from || !to) { missing++; continue; }
        if (!this.maps.modes.includes(mode)) { unsupported++; continue; }
        try {
          const leg = checkedLeg(await this.maps.route!(from, to, mode, signal));
          if (signal.aborted) return {};
          legs[i - 1] = leg;
          this.patch({ legs: [...legs] });
        } catch (error) {
          if (error instanceof MapServiceUnavailable) return { legs, notice: travelError(error) };
          failed++;
        }
      }
      const notice = sentences([missing && t('Add pins to unlocated stops.'), unsupported && t('Open Apple Maps for unsupported modes.'),
        failed && t('Some routes are unavailable. Check in Maps or enter travel time.')]);
      return { legs, notice: notice || t('Updated with {name} estimates.', { name: this.maps.provider ?? t('map') }) };
    });
  }
  compare(index: number, fromHere = false) {
    const day = currentRoute(this.state.journal);
    const start = mapPoint(day?.stops[index], this.maps.renderer);
    const to = mapPoint(day?.stops[fromHere ? index : index + 1], this.maps.renderer);
    if (!to || !(fromHere ? this.maps.canLocate : start) || !this.maps.route || !this.maps.modes.length) return;
    this.patch({ comparison: { index, fromHere, routes: {} } });
    return this.work(fromHere ? 'locating' : 'comparing', async signal => {
      // Use this fix only as a route origin. It must not replace the user's Guide area or enter the journal.
      const from = fromHere ? (await this.maps.locate(signal)).point : start;
      if (signal.aborted) return {};
      if (!from || !validCoordinate(from)) throw new Error(t('Location unavailable. Check directions in Maps.'));
      if (fromHere) this.patch({ job: 'comparing' });
      const routes: Comparison['routes'] = {};
      for (const mode of this.maps.modes) {
        if (signal.aborted) break;
        try { routes[mode] = checkedLeg(await this.maps.route!(from, to, mode, signal)); }
        catch (error) {
          if (error instanceof MapServiceUnavailable) return { comparison: { index, fromHere, routes }, notice: travelError(error) };
          routes[mode] = null;
        }
        if (!signal.aborted) this.patch({ comparison: { index, fromHere, routes: { ...routes } } });
      }
      const noResults = !Object.values(routes).some(Boolean);
      return { comparison: { index, fromHere, routes }, notice: noResults ?
        (fromHere ? t('No live routes here. Check directions in Apple Maps.') : t('No live routes here. Try Apple Maps or enter a travel time.')) : undefined };
    }, 90000);
  }
  manualConnection(index: number, mode: Transport, text: string) {
    const stop = currentRoute(this.state.journal)?.stops[index + 1];
    if (!stop) throw new Error(t('Choose two consecutive stops.'));
    if (!/^[0-9]{1,4}$/.test(text.trim())) throw new Error(t('Enter travel time in minutes.'));
    this.saveStop({ ...stop, via: mode, transfer: Number(text) }, stop.id, this.state.journal.day, true);
  }
  useMode(index: number, mode: Transport) {
    const { comparison, legs, journal } = this.state;
    const stop = currentRoute(journal)?.stops[index + 1];
    if (!stop) return;
    const route = comparison?.index === index && !comparison.fromHere ? comparison.routes[mode] : undefined;
    const updated = [...legs];
    updated[index] = route === null ? undefined :
      route ?? (mode === stopMode(stop, currentRoute(journal)!) ? legs[index] : undefined);
    this.saveStop({ ...stop, via: mode, transfer: undefined }, stop.id, journal.day, true);
    this.patch({ legs: updated });
  }
}

export function canAdd(state: TravelState) {
  const day = currentDay(state.journal);
  return !!day && day.stops.length < MAX_STOPS;
}
export const stopMode = (stop: Stop, day: Day) => stop.via ?? day.mode;
