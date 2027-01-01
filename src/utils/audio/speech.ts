import { pickVoice, speechLocale, type LanguageCode } from '../../../packages/tabitomo-core/src/languages';

/**
 * Text-to-speech using Web Speech API
 */
export function speakText(text: string, langCode: LanguageCode, onEnd?: () => void): boolean {
  if (!text || text.trim().length === 0) {
    return false;
  }

  // Check if browser supports speech synthesis
  if (!('speechSynthesis' in window)) {
    console.warn('Speech synthesis not supported in this browser');
    return false;
  }

  // Cancel any ongoing speech
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  utterance.lang = speechLocale(langCode);
  utterance.rate = 0.9; // Slightly slower for better clarity
  utterance.pitch = 1;
  utterance.volume = 1;

  const matchingVoice = pickVoice(window.speechSynthesis.getVoices(), langCode);

  if (matchingVoice) {
    utterance.voice = matchingVoice;
  }

  window.speechSynthesis.speak(utterance);
  return true;
}

/**
 * Stop any ongoing speech
 */
export function stopSpeaking(): void {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
