import { useMemo, useState, useSyncExternalStore } from 'react';
import { Keyboard, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { ChevronRight, Crosshair, Map as MapIcon, MapPin, Plus } from 'lucide-react-native';
import { plural, getLocale, t,
  coordinateLabel, findStop, footprintDraft, footprintEditor, footprintFields, historyList,
  historyMonths, historyView, monthKeys, today, tripDates, visitFields, watchLocalDay,
  type HistoryEditor, type HistoryView, type VisitRecord,
} from '@tabitomo/core';
import { SystemSegments } from './controls';
import { DateField } from './DateField';
import { PinPicker, Remove, SheetSubmit } from './FormControls';
import { TripMap } from './platform';
import { Button, Input, Pick, useTravel } from './ui';

export function History({ initial }: { initial?: HistoryView }) {
  const { state, travel, edit, close, s, theme } = useTravel();
  const [view, set] = useState(() => initial ?? historyView());
  const current = useSyncExternalStore(watchLocalDay, today);
  const locale = getLocale();
  const { groups, count, limit, more, empty, isTrips, action, pins, years, filtered } =
    useMemo(() => ({ locale, ...historyList(state.journal, view, travel.maps.renderer, current) }), [state.journal, view, travel, current, locale]);
  const patch = (change: Partial<HistoryView>) => set({ ...view, limit: undefined, ...change });
  const open = (entry?: VisitRecord) => edit(footprintEditor(view, entry));
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 355;
  const stackTabs = width / fontScale < 250;
  return <>
    {SystemSegments && fontScale <= 1.4 ? <SystemSegments labels={[t('Trips'), t('Footprints')]} selection={isTrips ? 0 : 1}
      disabled={[]} style={{ height: 44 }} onSelect={({ nativeEvent }) => patch({ tab: nativeEvent.index ? 'footprints' : 'trips' })} />
      : <View style={stackTabs ? s.compact : s.row}>
        <Button grow={!stackTabs} selected={isTrips} title={t('Trips')} onPress={() => patch({ tab: 'trips' })} />
        <Button grow={!stackTabs} selected={!isTrips} title={t('Footprints')} onPress={() => patch({ tab: 'footprints' })} />
      </View>}
    {(years.length > 0 || filtered) && <>
      <Input hiddenTitle title={t('Search history')} maxLength={120} autoCorrect={false} clearButtonMode="while-editing"
        placeholder={isTrips ? t('Search trips and places') : t('Search places and notes')}
        value={view.query} change={query => patch({ query })} />
      <View style={narrow ? s.compact : s.row}>
        <Pick title={t('Year')} value={view.year} options={{ '': t('All years'), ...Object.fromEntries(years.map(y => [y, y])) }}
          order={['', ...years]} change={year => patch({ year })} />
        <Pick title={t('Month')} value={view.month} options={{ '': t('All months'), ...historyMonths() }} order={['', ...monthKeys]}
          change={month => patch({ month })} />
      </View>
    </>}
    <View style={[s.line, { flexWrap: 'wrap', rowGap: 0 }]}>
      <Text accessibilityLiveRegion="polite" style={s.note}>{count}</Text>
      {filtered && <Button quiet title={t('Reset')} onPress={() => set(historyView(view.tab))} />}
      <Button quiet title={action} icon={Plus} onPress={() => isTrips ? edit({ kind: 'trip', editing: false, from: view }) : open()} />
    </View>
    {!!pins.length && <>
      <Button icon={MapIcon} title={(view.map ? t('Hide map') : t('Show map')) + ' · ' + plural(pins.length, '{n} pin', '{n} pins')}
        onPress={() => { Keyboard.dismiss(); set({ ...view, map: !view.map }); }} />
      {view.map && <View style={s.card}><TripMap places={pins} onStop={index => open(pins[index])} /></View>}
    </>}
    {!groups.length && <Text style={s.detail}>{empty}</Text>}
    {groups.map(group => <View style={s.compact} key={group.title}>
      <Text accessibilityRole="header" style={s.h3}>{group.title}</Text>
      <View style={s.card}>{group.items.map((row, i) =>
        <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={row.title}
          accessibilityValue={{ text: [row.detail, row.note].filter(Boolean).join(', ') }}
          onPress={() => {
            if (row.record) open(row.record);
            else if (row.tripId) { travel.selectTrip(row.tripId, row.day); close(); }
          }} style={({ pressed }) => [s.listRow, !!i && s.divider, pressed && s.pressed]}>
          <View style={[s.grow, { gap: 3 }]}>
            <Text style={s.h3}>{row.title}</Text><Text style={s.detail}>{row.detail}</Text>
            {!!row.note && <Text numberOfLines={2} style={s.note}>{row.note}</Text>}
          </View>
          <ChevronRight color={theme.travelMuted} size={17} />
        </Pressable>)}</View>
    </View>)}
    {more && <Button quiet title={t('Show more')} onPress={() => set({ ...view, limit: limit + 40 })} />}
  </>;
}

function When({ fields, patch, optional }: {
  fields: { date: string; time: string; note: string }; patch(change: Partial<typeof fields>): void; optional?: boolean;
}) {
  const { s } = useTravel();
  return <>
    <View style={s.inputRow}>
      <DateField mode="date" title={t('Visit date')} value={fields.date} change={date => patch({ date })} />
      <DateField mode="time" title={t('Visit time')} value={fields.time} optional={optional} change={time => patch({ time })} />
    </View>
    <Input title={t('Visit note')} value={fields.note} multiline maxLength={1000}
      placeholder={t('What do you remember?')} change={note => patch({ note })} />
  </>;
}

export function VisitForm({ editor }: { editor: Extract<HistoryEditor, { kind: 'visit' }> }) {
  const { state, travel, edit, close, s } = useTravel();
  const { trip, day, stop } = findStop(state.journal, editor.tripId, editor.id);
  const [form, set] = useState(() => visitFields(trip, day, stop));
  const save = (fields?: typeof form) => {
    try {
      travel.recordVisit(trip.id, stop.id, fields);
      if (editor.from) edit({ kind: 'history', view: editor.from });
      else close();
    } catch (error) { travel.report(error); }
  };
  return <>
    <View style={s.compact}>
      <Text style={s.h3}>{stop.name}</Text><Text style={s.detail}>{trip.destination} · {tripDates(trip)}</Text>
      {!!stop.address && <Text style={s.note}>{stop.address}</Text>}
    </View>
    <When fields={form} patch={values => set({ ...form, ...values })} />
    {editor.from && <Button quiet title={t('Open trip day')} onPress={() => { travel.selectTrip(trip.id, day); close(); }} />}
    {stop.visitedAt && <Remove title={t('Delete visit')} description={t('Remove the visit time and note? The stop will stay in the itinerary.')}
      action={() => save()} />}
    <SheetSubmit save={() => save(form)} />
  </>;
}

export function FootprintForm({ editor }: { editor: Extract<HistoryEditor, { kind: 'footprint' }> }) {
  const { state, travel, edit, s, theme } = useTravel();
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
    Keyboard.dismiss();
    const pin = await travel.footprintLocation();
    if (pin) patch({ pin, source: undefined, address: '' });
  };
  if (state.pinCenter || state.pinOverview) return <PinPicker center={state.pinCenter} back={t('Back to footprint')} confirm={pin => {
    patch({ pin, source: undefined, address: '' }); travel.clearPlaces();
  }} />;
  return <>
    <Input title={t('Place name')} autoCorrect={false} value={form.name} maxLength={120}
      placeholder={t('A shop, a trail or a landmark')} change={name => patch({ name })} />
    <View style={s.inputRow}>
      <View style={s.grow}><Input title={t('City or area')} value={form.area} maxLength={100} change={area => patch({ area })} /></View>
      {!!travel.maps.search && <Button title={t('Find pin')} disabled={!form.name.trim() || !!state.job} onPress={() => {
        Keyboard.dismiss(); void travel.findPlaces(form.name, true, form.area);
      }} />}
    </View>
    {state.results.map((place, i) => <Pressable accessibilityRole="button" accessibilityLabel={place.name} key={i} onPress={() => {
      patch({ name: place.name, address: place.address ?? '', pin: coordinateLabel(place.coordinate), source: place.source });
      travel.clearPlaces();
    }} style={({ pressed }) => [s.list, pressed && s.pressed]}>
      <MapPin size={17} color={theme.accentStrong} />
      <View style={s.grow}><Text style={s.h3}>{place.name}</Text><Text style={s.note}>{place.address}</Text></View>
    </Pressable>)}
    {!!form.address && <Text style={s.note}>{form.address}</Text>}
    <When fields={form} patch={patch} optional />
    <Input title={t('Map pin')} value={form.pin} placeholder={t('Latitude, longitude (optional)')} autoCorrect={false}
      change={pin => patch({ pin, source: undefined, address: '' })} />
    <View style={[s.wrap, { columnGap: 18, rowGap: 0 }]}>
      {travel.maps.canLocate && <Button quiet title={t('Use my location')} icon={Crosshair} disabled={!!state.job} onPress={() => void locate()} />}
      {!!travel.maps.renderer && <Button quiet icon={MapIcon} title={t('Pick on map')} disabled={!!state.job} onPress={() => {
        Keyboard.dismiss(); void travel.pickOnMap(form.pin, undefined, form.area);
      }} />}
    </View>
    {editor.id && <Remove title={t('Delete footprint')} description={t('Remove {place} from your footprints?', { place: form.name })} action={() => save(true)} />}
    <SheetSubmit save={() => save()} />
  </>;
}
