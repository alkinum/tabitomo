import { errorText, t } from '../../packages/tabitomo-core/src/i18n';
import { joinUtterances, languageName, languageOptions as languageChoices, recognitionLocale } from '../../packages/tabitomo-core/src/languages';
import { useTravel } from '../travel/context';
import { webTravel } from '../travel/platform';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { hasGeneralAISettings } from '../utils/config/settings';
import React, { useEffect, useState, useRef, useCallback, lazy, Suspense } from 'react';
import { translateText, type LanguageCode } from '../utils/translation/translation';
import { speakText, stopSpeaking } from '../utils/audio/speech';
import { transcribeCloudAudio } from '../utils/audio/audioTranscription';
import { RealtimeTranscriptionService } from '../utils/audio/realtimeTranscription';
import { transcribeLocalRecording } from '../utils/audio/localAsr';
import { performOCR, imageToBase64, streamTranslateImageWithVLM } from '../utils/image/imageOcr';
import { getSpeechConnection } from '../../packages/tabitomo-core/src/speech';
import { isLocalProviderEndpoint } from '../utils/config/settings';
import { translatedOverlay } from '../utils/image/overlay';
import { translateOCRLines } from '../../packages/tabitomo-core/src/image';
import { imageSetupIssue, supportsOCROverlay } from '../../packages/tabitomo-core/src/inputOptions';
import { explainWord, quickQA } from '../utils/translation/explanation';
import { Mic, Image as ImageIcon, ArrowLeftRight, X, Copy, Check, Volume2, Camera, Keyboard, Loader2 } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { AISettings } from '../utils/config/settings';
import { ImageLightbox } from './ImageLightbox';

// Lazy load CameraPanel - only loaded when user opens camera
const CameraPanel = lazy(() => import('./CameraPanel').then(module => ({ default: module.CameraPanel })));
import { useToast } from './ui/use-toast';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

// Provider Markdown is untrusted. Do not let an answer trigger automatic
// network requests, even when it was generated entirely on the device.
const assistantMarkdown: Components = {
  img: ({ alt }) => <>{alt}</>,
  a: ({ href, children }) => {
    try {
      const url = new URL(href ?? '');
      if (url.protocol === 'https:' && !url.username && !url.password)
        return <a href={url.href} target="_blank" rel="noopener noreferrer">{children}</a>;
    } catch { /* Render unsupported and relative links as text. */ }
    return <>{children}</>;
  },
};

// Web Speech API types
interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
}

interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: (event: SpeechRecognitionEvent) => void;
  onerror: (event: SpeechRecognitionErrorEvent) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  }
}

type InputMethod = 'text' | 'image' | 'qa';
type TextMode = 'translation' | 'explanation';

interface TranslationToolProps {
  taskChanged(task: 'translation' | 'image' | 'general'): void;
  settings: AISettings;
  onOpenSettings: (initialTab?: 'general' | 'translation' | 'speech' | 'image') => void;
}

interface CachedTranslation {
  result: string;
  timestamp: number;
}

// Cache duration: 10 minutes
const CACHE_DURATION = 10 * 60 * 1000;

export const TranslationTool: React.FC<TranslationToolProps> = ({ settings, onOpenSettings, taskChanged }) => {
  // Language state
  const [sourceLang, setSourceLang] = useState<LanguageCode>('zh');
  const [targetLang, setTargetLang] = useState<LanguageCode>('ja');
  // Text state
  const [sourceText, setSourceText] = useState('');
  const [targetText, setTargetText] = useState('');
  const [furiganaHtml, setFuriganaHtml] = useState<{ text: string; html: string } | null>(null);
  // UI state
  const [inputMethod, setInputMethod] = useState<InputMethod>('text');
  const [textMode, setTextMode] = useState<TextMode>('translation');
  const [isTranslating, setIsTranslating] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyGenerationRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const recordingSessionRef = useRef(0);
  const recordingStartingRef = useRef(false);
  const audioAbortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const realtimeTranscriptionRef = useRef<RealtimeTranscriptionService | null>(null);
  const [interimTranscript, setInterimTranscript] = useState('');
  const realtimeTranslationTimerRef = useRef<NodeJS.Timeout | null>(null);
  // Image state
  const [image, setImage] = useState<string | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [translatedImage, setTranslatedImage] = useState<string | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [useVLMMode, setUseVLMMode] = useState(false);
  // Animation refs
  const targetInputRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Debounce timer ref
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  // AbortController refs for cancelling ongoing requests
  const translationAbortControllerRef = useRef<AbortController | null>(null);
  const explanationAbortControllerRef = useRef<AbortController | null>(null);
  const qaAbortControllerRef = useRef<AbortController | null>(null);
  const imageAbortControllerRef = useRef<AbortController | null>(null);
  const imageSelectionRef = useRef(0);
  // Translation cache
  const translationCacheRef = useRef<Map<string, CachedTranslation>>(new Map());
  const speechProvider = settings.speechRecognition.provider;
  // Toast hook
  const { toast } = useToast();
  const { go, state: travelState } = useTravel();

  const cancelAudio = useCallback(() => {
    recordingSessionRef.current += 1;
    recordingStartingRef.current = false;
    audioAbortRef.current?.abort();
    audioAbortRef.current = null;
    if (realtimeTranslationTimerRef.current) clearTimeout(realtimeTranslationTimerRef.current);
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = () => {};
      recognition.onerror = () => {};
      recognition.onend = () => {};
      try { if (recognition.abort) recognition.abort(); else recognition.stop(); } catch { /* Already stopped. */ }
    }
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder) {
      recorder.onstop = null;
      recorder.ondataavailable = recorder.onerror = null;
      try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* The device disconnected. */ }
      recorder.stream.getTracks().forEach(track => track.stop());
    }
    const realtime = realtimeTranscriptionRef.current;
    realtimeTranscriptionRef.current = null;
    if (realtime) void realtime.cancel().catch(() => {});
    setIsRecording(false);
    setIsTranscribing(false);
    setInterimTranscript('');
  }, []);
  useEffect(() => cancelAudio, [settings, inputMethod, sourceLang, targetLang, textMode, cancelAudio]);

  useEffect(() => {
    const release = () => {
      cancelAudio();
      setIsCameraOpen(false);
    };
    const visibility = () => { if (document.hidden) release(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', release);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', release);
    };
  }, [cancelAudio]);

  const cancelWorkspaceRequest = useCallback(() => {
    imageSelectionRef.current += 1;
    if (explanationAbortControllerRef.current || qaAbortControllerRef.current || imageAbortControllerRef.current) {
      setTargetText('');
    }
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = null;
    for (const ref of [translationAbortControllerRef, explanationAbortControllerRef, qaAbortControllerRef, imageAbortControllerRef]) {
      ref.current?.abort();
      ref.current = null;
    }
    setIsTranslating(false);
    setIsProcessingImage(false);
    setIsThinking(false);
    setError(null);
  }, []);

  // Reopening a hidden React Activity reconnects effects. Preserve the draft
  // and completed result in memory, but never restart a request or a camera.
  const lastSettings = useRef(settings);
  useEffect(() => {
    if (lastSettings.current !== settings) {
      lastSettings.current = settings;
      translationCacheRef.current.clear();
      setTargetText('');
      setTranslatedImage(null);
    }
    return () => {
      cancelWorkspaceRequest();
      setIsCameraOpen(false);
      setIsLightboxOpen(false);
    };
  }, [settings, cancelWorkspaceRequest]);

  useEffect(() => {
    copyGenerationRef.current += 1;
    setCopied(false);
    setIsSpeaking(false);
    stopSpeaking();
    return () => {
      copyGenerationRef.current += 1;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      stopSpeaking();
    };
  }, [targetText, targetLang]);

  const changeLanguage = (side: 'source' | 'target', language: LanguageCode) => {
    cancelWorkspaceRequest();
    setTargetText('');
    setTranslatedImage(null);
    if (side === 'source') setSourceLang(language);
    else setTargetLang(language);
  };

  // Check if general AI service is configured
  const isGeneralAIConfigured = () => {
    return hasGeneralAISettings(settings);
  };

  // Handle input method change and clear inputs
  const handleInputMethodChange = (method: InputMethod) => {
    const previousMethod = inputMethod;
    setInputMethod(method);
    cancelWorkspaceRequest();
    // Reset text mode when changing input method
    setTextMode('translation');
    // Clear all inputs and outputs
    if (previousMethod === 'image' || method === 'image') setSourceText('');
    setTargetText('');
    setImage(null);
    setTranslatedImage(null);
    setError(null);
    // Stop any ongoing recording
    if (isRecording) {
      stopRecording();
    }
    // Auto-swap languages when switching between modes
    if (previousMethod === 'text' && method === 'image') {
      // Switching from text to image: swap languages
      const tempLang = sourceLang;
      setSourceLang(targetLang);
      setTargetLang(tempLang);
    } else if (previousMethod === 'image' && method === 'text') {
      // Switching from image to text: swap back
      const tempLang = sourceLang;
      setSourceLang(targetLang);
      setTargetLang(tempLang);
    } else if (previousMethod === 'image' && method === 'qa') {
      // Switching from image to q/a: swap languages
      const tempLang = sourceLang;
      setSourceLang(targetLang);
      setTargetLang(tempLang);
    } else if (previousMethod === 'qa' && method === 'image') {
      // Switching from q/a to image: swap back
      const tempLang = sourceLang;
      setSourceLang(targetLang);
      setTargetLang(tempLang);
    }
  };

  // Auto-resize textarea
  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea && inputMethod === 'text') {
      textarea.style.height = 'auto';
      textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
    }
  }, [sourceText, inputMethod]);

  // Generate cache key
  const getCacheKey = (text: string, from: LanguageCode, to: LanguageCode): string => {
    return `${from}:${to}:${text}`;
  };

  // Check if cached translation is still valid
  const getCachedTranslation = (text: string, from: LanguageCode, to: LanguageCode): string | null => {
    const key = getCacheKey(text, from, to);
    const cached = translationCacheRef.current.get(key);

    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
      return cached.result;
    }

    // Remove expired cache entry
    if (cached) {
      translationCacheRef.current.delete(key);
    }

    return null;
  };

  // Save translation to cache
  const cacheTranslation = (text: string, from: LanguageCode, to: LanguageCode, result: string): void => {
    const key = getCacheKey(text, from, to);
    translationCacheRef.current.set(key, {
      result,
      timestamp: Date.now(),
    });

    // Clean up old cache entries (keep cache size manageable)
    if (translationCacheRef.current.size > 100) {
      const entries = Array.from(translationCacheRef.current.entries());
      entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
      // Remove oldest 20 entries
      for (let i = 0; i < 20; i++) {
        translationCacheRef.current.delete(entries[i][0]);
      }
    }
  };

  // Ignore annotation work for an old result or a streamed Markdown response.
  useEffect(() => {
    let active = true;
    setFuriganaHtml(null);
    if (targetText && targetLang === 'ja' && inputMethod === 'text' && textMode === 'translation') {
      void import('../utils/language/japanese').then(({ addFuriganaAnnotations }) => addFuriganaAnnotations(targetText))
        .then(html => { if (active) setFuriganaHtml({ text: targetText, html }); })
        .catch(() => { if (active) setFuriganaHtml(null); });
    }
    return () => { active = false; };
  }, [targetText, targetLang, inputMethod, textMode]);

  // Handle language swap
  const handleSwapLanguages = () => {
    cancelWorkspaceRequest();
    setTranslatedImage(null);
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
    if (inputMethod !== 'image') {
      // Without a result there is nothing to swap in. Keep what was typed.
      if (targetText.trim()) {
        setSourceText(targetText);
        setTargetText(sourceText);
      }
    } else {
      setTargetText('');
    }
    // Add a little animation to the swap button
    const swapButton = document.getElementById('swap-button');
    if (swapButton) {
      swapButton.classList.add('rotate-animation');
      setTimeout(() => {
        swapButton.classList.remove('rotate-animation');
      }, 500);
    }
  };
  // Handle translation
  const handleTranslate = async (text: string, from: LanguageCode, to: LanguageCode) => {
    if (!text.trim()) {
      setTargetText('');
      return;
    }

    // Check if source and target languages are the same
    if (from === to) {
      toast({
        variant: "destructive",
        title: t('Invalid Language Selection'),
        description: t('Source and target languages cannot be the same. Please select different languages.'),
      });
      return;
    }

    cancelWorkspaceRequest();
    // Check cache first
    const cachedResult = getCachedTranslation(text, from, to);
    if (cachedResult) {
      setTargetText(cachedResult);
      return;
    }

    // Cancel any existing translation request
    if (translationAbortControllerRef.current) {
      translationAbortControllerRef.current.abort();
    }

    // Create new AbortController for this request
    const abortController = new AbortController();
    translationAbortControllerRef.current = abortController;

    setIsTranslating(true);
    setError(null);

    try {
      const result = await translateText(text, from, to, settings, abortController.signal);

      // Only update state if this request wasn't cancelled
      if (!abortController.signal.aborted) {
        setTargetText(result);
        // Cache the result
        cacheTranslation(text, from, to, result);
      }
    } catch (error) {
      // Don't show error if request was cancelled
      if (abortController.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        return;
      }
      setError(errorText(error, 'Translation failed'));
      setTargetText('');
    } finally {
      // Only clear loading state if this is still the active request
      if (translationAbortControllerRef.current === abortController) {
        setIsTranslating(false);
        translationAbortControllerRef.current = null;
      }
    }
  };
  // Handle explanation (word/sentence/grammar)
  const handleWordExplanation = async (word: string, wordLang: LanguageCode, explanationLang: LanguageCode) => {
    if (!word.trim()) {
      setTargetText('');
      return;
    }

    // Check if general AI is configured
    if (!isGeneralAIConfigured()) {
      toast({
        variant: "destructive",
        title: t('General AI Service Required'),
        description: t('Please configure the General AI service in Settings to use the Explanation feature.'),
        action: (
          <button
            onClick={() => onOpenSettings('general')}
            className="px-3 py-1.5 bg-white text-indigo-600 text-xs rounded-lg hover:bg-indigo-50"
          >
            {t('Open Settings')}
          </button>
        ),
      });
      return;
    }

    // Cancel any existing explanation request
    if (explanationAbortControllerRef.current) {
      explanationAbortControllerRef.current.abort();
    }

    // Create new AbortController for this request
    const abortController = new AbortController();
    explanationAbortControllerRef.current = abortController;

    setIsTranslating(true);
    setError(null);
    setTargetText('');
    setIsThinking(false);

    try {
      let streamedText = '';
      for await (const chunk of explainWord(word, wordLang, explanationLang, settings, abortController.signal)) {
        // Check if request was cancelled
        if (abortController.signal.aborted) {
          break;
        }

        // Handle thinking markers
        if (chunk === '___THINKING_START___') {
          setIsThinking(true);
          continue;
        }
        if (chunk === '___THINKING_END___') {
          setIsThinking(false);
          continue;
        }

        streamedText += chunk;
        setTargetText(streamedText);
      }
    } catch (error) {
      // Don't show error if request was cancelled
      if (abortController.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        return;
      }
      setError(errorText(error, 'Explanation failed'));
      setTargetText('');
    } finally {
      // Only clear loading state if this is still the active request
      if (explanationAbortControllerRef.current === abortController) {
        setIsTranslating(false);
        setIsThinking(false);
        explanationAbortControllerRef.current = null;
      }
    }
  };

  // Handle Q/A
  const handleQA = async (question: string, questionLang: LanguageCode, answerLang: LanguageCode) => {
    if (!question.trim()) {
      setTargetText('');
      return;
    }

    // Check if general AI is configured
    if (!isGeneralAIConfigured()) {
      toast({
        variant: "destructive",
        title: t('General AI Service Required'),
        description: t('Please configure the General AI service in Settings to use the Q&A feature.'),
        action: (
          <button
            onClick={() => onOpenSettings('general')}
            className="px-3 py-1.5 bg-white text-indigo-600 text-xs rounded-lg hover:bg-indigo-50"
          >
            {t('Open Settings')}
          </button>
        ),
      });
      return;
    }

    // Cancel any existing Q/A request
    if (qaAbortControllerRef.current) {
      qaAbortControllerRef.current.abort();
    }

    // Create new AbortController for this request
    const abortController = new AbortController();
    qaAbortControllerRef.current = abortController;

    setIsTranslating(true);
    setError(null);
    setTargetText('');
    setIsThinking(false);

    try {
      let streamedText = '';
      for await (const chunk of quickQA(question, questionLang, answerLang, settings, abortController.signal)) {
        // Check if request was cancelled
        if (abortController.signal.aborted) {
          break;
        }

        // Handle thinking markers
        if (chunk === '___THINKING_START___') {
          setIsThinking(true);
          continue;
        }
        if (chunk === '___THINKING_END___') {
          setIsThinking(false);
          continue;
        }

        streamedText += chunk;
        setTargetText(streamedText);
      }
    } catch (error) {
      // Don't show error if request was cancelled
      if (abortController.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        return;
      }
      setError(errorText(error, 'Q/A failed'));
      setTargetText('');
    } finally {
      // Only clear loading state if this is still the active request
      if (qaAbortControllerRef.current === abortController) {
        setIsTranslating(false);
        setIsThinking(false);
        qaAbortControllerRef.current = null;
      }
    }
  };

  const runCurrentText = (text: string) => {
    if (inputMethod === 'qa') void handleQA(text, sourceLang, targetLang);
    else if (textMode === 'explanation') void handleWordExplanation(text, sourceLang, targetLang);
    else void handleTranslate(text, sourceLang, targetLang);
  };

  // Handle text input
  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newText = e.target.value;
    setSourceText(newText);
    cancelAudio();
    cancelWorkspaceRequest();
    setTargetText('');

    // Clear previous timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Auto translate/explain/answer after a short delay
    if (newText.trim()) {
      debounceTimerRef.current = setTimeout(() => {
        if (inputMethod === 'text' && textMode === 'explanation') {
          handleWordExplanation(newText, sourceLang, targetLang);
        } else if (inputMethod === 'qa') {
          handleQA(newText, sourceLang, targetLang);
        } else {
          handleTranslate(newText, sourceLang, targetLang);
        }
      }, 600);
    } else {
      setTargetText('');
    }
  };
  // Copy feedback belongs to the result that was actually copied.
  const copyToClipboard = async () => {
    if (!targetText) return;
    const generation = ++copyGenerationRef.current;
    try {
      await navigator.clipboard.writeText(targetText);
      if (generation !== copyGenerationRef.current) return;
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ variant: 'destructive', title: t('Copy failed'), description: t('Allow clipboard access or select and copy the text.') });
    }
  };
  const toggleSpeech = () => {
    if (isSpeaking) { stopSpeaking(); setIsSpeaking(false); return; }
    try {
      const started = speakText(targetText, targetLang, () => setIsSpeaking(false));
      setIsSpeaking(started);
      if (!started) toast({ variant: 'destructive', title: t('Audio unavailable'), description: t('Speech playback is not available in this browser.') });
    } catch {
      setIsSpeaking(false);
      toast({ variant: 'destructive', title: t('Audio unavailable'), description: t('Could not start speech playback. Try again.') });
    }
  };
  // Scope every permission prompt, transcript and media callback to its recording.
  const startRecording = async () => {
    if (recordingStartingRef.current || isRecording || isTranscribing) return;
    if (speechProvider === 'local' && !settings.speechRecognition.localModelPath?.trim()) {
      setError(t('Set a local model directory in Speech settings before recording.'));
      onOpenSettings('speech');
      return;
    }
    if (speechProvider === 'openai-compatible') {
      const connection = getSpeechConnection(settings);
      if (!connection.endpoint || !connection.modelName || (!connection.apiKey && !isLocalProviderEndpoint(connection.endpoint))) {
        setError(t('Choose a speech server and model. Remote services also need an API key.'));
        onOpenSettings('speech');
        return;
      }
    }
    cancelAudio();
    cancelWorkspaceRequest();
    const session = ++recordingSessionRef.current;
    const current = () => session === recordingSessionRef.current;
    recordingStartingRef.current = true;
    setSourceText(''); setTargetText(''); setInterimTranscript(''); setError(null);
    setIsRecording(true);
    try {
      if (speechProvider === 'web-speech') {
        if (!current()) return;
        const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognitionAPI) throw new Error(t('Voice recognition is not supported in this browser.'));
        const recognition = new SpeechRecognitionAPI();
        recognitionRef.current = recognition;
        recognition.lang = recognitionLocale(sourceLang);
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        let transcript = '';
        recognition.onresult = event => {
          if (!current()) return;
          transcript = Array.from(event.results).map(result => result[0].transcript).join('');
          setSourceText(transcript);
        };
        recognition.onerror = event => {
          if (!current()) return;
          cancelAudio();
          setError(event.error === 'not-allowed' || event.error === 'audio-capture'
            ? t('Allow microphone access in your browser settings to use voice input.')
            : t('Voice recognition error: {error}', { error: event.error }));
        };
        recognition.onend = () => {
          if (!current()) return;
          recognitionRef.current = null;
          setIsRecording(false);
          if (transcript.trim()) runCurrentText(transcript.trim());
          else setError(t('No speech detected. Try recording again.'));
        };
        recognition.start();
        return;
      }
      if (settings.speechRecognition.enableRealtimeTranscription !== false) {
        let transcript = '';
        const realtime = new RealtimeTranscriptionService(settings, {
          sourceLang,
          onTranscript: (text, isFinal) => {
            if (!current()) return;
            if (!isFinal) { setInterimTranscript(text); return; }
            transcript = joinUtterances([transcript, text], sourceLang);
            setSourceText(transcript); setInterimTranscript('');
            if (realtimeTranslationTimerRef.current) clearTimeout(realtimeTranslationTimerRef.current);
            realtimeTranslationTimerRef.current = setTimeout(() => {
              if (current() && transcript.trim()) runCurrentText(transcript.trim());
            }, 800);
          },
          onError: error => {
            if (!current()) return;
            cancelAudio();
            setError(t(error.message));
          },
        });
        realtimeTranscriptionRef.current = realtime;
        await realtime.start();
        if (!current()) await realtime.cancel();
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!current()) { stream.getTracks().forEach(track => track.stop()); return; }
      try {
        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        const chunks: Blob[] = [];
        recorder.ondataavailable = event => { if (event.data.size > 0) chunks.push(event.data); };
        recorder.onerror = () => {
          if (!current()) return;
          cancelAudio();
          setError(t('Voice recording was interrupted. Try again.'));
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach(track => track.stop());
          if (!current()) return;
          mediaRecorderRef.current = null;
          setIsRecording(false); setIsTranscribing(true);
          const controller = new AbortController();
          audioAbortRef.current = controller;
          try {
            const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || 'audio/webm' });
            const text = speechProvider === 'local'
              ? await transcribeLocalRecording(blob, settings, sourceLang, controller.signal)
              : await transcribeCloudAudio(blob, settings, controller.signal);
            if (current()) {
              setSourceText(text);
              if (text.trim()) runCurrentText(text);
              else setError(t('No speech detected. Try recording again.'));
            }
          } catch (error) {
            if (current() && !controller.signal.aborted) setError(errorText(error, 'Transcription failed'));
          } finally {
            if (current()) { audioAbortRef.current = null; setIsTranscribing(false); }
          }
        };
        recorder.start();
      } catch (error) {
        stream.getTracks().forEach(track => track.stop());
        throw error;
      }
    } catch (error) {
      if (current()) {
        cancelAudio();
        setError(errorText(error, 'Could not start voice input.'));
      }
    } finally {
      if (current()) recordingStartingRef.current = false;
    }
  };

  const stopRecording = async () => {
    if (recordingStartingRef.current) { cancelAudio(); return; }
    const session = recordingSessionRef.current;
    if (realtimeTranslationTimerRef.current) clearTimeout(realtimeTranslationTimerRef.current);
    const realtime = realtimeTranscriptionRef.current;
    if (realtime) {
      setIsRecording(false); setIsTranscribing(true);
      try {
        const transcript = await realtime.stop();
        if (session !== recordingSessionRef.current) return;
        if (realtimeTranslationTimerRef.current) clearTimeout(realtimeTranslationTimerRef.current);
        setInterimTranscript(''); setSourceText(transcript);
        if (transcript.trim()) runCurrentText(transcript.trim());
        else setError(t('No speech detected. Try recording again.'));
      } catch (error) {
        if (session === recordingSessionRef.current) setError(errorText(error, 'Could not finish voice input.'));
      } finally {
        if (realtimeTranscriptionRef.current === realtime) realtimeTranscriptionRef.current = null;
        if (session === recordingSessionRef.current) setIsTranscribing(false);
      }
      return;
    }
    if (mediaRecorderRef.current?.state === 'recording') {
      try { mediaRecorderRef.current.stop(); }
      catch {
        cancelAudio();
        setError(t('Could not finish recording. Try again.'));
      }
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); }
      catch { cancelAudio(); }
    }
  };

  // Process image (shared between upload and camera)
  const processImage = async (base64Image: string, visionMode = useVLMMode) => {
    // Check if source and target languages are the same
    if (sourceLang === targetLang) {
      toast({
        variant: "destructive",
        title: t('Invalid Language Selection'),
        description: t('Source and target languages cannot be the same. Please select different languages.'),
      });
      return;
    }

    // Cancel any existing image processing request
    if (imageAbortControllerRef.current) {
      imageAbortControllerRef.current.abort();
    }

    // Create new AbortController for this request
    const abortController = new AbortController();
    imageAbortControllerRef.current = abortController;

    try {
      setIsProcessingImage(true);
      setError(null);
      setSourceText('');
      setTargetText('');
      setTranslatedImage(null);
      setImage(base64Image);

      const signal = abortController.signal;
      const issue = imageSetupIssue(settings, visionMode ? 'vlm' : 'ocr');
      if (issue) throw new Error(issue);
      if (visionMode) {
        let streamedText = '';
        for await (const chunk of streamTranslateImageWithVLM(base64Image, sourceLang, targetLang, settings, signal)) {
          if (signal.aborted) return;
          streamedText += chunk;
          setTargetText(streamedText);
        }
        return;
      }

      const ocrTexts = await performOCR(base64Image, settings, sourceLang, signal);
      if (signal.aborted) return;
      if (!ocrTexts.length) throw new Error(t('No readable text found. Try a clearer photo.'));
      const translations = await translateOCRLines(ocrTexts, sourceLang, targetLang, settings, signal);
      if (signal.aborted) return;
      const overlay = await translatedOverlay(base64Image, ocrTexts, translations, signal).catch(() => null);
      if (signal.aborted) return;
      setSourceText(ocrTexts.map(line => line.text).join('\n'));
      setTargetText(translations.join('\n'));
      setTranslatedImage(overlay);
    } catch (err) {
      if (abortController.signal.aborted || (err instanceof Error && err.name === 'AbortError')) return;
      setTargetText('');
      setError(errorText(err, 'Image translation failed. Try again.'));
    } finally {
      if (imageAbortControllerRef.current === abortController) {
        setIsProcessingImage(false);
        imageAbortControllerRef.current = null;
      }
    }
  };

  // Handle camera capture
  const handleCameraCapture = async (base64Image: string) => {
    await processImage(base64Image);
  };
  // Handle image upload
  const {
    getRootProps,
    getInputProps
  } = useDropzone({
    onDrop: async acceptedFiles => {
      if (acceptedFiles.length === 0) return;
      const file = acceptedFiles[0];
      const selection = ++imageSelectionRef.current;

      try {
        const base64Image = await imageToBase64(file);
        if (selection !== imageSelectionRef.current) return;
        await processImage(base64Image);
      } catch (err) {
        if (selection !== imageSelectionRef.current) return;
        setError(errorText(err, 'Image processing failed'));
      }
    },
    accept: {
      'image/*': ['.jpeg', '.jpg', '.png']
    },
    maxFiles: 1,
  });
  const selectWorkspaceMode = (mode: 'translation' | 'explanation' | 'qa') => {
    cancelWorkspaceRequest();
    setTargetText(''); setTranslatedImage(null);
    handleInputMethodChange(mode === 'qa' ? 'qa' : 'text');
    setTextMode(mode === 'explanation' ? 'explanation' : 'translation');
  };
  const runText = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (inputMethod === 'qa') void handleQA(sourceText, sourceLang, targetLang);
    else if (textMode === 'explanation') void handleWordExplanation(sourceText, sourceLang, targetLang);
    else void handleTranslate(sourceText, sourceLang, targetLang);
  };
  const busy = isTranslating || isProcessingImage || isTranscribing;
  useEffect(() => {
    taskChanged(inputMethod === 'image' ? 'image' : inputMethod === 'qa' || textMode === 'explanation' ? 'general' : 'translation');
  }, [inputMethod, textMode, taskChanged]);
  const assistantMode = inputMethod === 'qa' || (inputMethod === 'text' && textMode === 'explanation');
  const languageOptions = languageChoices();
  const resultTitle = inputMethod === 'qa' ? t('Answer') : textMode === 'explanation' ? t('Explanation') : t('Translation');
  const emptyResult = inputMethod === 'qa' ? t('Answer will appear here')
    : textMode === 'explanation' ? t('Explanation will appear here') : t('Translation will appear here');
  return <main className="tabitomo-workspace" aria-label={t('Translation workspace')}>
    <h1 className="sr-only">{t('Translate')}</h1>
    <nav className="workspace-modes" aria-label={t('Assistant mode')}>
      <button disabled={isRecording} aria-pressed={!assistantMode} onClick={() => selectWorkspaceMode('translation')}>{t('Translate')}</button>
      <button disabled={isRecording} aria-pressed={inputMethod === 'text' && textMode === 'explanation'} onClick={() => selectWorkspaceMode('explanation')}>{t('Explain')}</button>
      <button disabled={isRecording} aria-pressed={inputMethod === 'qa'} onClick={() => selectWorkspaceMode('qa')}>{t('Q&A')}</button>
    </nav>
    <div className="workspace-languages">
      {/* For explanation and Q/A: Only show target language */}
      {!assistantMode && <>
        <Select value={sourceLang} disabled={isRecording} onValueChange={(value) => changeLanguage('source', value as LanguageCode)}><SelectTrigger aria-label={t('Source language')}><SelectValue /></SelectTrigger><SelectContent>{languageOptions.map((lang) => <SelectItem key={lang.code} value={lang.code}>{lang.name}</SelectItem>)}</SelectContent></Select>
        <button id="swap-button" aria-label={t('Swap languages')} title={t('Swap languages')} className="workspace-icon" disabled={isRecording} onClick={handleSwapLanguages}><ArrowLeftRight size={18} /></button>
      </>}
      {assistantMode && <span className="workspace-language-label">{t('Target Language')}</span>}
      <Select value={targetLang} disabled={isRecording} onValueChange={(value) => changeLanguage('target', value as LanguageCode)}><SelectTrigger aria-label={t('Target language')}><SelectValue /></SelectTrigger><SelectContent>{languageOptions.map((lang) => <SelectItem key={lang.code} value={lang.code}>{lang.name}</SelectItem>)}</SelectContent></Select>
    </div>
    <div className="workspace-content">
      <section className="workspace-source" aria-label={t('Source')}>
        <div className="workspace-panel-heading">
          <h2>{inputMethod === 'image' ? t('Photo') : inputMethod === 'qa' ? t('Your question') : t('Source')}</h2>
          <div className="workspace-toolbar-group">
            {inputMethod === 'qa' && <button className="workspace-guide" type="button"
              disabled={isRecording || isTranscribing || !travelState.ready}
              title={t('Review this question with your trip and area in Guide')}
              onClick={() => {
                const message = webTravel.stageGuideQuestion(sourceText);
                if (message) return toast({ title: message });
                go('guide');
              }}>{sourceText.trim() ? t('Open in Guide') : t('Open Guide')}</button>}
            {(sourceText || image) && <button className="workspace-clear" aria-label={t('Clear')} title={t('Clear')}
              disabled={isRecording} onClick={() => {
                cancelAudio(); cancelWorkspaceRequest(); setSourceText(''); setTargetText(''); setImage(null);
                setTranslatedImage(null); setIsTranslating(false); setIsProcessingImage(false); setError(null);
              }}>{t('Clear')}</button>}
          </div>
        </div>
        {inputMethod === 'image' ? <div className="workspace-photo">
          {image ? <><img src={image} alt={t('Original')} /><button className="workspace-icon photo-remove" aria-label={t('Remove image')} onClick={() => { cancelWorkspaceRequest(); setImage(null); setSourceText(''); setTranslatedImage(null); setTargetText(''); }}><X size={17} /></button></> : <div {...getRootProps()} className="workspace-dropzone"><input {...getInputProps()} /><ImageIcon size={30} /><strong>{t('Bring a photo, find the words.')}</strong><span>{t('Drop an image or tap to choose')}</span><button className="workspace-secondary" onClick={(e) => { e.stopPropagation(); setIsCameraOpen(true); }}><Camera size={16} />{t('Open camera')}</button></div>}
        </div> : <textarea ref={textareaRef} aria-label={t('Source text')} value={sourceText + (interimTranscript && isRecording ? (sourceText ? ' ' : '') + interimTranscript : '')} onChange={handleTextChange} placeholder={isRecording ? t('Listening…') : inputMethod === 'qa' ? t('Ask a question') : textMode === 'explanation' ? t('A word or phrase') : t('Enter text')} readOnly={isRecording} className="workspace-textarea custom-scrollbar" onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); runText(); } }} />}
        <div className="workspace-source-toolbar">
          <div className="workspace-toolbar-group">
            <button className={`workspace-icon ${isRecording ? 'is-recording' : ''}`} aria-label={isRecording ? t('Stop recording') : t('Start recording')} title={isRecording ? t('Stop recording') : t('Start recording')} disabled={!isRecording && (busy || inputMethod === 'image')} onClick={isRecording ? stopRecording : startRecording}><Mic size={19} /></button>
            <button className="workspace-icon" aria-label={inputMethod === 'image' ? t('Text/Audio input') : t('Image input')} title={inputMethod === 'image' ? t('Text/Audio input') : t('Image input')} aria-pressed={inputMethod === 'image'} disabled={isRecording} onClick={() => { handleInputMethodChange(inputMethod === 'image' ? 'text' : 'image'); setTextMode('translation'); }} >{inputMethod === 'image' ? <Keyboard size={19} /> : <Camera size={19} />}</button>

          </div>
          <button className="workspace-primary" disabled={busy || isRecording || (inputMethod === 'image' ? !image : !sourceText.trim())} onClick={() => inputMethod === 'image' && image ? processImage(image) : runText()}>{busy && <Loader2 size={16} className="animate-spin" />}{inputMethod === 'qa' ? t('Ask') : textMode === 'explanation' ? t('Explain') : t('Translate')}</button>
        </div>
        {inputMethod === 'image' && <div className="workspace-image-modes"><button aria-pressed={!useVLMMode} onClick={() => { setUseVLMMode(false); if (image) void processImage(image, false); }}>{supportsOCROverlay(settings.imageOCR) ? t('OCR text + overlay') : t('OCR text')}</button><button aria-pressed={useVLMMode} onClick={() => { setUseVLMMode(true); if (image) void processImage(image, true); }}>{t('Vision translation')}</button></div>}
      </section>
      <section className="workspace-result" aria-label={resultTitle} aria-busy={busy}>
        <div className="workspace-panel-heading"><h2>{resultTitle}</h2><span>{languageName(targetLang)}</span></div>
        <div className="workspace-result-body custom-scrollbar" ref={targetInputRef}>
          {busy && !targetText ? <div role="status" className="workspace-empty"><Loader2 size={26} className="animate-spin" /><strong>{isProcessingImage ? t('Reading your photo…') : isTranscribing ? t('Transcribing…') : t('Finding the right words…')}</strong></div>
          : error ? <div role="alert" className="workspace-empty workspace-error"><p>{error}</p><button className="workspace-secondary" onClick={() => onOpenSettings(inputMethod === 'image' ? 'image' : 'general')}>{t('Open Settings')}</button></div>
          : translatedImage && !useVLMMode ? <img src={translatedImage} alt={t('Translated')} className="workspace-translated-image" onClick={() => setIsLightboxOpen(true)} />
          : targetText ? <>{busy && <p className="workspace-thinking" role="status">{isThinking ? t('Thinking…') : t('Translating…')}</p>}{!busy && isThinking && <p className="workspace-thinking" role="status">{t('Thinking…')}</p>}{(inputMethod === 'image' && useVLMMode) || assistantMode ? <div className="prose dark:prose-invert prose-sm max-w-none"><ReactMarkdown skipHtml components={assistantMarkdown} remarkPlugins={[remarkGfm]}>{targetText}</ReactMarkdown></div> : furiganaHtml?.text === targetText ? <div className="whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: furiganaHtml.html }} /> : <p className="whitespace-pre-wrap">{targetText}</p>}</>
          : <div className="workspace-empty"><span className="workspace-empty-mark" role="img" aria-label={emptyResult}>—</span></div>}
        </div>
        <div className="workspace-result-toolbar"><span role="status">{copied ? t('Copied to clipboard') : ''}</span><div className="workspace-toolbar-group"><button className="workspace-icon" disabled={!targetText} aria-label={isSpeaking ? t('Stop audio') : t('Play audio')} title={isSpeaking ? t('Stop audio') : t('Play audio')} aria-pressed={isSpeaking} onClick={toggleSpeech}><Volume2 size={18} /></button><button className="workspace-icon" disabled={!targetText} aria-label={t('Copy to clipboard')} title={t('Copy to clipboard')} onClick={copyToClipboard}>{copied ? <Check size={18} /> : <Copy size={18} />}</button></div></div>
      </section>
    </div>
    <Suspense fallback={null}><CameraPanel isOpen={isCameraOpen} onClose={() => setIsCameraOpen(false)} onCapture={handleCameraCapture} /></Suspense>
    <ImageLightbox isOpen={isLightboxOpen} imageUrl={translatedImage} onClose={() => setIsLightboxOpen(false)} />
  </main>;
};
