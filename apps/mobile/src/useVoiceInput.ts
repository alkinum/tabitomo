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
import { getSpeechConnection, hasProviderConnection, normalizeWhisperLanguage, transcribeAudioFile, type AISettings, type InstalledModelPack } from '@tabitomo/core';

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

interface VoiceOptions {
  settings: AISettings;
  locale: string;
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
  const { settings, locale, modelId } = options;
  const speech = settings.speechRecognition;
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY, status => {
    const current = active.current;
    if (current?.file && current.phase === 'recording' && (status.hasError || status.mediaServicesDidReset || status.isFinished)) {
      cancel();
      options.onError('Voice recording was interrupted. Try again.');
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
    if (!text.trim()) options.onError('No speech detected. Try recording again.');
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
    options.onError(message);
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

  async function prepare(session: VoiceSession) {
    const current = () => active.current === session;
    if (speech.provider === 'local') {
      if (Platform.OS !== 'ios') throw new Error('Local ASR currently requires an iOS native build.');
      try {
        const pack = await options.getPack(modelId);
        if (!current()) return;
        if (pack) {
          options.notify('Preparing ' + (pack.label || pack.id) + '…');
          await validateNativeLocalModelPackAsync(modelId, pack.rootUri);
          session.pack = pack;
        }
      } catch {
        if (current()) options.notify('Trying Apple on-device Speech.');
      }
    }
    if (!current()) return;
    if (speech.provider !== 'openai-compatible' && !session.pack) {
      const local = speech.provider === 'local';
      const available = Platform.OS === 'ios' && (local
        ? await isNativeOnDeviceSpeechAvailableAsync(locale)
        : await isNativeSpeechAvailableAsync(locale));
      if (!current()) return;
      if (!available) throw new Error(local
        ? 'Download ' + (modelId === 'whisper-base' ? 'Whisper Base' : 'SenseVoice Small') + ' in Settings, or use a language supported by Apple on-device Speech.'
        : 'System speech is unavailable for this language. Choose another speech option in Settings.');
      const authorization = await requestNativeSpeechAuthorizationAsync();
      if (!current()) return;
      if (!authorization.granted) throw new Error('Speech recognition permission is required for voice input.');
      session.native = true;
      if (local) await startNativeSpeechRecognitionAsync(locale, true);
      else await startNativeSpeechRecognitionAsync(locale);
    } else {
      const permission = await requestRecordingPermissionsAsync();
      if (!current()) return;
      if (!permission.granted) throw new Error('Microphone permission is required for voice input.');
      session.file = true;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (!current()) return;
      await recorder.prepareToRecordAsync();
      if (!current()) return;
      recorder.record();
    }
    if (!current()) return;
    session.phase = 'recording';
    options.notify(speech.provider === 'local' ? 'Listening on device…' : 'Listening…');
  }

  async function start() {
    if (active.current) return;
    if (cleanup.current) {
      options.notify('Finishing the previous recording. Try again shortly.');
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
    options.notify('Preparing voice input…');
    try {
      session.preparing = prepare(session);
      await session.preparing;
    } catch (error) {
      if (active.current !== session) return;
      cancel();
      options.onError(error instanceof Error ? error.message : 'Could not start recording.');
    }
  }

  async function stop() {
    const session = active.current;
    if (!session || session.phase === 'finishing') return;
    if (session.phase === 'preparing') return cancel();
    session.phase = 'finishing';
    options.setBusy('transcribing');
    options.notify('Transcribing…');
    let uri: string | null = null;
    try {
      if (session.native) {
        complete(session, (await stopNativeSpeechRecognitionAsync()).text);
        return;
      }
      uri = await releaseFile(session);
      if (session.abort.signal.aborted) return;
      if (!uri) throw new Error('No recording file was produced.');
      const pack = session.pack;
      if (pack) {
        const result = await transcribeWithNativeLocalModelAsync(uri, modelId, pack.rootUri, modelId === 'sensevoice-small'
          ? { language: speech.senseVoiceLanguage || 'auto', useInverseTextNormalization: speech.senseVoiceUseItn ?? true }
          : { language: normalizeWhisperLanguage(speech.whisperLanguage), task: speech.whisperTask || 'transcribe' });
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
      options.onError(error instanceof Error ? error.message : 'Audio transcription failed.');
    } finally { removeRecording(uri); }
  }

  return { start, stop, cancel };
}
