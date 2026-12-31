import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { Bookmark, ChevronRight, Compass, MapPin, MessagesSquare, Plus, Search, Trash2 } from 'lucide-react-native';
import {
  canAdd, currentTrip, placeDraft, suggestedPosition, sameDialogue, SCENES, starterDialogues, STARTERS, SUPPORTED_LANGUAGES,
  tripContext, answerPlaces, guideLookupLabel, walkLabel, type Dialogue, type GuidePlace, type GuideResult, type SavedDialogue,
} from '@tabitomo/core';
import {
  AiAction, AiOptions, Area, Button, Card, IconButton, Input, Language, MapsLink, PageHeading, Pick,
  Sources, TextActions, useTravel,
} from './ui';
import { TripMap } from './platform';

function PlaceRow({ place, onward, index }: { place: GuidePlace; onward?: string; index?: number }) {
  const { state, travel, s, edit } = useTravel();
  return <View style={s.rule}>
    <Text style={s.h3}>{index !== undefined && (index + 1) + '. '}{place.name}</Text>
    {!!place.address && <Text style={s.note}>{place.address}</Text>}
    {place.walkMinutes !== undefined && <Text style={s.note}>{walkLabel(place, onward)}</Text>}
    <View style={s.wrap}>
      <MapsLink quiet title="Maps" places={[place]} destination={tripContext(state).area} />
      {!!travel.maps.search && !place.coordinate && <Button title="Find pin" quiet onPress={() => void travel.findPlaces(place.name)} />}
      {currentTrip(state.journal) ? <Button title={'Day ' + (state.journal.day + 1)} icon={Plus} quiet disabled={!canAdd(state)}
        onPress={() => edit({ kind: 'stop', stop: placeDraft(place), afterId: suggestedPosition(state, place.extraWalkMinutes !== undefined ? onward : undefined) })} /> :
        <Button title="New trip" quiet onPress={() => edit({ kind: 'trip', editing: false, first: place, area: tripContext(state).area })} />}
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
    {mapped && <Button quiet icon={MapPin} title={active ? 'Show list' : 'Show on map'}
      onPress={() => select(active ? undefined : 0)} />}
    {active ? <>
      <View style={s.card}><TripMap places={places} onStop={select} /></View>
      <PlaceRow place={active} onward={answer?.onward} index={selected} />
    </> : places.map((place, i) => <PlaceRow key={i} place={place} onward={answer?.onward} />)}
  </>;
}

export function Guide() {
  const { s, theme, state, travel, settings, scrollTo, wide } = useTravel();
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
    <Input title="Ask your guide" hiddenTitle value={prompt} change={setPrompt} maxLength={1200} multiline
      placeholder="Ask about places, food or getting around…" />
    {!!state.results.length && <View style={s.line}>
      <Text style={[s.note, s.grow]}>Includes {state.results.length} places from {travel.maps.provider || 'Maps'}</Text>
      <Button quiet title="Clear places" onPress={() => travel.clearPlaces()} />
    </View>}
    <AiOptions />
    <AiAction title="Ask guide" disabled={!prompt.trim()} onPress={() => void send()} />
  </Card>;
  const replies = <View onLayout={e => { answerY.current = e.nativeEvent.layout.y; }} style={s.stack}>
    {!answers.length ? <View style={s.section}>
      <Text accessibilityRole="header" style={s.h2}>Suggestions</Text>
      <View style={s.card}>
        {STARTERS.map((question, i) => <Pressable key={question} accessibilityRole="button" accessibilityLabel={question}
          style={({ pressed }) => [s.listRow, !!i && s.divider, pressed && s.pressed]} onPress={() => { setPrompt(question); scrollTo(0); }}>
          <Text style={[s.body, s.grow]}>{question}</Text><ChevronRight color={theme.travelMuted} size={15} />
        </Pressable>)}
      </View>
    </View> : <>
      <View style={s.line}><Text style={s.h2}>Conversation</Text><Button quiet icon={Trash2} title="Clear" onPress={() => travel.clearChat()} /></View>
      {[...answers].reverse().map((answer, i) => <Card key={i}>
        <Text style={s.h3}>{answer.question}</Text>
        <View style={s.line}>
          <View style={[s.row, s.grow]}><Compass color={theme.accentStrong} size={17} />
            <Text style={s.chipText}>{answer.title || 'Guide'}</Text></View>
          <TextActions text={answer.answer} language={state.reply} />
        </View>
        <Text selectable style={s.body}>{answer.answer}</Text>
        <Places answer={answer} />
        {!!answer.lookup && <Text style={s.note}>{guideLookupLabel(answer.lookup, travel.maps.provider)}</Text>}
        <Text style={s.note}>AI suggestion · Verify places and hours before you go.</Text>
        <Sources result={answer} />
      </Card>)}
    </>}
  </View>;
  const nearby = <View style={[s.card, s.pad]} onLayout={e => { nearbyY.current = e.nativeEvent.layout.y; }}>
    <View style={s.row}><MapPin size={18} color={theme.accentStrong} /><Text style={s.h3}>Find nearby</Text></View>
    <View style={s.inputRow}>
      <View style={s.grow}><Input autoCorrect={false} title="Search for places" hiddenTitle placeholder="Cafés, parks, stations…" maxLength={160}
        value={term} change={setTerm} /></View>
      {travel.maps.search ? <Button title="Find" icon={Search} disabled={!term.trim() || !!state.job}
        onPress={() => { Keyboard.dismiss(); void travel.findPlaces(term); }} /> :
        <MapsLink title="Maps" places={term.trim() ? [{ name: term.trim() }] : []} destination={tripContext(state).area} />}
    </View>
    <Places results={state.results} />
  </View>;
  return <>
    <View><PageHeading title="Guide" /><Area /></View>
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
        {saved && <Text style={s.note}>{saved.place} · {SUPPORTED_LANGUAGES[language]}</Text>}
        <Text style={s.h3}>{dialogue.title}</Text>
      </View>
      <IconButton title={(stored ? 'Remove saved ' : 'Save ') + dialogue.title} icon={Bookmark} symbol={stored ? "bookmark.fill" : "bookmark"} selected={!!stored}
        onPress={() => { if (stored) travel.removeDialogue(stored.id); else travel.saveDialogue(dialogue); }} />
    </View>
    {dialogue.lines.map((line, i) => <View style={[s.quote, s.divider]} key={i}>
      <View style={[s.grow, { gap: 3 }]}>
        <Text style={[s.caption, line.speaker === 'you' && s.accent]}>{line.speaker === 'you' ? 'You' : 'Local'}</Text>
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
  return <>
    <View>
      <PageHeading title={saved ? 'Saved' : 'Phrases'}>
        <IconButton title={saved ? 'Practice' : 'Saved (' + state.journal.saved.length + ')'} icon={saved ? MessagesSquare : Bookmark}
          symbol={saved ? 'bubble.left.and.bubble.right' : 'bookmark'} appearance="glass"
          onPress={() => showSaved(!saved)} />
      </PageHeading>
      {!saved && <Area />}
    </View>
    {saved ? state.journal.saved.length ?
      state.journal.saved.map(item => <Conversation key={item.id} dialogue={item} saved={item} />) :
      <View style={s.empty}><Text style={s.h3}>No saved conversations</Text>
        <Text style={s.detail}>Use the bookmark on a conversation to keep it here offline.</Text>
        <Button title="Browse conversations" onPress={() => showSaved(false)} />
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
  const local = trip?.language || 'ja';
  const dialogues = state.phrases?.dialogues || starterDialogues(state.scene, state.spoken, state.reply);
  const generate = async () => {
    await travel.generate('phrases', prompt, settings);
  };
  return <View style={s.columns}>
    <View style={[s.card, s.sideColumn, { paddingHorizontal: 16, paddingVertical: 4 }]}>
      <Pick inline title="Scene" options={SCENES} value={state.scene} change={scene => travel.setScene(scene)} />
      <View style={s.divider}><Language inline title="Speak" value={state.spoken} change={v => travel.setSpoken(v)} /></View>
      <View style={s.divider}><Language inline title="Meaning" value={state.reply} change={v => travel.setReply(v)} /></View>
      <View style={[s.line, s.divider, { flexWrap: 'wrap', gap: 3 }]}>
        {local !== 'en' && <Button quiet title={'Practice in ' + (state.spoken === local ? 'English' : SUPPORTED_LANGUAGES[local])}
          onPress={() => travel.setSpoken(state.spoken === local ? 'en' : local)} />}
        <Button title={custom ? 'Less' : 'Customize'} quiet onPress={() => setCustom(!custom)} />
      </View>
      {custom && <View style={[s.rule, { paddingBottom: 12, gap: 10 }]}>
        <Input title="Your situation" value={prompt} multiline change={setPrompt} maxLength={1200}
          placeholder="I’d like to ask about a window seat…" />
        <AiOptions reply={false} />
        <AiAction title="Generate conversations" onPress={() => void generate()} />
      </View>}
    </View>
    <View style={[s.mainColumn, { gap: 20 }]}>
      <View style={[s.line, { flexWrap: 'wrap' }]}>
        <Text accessibilityRole="header" style={s.h2}>Conversations</Text>
        <Text style={s.note}>{state.phrases ? 'AI examples' : 'Offline'}</Text>
      </View>
      {state.phrases && <><Text style={s.note}>Sample replies for practice. Check routes and times in Maps.</Text><Sources result={state.phrases} /></>}
      {!dialogues.length && <Text style={s.detail}>Customize a conversation for this language or choose English, Japanese, French or Chinese for offline practice.</Text>}
      {dialogues.map((item, i) => <Conversation key={item.title + i} dialogue={item} />)}
    </View>
  </View>;
}
