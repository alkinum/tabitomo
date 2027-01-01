import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ActivityIndicator, Keyboard, Linking, Pressable, ScrollView, Switch, Text, TextInput, View,
  type TextInputProps, type ViewStyle,
} from 'react-native';
import {
  ArrowUpRight, BedDouble, Bike, Bookmark, BusFront, CarFront, Check, ChevronDown, Copy, Settings,
  Footprints, HeartHandshake, Landmark, MapPin, Plane, ShoppingBag, Square, Utensils, Volume2, X,
  type LucideIcon,
} from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import * as Speech from 'expo-speech';
import { labels, hasFocusArea, t,
  focusLabel, hasGeneralAISettings, JOB_LABELS, mapsURL, modelLabel, MODEL_MODES, searchCredential, speechLocale, SUPPORTED_LANGUAGES,
  type AISettings, type AppTheme, type GuideResult, type LanguageCode, type Place, type Transport,
  type TravelEditor, type TravelPage, type TravelSession, type TravelState,
} from '@tabitomo/core';
import { selectionFeedback } from '../NativeChrome';
import type { travelStyles } from './style';
import { SystemButton } from './controls';
import kyoto from '../../../../public/travel/kyoto.jpg';
import paris from '../../../../public/travel/paris.jpg';
import singapore from '../../../../public/travel/singapore.jpg';

export const art: Record<string, number> = { kyoto, paris, singapore };
export const buddy = require('../../assets/buddy.png');
export const modeIcon = { walking: Footprints, driving: CarFront, transit: BusFront, cycling: Bike };
export const sceneIcon = {
  food: Utensils, transit: BusFront, airport: Plane, hotel: BedDouble, sightseeing: Landmark, shopping: ShoppingBag,
  help: HeartHandshake, other: Bookmark,
};
export interface Options {
  title: string;
  choices: { value: string; name: string; disabled?: boolean }[];
  current: string;
  change(value: string): void;
}
export interface Workspace {
  wide: boolean;
  theme: AppTheme;
  s: ReturnType<typeof travelStyles>;
  settings: AISettings;
  state: TravelState;
  travel: TravelSession;
  edit(editor: TravelEditor): void;
  close(): void;
  connect(): void;
  configure(): void;
  go(page: TravelPage): void;
  choose(options: Options): void;
  submit: RefObject<(() => void) | undefined>;
  scrollTo(y: number): void;
}
export const TravelContext = createContext<Workspace | null>(null);
export function useTravel() {
  const value = useContext(TravelContext);
  if (!value) throw new Error(t('Missing travel context.'));
  return value;
}

export function GuideQuestionLink({ question, disabled, notify }: {
  question: string; disabled: boolean; notify(message: string): void;
}) {
  const { state, go, travel, s } = useTravel();
  const label = question.trim() ? t('Open in Guide') : t('Open Guide');
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint={t('Review this question with your trip and area in Guide')}
    disabled={disabled || !state.ready} onPress={() => {
      const message = travel.stageGuideQuestion(question);
      if (message) return notify(message);
      go('guide');
    }}
    style={({ pressed }) => [{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
      (pressed || disabled || !state.ready) && s.pressed]}>
    <Text style={[s.accent, { fontWeight: '500', fontSize: 13 }]}>{label}</Text>
  </Pressable>;
}

interface Action {
  title: string;
  onPress(): void;
  icon?: LucideIcon;
  label?: string;
  disabled?: boolean;
  selected?: boolean;
}
export function Button({ title, onPress, icon: Icon, primary, quiet, grow, danger, label, selected, disabled }: Action & {
  primary?: boolean; quiet?: boolean; grow?: boolean; danger?: boolean;
}) {
  const { s, theme } = useTravel();
  const color = primary ? '#fff' : danger ? theme.travelDanger : theme.accentStrong;
  return <Pressable accessibilityRole="button" accessibilityLabel={label || title} disabled={disabled}
    accessibilityState={{ disabled, selected }} onPress={onPress}
    style={({ pressed }) => [s.button, primary && s.primary, quiet && s.quiet, grow && s.grow, selected && s.selected,
      disabled && s.disabled, pressed && s.pressed]}>
    {Icon && <Icon size={quiet ? 15 : 17} color={color} />}
    <Text style={[s.buttonText, quiet && s.linkText, primary && s.primaryText, danger && s.danger]}>{title}</Text>
  </Pressable>;
}
export function IconButton({ title, onPress, icon: Icon, disabled, selected, symbol, appearance = 'plain' }: Action & {
  icon: LucideIcon; symbol?: string; appearance?: 'plain' | 'glass' | 'primary';
}) {
  const { s, theme } = useTravel();
  if (SystemButton && symbol) return <SystemButton style={s.icon} onAction={onPress}
    configuration={JSON.stringify({ title, symbol, style: appearance, disabled })} />;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} disabled={disabled}
    accessibilityState={{ disabled, selected }} style={({ pressed }) => [s.icon, appearance === 'glass' && s.toolbarButton, appearance === 'primary' && s.filled,
      selected && s.active, disabled && s.disabled, pressed && s.pressed]}>
    <Icon size={20} color={appearance === 'primary' ? '#fff' : selected ? theme.accentStrong : theme.travelInk} fill={selected ? theme.accentStrong : 'none'} />
  </Pressable>;
}
export function PageHeading({ title, children, onTitle, label }: {
  title: string; children?: ReactNode; onTitle?: () => void; label?: string;
}) {
  const { s, theme, configure } = useTravel();
  const name = <Text accessibilityRole="header" dynamicTypeRamp="largeTitle" style={s.h1}>{title}</Text>;
  return <View style={s.heading}>
    {onTitle ? <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: title }}
      onPress={onTitle} style={({ pressed }) => [s.grow, s.row, { minHeight: 44 }, pressed && s.pressed]}>
      {name}<ChevronDown size={18} color={theme.travelMuted} />
    </Pressable> : <View style={s.grow}>{name}</View>}
    <View style={s.headingActions}>
      {children}
      <IconButton title={t('Settings')} icon={Settings} symbol="gearshape" appearance="glass" onPress={configure} />
    </View>
  </View>;
}

export function Chip({ title, onPress, label, icon: Icon, selected, disabled }: Action) {
  const { s, theme } = useTravel();
  return <Pressable accessibilityRole="button" accessibilityLabel={label || title} accessibilityState={{ selected, disabled }}
    disabled={disabled} onPress={onPress} style={({ pressed }) => [s.chip, selected && s.selected, disabled && s.disabled, pressed && s.pressed]}>
    {Icon && <Icon size={15} color={theme.accentStrong} />}<Text numberOfLines={1} style={s.chipText}>{title}</Text>
  </Pressable>;
}
export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const { s } = useTravel();
  return <View style={[s.card, s.pad, style]}>{children}</View>;
}
export function Input({ title, value, change, hiddenTitle, ...props }: {
  title: string; value: string; change(value: string): void; hiddenTitle?: boolean;
} & TextInputProps) {
  const { s, theme } = useTravel();
  const [focused, setFocus] = useState(false);
  return <View style={s.field}>
    {!hiddenTitle && <Text style={s.caption}>{title}</Text>}
    <TextInput accessibilityLabel={title} placeholderTextColor={theme.placeholder} value={value} onChangeText={change}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} {...props}
      style={[s.input, props.multiline && { minHeight: 82, textAlignVertical: 'top' }, focused && s.focus]} />
  </View>;
}
export function Pick<T extends string>({ title, value, options, change, inline, order }: {
  title: string; value: T; options: Record<T, string>; change(value: T): void; inline?: boolean; order?: T[];
}) {
  const { s, theme, choose } = useTravel();
  return <View style={[s.field, inline && { flexGrow: 0 }]}>
    {!inline && <Text style={s.caption}>{title}</Text>}
    <Pressable accessibilityLabel={title} accessibilityRole="button" accessibilityValue={{ text: options[value] }}
      style={({ pressed }) => [inline ? s.setting : [s.input, s.line], pressed && s.pressed]} onPress={() => {
        Keyboard.dismiss();
        choose({ title, current: value, choices: (order ?? Object.keys(options)).map(key => ({ value: key, name: options[key as T] })),
          change: next => change(next as T) });
      }}>
      {inline && <Text style={s.body}>{title}</Text>}
      <View style={inline ? s.settingValue : [s.line, s.grow]}>
        <Text style={inline ? s.settingText : [s.body, s.shrink]}>{options[value]}</Text>
        <ChevronDown size={16} color={theme.travelMuted} />
      </View>
    </Pressable>
  </View>;
}
export function Language({ title, value, change, inline }: { title: string; value: LanguageCode; change(value: LanguageCode): void; inline?: boolean }) {
  return <Pick inline={inline} title={title} value={value} options={labels(SUPPORTED_LANGUAGES)} change={change} />;
}
export function Feedback() {
  const { state, s, theme, travel } = useTravel();
  const { job, storageError, error, notice } = state;
  return <>
    {storageError && <Text accessibilityRole="alert" style={[s.note, s.danger]}>{t(storageError)}</Text>}
    {(job || error || notice) && <View style={s.status}>
      {job && <ActivityIndicator color={theme.accentStrong} />}
      <Text accessibilityLiveRegion="polite" style={[s.note, s.grow, !!error && s.danger]}>{job ? t(JOB_LABELS[job]) : error || notice}</Text>
      {job ? <Button quiet title={t('Cancel')} onPress={travel.cancel} /> :
        <IconButton icon={X} title={t('Dismiss')} onPress={travel.clearFeedback} />}
    </View>}
  </>;
}

export function openExternal(url: string, travel: TravelSession) {
  void Linking.openURL(url).catch(() => travel.report(new Error(t('Cannot open this link on your device.'))));
}
export function MapsLink({ title = t('Apple Maps'), places, destination, mode, fromHere, quiet }: {
  title?: string; places: Place[]; destination: string; mode?: Transport; fromHere?: boolean; quiet?: boolean;
}) {
  const { travel } = useTravel();
  return <Button title={title} quiet={quiet} icon={ArrowUpRight} onPress={() => openExternal(mapsURL(places, destination, mode, fromHere), travel)} />;
}
export function Area() {
  const { state, edit, s, theme } = useTravel();
  const name = focusLabel(state);
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Choose area: {area}', { area: name })} onPress={() => edit({ kind: 'context' })}
    style={({ pressed }) => [s.row, { minHeight: 44, alignSelf: 'flex-start' }, pressed && s.pressed]}>
    <MapPin size={16} color={theme.accentStrong} />
    <Text style={[s.detail, s.accent]}>{hasFocusArea(state) ? name : t('Choose an area')}</Text>
    <ChevronDown size={14} color={theme.travelMuted} />
  </Pressable>;
}
export function Sources({ result }: { result: GuideResult }) {
  const { s, travel } = useTravel();
  if (!result.searched) return null;
  return result.sources.length ? <View style={s.rule}>
    <Text style={s.caption}>{t('DeepSeek Web Search')}</Text>
    {result.sources.map((source, i) => <Pressable key={source.url} accessibilityRole="link"
      onPress={() => openExternal(source.url, travel)} style={({ pressed }) => [s.row, { minHeight: 44 }, pressed && s.pressed]}>
      <Text style={[s.note, s.accent]}>[{i + 1}] {source.title}</Text>
    </Pressable>)}
  </View> : <Text style={s.note}>{t('Web Search found no usable sources. Check details before you go.')}</Text>;
}
export function AiOptions({ reply = true }: { reply?: boolean }) {
  const { settings, state, travel, configure, s, theme } = useTravel();
  return <View>
    {hasGeneralAISettings(settings) && <Pressable accessibilityRole="button" accessibilityLabel={t('Model settings')}
      style={({ pressed }) => [s.setting, pressed && s.pressed]} onPress={configure}>
      <Text style={s.detail}>{t(MODEL_MODES[settings.inference.mode])}</Text>
      <Text style={[s.settingText, s.accent]}>{modelLabel(settings)}</Text>
    </Pressable>}
    {reply && <Language inline title={t('Reply in')} value={state.reply} change={lang => travel.setReply(lang)} />}
    {searchCredential(settings) ?
      <View style={[s.line, { minHeight: 46 }]}><Text style={[s.body, s.shrink]}>{t('Web Search')}</Text>
        <Switch accessibilityLabel={t('Web Search')} trackColor={{ true: theme.accent }} value={state.search} onValueChange={v => travel.setSearch(v)} />
      </View> : hasGeneralAISettings(settings) && <Button quiet title={t('Set up Web Search')} onPress={configure} />}
  </View>;
}
export function AiAction(props: Action) {
  const { settings, state, connect } = useTravel();
  return hasGeneralAISettings(settings) ? <Button primary {...props} disabled={!!state.job || props.disabled}
    onPress={() => { Keyboard.dismiss(); props.onPress(); }} /> : <Button primary title={t('Choose a model')} onPress={connect} />;
}

// Stale completion callbacks from a previous line must not stop the next one.
let playback: (() => void) | undefined;
export function TextActions({ text, language, vertical }: { text: string; language: LanguageCode; vertical?: boolean }) {
  const { travel, s } = useTravel();
  const [copied, setCopied] = useState(false);
  const [playing, setPlaying] = useState(false);
  const active = useRef<() => void>(undefined);
  useEffect(() => () => { active.current?.(); }, [text, language]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1700);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try { await Clipboard.setStringAsync(text); setCopied(true); }
    catch { travel.report(new Error(t('Clipboard unavailable. Select the text to copy it.'))); }
  };
  const play = async () => {
    const stopping = !!active.current;
    playback?.();
    if (stopping) return;
    const finish = () => {
      if (active.current !== cancel) return;
      active.current = playback = undefined;
      setPlaying(false);
    };
    const cancel = () => { finish(); void Speech.stop().catch(() => undefined); };
    active.current = playback = cancel;
    setPlaying(true);
    try {
      await Speech.stop();
      if (active.current !== cancel) return;
      Speech.speak(text, { language: speechLocale(language), rate: 0.9, onDone: finish, onStopped: finish,
        onError: () => {
          if (active.current !== cancel) return;
          finish(); travel.report(new Error(t('Speech unavailable for this language.')));
        } });
    } catch { finish(); travel.report(new Error(t('Speech unavailable on this device.'))); }
  };
  return <View style={vertical ? undefined : s.row}>
    <IconButton title={playing ? t('Stop audio') : t('Play audio')} icon={playing ? Square : Volume2} symbol={playing ? "stop.fill" : "speaker.wave.2"} onPress={() => void play()} />
    <IconButton title={copied ? t('Copied') : t('Copy text')} icon={copied ? Check : Copy} symbol={copied ? "checkmark" : "doc.on.doc"} onPress={() => void copy()} />
  </View>;
}

export function OptionsList({ options, back }: { options: Options; back(): void }) {
  const { s, theme } = useTravel();
  const [query, setQuery] = useState('');
  const items = options.choices.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <View style={s.grow}>
    {options.choices.length > 8 && <Input hiddenTitle title={t('Filter options')} placeholder={t('Search…')} value={query} change={setQuery} />}
    <ScrollView keyboardShouldPersistTaps="handled" style={s.grow} contentContainerStyle={s.sheetBody}>
      {items.map(item => <Pressable key={item.value} accessibilityRole="button" accessibilityLabel={item.name}
        disabled={item.disabled} accessibilityState={{ disabled: item.disabled, selected: options.current === item.value }}
        style={({ pressed }) => [s.list, item.disabled && s.disabled, item.value === options.current && s.selected, pressed && s.pressed]} onPress={() => {
          selectionFeedback(); options.change(item.value); back();
        }}>
        <Text style={[s.body, s.grow]}>{item.name}</Text>{item.value === options.current && <Check size={18} color={theme.accentStrong} />}
      </Pressable>)}
      {!items.length && <Text style={s.note}>{t('No matches.')}</Text>}
    </ScrollView>
  </View>;
}
