import type { LanguageCode } from '../languages';
import type { Scene } from './itinerary';
import { getLocale, msg, t, translate } from '../i18n';

export interface Phrase {
  speaker: 'you' | 'local';
  text: string;
  meaning: string;
  reading?: string;
}
export interface Dialogue {
  title: string;
  lines: Phrase[];
}
export interface SavedDialogue extends Dialogue {
  id: string;
  language: LanguageCode;
  place: string;
  scene: Scene;
}

export function cleanText(value: unknown, length: number) {
  return typeof value === 'string' ? value.trim().slice(0, length) : '';
}
export function parseDialogue(value: unknown): Dialogue | undefined {
  if (!value || typeof value !== 'object') return;
  const record = value as Record<string, unknown>;
  const title = cleanText(record.title, 100);
  if (!title || !Array.isArray(record.lines)) return;
  const lines: Phrase[] = [];
  for (const line of record.lines.slice(0, 8)) {
    if (!line || typeof line !== 'object' || !['you', 'local'].includes(line.speaker)) return;
    const text = cleanText(line.text, 360);
    const meaning = cleanText(line.meaning, 360);
    if (!text || !meaning) return;
    lines.push({ speaker: line.speaker, text, meaning, reading: cleanText(line.reading, 300) || undefined });
  }
  if (lines.some(l => l.speaker === 'you') && lines.some(l => l.speaker === 'local')) return { title, lines };
}

// Originals for immediate use without a connection. Short replies are illustrative.
const basics: Array<[Scene, string, [string, string, string, string, string, string][]]> = [
  ['transit', msg('Finding the station'), [
    [msg('Which way is the station?'), '车站怎么走？', '駅はどちらですか？', 'Eki wa dochira desu ka?', 'Où est la gare ?', '车站在哪儿？'],
    [msg('Go straight ahead.'), '一直往前走。', 'まっすぐ進んでください。', 'Massugu susunde kudasai.', 'Allez tout droit.', '请直走。'],
  ]],
  ['food', msg('Ordering a meal'), [
    [msg('What do you recommend?'), '有什么推荐的吗？', 'おすすめは何ですか？', 'Osusume wa nan desu ka?', 'Que me conseillez-vous ?', '有什么推荐的吗？'],
    [msg('The local specialty.'), '当地的特色菜。', '地元の名物です。', 'Jimoto no meibutsu desu.', 'La spécialité locale.', '当地的特色菜。'],
    [msg('I’ll have that, please.'), '那就来一份吧。', 'それを一つお願いします。', 'Sore o hitotsu onegai shimasu.', 'Je vais prendre ça, merci.', '那就来一份吧。'],
  ]],
  ['hotel', msg('Leaving a bag'), [
    [msg('Could I leave my bag here?'), '能在这里寄存行李吗？', '荷物を預けられますか？', 'Nimotsu o azukeraremasu ka?', 'Puis-je laisser mon sac ici ?', '可以寄存行李吗？'],
    [msg('When will you pick it up?'), '您什么时候来取？', '何時に取りに来ますか？', 'Nanji ni tori ni kimasu ka?', 'À quelle heure revenez-vous ?', '您什么时候来取？'],
  ]],
  ['sightseeing', msg('At the entrance'), [
    [msg('May I take photos here?'), '这里可以拍照吗？', 'ここで写真を撮ってもいいですか？', 'Koko de shashin o totte mo ii desu ka?', 'Je peux prendre des photos ici ?', '这里可以拍照吗？'],
    [msg('Please turn off the flash.'), '请关闭闪光灯。', 'フラッシュは切ってください。', 'Furasshu wa kitte kudasai.', 'Sans flash, s’il vous plaît.', '请关闭闪光灯。'],
  ]],
  ['shopping', msg('Paying by card'), [
    [msg('Can I pay by card?'), '可以刷卡吗？', 'カードは使えますか？', 'Kādo wa tsukaemasu ka?', 'Je peux payer par carte ?', '能刷卡吗？'],
    [msg('Please tap here.'), '请在这里感应。', 'ここにタッチしてください。', 'Koko ni tacchi shite kudasai.', 'Posez votre carte ici.', '请在这里感应。'],
  ]],
  ['airport', msg('Finding the gate'), [
    [msg('Where is my gate?'), '我的登机口在哪里？', '搭乗口はどこですか？', 'Tōjōguchi wa doko desu ka?', 'Où est ma porte d’embarquement ?', '登机口在哪儿？'],
    [msg('It’s on the next floor up.'), '在上一层。', '一つ上の階です。', 'Hitotsu ue no kai desu.', 'C’est à l’étage au-dessus.', '在上一层。'],
  ]],
  ['help', msg('Asking for help'), [
    [msg('Could you help me?'), '可以帮帮我吗？', '手伝っていただけますか？', 'Tetsudatte itadakemasu ka?', 'Pouvez-vous m’aider ?', '可以帮帮我吗？'],
    [msg('What happened?'), '发生什么事了？', 'どうしましたか？', 'Dō shimashita ka?', 'Que s’est-il passé ?', '发生什么事了？'],
  ]],
];

export function starterDialogues(scene: Scene, language: LanguageCode, meaning: LanguageCode): Dialogue[] {
  const lookup: Partial<Record<LanguageCode, number>> = { en: 0, ja: 2, fr: 4, zh: 5 };
  const index = lookup[language];
  if (index === undefined) return [];
  return [...basics].sort(([a], [b]) => Number(b === scene) - Number(a === scene)).slice(0, 3)
    .map(([, title, pairs]) => ({ title: t(title), lines: pairs.map((pair, i) => ({
      speaker: i % 2 === 0 ? 'you' as const : 'local' as const,
      text: pair[index], reading: language === 'ja' ? pair[3] : undefined,
      // The interface catalog also covers meanings with no recorded original.
      meaning: lookup[meaning] === undefined && meaning === getLocale() ? translate(getLocale(), pair[0]) : pair[lookup[meaning] ?? 0],
    })) }));
}

export function sameDialogue(a: Dialogue, b: Dialogue) {
  return a.lines.length === b.lines.length && a.lines.every((line, i) => {
    const other = b.lines[i];
    return other.speaker === line.speaker && other.text === line.text && other.meaning === line.meaning
      && other.reading === line.reading;
  });
}

/** Guard against romanization-only answers for languages that need their native script.
 * Do not guess dialects or try to classify mixed Latin-script languages. */
export function usesSpokenScript(text: string, language: LanguageCode) {
  const patterns: Partial<Record<LanguageCode, RegExp>> = {
    ja: /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/,
    zh: /[\u3400-\u9fff]/, 'zh-Hant': /[\u3400-\u9fff]/, yue: /[\u3400-\u9fff]/,
    ko: /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/, th: /[\u0e00-\u0e7f]/,
    ar: /[\u0600-\u06ff]/, ru: /[\u0400-\u04ff]/, hi: /[\u0900-\u097f]/,
  };
  return patterns[language]?.test(text) ?? true;
}
