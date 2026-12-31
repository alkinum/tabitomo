import { useState } from 'react';
import { Keyboard, Pressable, Switch, Text, View } from 'react-native';
import { ArrowUpRight, Check, ChevronRight, Crosshair, Map as MapIcon, MapPin, Pencil, Plus, Search } from 'lucide-react-native';
import {
  departureDates, departureFields, departureNow, departurePreview, departureStop,
  changeDay, changePosition, placementOptions, START_OF_DAY, stopPosition, connectionTiming, currentDay, currentRoute, currentTrip, fastestMode, dayOptions, directionsFromHere, routeLabel, durationLabel, focusLabel, planPreview, MAX_STOPS, MODES, MODE_LIST, SCENES,
  stopDraft, stopEditor, removeStopDescription, stopFields, stopMode, tripDates, tripDraft, tripFields, type Place, type Transport, type TravelEditor,
} from '@tabitomo/core';
import { PinPicker, Remove, SheetSubmit } from './FormControls';
import { History, FootprintForm, VisitForm } from './History';
import { DateField } from './DateField';
import { AiAction, AiOptions, Button, Input, Language, MapsLink, modeIcon, openExternal, Pick, Sources, useTravel } from './ui';

export function Editors({ editor }: { editor: TravelEditor }) {
  switch (editor.kind) {
    case 'trip': return <TripForm editing={editor.editing} first={editor.first} area={editor.area} recording={!!editor.from} />;
    case 'trips': return <Trips />;
    case 'history': return <History initial={editor.view} />;
    case 'footprint': return <FootprintForm editor={editor} />;
    case 'visit': return <VisitForm editor={editor} />;
    case 'day': return <DayForm />;
    case 'departure': return <DepartureForm editor={editor} />;
    case 'stop': return <StopForm editor={editor} />;
    case 'leg': return <LegForm index={editor.index} fromHere={editor.fromHere} />;
    case 'context': return <ContextForm />;
    case 'draft': return <Draft nearby={editor.nearby} />;
  }
}
function useCommit() {
  const { travel, close } = useTravel();
  return (action: () => void) => {
    try { action(); close(); } catch (error) { travel.report(error); }
  };
}
function Trips() {
  const { s, theme, state, travel, close, edit } = useTravel();
  return <>
    {state.journal.trips.map(trip =>
      <Pressable key={trip.id} accessibilityRole="button" accessibilityLabel={trip.destination}
        onPress={() => { travel.selectTrip(trip.id); close(); }}
        style={({ pressed }) => [s.list, pressed && s.pressed]}>
        <View style={s.grow}><Text style={s.h3}>{trip.destination}</Text><Text style={s.note}>{tripDates(trip)}</Text></View>
        {trip.id === state.journal.selected ? <Check color={theme.accentStrong} size={18} /> : <ChevronRight color={theme.travelMuted} size={18} />}
      </Pressable>)}
    <Button quiet title="Travel history" onPress={() => edit({ kind: 'history' })} />
    <Button primary title="New trip" icon={Plus} onPress={() => edit({ kind: 'trip', editing: false })} />
  </>;
}

function TripForm({ editing, first, area, recording }: { editing: boolean; recording: boolean; first?: Place; area?: string }) {
  const { go, state, travel, s } = useTravel();
  const trip = editing ? currentTrip(state.journal) : undefined;
  const [form, set] = useState(() => tripFields(trip, area, recording));
  const commit = useCommit();
  return <>
    {first && <Text style={s.note}>First stop · {first.name}</Text>}
    <Input autoCorrect={false} title="Destination" value={form.destination} placeholder="City, region or trip name"
      maxLength={100} change={destination => set({ ...form, destination })} />
    <View style={s.inputRow}>
      <View style={[s.grow, { flex: 1.7 }]}><DateField title="First day" mode="date" value={form.firstDate}
        change={firstDate => set({ ...form, firstDate })} /></View>
      <View style={s.grow}><Input title="Days" value={form.dayCount} keyboardType="number-pad" maxLength={2}
        change={dayCount => set({ ...form, dayCount })} /></View>
    </View>
    <Language title="Local language" value={form.language} change={language => set({ ...form, language })} />
    {(trip || recording) && <>
      {!recording && <View style={s.setting}>
        <Text style={s.body}>Trip completed</Text>
        <Switch accessibilityLabel="Trip completed" value={form.completed} onValueChange={completed => set({ ...form, completed })} />
      </View>}
      <Input title="Trip notes" multiline maxLength={1600} placeholder="What would you like to remember?"
        value={form.memory} change={memory => set({ ...form, memory })} />
    </>}
    <Text style={s.note}>{recording ? 'This trip will be saved as completed. You can add visits later.' : 'Times use your destination’s local clock.'}</Text>
    <SheetSubmit save={() => commit(() => { travel.saveTrip(tripDraft(form), editing, first); if (first) go('plan'); })} />
    {trip && <Remove title="Delete trip" description={'Delete all days and linked visits in ' + trip.destination + '? Saved conversations will stay in Phrases.'}
      action={() => commit(() => travel.deleteTrip(trip.id))} />}
  </>;
}
function DayForm() {
  const { state, travel, s } = useTravel();
  const day = currentRoute(state.journal)!;
  const [start, setStart] = useState(day.start);
  const [mode, setMode] = useState(day.mode);
  const commit = useCommit();
  return <>
    <DateField title="Start time" mode="time" value={start} change={setStart} />
    <Pick<Transport> title="Default travel mode" value={mode} options={MODES} change={setMode} />
    <Text style={s.note}>Each leg can have its own travel mode. Fixed bookings keep their time.</Text>
    <SheetSubmit save={() => commit(() => travel.setDay(start, mode))} />
  </>;
}
function DepartureForm({ editor }: { editor: Extract<TravelEditor, { kind: 'departure' }> }) {
  const { state, travel, s } = useTravel();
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
  return <>
    <Text style={s.h3}>Leave {origin?.name}</Text>
    <View style={s.inputRow}>
      <DateField mode="time" optional title="Depart at" value={time}
        change={value => set({ ...fields, time: value })} />
      {!!departureNow(editor.date) && <Button title="Now" onPress={setCurrentTime} />}
    </View>
    <Pick title="Departure date" value={String(dayOffset)} options={departureDates(editor.date)}
      change={value => set({ ...fields, dayOffset: Number(value) })} />
    {origin?.departAt !== undefined && !!time && <Button quiet title="Restore planned departure"
      onPress={() => set({ ...fields, time: '' })} />}
    {!time && <Text style={s.note}>Using the planned departure.</Text>}
    <View style={s.card}>{preview?.changes.map((row, i) =>
      <View key={row.id} style={[s.listRow, !!i && s.divider]}>
        <View style={s.grow}><Text style={s.h3}>{row.name}</Text>
          <Text style={[s.detail, row.late && s.danger]}>{row.detail}</Text></View>
      </View>)}</View>
    {preview?.incomplete && <Text style={s.note}>Earliest arrivals exclude missing travel times.</Text>}
    <SheetSubmit save={() => commit(() => travel.adjustDeparture(editor.id, time, dayOffset))} />
  </>;
}

function StopForm({ editor }: { editor: Extract<TravelEditor, { kind: 'stop' }> }) {
  const { s, theme, state, travel } = useTravel();
  const trip = currentTrip(state.journal)!;
  const [form, set] = useState(() => stopFields(editor.stop, state.journal.day,
    editor.afterId ?? stopPosition(trip.days[state.journal.day], editor.id)));
  const patch = (change: Partial<typeof form>) => set(current => ({ ...current, ...change }));
  const commit = useCommit();
  const choose = (place: Place) => {
    const next = stopFields({ ...editor.stop, ...place }, form.day);
    patch({ pin: next.pin, source: place.source, name: next.name, address: next.address }); travel.clearPlaces();
  };
  if (state.pinCenter) return <PinPicker center={state.pinCenter} confirm={pin => {
    patch({ pin, source: undefined }); travel.clearPlaces();
  }} />;
  const dayNames = Object.fromEntries(dayOptions(trip).map(day => [String(day.value), day.name]));
  const positions = placementOptions(trip.days[form.day], editor.id);
  const canMove = Object.keys(positions).length > 1;
  const incoming = canMove && form.afterId !== START_OF_DAY;
  return <>
    <View style={s.inputRow}>
      <View style={s.grow}><Input autoCorrect={false} title="Place name" placeholder="Museum, hotel, café…" value={form.name}
        maxLength={120} change={name => patch({ name })} /></View>
      {!!travel.maps.search && <Button title="Find pin" icon={Search} disabled={!form.name.trim() && !form.address.trim()}
        onPress={() => { Keyboard.dismiss(); void travel.findPlaces(form.name || form.address, true); }} />}
    </View>
    {state.results.map((place, i) => <Pressable accessibilityRole="button" accessibilityLabel={place.name} key={i}
      onPress={() => choose(place)} style={({ pressed }) => [s.list, pressed && s.pressed]}>
      <MapPin size={17} color={theme.accentStrong} />
      <View style={s.grow}><Text style={s.h3}>{place.name}</Text><Text style={s.note}>{place.address}</Text></View>
    </Pressable>)}
    <Input autoCorrect={false} title="Address" placeholder="Optional" value={form.address} maxLength={250} change={address => patch({ address })} />
    <Input title="Map pin" placeholder="Latitude, longitude (optional)" value={form.pin} autoCorrect={false}
      autoCapitalize="none" change={pin => patch({ pin, source: undefined })} />
    {!!travel.maps.renderer && <Button quiet title="Pick on map" icon={MapIcon} disabled={!!state.job}
      onPress={() => { Keyboard.dismiss(); void travel.pickOnMap(form.pin, form.day); }} />}
    <View style={s.inputRow}>
      {trip.days.length > 1 && <View style={s.grow}><Pick title="Day" value={String(form.day)} options={dayNames} change={v => set(changeDay(form, Number(v)))} /></View>}
      <View style={s.grow}><Pick title="Scene" value={form.scene} options={SCENES} change={scene => patch({ scene })} /></View>
    </View>
    <View style={s.inputRow}>
      <View style={s.grow}><Input title="Stay (min)" keyboardType="number-pad" maxLength={4} value={form.minutes}
        change={minutes => patch({ minutes })} /></View>
      <View style={[s.grow, { flex: 1.3 }]}><DateField title="Fixed time" value={form.at} optional mode="time" change={at => patch({ at })} /></View>
    </View>
    {canMove && <Pick title={editor.id ? 'Move after' : 'Add after'} value={form.afterId}
      options={positions} change={value => set(changePosition(form, value))} />}
    {incoming && <View style={s.inputRow}>
      <View style={s.grow}><Pick<Transport | ''> title="Arrive by" value={form.via} options={{ '': 'Day default', ...MODES }}
        change={via => patch({ via })} /></View>
      <View style={s.grow}><Input title="Travel (min)" keyboardType="number-pad" maxLength={4} placeholder="Optional"
        value={form.transfer} change={transfer => patch({ transfer, enteredTime: true })} /></View>
    </View>}
    <Input title="Notes" value={form.note} placeholder="Tickets, meet-up point…" maxLength={600} multiline change={note => patch({ note })} />
    <SheetSubmit save={() => commit(() => travel.saveStop(stopDraft(form), editor.id, form.day, form.enteredTime, form.afterId))} />
    {editor.id && <Remove title="Delete stop" description={removeStopDescription(editor.stop)}
      action={() => commit(() => travel.removeStop(editor.id!))} />}
  </>;
}

function LegForm({ index, fromHere = false }: { index: number; fromHere?: boolean }) {
  const { s, theme, travel, state, edit } = useTravel();
  const [details, setDetails] = useState<Transport>();
  const commit = useCommit();
  const day = currentRoute(state.journal)!;
  const destination = currentTrip(state.journal)!.destination;
  const from = day.stops[index];
  const to = day.stops[fromHere ? index : index + 1];
  const active = stopMode(to, day);
  const [manual, setManual] = useState(false);
  const [modeChoice, chooseMode] = useState(active);
  const [minutes, setMinutes] = useState(to.transfer?.toString() || '');
  const routes = state.comparison?.index === index && state.comparison.fromHere === fromHere ? state.comparison.routes : undefined;
  const fastest = !state.job && fastestMode(routes);
  const available = !!travel.maps.modes.length && (fromHere ? travel.maps.canLocate : from.coordinate) && to.coordinate;
  if (manual) return <>
    <Text style={s.h3}>{fromHere ? 'My location' : from.name} → {to.name}</Text>
    <Pick<Transport> title="Travel mode" value={modeChoice} options={MODES} change={chooseMode} />
    <Input title="Travel (min)" keyboardType="number-pad" maxLength={4} value={minutes} change={setMinutes} placeholder="Minutes" />
    <Button title="Save travel time" primary disabled={!minutes.trim()}
      onPress={() => commit(() => travel.manualConnection(index, modeChoice, minutes))} />
    <Button quiet title="Show travel options" onPress={() => setManual(false)} />
  </>;
  return <>
    <Text style={s.h3}>{fromHere ? 'My location' : from.name} → {to.name}</Text>
    {available && <Button title="Compare travel times" primary disabled={!!state.job} onPress={() => void travel.compare(index, fromHere)} />}
    <Text style={s.note}>{available ? 'Live estimates are for leaving now. Check departures and transfers in Apple Maps.'
      : fromHere ? 'Choose a mode to open directions from your current location in Apple Maps.'
      : travel.maps.modes.length ? 'Add pins to both stops for live estimates, or check directions in Apple Maps.'
      : 'Check times in Apple Maps or enter a duration to include it in your day.'}</Text>
    {!fromHere && to.transfer !== undefined && <Text style={s.note}>Choosing a mode replaces your manual {durationLabel(to.transfer)}.</Text>}
    <View style={s.card}>{MODE_LIST.map((mode, i) => {
      const Icon = modeIcon[mode];
      const route = routes?.[mode] !== undefined ? routes[mode] : !fromHere && mode === active ? state.legs[index] : undefined;
      const timing = !fromHere && route ? connectionTiming(day, state.legs, index, route) : undefined;
      const description = routeLabel(route, mode === active ? to.transfer : undefined, fromHere);
      return <View key={mode} style={[{ marginLeft: 14, paddingRight: 14 }, !!i && s.divider]}>
        <View style={s.row}>
          <Pressable accessibilityRole={fromHere ? 'link' : 'button'}
            accessibilityLabel={fromHere ? MODES[mode] + ' from here' : MODES[mode]}
            accessibilityState={fromHere ? {} : { selected: mode === active }}
            onPress={() => fromHere ? openExternal(directionsFromHere(to, destination, mode), travel) : commit(() => travel.useMode(index, mode))}
            style={({ pressed }) => [s.row, s.grow, { minHeight: 56, paddingVertical: 12 }, pressed && s.pressed]}>
            <Icon size={19} color={theme.accentStrong} />
            <View style={s.grow}>
              <Text style={s.h3}>{MODES[mode]}{fastest === mode && ' · Fastest'}</Text>
              {!!description && <Text style={s.note}>{description}</Text>}
              {timing && <Text style={[s.note, timing.late && s.danger]}>{timing.text}</Text>}
            </View>
            {fromHere ? <ArrowUpRight color={theme.accentStrong} size={16} /> :
              mode === active && <Check color={theme.accentStrong} size={16} />}
          </Pressable>
          {!fromHere && <MapsLink quiet title="Maps" destination={destination} places={[from, to]} mode={mode} />}
        </View>
        {!!route?.steps?.length && <>
          <Button quiet title={details === mode ? 'Hide directions' : route.name || 'Directions'} onPress={() => setDetails(details === mode ? undefined : mode)} />
          {details === mode && route.steps.map((step, i) => <Text key={i} style={[s.detail, { marginBottom: 8 }]}>{i + 1}. {step}</Text>)}
        </>}
      </View>;
    })}</View>
    {fromHere ? <MapsLink quiet title="View place in Maps" places={[to]} destination={destination} /> :
      <Button icon={Pencil} title="Enter travel time" onPress={() => { travel.cancel(); setManual(true); }} />}
    {!!travel.maps.renderer && !to.coordinate && <Button quiet title={'Add a pin for ' + to.name} onPress={() => edit(stopEditor(to))} />}
    {!fromHere && !!travel.maps.renderer && !from.coordinate && <Button quiet title={'Add a pin for ' + from.name} onPress={() => edit(stopEditor(from))} />}
  </>;
}

function ContextForm() {
  const { state, travel, s, close } = useTravel();
  const [area, setArea] = useState(state.focus.kind === 'area' ? state.focus.name : '');
  const trip = currentTrip(state.journal);
  const day = currentRoute(state.journal);
  return <>
    <Input autoCorrect={false} title="City or neighborhood" maxLength={150} placeholder="Gion, Kyoto" value={area} change={setArea} />
    <Button primary title="Use area" disabled={!area.trim()} onPress={() => {
      travel.setFocus({ kind: 'area', name: area.trim() }); close();
    }} />
    {travel.maps.canLocate && <Button title="Use current location" icon={Crosshair} disabled={!!state.job} onPress={async () => {
      if (await travel.locate()) close();
    }} />}
    <Text style={s.note}>Current area · {focusLabel(state)}. Changing area starts a fresh conversation.</Text>
    <Button icon={MapPin} title={trip ? trip.destination + ' · Day ' + (state.journal.day + 1) : 'Clear location'}
      selected={state.focus.kind === 'trip'} onPress={() => { travel.setFocus({ kind: 'trip' }); close(); }} />
    {day?.stops.map((stop, i) => <Button key={stop.id} title={i + 1 + '. ' + stop.name}
      selected={state.focus.kind === 'stop' && state.focus.id === stop.id}
      onPress={() => { travel.setFocus({ kind: 'stop', id: stop.id }); close(); }} />)}
  </>;
}

function Draft({ nearby = false }: { nearby?: boolean }) {
  const { state, travel, settings, s, theme, close } = useTravel();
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
  return <>
    <Text style={s.h3}>{trip.destination} · Day {state.journal.day + 1}</Text>
    {!nearby && <>
      {currentRoute(state.journal)!.stops.length >= 2 && <View style={s.row}>
        <Button grow title="New stops" disabled={!remaining} selected={!arrange} onPress={() => changeMode(false)} />
        <Button grow title="My stops" selected={arrange} onPress={() => changeMode(true)} />
      </View>}
      <Input title="What would make a good day?" maxLength={1200} value={prompt} change={setPrompt} multiline
        placeholder={arrange ? 'Start at the station and keep walks short…' : 'A slow morning, a food market and an easy riverside walk…'} />
      <AiOptions />
      <AiAction title={arrange ? 'Arrange my stops' : 'Suggest stops'} onPress={ask} />
    </>}
    {preview && <>
      {!!result?.answer && <Text style={s.body}>{result.answer}</Text>}
      {!!preview.distanceChange && <Text style={s.comparison}>{preview.distanceChange}</Text>}
      {preview.rows.map(({ stop, selected, detail, conflict }, i) => <View key={i} style={{ gap: 6 }}>
        <Pressable accessibilityRole={arrange ? 'text' : 'checkbox'} accessibilityState={arrange ? {} : { checked: selected }}
          disabled={arrange} onPress={() => toggle(i)}
          style={({ pressed }) => [s.list, !arrange && selected && s.selected, pressed && s.pressed]}>
          <View style={s.grow}>
            <Text style={s.h3}>{arrange ? (i + 1) + '. ' : ''}{stop.name}</Text>
            <Text style={[s.note, conflict && s.danger]}>{detail}</Text>
            {!arrange && !!stop.note && <Text style={s.note}>{stop.note}</Text>}
          </View>
          {!arrange && selected && <Check color={theme.accentStrong} size={17} />}
        </Pressable>
        {!arrange && !!travel.maps.search && selected && <Button quiet icon={MapPin} disabled={!!state.job}
          title={stop.coordinate ? stop.address || 'Change pin' : 'Find pin'} onPress={() => lookup(i, stop.name)} />}
        {pin === i && state.results.map((place, n) => <Pressable accessibilityRole="button" key={n}
          onPress={() => travel.pinSuggestion(i, place)} style={({ pressed }) => [s.list, pressed && s.pressed]}>
          <MapPin size={17} color={theme.accentStrong} />
          <View style={s.grow}><Text style={s.h3}>{place.name}</Text><Text style={s.note}>{place.address}</Text></View>
        </Pressable>)}
      </View>)}
      {result && <Sources result={result} />}
      <Text style={s.note}>{preview.hint} {!arrange && remaining + ' spaces left.'}</Text>
      {arrange ? <Button primary title={preview.unchanged ? 'Already in this order' : 'Apply order'}
        disabled={preview.unchanged || !!state.job} onPress={() => commit(() => travel.applyOrder(preview.order))} /> :
        <Button primary title={'Add selected (' + preview.selected.length + ')'}
          disabled={!preview.selected.length || remaining < preview.selected.length || !!state.job}
          onPress={() => commit(() => travel.applyPlan(preview.selected))} />}
      {nearby && <Button title="Keep current order" onPress={close} />}
    </>}
  </>;
}
