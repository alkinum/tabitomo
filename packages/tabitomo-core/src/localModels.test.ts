import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SETTINGS, deviceOCREngines, localSpeechEngine, localSpeechLanguage, normalizeWhisperLanguage, ppocrReads,
  SUPPORTED_LANGUAGES, type LanguageCode, type SpeechRecognitionSettings,
} from './index';

const languages = Object.keys(SUPPORTED_LANGUAGES) as LanguageCode[];
const speech = (changes: Partial<SpeechRecognitionSettings>): SpeechRecognitionSettings => ({ ...DEFAULT_SETTINGS.speechRecognition, ...changes });

test('SenseVoice is used only for the languages it knows', () => {
  const sense = speech({ localEngine: 'sensevoice' });
  assert.deepEqual(languages.filter(code => localSpeechEngine(sense, code) === 'sensevoice').sort(), ['en', 'ja', 'ko', 'yue', 'zh', 'zh-Hant']);
  assert.equal(localSpeechEngine(speech({ localEngine: 'sensevoice', senseVoiceLanguage: 'ja' }), 'fr'), 'sensevoice');
  for (const code of languages) assert.equal(localSpeechEngine(speech({ localEngine: 'whisper' }), code), 'whisper');
});

test('automatic speech language follows the language being translated', () => {
  const auto = speech({});
  assert.equal(localSpeechLanguage(auto, 'whisper', 'ja'), 'ja');
  assert.equal(localSpeechLanguage(auto, 'whisper', 'zh-Hant'), 'zh');
  assert.equal(localSpeechLanguage(auto, 'whisper', 'yue'), 'zh');
  assert.equal(localSpeechLanguage(auto, 'whisper'), 'auto');
  assert.equal(localSpeechLanguage(auto, 'sensevoice', 'zh-Hant'), 'zh');
  assert.equal(localSpeechLanguage(auto, 'sensevoice', 'yue'), 'yue');
  assert.equal(localSpeechLanguage(auto, 'sensevoice', 'fr'), 'auto');
  assert.equal(localSpeechLanguage(speech({ whisperLanguage: 'ko', senseVoiceLanguage: 'en' }), 'whisper', 'ja'), 'ko');
  assert.equal(localSpeechLanguage(speech({ whisperLanguage: 'ko', senseVoiceLanguage: 'en' }), 'sensevoice', 'ja'), 'en');
  // The native decoder ends the process on an unknown language code.
  for (const code of languages) {
    const language = localSpeechLanguage(auto, 'whisper', code);
    assert.equal(normalizeWhisperLanguage(language), language);
  }
});

test('on-device OCR uses a reader that knows the script', () => {
  assert.deepEqual(deviceOCREngines('ja', true), ['ppocr', 'vision']);
  assert.deepEqual(deviceOCREngines('ko', true), ['vision']);
  assert.deepEqual(deviceOCREngines('fr', true), ['vision', 'ppocr']);
  assert.deepEqual(deviceOCREngines('tl', false), ['ppocr', 'vision']);
  assert.deepEqual(deviceOCREngines('bn', false), []);
  for (const code of ['ko', 'th', 'ru', 'uk', 'ar', 'vi', 'hi', 'he'] as const) assert.equal(ppocrReads(code), false);
});
