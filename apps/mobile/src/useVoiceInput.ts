import { useEffect, useEffectEvent, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { File } from 'expo-file-system';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import {
  addNativeSpeechErrorListener, addNativeSpeechResultListener, cancelNativeSpeechRecognitionAsync,
  isNativeOnDeviceSpeechAvailableAsync, isNativeSpeechAvailableAsync, requestNativeSpeechAuthorizationAsync,
  startNativeSpeechRecognitionAsync, stopNativeSpeechRecognitionAsync,
} from '@tabitomo/native-speech';
import { transcribeWithNativeLocalModelAsync, validateNativeLocalModelPackAsync } from '@tabitomo/native-local-models';
import { errorText, getSpeechConnection, hasProviderConnection, localSpeechLanguage, t, transcribeAudioFile, type AISettings, type InstalledModelPack, type LanguageCode } from '@tabitomo/core';

type PackId = 'whisper-base' | 'sensevoice-small';
type VoiceSession = {
  phase: 'preparing' | 'recording' | 'finishing';
  native: boolean;
  file: boolean;
  pack?: InstalledModelPack;
  abort: AbortController;
  release?: Promise<string | null>;
  preparing?: Promise<void>;
};

// Speech does not need more. A cloud upload is a quarter of the size of the
// high-quality preset, and an on-device model resamples to this rate anyway.
const RECORDING = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 16_000, numberOfChannels: 1, bitRate: 48_000 };

interface VoiceOptions {
  settings: AISettings;
  locale: string;
  sourceLang: LanguageCode;
  modelId: PackId;
  getPack(id: PackId): Promise<InstalledModelPack | null>;
  onSetup(): void;
  onStart(): void;
  onPartial(text: string): void;
  onFinal(text: string): void;
  onError(message: string): void;
  notify(message: string | null): void;
  setBusy(value: 'recording' | 'transcribing' | 'idle'): void;
}

// A new download of the same model gets another try.
const packKey = (pack: InstalledModelPack) => `${pack.rootUri}:${pack.installedAt}`;

function removeRecording(uri: string | null) {
  if (!uri) return;
  try {
    if (Platform.OS === 'web') URL.revokeObjectURL(uri);
    else {
      const file = new File(uri);
      if (file.exists) file.delete();
    }
  } catch { /* Expo can already have reclaimed its cache file. */ }
}

/** A session owns its microphone, recording, settings and upload. A background
 * transition or change of profile must never redirect audio to another server. */
export function useVoiceInput(options: VoiceOptions) {
  const active = useRef<VoiceSession | null>(null);
  const cleanup = useRef<Promise<void> | null>(null);
  const unusablePack = useRef<string | null>(null);
  const { settings, locale, modelId, sourceLang } = options;
  const speech = settings.speechRecognition;
  const modelOptions = modelId === 'sensevoice-small'
    ? { language: localSpeechLanguage(speech, 'sensevoice', sourceLang), useInverseTextNormalization: speech.senseVoiceUseItn ?? true }
    : { language: localSpeechLanguage(speech, 'whisper', sourceLang), task: speech.whisperTask || 'transcribe' };
  const recorder = useAudioRecorder(RECORDING, status => {
    const current = active.current;
    if (current?.file && current.phase === 'recording' && (status.hasError || status.mediaServicesDidReset || status.isFinished)) {
      cancel();
      options.onError(t('Voice recording was interrupted. Try again.'));
    }
  });

  function releaseFile(session: VoiceSession) {
    session.release ??= (async () => {
      if (!session.file) return null;
      try {
        await recorder.stop();
        return recorder.uri;
      } finally {
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      }
    })();
    return session.release;
  }

  function cancel() {
    const session = active.current;
    if (!session) return;
    active.current = null;
    session.abort.abort();
    options.setBusy('idle');
    options.notify(null);
    if (session.native) void cancelNativeSpeechRecognitionAsync().catch(() => {});
    // Do not race a late permission decision or preparation against another start.
    const done = (async () => {
      await session.preparing?.catch(() => {});
      if (session.native) await cancelNativeSpeechRecognitionAsync().catch(() => {});
      else if (session.file) removeRecording(await releaseFile(session).catch(() => null));
    })();
    cleanup.current = done;
    void done.finally(() => { if (cleanup.current === done) cleanup.current = null; });
  }

  function complete(session: VoiceSession, text: string) {
    if (active.current !== session) return;
    active.current = null;
    options.setBusy('idle');
    if (!text.trim()) options.onError(t('No speech detected. Try recording again.'));
    else options.onFinal(text.trim());
  }

  const cancelCurrent = useEffectEvent(cancel);
  const nativeResult = useEffectEvent((text: string, final: boolean) => {
    const session = active.current;
    if (!session?.native || session.phase === 'finishing') return;
    if (final) complete(session, text);
    else options.onPartial(text);
  });
  const nativeError = useEffectEvent((message: string) => {
    if (!active.current?.native) return;
    cancel();
    options.onError(t(message));
  });

  useEffect(() => {
    const results = addNativeSpeechResultListener(event => nativeResult(event.text, event.isFinal));
    const errors = addNativeSpeechErrorListener(event => nativeError(event.message));
    const listener = AppState.addEventListener('change', state => {
      // Entering the iOS permission dialog is "inactive", not background.
      if (state === 'background') cancelCurrent();
    });
    return () => {
      results?.remove();
      errors?.remove();
      listener.remove();
      cancelCurrent();
    };
  }, []);

  /** Loading takes up to a few seconds. The microphone is already open, so the
   * first words are kept. If the model cannot load, start again with Apple Speech. */
  function loadWhileRecording(session: VoiceSession, pack: InstalledModelPack) {
    validateNativeLocalModelPackAsync(modelId, pack.rootUri, modelOptions).catch(async () => {
      unusablePack.current = packKey(pack);
      if (active.current !== session || session.phase === 'finishing') return;
      cancel();
      await cleanup.current;
      if (!active.current) void start();
    });
  }

  async function prepare(session: VoiceSession) {
    const current = () => active.current === session;
    if (speech.provider === 'local') {
      if (Platform.OS !== 'ios') throw new Error(t('Local speech recognition needs the iOS app.'));
      const pack = await options.getPack(modelId).catch(() => null);
      if (!current()) return;
      if (pack && packKey(pack) !== unusablePack.current) session.pack = pack;
      else if (pack) options.notify(t('Trying Apple on-device Speech.'));
    }
    if (!current()) return;
    if (speech.provider !== 'openai-compatible' && !session.pack) {
      const local = speech.provider === 'local';
      const available = Platform.OS === 'ios' && (local
        ? await isNativeOnDeviceSpeechAvailableAsync(locale)
        : await isNativeSpeechAvailableAsync(locale));
      if (!current()) return;
      if (!available) throw new Error(local
        ? t('Download {name} in Settings, or use a language supported by Apple on-device Speech.', {
          name: modelId === 'whisper-base' ? 'Whisper Base' : 'SenseVoice Small',
        })
        : t('System speech is unavailable for this language. Choose another speech option in Settings.'));
      const authorization = await requestNativeSpeechAuthorizationAsync();
      if (!current()) return;
      if (!authorization.granted) throw new Error(t('Speech recognition permission is required for voice input.'));
      session.native = true;
      if (local) await startNativeSpeechRecognitionAsync(locale, true);
      else await startNativeSpeechRecognitionAsync(locale);
    } else {
      const permission = await requestRecordingPermissionsAsync();
      if (!current()) return;
      if (!permission.granted) throw new Error(t('Microphone permission is required for voice input.'));
      session.file = true;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (!current()) return;
      await recorder.prepareToRecordAsync();
      if (!current()) return;
      recorder.record();
      if (session.pack) loadWhileRecording(session, session.pack);
    }
    if (!current()) return;
    session.phase = 'recording';
    options.notify(speech.provider === 'local' ? t('Listening on device…') : t('Listening…'));
  }

  async function start() {
    if (active.current) return;
    if (cleanup.current) {
      options.notify(t('Finishing the previous recording. Try again shortly.'));
      return;
    }
    if (speech.provider === 'openai-compatible' && !hasProviderConnection(getSpeechConnection(settings))) {
      options.onSetup();
      return;
    }
    const session: VoiceSession = { phase: 'preparing', native: false, file: false, abort: new AbortController() };
    active.current = session;
    options.onStart();
    options.setBusy('recording');
    options.notify(t('Preparing voice input…'));
    try {
      session.preparing = prepare(session);
      await session.preparing;
    } catch (error) {
      if (active.current !== session) return;
      cancel();
      options.onError(errorText(error, t('Could not start recording.')));
    }
  }

  async function stop() {
    const session = active.current;
    if (!session || session.phase === 'finishing') return;
    if (session.phase === 'preparing') return cancel();
    session.phase = 'finishing';
    options.setBusy('transcribing');
    options.notify(t('Transcribing…'));
    let uri: string | null = null;
    try {
      if (session.native) {
        complete(session, (await stopNativeSpeechRecognitionAsync()).text);
        return;
      }
      uri = await releaseFile(session);
      if (session.abort.signal.aborted) return;
      if (!uri) throw new Error(t('No recording file was produced.'));
      const pack = session.pack;
      if (pack) {
        const result = await transcribeWithNativeLocalModelAsync(uri, modelId, pack.rootUri, modelOptions);
        complete(session, result.text);
      } else {
        const file = Platform.OS === 'web'
          ? await (await fetch(uri, { signal: session.abort.signal })).blob()
          : new File(uri);
        complete(session, await transcribeAudioFile(file, settings, session.abort.signal));
      }
    } catch (error) {
      if (session.abort.signal.aborted) return;
      cancel();
      options.onError(errorText(error, t('Audio transcription failed.')));
    } finally { removeRecording(uri); }
  }

  return { start, stop, cancel };
}
