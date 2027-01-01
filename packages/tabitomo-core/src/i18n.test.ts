import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addMessages, decimal, distanceLabel, getLocale, guideMessages, initialTravelState, joinUtterances, languageName, matchLocale,
  parseGuideResult, plural, readLocalePreference, resolveLocale, sentences, setLocale, starterDialogues, t, tripDates, buildTrip,
  TravelSession, focusLabel, pickVoice, speechLocale, hasFocusArea, type GuideRequest, type Locale,
} from './index';

/** The language is module state. Always hand English back to the other tests. */
function inLocale<T>(locale: Locale, run: () => T): T {
  setLocale(locale);
  try { return run(); } finally { setLocale('en'); }
}
const memory = () => new TravelSession({ canLocate: false, modes: [], locate: async () => { throw new Error('off'); } },
  { read: async () => null, write: async () => {}, remove: async () => {} });

test('matches browser and device language lists in the order they are given', () => {
  assert.equal(matchLocale(['zh-TW', 'en']), 'zh-Hant');
  assert.equal(matchLocale(['zh-Hant-HK']), 'zh-Hant');
  assert.equal(matchLocale(['zh_MO']), 'zh-Hant');
  assert.equal(matchLocale(['zh-Hans-HK']), 'zh');
  assert.equal(matchLocale(['zh']), 'zh');
  assert.equal(matchLocale(['yue-Hant-HK']), 'zh-Hant');
  assert.equal(matchLocale(['pt-BR', 'es-419', 'en']), 'es');
  assert.equal(matchLocale(['FR-ca']), 'fr');
  assert.equal(matchLocale(['de', 'tr']), 'en');
  assert.equal(matchLocale([undefined, '', null, 'constructor', 'ja-JP']), 'ja');
  assert.equal(resolveLocale('ko', ['ja']), 'ko');
  assert.equal(resolveLocale('system', ['ja']), 'ja');
  assert.equal(readLocalePreference('toString'), 'system');
  assert.equal(readLocalePreference('fr'), 'fr');
});

test('falls back to English and keeps unknown placeholders and plural forms readable', () => {
  addMessages('fr', { 'Hello {name}': 'Bonjour {name}', '{n} testers': ['{n} testeur', '{n} testeurs'] });
  inLocale('fr', () => {
    assert.equal(t('Hello {name}', { name: '$& {n}' }), 'Bonjour $& {n}');
    assert.equal(t('Not translated {x}', { y: 1 }), 'Not translated {x}');
    assert.equal(t('constructor'), 'constructor');
    assert.deepEqual([0, 1, 2].map(n => plural(n, '{n} tester', '{n} testers')), ['0 testeur', '1 testeur', '2 testeurs']);
    assert.equal(decimal(1.25), '1,3');
    assert.equal(sentences(['A.', false, 'B.']), 'A. B.');
  });
  assert.deepEqual([0, 1, 2].map(n => plural(n, '{n} tester', '{n} testers')), ['0 testers', '1 tester', '2 testers']);
  assert.equal(inLocale('ja', () => sentences(['A。', undefined, 'B。'])), 'A。B。');
});

test('dates put the year where each language does and name it once', () => {
  const trip = buildTrip({ destination: 'Kyoto', language: 'ja', firstDate: '2027-04-30', dayCount: 3 });
  assert.equal(tripDates(trip), 'Apr 30 – May 2, 2027');
  assert.equal(inLocale('ja', () => tripDates(trip)), '2027年4月30日 – 5月2日');
  assert.equal(inLocale('zh', () => tripDates(trip)), '2027年4月30日 – 5月2日');
  const winter = buildTrip({ destination: 'Kyoto', language: 'ja', firstDate: '2026-12-31', dayCount: 2 });
  assert.equal(tripDates(winter), 'Dec 31, 2026 – Jan 1, 2027');
  assert.equal(inLocale('zh', () => tripDates(winter)), '2026年12月31日 – 2027年1月1日');
});

test('distances never round up to 1000 m', () => {
  assert.equal(distanceLabel(999.4), '999 m');
  assert.equal(distanceLabel(999.6), '1.0 km');
});

test('model prompts stay in English while the interface is translated', () => {
  const request: GuideRequest = { kind: 'ask', prompt: '近くのカフェ', language: 'ja', phraseLanguage: 'ja', scene: 'food', search: false,
    context: { area: '京都', near: { latitude: 35.01, longitude: 135.76 }, lookup: 'no-walking' } };
  const english = guideMessages(request, []);
  addMessages('ja', { 'near {place}': '{place} 付近', 'Places from {name}. Walking estimates unavailable.': '訳', Maps: 'マップ', Japanese: '日本語', 'Food & drinks': '食事' });
  inLocale('ja', () => {
    assert.deepEqual(guideMessages(request, []), english);
    assert.equal(languageName('ja'), '日本語');
  });
});

test('place lists survive localized punctuation, bold markers, fences and closing remarks', () => {
  const request: GuideRequest = { kind: 'ask', prompt: 'x', language: 'zh', phraseLanguage: 'ja', scene: 'food', search: false, context: { area: 'Kyoto' } };
  const places = (text: string) => parseGuideResult(text, request, []);
  for (const tail of ['PLACES: ["锦市场"]', 'PLACES：["锦市场"]', '**PLACES:** ["锦市场"]', '**PLACES**: ["锦市场"]', 'Places:\n```json\n["锦市场"]\n```', 'PLACES: ["锦市场"]\n祝您旅途愉快！']) {
    const result = places('去锦市场。\n' + tail);
    assert.equal(result.answer, '去锦市场。', tail);
    assert.deepEqual(result.places, ['锦市场'], tail);
  }
  // An ordinary heading in the answer is not the marker.
  assert.equal(places('Places: start in Gion.\nThen rest.').answer, 'Places: start in Gion.\nThen rest.');
});

test('joins recognized speech with spaces only where the language uses them', () => {
  assert.equal(joinUtterances(['안녕하세요', ' 반갑습니다 ', ''], 'ko'), '안녕하세요 반갑습니다');
  assert.equal(joinUtterances(['唔該', '幾多錢'], 'yue'), '唔該幾多錢');
  assert.equal(joinUtterances(['你好', '世界'], 'zh-Hant'), '你好世界');
  assert.equal(joinUtterances(['hello', 'there'], 'en'), 'hello there');
});

test('guide replies follow the interface until the traveler chooses a language', async () => {
  const travel = memory();
  await travel.load();
  assert.equal(travel.snapshot().reply, 'en');
  setLocale('zh');
  try {
    assert.equal(travel.snapshot().reply, 'zh');
    travel.setReply('fr');
    setLocale('ja');
    assert.equal(travel.snapshot().reply, 'fr');
    assert.equal(initialTravelState().reply, 'ja');
  } finally { setLocale('en'); }
  assert.equal(getLocale(), 'en');
  assert.equal(hasFocusArea(travel.snapshot()), false);
  assert.equal(focusLabel(travel.snapshot()), 'No location');
});

test('phrases start with a local language other than the interface language', async () => {
  assert.equal(inLocale('ja', () => initialTravelState().spoken), 'en');
  const travel = memory();
  await travel.load();
  assert.equal(travel.snapshot().spoken, 'ja');
  setLocale('ja');
  try {
    assert.deepEqual([travel.snapshot().reply, travel.snapshot().spoken], ['ja', 'en']);
    // A trip decides the language, including a trip at home.
    travel.saveTrip({ destination: '京都', firstDate: '2027-04-01', dayCount: 1, language: 'ja' }, false);
    assert.equal(travel.snapshot().spoken, 'ja');
  } finally { setLocale('en'); }
});

test('starter meanings use the interface catalog when no original was recorded', () => {
  addMessages('ko', { 'What do you recommend?': '추천해 주세요.', 'Ordering a meal': '식사 주문' });
  const [dialogue] = inLocale('ko', () => starterDialogues('food', 'ja', 'ko'));
  assert.equal(dialogue.title, '식사 주문');
  assert.equal(dialogue.lines[0].meaning, '추천해 주세요.');
  assert.equal(dialogue.lines[0].text, 'おすすめは何ですか？');
  assert.equal(starterDialogues('food', 'ja', 'zh')[0].lines[0].meaning, '有什么推荐的吗？');
});

test('speech uses a regional locale and never reads Mandarin with a Cantonese voice', () => {
  const voices = ['zh-HK', 'zh_TW', 'zh-CN', 'pt-PT', 'pt-BR', 'en-GB'].map(lang => ({ lang }));
  assert.deepEqual((['zh', 'zh-Hant', 'yue', 'pt', 'en'] as const).map(code => pickVoice(voices, code)?.lang),
    ['zh-CN', 'zh_TW', 'zh-HK', 'pt-BR', 'en-GB']);
  assert.equal(pickVoice([{ lang: 'zh-HK' }], 'zh'), undefined);
  assert.equal(pickVoice([{ lang: 'zh-Hans-CN' }], 'zh')?.lang, 'zh-Hans-CN');
  assert.equal(pickVoice([{ lang: 'yue-Hant-HK' }], 'yue')?.lang, 'yue-Hant-HK');
  assert.deepEqual([speechLocale('zh-Hant'), speechLocale('yue'), speechLocale('mn')], ['zh-TW', 'zh-HK', 'mn']);
});
