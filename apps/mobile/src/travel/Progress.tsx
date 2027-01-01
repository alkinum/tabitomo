import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Crosshair, LocateFixed, Navigation, Plus } from 'lucide-react-native';
import { t,
  type Place, type Transport, canAdd, currentDay, currentTrip, ideaLabel, navigationURL, nearbyEditor, PlanMonitor,
} from '@tabitomo/core';
import { Button, openExternal, useTravel } from './ui';

function Navigate({ place, mode, quiet }: { place: Place; mode: Transport; quiet?: boolean }) {
  const { s, state, travel, theme } = useTravel();
  const url = navigationURL(place, currentTrip(state.journal)!.destination, mode);
  return <Pressable accessibilityRole="link" accessibilityLabel={t('Navigate to {place}', { place: place.name })}
    onPress={() => openExternal(url, travel)}
    style={({ pressed }) => [s.button, quiet ? s.quiet : s.filled, pressed && s.pressed]}>
    <Navigation size={16} color={quiet ? theme.accentStrong : '#fff'} />
    <Text style={[s.buttonText, quiet ? s.linkText : s.primaryText]}>{t('Navigate')}</Text>
  </Pressable>;
}

export function Progress({ date, covered }: { date: string; covered: boolean }) {
  const { s, state, travel, edit } = useTravel();
  const [monitor] = useState(() => PlanMonitor.forDay(travel, date));
  useSyncExternalStore(monitor.subscribe, monitor.snapshot);
  const { width, fontScale } = useWindowDimensions();
  const small = width / fontScale < 365;
  const day = currentDay(state.journal)!;
  const view = monitor.view(day, date, state.legs);
  const { next, nearby, match, idea, adjust } = view;
  useEffect(() => {
    const change = (value: string) => monitor.setVisible(!covered && value === 'active');
    change(AppState.currentState);
    const subscription = AppState.addEventListener('change', change);
    return () => { subscription.remove(); monitor.setVisible(false); };
  }, [monitor, covered]);
  useEffect(() => { if (!view.canLocate) monitor.setTracking(false); }, [monitor, view.canLocate]);

  return <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>
    <View style={[s.line, { flexWrap: 'wrap', rowGap: 0, minHeight: 44 }]}>
      <Text accessibilityLiveRegion="polite" style={s.note}>{view.label}</Text>
      {adjust && !next && <Button quiet title={t('Adjust times')} onPress={() => edit(adjust)} />}
      {view.canLocate && <Button quiet icon={view.tracking ? LocateFixed : Crosshair}
        title={view.tracking ? t('Stop using location') : t('Use location')} onPress={() => monitor.setTracking(!view.tracking)} />}
    </View>
    {next && <View style={{ gap: 5, paddingBottom: 12 }}>
      <View style={small ? [s.compact, { alignItems: 'flex-start' }] : s.line}>
        <View accessible accessibilityLiveRegion="polite" style={[{ gap: 3 }, !small && s.grow]}>
          <Text style={s.note}>{view.title} · {next.route}</Text>
          <Text style={[s.h3, !small && { fontSize: 19 }]}>{next.stop.name}</Text>
          <Text style={s.note}>{next.timing}</Text>
        </View>
        <Navigate place={next.stop} mode={next.mode} />
      </View>
      {view.locating && <Text style={s.note}>{t('Finding your location…')}</Text>}
      {view.issue && <Text accessibilityRole="alert" style={s.note}>{view.issue}</Text>}
      {view.etaLabel && <Text accessibilityLiveRegion="polite" style={s.note}>{view.etaLabel}</Text>}
      {(adjust || view.canCheck || idea) && <View style={[s.wrap, { columnGap: 18, rowGap: 0 }]}>
        {adjust && <Button quiet title={t('Adjust times')} onPress={() => edit(adjust)} />}
        {view.canCheck && <Button quiet disabled={view.checking} onPress={() => void monitor.checkEta(next)}
          title={view.etaLabel && !view.checking ? t('Refresh ETA') : t('Check ETA')} />}
        {idea && <Button quiet disabled={view.searching} onPress={() => void monitor.findNearby(idea.category)} title={ideaLabel(idea.category)} />}
      </View>}
      {view.searchLabel && <Text accessibilityLiveRegion="polite" style={s.note}>{view.searchLabel}</Text>}
      {nearby && <View style={s.rule}>
        <Text style={s.note}>{t('Also nearby')} · {nearby.location!.distance}</Text>
        <Text style={s.h3}>{nearby.stop.name}</Text>
        <View style={[s.wrap, { columnGap: 18, rowGap: 0 }]}>
          <Navigate place={nearby.stop} mode={nearby.mode} quiet />
          <Button quiet title={t('Make next stop')} onPress={() => travel.makeNext(nearby.stop.id)} />
        </View>
      </View>}
      {match && idea && <View style={s.rule}>
        <Text style={s.note}>{t('Nearby')} · {match.distance}</Text>
        <Text style={s.h3}>{match.place.name}</Text>
        {!!match.place.address && <Text style={s.note}>{match.place.address}</Text>}
        <View style={[s.wrap, { columnGap: 18, rowGap: 0 }]}>
          <Navigate place={match.place} mode="walking" quiet />
          {canAdd(state) && <Button quiet icon={Plus} title={t('Add to day')} onPress={() => edit(nearbyEditor(day, match.place, idea))} />}
        </View>
      </View>}
    </View>}
    <View style={s.divider} />
  </View>;
}
