import { useEffect, useSyncExternalStore, useRef } from 'react';
import { Image, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import {
  ChevronDown, ChevronRight, ChevronUp, Circle, CircleCheck, Ellipsis, History, Map as MapIcon, Plus, Route,
} from 'lucide-react-native';
import {
  addDays, blankStop, canAdd, clockLabel, coverFor, currentDay, currentRoute, currentTrip, dayLabel, durationLabel, dayDirections,
  legDetail, MAX_STOPS, MODES, routeSummary, SAMPLES, sampleTrip, stopActions, stopEditor, stopMode, SUPPORTED_LANGUAGES,
  tripDates, progressCount, tripDayIndex, today, watchLocalDay, visitDetail, visitLabel, type StopAction, type Trip, type Visit,
} from '@tabitomo/core';
import { Progress } from './Progress';
import { TripMap } from './platform';
import { selectionFeedback } from '../NativeChrome';
import { SystemButton } from './controls';
import { art, Button, IconButton, MapsLink, modeIcon, PageHeading, useTravel } from './ui';

function HistoryButton() {
  const { edit } = useTravel();
  return <IconButton title="Travel history" symbol="clock.arrow.circlepath" appearance="glass" icon={History}
    onPress={() => edit({ kind: 'history' })} />;
}

function StartPlan() {
  const { s, travel, theme, edit } = useTravel();
  const { width, fontScale } = useWindowDimensions();
  const wide = width / fontScale >= 700;
  const large = fontScale > 1.35;
  const thumbnail = width < 370 ? 82 : 106;
  return <>
    <PageHeading title="Trips"><HistoryButton /></PageHeading>
    <Pressable accessibilityRole="button" accessibilityLabel="New trip" accessibilityHint="Choose a destination and dates"
      onPress={() => edit({ kind: 'trip', editing: false })}
      style={({ pressed }) => [s.card, s.pad, s.line, pressed && s.pressed]}>
      <View style={s.round}><Plus color="#fff" size={24} /></View>
      <View style={[s.grow, { gap: 3 }]}>
        <Text style={s.h3}>New trip</Text><Text style={s.note}>Choose a destination and dates</Text>
      </View>
      <ChevronRight color={theme.travelMuted} size={16} />
    </Pressable>
    <View style={[s.section, { marginTop: 4 }]}>
      <Text accessibilityRole="header" dynamicTypeRamp="title2" style={s.h2}>Day trips</Text>
      <View style={wide ? [s.row, { alignItems: 'stretch', gap: 16 }] : s.card}>
        {SAMPLES.map((item, i) => <Pressable key={item.city} accessibilityRole="button" accessibilityLabel={'Try ' + item.city}
          accessibilityHint={'Add a day trip with ' + item.places.length + ' stops'}
          onPress={() => travel.addTrip(sampleTrip(item))}
          style={({ pressed }) => [wide ? [s.card, s.grow] : [s.listRow, !!i && s.divider], large && { flexDirection: 'column', alignItems: 'stretch' }, pressed && s.pressed]}>
          <Image style={wide || large ? { width: '100%', height: wide ? Math.min(250, width * .225) : 160 } :
            { width: thumbnail, height: thumbnail, borderRadius: 12 }} source={art[coverFor(item.city)!]} />
          <View style={[s.compact, !large && s.grow, wide && { padding: 14 }]}>
            <Text style={wide ? s.h2 : s.h3}>{item.city}</Text>
            <Text style={s.detail}>{item.theme}</Text>
            {wide ? <View style={[s.rule, { gap: 12, marginTop: 10, paddingVertical: 14 }]}>
              {item.places.map(([name, , , , minutes]) => <View key={name} style={s.line}>
                <Text style={[s.body, s.grow]}>{name}</Text>
                <Text style={s.caption}>{durationLabel(minutes)}</Text>
              </View>)}
            </View> : <Text style={s.caption}>{item.places.length} stops</Text>}
          </View>
          {!large && !wide && <ChevronRight color={theme.travelMuted} size={16} />}
        </Pressable>)}
      </View>
      <Text style={[s.note, { marginHorizontal: 12 }]}>Choose a day trip to edit the stops and times.</Text>
    </View>
  </>;
}

function DayStrip({ trip }: { trip: Trip }) {
  const { state, travel, s } = useTravel();
  const strip = useRef<ScrollView>(null);
  const selected = state.journal.day;
  const todayIndex = tripDayIndex(trip);
  const anchors = useRef(new Map<number, number>());
  const reveal = (day: number) => {
    const x = anchors.current.get(day);
    if (x != null) strip.current?.scrollTo({ x: Math.max(x - 20, 0), animated: false });
  };
  useEffect(() => { reveal(selected); }, [selected]);
  return <ScrollView horizontal ref={strip} showsHorizontalScrollIndicator={false} style={s.wide}
    contentContainerStyle={[s.horizontal, s.inset]}>
    {trip.days.map((day, i) => <Pressable key={i} accessibilityRole="button" accessibilityLabel={'Day ' + (i + 1)}
      onLayout={e => { anchors.current.set(i, e.nativeEvent.layout.x); if (i === selected) reveal(i); }}
      accessibilityState={{ selected: selected === i }}
      accessibilityValue={{ text: dayLabel(addDays(trip.firstDate, i)) + ', ' + day.stops.length + (day.stops.length === 1 ? ' stop' : ' stops') }}
      onPress={() => travel.selectDay(i)}
      style={({ pressed }) => [s.day, selected === i && s.filled, pressed && s.pressed]}>
      <Text style={[s.h3, selected === i && { color: 'white' }]}>Day {i + 1}</Text>
      <Text style={[s.caption, selected === i && { color: 'white' }]}>{todayIndex === i ? 'Today' : dayLabel(addDays(trip.firstDate, i))}</Text>
    </Pressable>)}
  </ScrollView>;
}

function RouteCard({ preview, wide }: { preview: boolean; wide: boolean }) {
  const { s, theme, state, travel, edit } = useTravel();
  const { routeExpanded: expanded = preview || wide, mapVisible: showMap = preview } = state.drafts;
  const setShowMap = (mapVisible: boolean) => travel.editDraft({ mapVisible });
  const day = currentRoute(state.journal)!;
  const trip = currentTrip(state.journal)!;
  const { visits, departAt, missing, end, complete, travelMinutes, conflicts } = routeSummary(day, state.legs);
  const pins = day.stops.filter(stop => stop.coordinate).length;
  const { places, mode, fromHere, mixed, title } = dayDirections(day, trip.completed);
  const cover = coverFor(trip.destination);
  const Toggle = expanded ? ChevronUp : ChevronDown;
  const maps = !!travel.maps.renderer;
  const DefaultMode = modeIcon[day.mode];
  const start = departAt !== undefined ? 'Depart ' + clockLabel(departAt) : day.start;
  return <View style={s.card}>
    {expanded && (showMap && pins && maps ?
      <TripMap places={day.stops} legs={state.legs} onStop={i => edit(stopEditor(day.stops[i]))} /> :
      cover ? <Image style={s.cover} source={art[cover]} /> : null)}
    <View style={{ paddingHorizontal: 16, gap: 8, paddingVertical: 9 }}>
      <View style={[s.line, { flexWrap: 'wrap' }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Route & maps" accessibilityState={{ expanded }}
          onPress={() => travel.editDraft({ routeExpanded: !expanded })} style={({ pressed }) => [s.row, { minHeight: 44, flexShrink: 1 }, pressed && s.pressed]}>
          <Route size={20} color={theme.accentStrong} /><Text style={s.h3}>Route &amp; maps</Text>
          <Toggle size={15} color={theme.travelMuted} />
        </Pressable>
        <Button quiet title={MODES[day.mode]} label={'Day settings, ' + MODES[day.mode]} icon={DefaultMode} onPress={() => edit({ kind: 'day' })} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Edit start time" accessibilityValue={{ text: start + (end !== undefined ? ' – ' + clockLabel(end) : '') }} onPress={() => edit({ kind: 'day' })}
        style={({ pressed }) => [{ paddingBottom: 5, minHeight: 44, gap: 5 }, pressed && s.pressed]}>
        <Text style={s.time}>{start}{end !== undefined ? ' – ' + clockLabel(end) : ''}
          {complete ? '  ·  ' + durationLabel(travelMinutes) + (departAt !== undefined && !trip.completed ? ' travel left' : ' travel') : ''}</Text>
        <Text style={s.note}>{missing ? 'Excludes travel time for ' + missing + (missing === 1 ? ' leg' : ' legs') : 'Local time'}</Text>
        {conflicts > 0 && <Text style={[s.note, s.danger]}>{conflicts} fixed {conflicts === 1 ? 'stop needs' : 'stops need'} more time.</Text>}
      </Pressable>
      {expanded && <>
        {maps && pins > 0 && <View style={s.row}>
          <Button grow icon={MapIcon} title={showMap ? 'Hide map' : 'Show map'} onPress={() => setShowMap(!showMap)} />
          {pins > 1 && !!travel.maps.modes.length && <Button grow primary disabled={!!state.job} title="Check route" onPress={() => {
            setShowMap(true); void travel.routeDay();
          }} />}
        </View>}
        {visits.length > 0 && <MapsLink destination={trip.destination} places={places} mode={mode} fromHere={fromHere}
          title={title} />}
        {mixed && <Text style={s.note}>For mixed transport, open each leg separately.</Text>}
        {pins >= 3 && pins === visits.length && <Button quiet title="Group nearby stops" onPress={() => edit({ kind: 'draft', nearby: true })} />}
        {!pins && maps && <Text style={s.note}>Use Find pin when adding stops to see them on the map.</Text>}
        {visits.length > 1 && <Text style={s.note}>Tap a leg to compare travel options or enter your own duration.</Text>}
      </>}
    </View>
  </View>;
}

const symbols: Record<StopAction, string> = {
  directions: 'location', guide: 'safari', phrases: 'bubble.left.and.bubble.right', edit: 'pencil', up: 'arrow.up', down: 'arrow.down',
  next: 'arrow.up.to.line', skip: 'minus.circle', visit: 'shoeprints.fill',
};

function StopMenu({ visit: { stop }, index }: { visit: Visit; index: number }) {
  const { s, state, travel, edit, go, choose } = useTravel();
  const actions = stopActions(index, currentRoute(state.journal)!.stops);
  const title = 'More for ' + stop.name;
  const act = (id: string) => {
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
  if (SystemButton) return <SystemButton style={s.icon}
    configuration={JSON.stringify({ title, style: 'plain', symbol: 'ellipsis',
      items: actions.map(a => ({ ...a, symbol: symbols[a.id], separate: a.id === 'edit' })) })}
    onAction={({ nativeEvent }) => act(nativeEvent.id)} />;
  return <IconButton title={title} icon={Ellipsis} onPress={() => choose({ title: stop.name, current: '',
    choices: actions.map(a => ({ value: a.id, name: a.title, disabled: a.disabled })), change: act })} />;
}

function StopRow({ visit, index }: { visit: Visit; index: number }) {
  const { s, theme, state, travel, edit } = useTravel();
  const { width, fontScale } = useWindowDimensions();
  const large = width < 360 || fontScale > 1.15;
  const { stop } = visit;
  const day = currentRoute(state.journal)!;
  const mode = stopMode(stop, day);
  const trip = currentTrip(state.journal)!;
  const date = addDays(trip.firstDate, state.journal.day);
  const visited = visitLabel(stop, date, visit.actualDeparture);
  const reviewVisit = !!stop.visitNote || (!visited && (trip.completed || date < today()));
  const Icon = modeIcon[mode];
  return <View>
    {index > 0 && <Pressable accessibilityRole="button" accessibilityLabel={'Travel options to ' + stop.name}
      accessibilityValue={{ text: MODES[mode] + ', ' + legDetail(visit) }}
      style={({ pressed }) => [s.leg, s.divider, { marginLeft: large ? 50 : 113, borderBottomWidth: s.divider.borderTopWidth }, pressed && s.pressed]}
      onPress={() => edit({ kind: 'leg', index: index - 1 })}>
      <Icon size={17} color={theme.accentStrong} /><Text style={[s.note, s.grow]}><Text style={s.accent}>{MODES[mode]}</Text>  {legDetail(visit)}</Text>
      <ChevronRight color={theme.travelMuted} size={15} />
    </Pressable>}
    <View style={s.stop}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: !!visited }}
        accessibilityLabel={(stop.visitNote ? 'Edit visit, ' : visited ? 'Mark not visited, ' : 'Mark visited, ') + stop.name}
        onPress={() => {
          selectionFeedback();
          if (reviewVisit) edit({ kind: 'visit', id: stop.id, tripId: state.journal.selected! });
          else travel.markStop(stop.id, visited ? 'pending' : 'visited');
        }}
        style={({ pressed }) => [s.icon, { marginTop: -11 }, pressed && s.pressed]}>
        {visited ? <CircleCheck size={23} color={theme.accentStrong} /> : <Circle size={23} color={theme.travelMuted} />}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={'Edit ' + stop.name}
        accessibilityValue={{ text: [clockLabel(visit.arrival), visited ?? visitDetail(visit), stop.address, stop.note].filter(Boolean).join(', ') }}
        onPress={() => edit(stopEditor(stop))}
        style={({ pressed }) => [s.grow, { flexDirection: large ? 'column' : 'row', gap: large ? 4 : 10, minHeight: 44 }, pressed && s.pressed]}>
        <View style={large ? s.wrap : { width: 55, gap: 4 }}>
          <Text style={s.time}>{clockLabel(visit.arrival)}</Text>
          {large && <Text style={s.note}>{durationLabel(stop.minutes)}</Text>}
        </View>
        <View style={[!large && s.grow, { gap: 4 }]}>
          <Text style={[s.h3, !!visited && { color: theme.travelMuted, fontWeight: '500' }]}>{stop.name}</Text>
          <Text style={[s.note, visited ? s.accent : !!visit.conflict && s.danger]}>{visited ?? visitDetail(visit)}</Text>
          {!!stop.address && <Text numberOfLines={2} style={s.note}>{stop.address}</Text>}
          {!!stop.note && <Text numberOfLines={3} style={[s.detail, { marginTop: 2 }]}>{stop.note}</Text>}
        </View>
      </Pressable>
      <View style={{ marginTop: -11 }}><StopMenu visit={visit} index={index} /></View>
    </View>
  </View>;
}

export function Plan({ preview, covered }: { preview: boolean; covered: boolean }) {
  const { s, theme, state, travel, edit, wide } = useTravel();
  const trip = currentTrip(state.journal);
  const day = currentRoute(state.journal);
  useSyncExternalStore(watchLocalDay, today);
  if (!trip || !day) return <StartPlan />;
  const date = addDays(trip.firstDate, state.journal.day);
  const raw = currentDay(state.journal)!;
  const skipped = raw.stops.filter(s => s.skipped);
  const todayIndex = tripDayIndex(trip);
  const { visits } = routeSummary(day, state.legs);
  const add = () => edit({ kind: 'stop' as const, stop: blankStop() });
  return <>
    <View>
      <PageHeading title={trip.destination} label="Your trips" onTitle={() => edit({ kind: 'trips' })}>
        <HistoryButton />
        <IconButton title="Add stop" symbol="plus" appearance="primary" icon={Plus} disabled={!canAdd(state)} onPress={add} />
      </PageHeading>
      <Pressable accessibilityRole="button" accessibilityLabel="Edit trip"
        accessibilityValue={{ text: tripDates(trip) + ', ' + SUPPORTED_LANGUAGES[trip.language] }}
        onPress={() => edit({ kind: 'trip', editing: true })}
        style={({ pressed }) => [s.row, { minHeight: 44 }, pressed && s.pressed]}>
        <Text style={s.detail}>{tripDates(trip)} · {SUPPORTED_LANGUAGES[trip.language]}{trip.completed && ' · Completed'}</Text>
        <ChevronRight color={theme.travelMuted} size={14} />
      </Pressable>
      {trip.days.length > 1 && <DayStrip trip={trip} />}
    </View>
    <View style={wide ? s.itinerarySplit : { gap: 22 }}>
      <View style={wide && { flex: 2 }}>
        <RouteCard key={trip.id + state.journal.day} preview={preview} wide={wide} />
      </View>
      <View style={[{ gap: 6 }, wide && { flex: 3 }]}>
        <View style={[s.line, { flexWrap: 'wrap' }]}><Text accessibilityRole="header" style={s.h2}>Itinerary</Text>
          <View style={s.wrap}>
            {todayIndex >= 0 && todayIndex !== state.journal.day && <Button quiet title="Today" onPress={() => travel.selectDay(todayIndex)} />}
            {(canAdd(state) || visits.length > 1) && <Button quiet title="Plan with AI" onPress={() => edit({ kind: 'draft' })} />}
          </View>
        </View>
        <View style={s.card}>
          {trip.completed && <View style={[s.pad, s.compact]}>
            <Text style={s.note}>Completed · {progressCount(raw, true).label}</Text>
            {!!trip.memory && <Text style={s.body}>{trip.memory}</Text>}
          </View>}
          {!!raw.stops.length && !trip.completed && <Progress key={trip.id + ':' + date} date={date} covered={covered} />}
          {!raw.stops.length && <View style={s.empty}><Text style={s.h3}>No stops yet</Text>
            <Text style={[s.detail, { textAlign: 'center' }]}>Add a place, then set how long you’ll stay.</Text></View>}
          {visits.map((visit, index) => <StopRow key={visit.stop.id} visit={visit} index={index} />)}
          {skipped.map(stop => <View key={stop.id} style={[s.listRow, s.divider]}>
            <View style={s.grow}>
              <Text style={s.note}>Skipped{stop.at ? ' · ' + stop.at : ''}</Text>
              <Text style={[s.h3, { color: theme.travelMuted }]}>{stop.name}</Text>
            </View>
            <Button quiet title="Restore" label={'Restore ' + stop.name} onPress={() => travel.markStop(stop.id, 'pending')} />
          </View>)}
          {canAdd(state) ? <Pressable accessibilityRole="button" accessibilityLabel={raw.stops.length ? 'Add another stop' : 'Add first stop'}
            style={({ pressed }) => [s.listRow, s.divider, { justifyContent: 'flex-start' }, pressed && s.pressed]} onPress={add}>
            <Plus color={theme.accentStrong} size={19} /><Text style={[s.body, s.accent]}>Add stop</Text>
          </Pressable> : <Text style={[s.note, s.pad]}>This day has the maximum of {MAX_STOPS} stops.</Text>}
        </View>
      </View>
    </View>
  </>;
}
