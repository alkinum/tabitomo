import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { Bookmark, ChevronRight, Compass, MapPin, MessagesSquare, Plus, Search, Trash2 } from 'lucide-react-native';
import { plural, labels, languageInText, languageName, t,
  canAdd, currentTrip, localLanguage, placeDraft, suggestedPosition, sameDialogue, SCENES, starterDialogues, STARTERS,
  tripContext, answerPlaces, guideLookupLabel, walkLabel, type Dialogue, type GuidePlace, type GuideResult, type SavedDialogue,
} from '@tabitomo/core';
import {
  AiAction, AiOptions, Area, Button, Card, IconButton, Input, Language, MapsLink, PageHeading, Pick,
  Sources, TextActions, TravelContext, useTravel,
} from './ui';
import { TripMap } from './platform';

function PlaceRow({ place, onward, index }: { place: GuidePlace; onward?: string; index?: number }) {
  const { state, travel, s, edit } = useTravel();
  return <View style={s.rule}>
    <Text style={s.h3}>{index !== undefined && (index + 1) + '. '}{place.name}</Text>
    {!!place.address && <Text style={s.note}>{place.address}</Text>}
    {place.walkMinutes !== undefined && <Text style={s.note}>{walkLabel(place, onward)}</Text>}
    <View style={s.wrap}>
      <MapsLink quiet title={t('Maps')} places={[place]} destination={tripContext(state).area} />
      {!!travel.maps.search && !place.coordinate && <Button title={t('Find pin')} quiet onPress={() => void travel.findPlaces(place.name)} />}
      {currentTrip(state.journal) ? <Button title={t('Day {n}', { n: state.journal.day + 1 })} icon={Plus} quiet disabled={!canAdd(state)}
        onPress={() => edit({ kind: 'stop', stop: placeDraft(place), afterId: suggestedPosition(state, place.extraWalkMinutes !== undefined ? onward : undefined) })} /> :
        <Button title={t('New trip')} quiet onPress={() => edit({ kind: 'trip', editing: false, first: place, area: tripContext(state).area })} />}
    </View>
  </View>;
}
function Places({ results, answer }: { results?: GuidePlace[]; answer?: GuideResult }) {
  const { travel, s } = useTravel();
  const places = useMemo(() => answer ? answerPlaces(answer) : results || [], [answer, results]);
  const [selected, select] = useState<number>();
  if (!places.length) return null;
  const mapped = !!travel.maps.renderer && places.every(p => p.coordinate);
  const active = mapped && selected !== undefined ? places[selected] : undefined;
  return <>
    {mapped && <Button quiet icon={MapPin} title={active ? t('Show list') : t('Show on map')}
      onPress={() => select(active ? undefined : 0)} />}
    {active ? <>
      <View style={s.card}><TripMap places={places} onStop={select} /></View>
      <PlaceRow place={active} onward={answer?.onward} index={selected} />
    </> : places.map((place, i) => <PlaceRow key={i} place={place} onward={answer?.onward} />)}
  </>;
}

const Replies = memo(function Replies() {
  const { s, theme, state, travel, scrollTo } = useTravel();
  const { answers } = state;
  return <View style={s.stack}>
    {!answers.length ? <View style={s.section}>
      <Text accessibilityRole="header" style={s.h2}>{t('Suggestions')}</Text>
      <View style={s.card}>
        {STARTERS.map((question, i) => <Pressable key={question} accessibilityRole="button" accessibilityLabel={t(question)}
          style={({ pressed }) => [s.listRow, !!i && s.divider, pressed && s.pressed]} onPress={() => { travel.editDraft({ question: t(question) }); scrollTo(0); }}>
          <Text style={[s.body, s.grow]}>{t(question)}</Text><ChevronRight color={theme.travelMuted} size={15} />
        </Pressable>)}
      </View>
    </View> : <>
      <View style={s.line}><Text style={s.h2}>{t('Conversation')}</Text><Button quiet icon={Trash2} title={t('Clear')} onPress={() => travel.clearChat()} /></View>
      {[...answers].reverse().map((answer, i) => <Card key={i}>
        <Text style={s.h3}>{answer.question}</Text>
        <View style={s.line}>
          <View style={[s.row, s.grow]}><Compass color={theme.accentStrong} size={17} />
            <Text style={s.chipText}>{answer.title || t('Guide')}</Text></View>
          <TextActions text={answer.answer} language={state.reply} />
        </View>
        <Text selectable style={s.body}>{answer.answer}</Text>
        <Places answer={answer} />
        {!!answer.lookup && <Text style={s.note}>{guideLookupLabel(answer.lookup, travel.maps.provider)}</Text>}
        <Text style={s.note}>{t('AI suggestion · Verify places and hours before you go.')}</Text>
        <Sources result={answer} />
      </Card>)}
    </>}
  </View>;
});

export function Guide() {
  const value = useTravel();
  const { s, theme, state, travel, settings, scrollTo, wide } = value;
  // Every letter changes the draft in this value. Long answers can wait until typing pauses.
  const settled = useDeferredValue(value);
  const prompt = state.drafts.question;
  const setPrompt = (question: string) => travel.editDraft({ question });
  const setTerm = (place: string) => travel.editDraft({ place });
  const term = state.drafts.place;
  const answerY = useRef(0);
  const nearbyY = useRef(0);
  const { answers } = state;
  const latest = answers[answers.length - 1];
  const seen = useRef(latest);
  useEffect(() => {
    if (latest === seen.current) return;
    seen.current = latest;
    if (!latest || wide) return;
    const frame = requestAnimationFrame(() => scrollTo(answerY.current));
    return () => cancelAnimationFrame(frame);
  }, [latest, scrollTo, wide]);
  useEffect(() => {
    if (state.results.length && !wide) scrollTo(nearbyY.current);
  }, [state.results, scrollTo, wide]);
  const send = async () => {
    await travel.generate('ask', prompt, settings);
  };
  const form = <Card>
    <Input title={t('Ask your guide')} hiddenTitle value={prompt} change={setPrompt} maxLength={1200} multiline
      placeholder={t('Ask about places, food or getting around…')} />
    {!!state.results.length && <View style={s.line}>
      <Text style={[s.note, s.grow]}>{plural(state.results.length, 'Includes {n} place from {source}', 'Includes {n} places from {source}', { source: travel.maps.provider || t('Maps') })}</Text>
      <Button quiet title={t('Clear places')} onPress={() => travel.clearPlaces()} />
    </View>}
    <AiOptions />
    <AiAction title={t('Ask guide')} disabled={!prompt.trim()} onPress={() => void send()} />
  </Card>;
  const replies = <View onLayout={e => { answerY.current = e.nativeEvent.layout.y; }}>
    <TravelContext.Provider value={settled}><Replies /></TravelContext.Provider>
  </View>;
  const nearby = <View style={[s.card, s.pad]} onLayout={e => { nearbyY.current = e.nativeEvent.layout.y; }}>
    <View style={s.row}><MapPin size={18} color={theme.accentStrong} /><Text style={s.h3}>{t('Find nearby')}</Text></View>
    <View style={s.inputRow}>
      <View style={s.grow}><Input autoCorrect={false} title={t('Search for places')} hiddenTitle placeholder={t('Cafés, parks, stations…')} maxLength={160}
        value={term} change={setTerm} /></View>
      {travel.maps.search ? <Button title={t('Find')} icon={Search} disabled={!term.trim() || !!state.job}
        onPress={() => { Keyboard.dismiss(); void travel.findPlaces(term); }} /> :
        <MapsLink title={t('Maps')} places={term.trim() ? [{ name: term.trim() }] : []} destination={tripContext(state).area} />}
    </View>
    <Places results={state.results} />
  </View>;
  return <>
    <View><PageHeading title={t('Guide')} /><Area /></View>
    {wide ? <View style={s.columns}>
      <View style={[s.sideColumn, s.stack]}>{form}{nearby}</View>
      <View style={s.mainColumn}>{replies}</View>
    </View> : <>{form}{replies}{nearby}</>}
  </>;
}

function Conversation({ dialogue, saved }: { dialogue: Dialogue; saved?: SavedDialogue }) {
  const { state, travel, s } = useTravel();
  const language = saved?.language ?? state.spoken;
  const stored = saved || state.journal.saved.find(item => item.language === language && sameDialogue(item, dialogue));
  return <View style={[s.card, s.dialogue]}>
    <View style={s.line}>
      <View style={s.grow}>
        {saved && <Text style={s.note}>{saved.place} · {languageName(language)}</Text>}
        <Text style={s.h3}>{dialogue.title}</Text>
      </View>
      <IconButton title={t(stored ? 'Remove saved {title}' : 'Save {title}', { title: dialogue.title })} icon={Bookmark} symbol={stored ? "bookmark.fill" : "bookmark"} selected={!!stored}
        onPress={() => { if (stored) travel.removeDialogue(stored.id); else travel.saveDialogue(dialogue); }} />
    </View>
    {dialogue.lines.map((line, i) => <View style={[s.quote, s.divider]} key={i}>
      <View style={[s.grow, { gap: 3 }]}>
        <Text style={[s.caption, line.speaker === 'you' && s.accent]}>{line.speaker === 'you' ? t('You') : t('Local speaker')}</Text>
        <Text style={s.spoken} selectable accessibilityLanguage={language}>{line.text}</Text>
        {line.reading && line.reading !== line.text && <Text style={[s.note, { fontStyle: 'italic' }]}>{line.reading}</Text>}
        {line.meaning !== line.text && <Text style={s.detail}>{line.meaning}</Text>}
      </View>
      <TextActions text={line.text} language={language} vertical />
    </View>)}
  </View>;
}

export function Phrases() {
  const { state, s, travel } = useTravel();
  const saved = state.drafts.saved;
  const showSaved = (saved: boolean) => travel.editDraft({ saved });
  const [limit, setLimit] = useState(20);
  return <>
    <View>
      <PageHeading title={saved ? t('Saved') : t('Phrases')}>
        <IconButton title={saved ? t('Practice') : t('Saved ({n})', { n: state.journal.saved.length })} icon={saved ? MessagesSquare : Bookmark}
          symbol={saved ? 'bubble.left.and.bubble.right' : 'bookmark'} appearance="glass"
          onPress={() => showSaved(!saved)} />
      </PageHeading>
      {!saved && <Area />}
    </View>
    {saved ? state.journal.saved.length ? <>
      {state.journal.saved.slice(0, limit).map(item => <Conversation key={item.id} dialogue={item} saved={item} />)}
      {state.journal.saved.length > limit && <Button quiet title={t('Show more')} onPress={() => setLimit(limit + 20)} />}
    </> :
      <View style={s.empty}><Text style={s.h3}>{t('No saved conversations')}</Text>
        <Text style={s.detail}>{t('Use the bookmark on a conversation to keep it here offline.')}</Text>
        <Button title={t('Browse conversations')} onPress={() => showSaved(false)} />
      </View> : <Practice />}
  </>;
}

function Practice() {
  const { state, s, travel, settings } = useTravel();
  const prompt = state.drafts.situation;
  const setPrompt = (situation: string) => travel.editDraft({ situation });
  const custom = state.drafts.customizing;
  const setCustom = (customizing: boolean) => travel.editDraft({ customizing });
  const trip = currentTrip(state.journal);
  const local = localLanguage(trip);
  const dialogues = state.phrases?.dialogues || starterDialogues(state.scene, state.spoken, state.reply);
  const generate = async () => {
    await travel.generate('phrases', prompt, settings);
  };
  return <View style={s.columns}>
    <View style={[s.card, s.sideColumn, { paddingHorizontal: 16, paddingVertical: 4 }]}>
      <Pick inline title={t('Scene')} options={labels(SCENES)} value={state.scene} change={scene => travel.setScene(scene)} />
      <View style={s.divider}><Language inline title={t('Say in')} value={state.spoken} change={v => travel.setSpoken(v)} /></View>
      <View style={s.divider}><Language inline title={t('Meaning')} value={state.reply} change={v => travel.setReply(v)} /></View>
      <View style={[s.line, s.divider, { flexWrap: 'wrap', gap: 3 }]}>
        {local !== 'en' && <Button quiet title={t('Practice in {language}', { language: languageInText(state.spoken === local ? 'en' : local) })}
          onPress={() => travel.setSpoken(state.spoken === local ? 'en' : local)} />}
        <Button title={custom ? t('Less') : t('Customize')} quiet onPress={() => setCustom(!custom)} />
      </View>
      {custom && <View style={[s.rule, { paddingBottom: 12, gap: 10 }]}>
        <Input title={t('Your situation')} value={prompt} multiline change={setPrompt} maxLength={1200}
          placeholder={t('I’d like to ask about a window seat…')} />
        <AiOptions reply={false} />
        <AiAction title={t('Generate conversations')} onPress={() => void generate()} />
      </View>}
    </View>
    <View style={[s.mainColumn, { gap: 20 }]}>
      <View style={[s.line, { flexWrap: 'wrap' }]}>
        <Text accessibilityRole="header" style={s.h2}>{t('Conversations')}</Text>
        <Text style={s.note}>{state.phrases ? t('AI examples') : t('Offline')}</Text>
      </View>
      {state.phrases && <Sources result={state.phrases} />}
      {!dialogues.length && <Text style={s.detail}>{t('Customize a conversation for this language or choose English, Japanese, French or Chinese for offline practice.')}</Text>}
      {dialogues.map((item, i) => <Conversation key={item.title + i} dialogue={item} />)}
    </View>
  </View>;
}
