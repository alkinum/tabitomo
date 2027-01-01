import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode,
} from 'react';
import { Keyboard, Platform, Pressable, ScrollView, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { CalendarDays, Check, ChevronDown, ChevronLeft, Cloud, Compass, Languages, MessagesSquare, Settings, X } from 'lucide-react-native';
import * as Speech from 'expo-speech';
import { t,
  editorAction, translationControl, sampleTrip, SAMPLES, travelTitle, TRAVEL_PAGES, TravelSession,
  type AISettings, type AppTheme, type TranslationService, type TravelEditor, type TravelPage,
} from '@tabitomo/core';
import { selectionFeedback, useNativePreferences } from '../NativeChrome';
import { mobileTravel } from './platform';
import { useTravelCloud } from './cloud';
import { Feedback, IconButton, OptionsList, TravelContext, type Options } from './ui';
import { checkTravelServices, sampleHistory } from './smoke';
import { travelStyles } from './style';
import { Plan } from './Plan';
import { Guide, Phrases } from './Companion';
import { Editors } from './Editors';
import { floatingTabs, pages, SystemTabs } from './controls';

const icons = { plan: CalendarDays, guide: Compass, phrases: MessagesSquare, translate: Languages };

interface Props {
  theme: AppTheme;
  page: TravelPage;
  onPage(page: TravelPage): void;
  settings: AISettings;
  onConnect(): void;
  task: TranslationService;
  onSettings(target?: TranslationService): void;
  keyboard: boolean;
  locked: boolean;
  covered: boolean;
  smoke?: string | null;
  cloudControls?: ReactNode;
  Sheet: ComponentType<{ visible: boolean; onClose(): void; panelStyle: StyleProp<ViewStyle>; children: ReactNode }>;
  sheetStyle: StyleProp<ViewStyle>;
  children: ReactNode;
}

export function TravelRoot({ theme, page, onPage, settings, task, onConnect, onSettings, keyboard, locked, covered,
  smoke, Sheet, sheetStyle, cloudControls, children }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 850 && fontScale <= 1.2;
  const { increaseContrast } = useNativePreferences();
  const s = useMemo(() => travelStyles(theme, width, fontScale, wide, increaseContrast),
    [theme, width, fontScale, wide, increaseContrast]);
  // Fixtures stay in memory, including when launched by URL on a phone with real trips.
  const travel = useMemo(() => !smoke?.startsWith('travel-') ? mobileTravel : new TravelSession(mobileTravel.maps, {
    async read() { return null; }, async write() {}, async remove() {},
  }), [smoke]);
  const state = useSyncExternalStore(travel.subscribe, travel.snapshot);
  const submit = useRef<(() => void) | undefined>(undefined);
  const [editor, setEditor] = useState<TravelEditor>();
  const [picker, choose] = useState<Options>();
  const [showCloud, setShowCloud] = useState(false);
  const inHistory = editor?.kind === 'history' && !!cloudControls;
  const cloudOpen = inHistory && showCloud;
  useTravelCloud(!smoke && travel === mobileTravel, (!!editor && editor.kind !== 'history') || !!picker || !!state.job || keyboard);
  const scroll = useRef<ScrollView>(null);
  const offsets = useRef<Partial<Record<TravelPage, number>>>({});
  const editorScroll = useRef<ScrollView>(null);
  const queuedSettings = useRef<(() => void) | undefined>(undefined);
  const close = () => {
    Keyboard.dismiss(); travel.cancel(); travel.clearPlaces(); setEditor(undefined); choose(undefined); setShowCloud(false);
  };
  const edit = (next: TravelEditor) => {
    Keyboard.dismiss(); travel.clearFeedback(); travel.clearPlaces(); choose(undefined); setEditor(next);
  };
  const go = (next: TravelPage) => {
    if (locked) return;
    if (next === page) { scroll.current?.scrollTo({ y: 0 }); return; }
    if (Platform.OS !== 'ios') selectionFeedback(); Keyboard.dismiss(); void Speech.stop();
    travel.cancel(); travel.clearPlaces(); travel.clearFeedback();
    onPage(next);
  };
  const openTarget = (next: TravelPage) => {
    offsets.current[next] = 0;
    go(next);
  };
  const present = (action: () => void) => {
    if (!editor && !picker) { Keyboard.dismiss(); action(); return; }
    queuedSettings.current = action;
    close();
  };
  useEffect(() => {
    if (editor || picker || !queuedSettings.current) return;
    const timer = setTimeout(() => {
      queuedSettings.current?.();
      queuedSettings.current = undefined;
    }, Platform.OS === 'ios' ? 420 : 0);
    return () => clearTimeout(timer);
  }, [editor, picker]);
  useEffect(() => {
    let active = true;
    void travel.load().then(() => {
      if (!active || !smoke?.startsWith('travel-') || smoke === 'travel-home') return;
      if (smoke === 'travel-sync') { setEditor({ kind: 'history' }); setShowCloud(true); return; }
      const history = sampleHistory(smoke, travel);
      if (history) { setEditor(history); return; }
      const trip = sampleTrip(SAMPLES[0]);
      travel.addTrip(trip);
      if (smoke.startsWith('travel-live')) {
        void checkTravelServices(travel, smoke === 'travel-live-options').then(() => {
          if (active && smoke === 'travel-live-options') setEditor({ kind: 'leg', index: 0 });
        });
      }
      if (smoke === 'travel-progress' || smoke === 'travel-adjust' || smoke === 'travel-map') {
        const [first, second, last] = trip.days[0].stops;
        travel.markStop(first.id, 'visited', new Date(trip.firstDate + 'T09:00:00'));
        if (smoke === 'travel-progress') travel.markStop(second.id, 'skipped');
        if (smoke === 'travel-adjust') {
          travel.saveStop({ ...last, at: '12:30' }, last.id);
          travel.adjustDeparture(first.id, '12:15', 0);
          setEditor({ kind: 'departure', id: first.id, date: trip.firstDate });
        }
      }
      if (smoke === 'travel-nearby') {
        travel.moveStop(2, -1);
        travel.manualConnection(0, 'walking', '12');
        setEditor({ kind: 'draft', nearby: true });
      }
      if (smoke === 'travel-phrases' || smoke === 'travel-guide')
        travel.setFocus({ kind: 'stop', id: trip.days[0].stops[2].id });
      if (smoke === 'travel-pin') {
        setEditor({ kind: 'stop', stop: trip.days[0].stops[1], id: trip.days[0].stops[1].id });
        void travel.pickOnMap('', 0);
      }
      if (smoke === 'travel-stop') setEditor({ kind: 'stop', stop: trip.days[0].stops[1], id: trip.days[0].stops[1].id });
      if (smoke === 'travel-here') setEditor({ kind: 'leg', index: 0, fromHere: true });
      if (smoke === 'travel-leg') setEditor({ kind: 'leg', index: 0 });
    });
    return () => { active = false; travel.cancel(); };
  }, [smoke, travel]);
  const lastSettings = useRef<AISettings | undefined>(undefined);
  useEffect(() => {
    travel.resetModel(lastSettings.current, settings);
    lastSettings.current = settings;
  }, [settings, travel]);
  useEffect(() => {
    if (state.error || state.pinCenter || state.pinOverview) editorScroll.current?.scrollTo({ y: 0 });
  }, [state.error, state.pinCenter, state.pinOverview]);
  useLayoutEffect(() => {
    offsets.current = {};
  }, [state.journal.selected, state.journal.day]);
  useLayoutEffect(() => {
    const y = offsets.current[page] ?? 0;
    scroll.current?.scrollTo({ y, animated: false });
  }, [page, state.journal.selected, state.journal.day]);
  const connect = () => present(onConnect);
  const configure = () => present(onSettings);
  const scrollTo = useCallback((y: number) => scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }), []);
  const control = translationControl(settings, task);
  const back = () => cloudOpen ? setShowCloud(false) : choose(undefined);
  const choosingPin = state.pinCenter || state.pinOverview;
  const from = editor && 'from' in editor && !choosingPin ? editor.from : undefined;
  const action = editor && !picker && !choosingPin && editorAction(editor);
  const tablet = Platform.OS === 'ios' && Platform.isPad && width >= 744;
  const tabs = (tablet || !keyboard) && <SystemTabs inline={tablet} canvas={theme.travelCanvas} page={page} go={go} locked={locked}><View style={s.tabs} accessibilityRole="tablist">
    {pages.map(key => {
      const Icon = icons[key];
      const selected = key === page;
      return <Pressable accessibilityRole="tab" accessibilityLabel={t(TRAVEL_PAGES[key])} key={key}
        accessibilityState={{ selected, disabled: locked }} disabled={locked} onPress={() => go(key)}
        style={({ pressed }) => [s.tab, selected && s.active, pressed && s.pressed]}>
        <Icon size={21} color={selected ? theme.accentStrong : theme.travelMuted} />
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[s.tabText, selected && s.accent]}>{t(TRAVEL_PAGES[key])}</Text>
      </Pressable>;
    })}
  </View></SystemTabs>;
  return <TravelContext.Provider value={{ s, theme, wide, travel, state, settings, edit, close, choose, configure, connect, go: openTarget, scrollTo, submit }}>
    <View style={[s.shell, (page === 'plan' || page === 'translate' || wide) && s.wideShell]}>
      {tablet && tabs}
      {page === 'translate' ? <>
        <View style={s.bar}>
          <Pressable accessibilityRole="button" accessibilityLabel={control.title}
            disabled={locked} onPress={() => control.target === 'setup' ? connect() : onSettings(control.target)} style={({ pressed }) => [s.model, pressed && s.pressed]}>
            <Text style={s.modelText} numberOfLines={1} maxFontSizeMultiplier={1.6}>{control.title}</Text>
            {control.target !== 'setup' && <ChevronDown size={15} color={theme.travelMuted} />}
          </Pressable>
          <IconButton title={t('Settings')} icon={Settings} symbol="gearshape" appearance="glass" disabled={locked} onPress={configure} />
        </View>
        {children}
      </> : <>
        {!editor && (state.job || state.error || state.notice || state.storageError) &&
          <View style={s.inset}><Feedback /></View>}
        <ScrollView key={page} ref={scroll} style={s.grow}
          onScroll={event => { offsets.current[page] = Math.max(0, event.nativeEvent.contentOffset.y); }}
          scrollEventThrottle={32} contentContainerStyle={[s.page, !keyboard && !tablet && floatingTabs(page) && { paddingBottom: 102 }]} keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
          {!state.ready ? <Text style={s.note}>{t('Opening your trips…')}</Text> :
            page === 'guide' ? <Guide /> : page === 'phrases' ? <Phrases /> : <Plan covered={covered || !!editor || !!picker} preview={smoke === 'travel-map' || smoke === 'travel-live'} />}
        </ScrollView>
      </>}
      {!tablet && tabs}
    </View>
    <Sheet visible={!!(editor || picker)} panelStyle={sheetStyle} onClose={close}>
      <View style={s.sheetHead}>
        {cloudOpen || (picker && editor) ? <IconButton title={t('Back')} icon={ChevronLeft} symbol="chevron.left" appearance="glass" onPress={back} />
          : from ? <IconButton title={t('Back')} icon={ChevronLeft} symbol="chevron.left" appearance="glass" onPress={() => edit({ kind: 'history', view: from })} />
          : <IconButton title={t('Close')} icon={X} symbol="xmark" appearance="glass" onPress={close} />}
        <Text accessibilityRole="header" style={[s.h3, s.grow, { textAlign: 'center' }]}>{cloudOpen ? t('iCloud for travel') : picker?.title || (choosingPin ? t('Choose a pin') : editor && travelTitle(editor))}</Text>
        {action ? <IconButton title={action} icon={Check} symbol="checkmark" appearance="primary"
          disabled={editor.kind === 'footprint' && !!state.job} onPress={() => submit.current?.()} /> :
          cloudOpen || (picker && editor) ? <IconButton title={t('Close')} icon={X} symbol="xmark" appearance="glass" onPress={close} /> :
          inHistory ? <IconButton title={t('Travel sync settings')} icon={Cloud} symbol="icloud" appearance="glass"
            onPress={() => { Keyboard.dismiss(); setShowCloud(true); }} /> : <View style={s.icon} />}
      </View>
      {picker && <OptionsList options={picker} back={back} />}
      {cloudOpen && <ScrollView style={s.grow} contentContainerStyle={s.sheetBody}>{cloudControls}</ScrollView>}
      {editor && <ScrollView ref={editorScroll} key={editor.kind} style={picker || cloudOpen ? { display: 'none' } : s.grow}
        contentContainerStyle={s.sheetBody} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Feedback />
        <Editors editor={editor} />
      </ScrollView>}
    </Sheet>
  </TravelContext.Provider>;
}
