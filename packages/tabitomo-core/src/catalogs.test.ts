import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import {
  addMessages, guideMessages, ideaLabel, languageInText, LOCALES, nearbyIntent, placeCategory, PLACE_TOPICS, setLocale, STARTERS,
  t, type GuideRequest, type Messages, type PlaceCategory,
} from './index';

const translated = LOCALES.filter(locale => locale !== 'en');
for (const locale of translated) {
  const file = new URL(`./i18n/messages/${locale}.json`, import.meta.url);
  addMessages(locale, JSON.parse(readFileSync(file, 'utf8')) as Messages);
}
afterEach(() => setLocale('en'));

/** The app fills search and the guide with its own translated words. They have to
 * trigger the same lookup as the English words do. */
test('translated place names and starter questions keep their lookup', () => {
  const english = STARTERS.map(nearbyIntent);
  assert.equal(english[0], 'restaurant');
  for (const locale of LOCALES) {
    setLocale(locale);
    for (const key of Object.keys(PLACE_TOPICS) as PlaceCategory[]) {
      const label = t(PLACE_TOPICS[key][0]);
      assert.equal(placeCategory(label, true), key, `${locale}: ${label}`);
      assert.equal(nearbyIntent(ideaLabel(key)), key, `${locale}: ${ideaLabel(key)}`);
    }
    assert.deepEqual(STARTERS.map(question => nearbyIntent(t(question))), english, locale);
  }
});

test('everyday place words start a lookup in each language', () => {
  const questions: [string, PlaceCategory | undefined][] = [
    ['附近有飯店嗎？', 'hotel'], ['最近的藥局在哪裡？', 'pharmacy'], ['捷運站在哪裡？', 'station'], ['附近的自動提款機', 'atm'],
    ['一番近い駅はどこですか？', 'station'], ['駅前のカフェを探しています', 'cafe'], ['가까운 전철역이 어디예요?', 'station'],
    ['이 지역 카페 추천해 주세요', 'cafe'], ['Où est le distributeur automatique le plus proche ?', 'atm'],
    ['Une supérette à proximité', 'convenience'], ['Où est l’arrêt de bus ?', 'station'],
    ['¿Dónde hay un cajero?', 'atm'], ['Una tienda de conveniencia cercana', 'convenience'],
    ['Comment dire « où est la gare » en japonais ?', undefined], ['¿Cómo se dice «dónde está la estación» en japonés?', undefined],
  ];
  for (const [question, category] of questions) assert.equal(nearbyIntent(question), category, question);
});

test('model prompts are the same in every interface language', () => {
  const request: GuideRequest = { kind: 'ask', prompt: 'カフェ', language: 'ja', phraseLanguage: 'ja', scene: 'food', search: false,
    context: { area: 'Kyoto', near: { latitude: 35.01, longitude: 135.76 }, lookup: 'no-walking' } };
  const english = guideMessages(request, []);
  for (const locale of translated) {
    setLocale(locale);
    assert.deepEqual(guideMessages(request, []), english, locale);
  }
});

test('language names follow the spelling rules inside a sentence', () => {
  const inside = (locale: typeof LOCALES[number]) => { setLocale(locale); return languageInText('ja'); };
  assert.deepEqual((['en', 'fr', 'es', 'zh', 'ko'] as const).map(inside), ['Japanese', 'japonais', 'japonés', '日语', '일본어']);
});
