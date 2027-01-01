import { SystemButton, SystemSegments } from './src/travel/controls';
import { TravelRoot } from './src/travel/TravelRoot';
import { mobileTravelSync } from './src/travel/cloud';
import { GuideQuestionLink } from './src/travel/ui';
import { deviceOCREngines, errorText, labels, languageInText, localSpeechEngine, languageName, languageOptions, localeTag, plural, sentences, speechLocale, t, speechWav, SERVICE_DISCLOSURE, ASR_SERVER_MODELS, MODEL_MODES, deviceTextStatus, isLocalProviderEndpoint, searchCredential, DEEPSEEK_ENDPOINT, type TravelPage, type ModelMode } from '@tabitomo/core';
import { PrivacyControls } from './src/PrivacyControls';
import { AppLanguage } from './src/AppLanguage';
import { useLocale } from './src/locale';
import { getTranslationConnection, updateTranslationConnection, hasTranslationOverride } from '@tabitomo/core';
import { SETTINGS_SECTIONS, type SettingsSectionId } from '@tabitomo/core';
import { displayTheme, type AppTheme } from '@tabitomo/core';
import { imageSetupIssue, translateOCRLines, OCR_HELP, OCR_MODE_OPTIONS, getOCRMode, selectOCRMode, supportsOCROverlay,
  VISION_SOURCES, VISION_LABELS, visionSource, selectVisionSource } from '@tabitomo/core';
import { hasProviderConnection } from '@tabitomo/core';
import { AIConnection } from './src/AIConnection';
import { createControlStyles } from './src/controlStyles';
import { NativeMaterial, NativePreferencesProvider, useNativePreferences, selectionFeedback, actionFeedback } from './src/NativeChrome';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import { createContext, memo, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Animated,
  Dimensions,
  Easing,
  Image,
  InteractionManager,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  type DimensionValue,
  type StyleProp,
  useColorScheme,
  useWindowDimensions,
  type ViewStyle,
  View,
} from 'react-native';
import * as QRCode from 'qrcode';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import { Camera as ExpoCamera, CameraView, type BarcodeScanningResult } from 'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import * as Device from 'expo-device';
import { Directory, File, Paths } from 'expo-file-system';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { useVoiceInput } from './src/useVoiceInput';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import * as Speech from 'expo-speech';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SafeAreaLayout, SafeAreaAuditContext, SheetKeyboardAvoidingView, useKeyboardVisible, useSheetHeight } from './src/SafeAreaLayout';
import {
  ArrowLeftRight,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Cloud,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Import,
  Languages,
  MessageCircle,
  Mic,
  MicOff,
  Plug,
  QrCode,
  ScanText,
  Settings,
  Share2,
  Upload,
  Volume2,
  X,
} from 'lucide-react-native';
import {
  isNativeOnDeviceSpeechAvailableAsync,
  isNativeSpeechAvailableAsync,
  requestNativeSpeechAuthorizationAsync,
} from '@tabitomo/native-speech';
import { canVisionReadLanguageAsync, isNativeVisionAvailableAsync, recognizeTextInImageAsync } from '@tabitomo/native-vision';
import { readPhotoOnDevice } from './src/deviceOcr';
import { runModelBenchmark } from './src/modelBenchmark';
import {
  isNativeLocalModelsModuleAvailable,
  recognizeTextWithNativePPOCRAsync,
  transcribeWithNativeLocalModelAsync,
  unloadNativeLocalModelAsync,
  validateNativeLocalModelPackAsync,
  type NativeLocalModelId,
} from '@tabitomo/native-local-models';
import {
  DASHSCOPE_OCR_ENDPOINT,
  DASHSCOPE_OCR_INTL_ENDPOINT,
  DEFAULT_SETTINGS,
  DEFAULT_SOURCE_LANGUAGE,
  DEFAULT_TARGET_LANGUAGE,
  SUPPORTED_LANGUAGES,
  type AISettings,
  type ImageOCRSettings,
  type InstalledModelPack,
  type ModelPackActivation,
  type ModelPackCompatibility,
  type ModelPackManifest,
  type ModelPackRuntime,
  type ModelPackRuntimeEnvironment,
  type LanguageCode,
  type LocalAsrEngine,
  type OCRTextLocation,
  type SenseVoiceLanguage,
  type SpeechRecognitionProvider,
  type WhisperTask,
  type JapaneseFuriganaToken,
  annotateJapaneseFurigana,
  answerQuestionStream,
  clearTranslationOverride,
  explainTextStream,
  exportConfigPayload,
  evaluateInstalledModelPackCompatibility,
  hasFuriganaReadings,
  hasGeneralAISettings,
  getSpeechConnection,
  hasJapaneseText,
  CONFIG_QR_MAX_BYTES,
  importConfigPayload,
  formatModelPackBytes,
  getInstalledModelPackBytes,
  getModelPackKey,
  normalizeSettings,
  normalizeWhisperLanguage,
  whisperLanguageHint,
  performOCR,
  selectModelPackActivation,
  sha256Utf8Hex,
  transcribeAudioFile,
  streamTranslateImageWithVLM,
  translateText,
} from '@tabitomo/core';
import {
  deleteMobileSettings,
  getMobileSettingsSyncStatus,
  getMobileSettingsSyncEnabled,
  loadInstalledModelPacks,
  loadMobileSettings,
  loadMobileSettingsFromDevice,
  saveMobileSettingsOnDevice,
  syncMobileSettings,
  loadMobileSettingsSyncEnabled,
  refreshMobileSettingsSyncStatus,
  saveInstalledModelPacks,
  saveMobileSettings,
  setMobileSettingsSyncEnabled,
} from './src/storage';
import {
  deleteInstalledModelPackFiles,
  ensureModelPackRootDirectory,
  getModelPackRootUri,
  getOfflineModelDefinition,
  installOfflineModel,
  installModelPackFromBytes,
  installModelPackFromManifestUrl,
  listModelPackInstallArtifactUris,
  type OfflineModelDefinition,
  type OfflineModelId,
} from './src/modelPacks';
import Svg, { Path, Rect } from 'react-native-svg';

type BusyState = 'idle' | 'translating' | 'recording' | 'transcribing' | 'image';
type ImageMode = 'ocr' | 'vlm';
type TextMode = 'translation' | 'explanation' | 'qa';
type ResultFormat = 'plain' | 'markdown';
type LanguagePickerTarget = 'source' | 'target' | null;
type SetupWizardStep = 'choice' | 'translation' | 'speech' | 'image' | 'import';
type SetupConfigMode = 'general' | 'translation';
type QRCodeModel = ReturnType<typeof QRCode.create>;
type SettingsImportFailurePhase = 'password' | 'payload' | 'decrypt' | 'save';
type SettingsImportResult =
  | { settings: AISettings; phase: 'saved' | 'save-skipped-secure-store-entitlement' }
  | { settings: null; phase: SettingsImportFailurePhase; error: string };
interface ConfigGuidance {
  title: string;
  message: string;
  actionLabel: string;
  target: SettingsJumpId;
}
interface CachedTextResult {
  result: string;
  timestamp: number;
}
const SMOKE_SCENES = [
  'travel-live', 'travel-live-options', 'travel-nearby', 'travel-home', 'travel-plan', 'travel-history', 'travel-footprints', 'travel-log', 'travel-atlas', 'travel-sync', 'travel-progress', 'travel-adjust', 'travel-guide', 'travel-phrases', 'travel-stop', 'travel-map', 'travel-leg', 'travel-here', 'travel-pin',
  'main',
  'main-keyboard',
  'main-keyboard-dismiss',
  'safe-area-return',
  'settings-keyboard',
  'config-guidance',
  'settings',
  'settings-speech',
  'settings-image',
  'settings-jina',
  'settings-config',
  'store-translation',
  'store-explanation',
  'store-qa',
  'settings-qr',
  'settings-qr-import',
  'settings-config-roundtrip',
  'settings-hymt2',
  'settings-local',
  'settings-model-packs',
  'settings-model-pack-install',
  'text-provider-smoke',
  'image-provider-smoke',
  'speech-provider-smoke',
  'local-model-runtime-smoke',
  'local-model-benchmark',
  'setup-choice',
  'setup-manual',
  'setup-keyboard',
  'setup-keyboard-dismiss',
  'setup-expand',
  'setup-collapse',
  'setup-speech',
  'setup-image',
  'setup-import',
  'markdown',
  'longtext',
  'image',
  'image-lightbox',
  'furigana',
  'language-picker',
  'qr-scanner',
  'device-qa',
] as const;
const TABITOMO_APP_VERSION = '0.1.0';
const TABITOMO_BUNDLE_IDENTIFIER = 'com.alkinum.tabitomo';
const TABITOMO_BUILD_NUMBER = '1';
const TABITOMO_BUILD_SOURCE = 'expo-native';
const IOS_AVAILABLE_MODEL_PACK_RUNTIMES: readonly ModelPackRuntime[] = isNativeLocalModelsModuleAvailable()
  ? ['apple-speech', 'apple-vision', 'sherpa-onnx-ios', 'onnxruntime-mobile', 'server-fallback']
  : ['apple-speech', 'apple-vision', 'server-fallback'];
const FALLBACK_AVAILABLE_MODEL_PACK_RUNTIMES: readonly ModelPackRuntime[] = ['server-fallback'];
type SmokeScene = typeof SMOKE_SCENES[number];
type SettingsSmokeVariant = 'qr-export' | 'qr-import' | 'config-roundtrip' | 'local-runtime' | 'model-packs' | 'model-pack-install';
type SettingsJumpId = 'general' | 'translation' | 'speech' | 'image' | 'local' | 'config';
type SettingsCategoryId = SettingsSectionId;
const SETTINGS_CATEGORY_ITEMS = SETTINGS_SECTIONS;
const getSettingsCategoryForJump = (target?: SettingsJumpId | null): SettingsCategoryId =>
  target === 'local' ? 'offline' : target || 'general';
interface SmokeSceneOptions {
  modelPackManifestUrl?: string;
  textProviderEndpoint?: string;
  imageProviderEndpoint?: string;
  speechProviderEndpoint?: string;
}
type SettingsLocalRuntimeCheckId = 'asr' | 'ocr';
type DeviceQACheckId =
  | 'secure-settings'
  | 'icloud-settings'
  | 'provider-text'
  | 'provider-image'
  | 'provider-speech'
  | 'tts'
  | 'mic-permission'
  | 'speech-permission'
  | 'on-device-speech'
  | 'local-asr-runtime'
  | 'local-ocr-runtime'
  | 'model-pack-storage'
  | 'camera-permission'
  | 'qr-camera-permission'
  | 'photo-permission'
  | 'capture-image'
  | 'pick-image'
  | 'vision-ocr'
  | 'share-file'
  | 'import-file';
type DeviceQACheckOutcome = 'passed' | 'failed';

interface DeviceQACheckRecord {
  outcome: DeviceQACheckOutcome;
  result: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
}

interface OverlayItem {
  id: string;
  source: string;
  translation: string;
  location?: OCRTextLocation['location'];
  rotate_rect?: OCRTextLocation['rotate_rect'];
}

interface ImageSize {
  width: number;
  height: number;
}

interface PreparedImageData {
  uri: string;
  size: ImageSize;
}

const isBusy = (state: BusyState): boolean => state !== 'idle';
const photoResultKey = (mode: ImageMode, source: LanguageCode, target: LanguageCode) => `${mode}:${source}:${target}`;

const SMOKE_SCENE_FILE_NAME = 'tabitomo-smoke-scene.json';
const SMOKE_SCENE_ACK_FILE_NAME = 'tabitomo-smoke-scene-ack.json';
const SMOKE_MODEL_PACK_RESULT_FILE_NAME = 'tabitomo-model-pack-smoke-result.json';
const SMOKE_CONFIG_ROUND_TRIP_RESULT_FILE_NAME = 'tabitomo-config-roundtrip-smoke-result.json';
const SMOKE_TEXT_PROVIDER_RESULT_FILE_NAME = 'tabitomo-text-provider-smoke-result.json';
const SMOKE_IMAGE_PROVIDER_RESULT_FILE_NAME = 'tabitomo-image-provider-smoke-result.json';
const SMOKE_SPEECH_PROVIDER_RESULT_FILE_NAME = 'tabitomo-speech-provider-smoke-result.json';
const SMOKE_LOCAL_MODEL_RUNTIME_RESULT_FILE_NAME = 'tabitomo-local-model-runtime-smoke-result.json';
const SMOKE_QR_IMPORT_RESULT_FILE_NAME = 'tabitomo-qr-import-smoke-result.json';
const DEVICE_QA_REPORT_FILE_NAME = 'tabitomo-ios-device-qa-report.json';
const DEVICE_QA_PROVIDER_SPEECH_AUDIO_FILE_NAME = 'tabitomo-device-qa-provider-speech.wav';
const MODEL_PACK_INSTALL_BUSY_KEY = '__install-model-pack__';
const TEXT_AUTO_RUN_DELAY_MS = 650;
const TEXT_CACHE_DURATION_MS = 10 * 60 * 1000;
const TEXT_CACHE_MAX_ENTRIES = 100;
const TEXT_CACHE_PRUNE_COUNT = 20;
const SMOKE_IMAGE_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAAAPCAIAAAD0Dk09AAAAGElEQVR4nGP8z0A+YKJA76jmUc2jmkc1U0EzackBHjDP9wUAAAAASUVORK5CYII=';
const DEVICE_QA_PROVIDER_IMAGE_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAgAAAADACAIAAAD9bUwwAAAUb0lEQVR42u3de1iP9x/H8c83KiSJ5JBick7MQkhrKCJibBiiHJdtdplNV4xwTcXM4eKaWKQ5zBxrNJJT1yjnVUxIU+TUiYhU+vr90fXb9dtv0/dTfU/V8/HXxqfv977vPu7Xfd+fz/3+KF6/fi0AADWPAYcAAAgAAAABAAAgAAAABAAAgAAAABAAAAACAABAAAAACAAAAAEAACAAAAAEAACAAAAAEAAAAAIAAEAAAAAIAAAAAQAAIAAAAAQAAIAAAAAQAAAAAgAACAAAAAEAACAAAAAEAACAAAAAEAAAAAIAAEAAAAAIAAAAAQAAIAAAAAQAAIAAAAAQAAAAAgAAQAAAAAgAAAABAAAgAAAABAAAgAAAABAAAAACAAAIAAAAAQAAIAAAAAQAAIAAAAAQAACAqq02h0D/ZWZmXrx4MTk5+ebNm2lpaY8ePcrKysrPzy8sLCwuLjY2Nq5Tp46JiUmzZs1atGhhY2PTpUuXrl27duvWrV69ehw9AG/0GnopNzd3165d3t7erVu3rthv1tDQsF+/fgEBAQkJCfq/v5cuXWrYsKHKnerRo0dRUZFOttDf31+hUOj5P+eWLVs+fPiw7B0pLCy0t7evQucohUIxb948zgmaQADol4KCgp07d3p4eBgaGqrxn1CnTp0CAwOzs7P1dsfHjx8vuS+7du3SyRZ269atSpwuDx8+XPaOpKSkVLnrVDs7O04OmsAYgL64d+/e/Pnzra2tx48fHxUVVVxcrMYPT05OLv1wX1/fjIwMfdv3J0+eHDhwQLLxhg0b6C2AYBC4erh///7s2bNtbW2DgoKys7M190UFBQUhISHt27dfsGBBfn6+/hyBnTt3FhQUSDaOjY29du0a3QYgAKq2wsLCZcuWtWvXbt26dYWFhdr50oKCgsDAQHt7+5MnT+rJcdi8eXO52oeEhNB5AAKgCjt9+rSdnd3XX3/94sUL7X97WlrawIED/f39lUqlbo9DYmLi5cuXy/UjP/74o04OGkAAoLJevXrl7+/v4uKSmpoqdDoBLDg4eNiwYXl5eVXo8l8IkZeXt3PnTjoSQABUMTk5OYMHDw4ODtb5pbf476QRFxeXrKwsoaOHYBU7lTMUDBAAVczt27cdHR1PnDihV1uVmJjo4uLy8OFD7X91RERETk5OBX7w8uXL58+fp0cBBEDVcP36dWdnZ90+9hFvnifq4eGh/alBW7ZsqfDPchMACEpBVAlpaWkDBgx48OBBxX7c3Nzc2dm5e/fudnZ2rVq1atasmbm5ubGxsUKhePz48ZMnT548eXLjxo1z586dP38+MTGxqKioAtfUY8eOPXjwoIGBli4L7t69e+zYsQr/+M8//7xq1Spzc3N611+srKy6d+9ezXZKoVB4eHjwyxWUgqiisrOz27dvX4HfjqWl5RdffBEfH69UKuW/LicnZ+3atV27dq3AN37zzTdaOyxLliypZO9dtWqVXr0J7ODgoP+9UfJN4KCgIP7lUgoClVVSUjJw4MDyntpsbW3Dw8MLCwsr89UxMTEdO3Ys1/fWqlXr9OnTWjgsSqWywmWO/tK+fftyRSMBQACAUhBatXDhwuPHj8u3NzExWbVq1fXr1ydNmmRkZFSZr3Z1dU1MTAwMDJT/nJKSkmnTplXgCVJ5HT9+PC0trZIfcvPmTX0bUQcEg8AodebMmeDgYPn29vb2SUlJc+bMqV1bPcMzRkZG/v7+J06csLCwENKD1StXrhS6Hv41NjaWOXQMBQMEgD56+fLllClT5Of7e3p6xsXFtWnTRu1b4uTkdOLEiSZNmki2X7Zs2aNHj4ROq785Ozv7+PioDMLIyMj79+/T2QACQL+sWLHi5s2bko0/++yziIiI+vXra2hj7O3tIyMjjY2NZRq/ePFi+fLlmjsyO3bsePnyZdlt3N3dLS0tXV1dharXqkNDQ+lsAAEg9KrG54oVKyQbf/DBB2vXrtX0eiN9+vRZvXq1kC64lpmZKXRX/qF05p+Xl5fKlj/88ENJSQldDiAA9MXixYufP38ueV7etm2bdlab8vX1dXd3F3JFQzV0ZZ2QkPD777+X3aZjx46l85dGjhyp8q4oIyPj4MGDdDmAABB6srpLeHi4TEszM7N9+/bVqVNHa9u2fv16yQdBGzdu1MSVtczl/6hRo0r/o169eqNHjxYMBQMEQFWxcuVKyZmUQUFBzZs31+a22drafvrppzIt79y5o/ZJlpLV3/4KACH3FCgmJubWrVt0PIAA0LGCgoKwsDCZlr179545c6b2t3DevHn16tWTablnzx71fvWBAwdyc3PLbtO2bVsHB4e//rd///7W1tZC1QvtGzdupO8BBICO7d69W7LC/vLly7VWeEf8vcLEpEmTJM/X6i1bLVP9beLEiX/rowYGMjcBYWFhKmcWASAANGvr1q0yzbp27fruu+/qaiM/+eQTmWampqZqjKj09HSZl6InTJjwf38yefJkIbHQgtrvVwACAOWQlZX122+/CbmJ/zrczi5duvTo0UO8oRbFgAEDFi1aFB0dffXqVTV+aVhYmMr7id69e7dt21b8o+ZPnz59BEPBgKActB6LjIyUmTljamr6z+tcLZs4ceLFixdL/7tZs2ZOTk79+vVzcnLq3r27ugpRiL8/ppe5N5oyZcq//rm3t3d8fHzZPxsfH5+YmChTtQ0AAaB+R44ckWnm5uZWt25d3W6qr6/vq1evLCws+vXrZ2trq+mvO3bsWHp6ulBVCG/cuHH/+lfjxo2bM2eOyrXgN2zYEBISQj8EBI+AhNYXV4iNjZVpOWzYMJ1vrZGR0dy5cydPnqyFs7+QG/4dM2aMqanpv/5VgwYNxowZIySKTDx79oyuCBAA2vbHH39kZ2cLVjj6h8ePH6us/iaEmDZtWhl/O2PGDJWfkJ+fv23bNroiQABo21+P1IWqumyWlpY16sjs2LGjsLCw7DadOnXq27evKLNmhp2dnWAoGCAA9JDKEjelevbsWdOOjEz5h6lTp6psM336dJVtrl69evr0aXojQABoVVJSkkyzXr161bRcTEhIKLuNoaGhzLtpXl5eMoWMuAkACABtS01NlWn2pgn4Nfny39PTU2a9mkaNGsnUhtu7d29WVhYdEiAAtKSoqOjevXsyLTt06FBzDotk9beyh39FOZ8CFRUVyUw6AggACHWVgJYpm2NhYWFiYlJzDsv+/fsfP35cdhtra+tBgwZJfuB7773Xrl07IVHLWr1VjGoaf39/hU4ZGBj4+fnxiyAARFUpAiHTrFWrVoLnP3/n4+NTropDMrcLt2/fjo6O1vLOXrp0SZunyMaNG1++fFlU37dqoqKiOLEQAFWDzBsAQggbG5uac0zS0tJUriigUCjeVP7hTby9vQ0NDUWNHwrOzc2Ni4vjnx4IAN178uSJkKuvWXOOSVhY2OvXr8tu4+rqWt67IktLyxEjRqhsFhUVdefOHXomQAAILYx2yjSrOQMASqVSZl1M+eFfUc6hYKVSuWnTJnomQAAILcwCkmkmuRRXNSBT/a1x48YjR46swIe7ubm1bt1aZbPQ0NDi4mI6J0AAaJbk+ulGRkY15IDITMT08vKq2AFRKBQybw4/evRIpgYRQACgUiRr6NeQZQtzc3MjIiKEZp7/iP/OHapVq5bgrWCAABB6UF1ZppnKivaixlR/c3R0lCnu9iZWVlZDhw5V2ezUqVPJycn0T4AA0CDJh/s1JABknv9U5vJfSA8FCyFYIgYgADTL3NxcpllBQUG1PxSXLl1SWf3NxMRk7NixlfyioUOHWllZqWwWHh5eQ3K3OqmBy2YQAFVY48aNhdzSKFz+CyHGjh1b+VciatWq5ePjo7JZXl7eTz/9VC2vOcpeQaEygoKCXuuUUqlcvnw5JxbBmsBVQrNmzYTcy7HV+zi8fPlSpvrbli1btFmvbcOGDTKzhirJwcFBclEggDuA6hYAMuPAd+/erd5Fyvbv3y/5UrTQ7lOpCxcu0EsBAkAzh9LAwNraWki8L/bgwQNRs6u/6QTzQQECQIPat28v0+z27dui+lZ/O3nypH5u265du2rCAAxAAOiGvb29UN/a8aJqDv+qrP6mKwUFBTK1iQACABXRtWtXmWZnz57Vq9OiuqZISlZ/0yFeCAAIAE2RXO1dfwIgKyvLysqqYcOGTk5OCxYsiImJef78eYU/LSYmRs/LL9+4cUPl+gQAAYCKaNeunczK5unp6Q8fPtSHDT5y5Mjjx4+Li4vj4uICAwMHDRpUOrV8/vz5R48eLW8Y6O3wr2AoGCAAtMDZ2Vmm2aFDh/Rha0+dOvV/f1JcXBwfHx8UFDR48OCGDRv26dMnICBAJglycnJ++eUX/f8FRUREVO9ZWAABoDODBw+WabZ7926hB2uuHjlypIwGr169Onv27NKlS/fu3avy07Zv3y65JI5uvXr1KjQ0lI4KEADq5+7uLtPs5MmTOTk5ut3Us2fP3r9/X6hpdlNYWFhV+R1t2rRJcvEGgABAOdjY2HTv3l3mOnTfvn263VTJ8jjNmzdXuUcXL15MTExU+VFr167VaPWYzMxMmcXiMzIy9OQRHEAAVDeSRS7XrFmjwynzBQUF27ZtE3IVNxUKhah09bdatWpVvvxn2Zo0aTJkyBDBUDBAAOgwAFSeMYUQycnJOlytMDw8XLJiz4cffihUVX+TuZkYMGBA06ZNNb1f3t7eMs2OHj2amppKXwUBADVr3br1gAEDZFoGBgbqZAuLi4uDg4OF3PMfV1fXstvs27dPJkvGjx+vhV0bNmyYhYWFkBgA37hxI30VBADUb8aMGUKuROXWrVu1v3nr169PT0+XaTlx4kSV6+7KTP+vU6fOqFGjtLBrhoaGH330kUzLsLCwKjFtCSAAqpj3339fpjKoEOLzzz/X8tuzGRkZAQEBkvVNZ86cKVQVtvvnywT/5OHh0aBBA+3soORToOzs7D179tBXQQBA/dehc+bMkWn59OlTb29vrY0GK5XKSZMmPXv2TDLGbG1thTqqv2nn+U+pd955R7IqH0PBIACgEdOnT5d5GC2EOHny5KxZs7SzVQsWLJAv1/zVV1+ppfqbmZmZlhd3nTx5skyzuLi4pKQk+ioIAKhZ/fr1Fy5cKKSrVM6ePVvTm7Ru3TrJsV8hhKenp6Ojo1A1l+bu3bsqP2rUqFHGxsbaPPgTJ06sXbs2NwEAAaAzvr6+bdu2lT87+/r6am5YcsWKFfIZU7t2bZn1uCWrv02YMEHLR75p06aSNTm2b98u+UAMIAAgyjUS8P3334vyVKvv1avXtWvXhLpXaZ85c6afn5/8j8yaNatjx45CHdXfmjdv3r9/f+0ffMmh4Pz8/O3bt9NXQQBA/dzc3CTPRKWSkpIcHByCgoIqU5f/f507d65Xr16bNm2S/5E2bdrIvKCwbdu2oqIiIfFanIGBDrrZ8OHDGzVqJHgKBBAAOrRmzZo2bdqU64J9/vz5bdq0+e677yqzVteff/7p4+PTt2/fK1euyP+UQqHYsmWLiYmJUFP1N23O//lfxsbG48aNk2l55cqVM2fO0FFBAED9zMzM9uzZU95R0MzMzC+//NLKymrq1KnHjh2Tr15ZWFh46NChUaNGdejQYevWrUqlslzfu3TpUhcXF5XNLly4IDN/pm3btj179tTVkZe/9+ImADXUa2jFjh07ZAoEvYmFhYWHh8eiRYsiIyMTEhLS09Pz8vJKSkpevHiRmZmZkJAQERGxePFiDw8PmYt38ebpOkqlUmZ3Pv74Y5kPXLRokW4Pe+fOnSVvF7Kyssr+qG7duqn8HAcHB/3viikpKaLKjqhxJlEvAkB75Kdg6oSTk1N+fr7Mjrx48cLMzEzmM69fv67bYy4zl6nU8uXLCQA9N2LECE4j6sUjIO3x8/NbsmSJfm5bz549f/31V8m7h7179+bl5QmJN3I7dOig2/3y8vJSWcuo1MaNG3VYnRtgDKD6W7Ro0cqVKyvzLEgT+vfvf/ToUflaPTLV/4Xuhn/F3yehurm5Cbkx8+joaLooCABo0Ny5c/fv31+/fn092R5vb+/o6OiGDRsK6clFsbGxMoXkJCfhMBQMEAA1yMiRI8+ePSvzTFmj6tWrFxISEhYWJrOMYnmrv7m4uFhZWQn9eHAsGW9RUVEylS0AAgCVYmdnd/78eT8/v3KdfNXI0dHx8uXLKqs9iwpVfxP68fxH/HcpAsmlKEtKSsr1xhxAAKCCjIyMgoODk5KS3N3dtfm9lpaWmzdvjo+Pr8AIbXR0dEZGhsyujR49Wn8OtfxToNDQ0OLiYjonCABoQ8eOHQ8fPhwXF+fp6anpweGmTZsGBwffunVrypQpFfsuyepvQ4YMMTc315+D3Lt3b8m0e/jwYUREBN0SBAC0p0+fPpGRkampqQEBAeWqGyHkqju8++67W7ZsSUtL8/PzMzU1rdjn5OfnHzx4UFSp5z+inCsECCF0skgnQADUdG+99dbixYtTU1OvXr367bffDh48WLKc2b8yMTEZMmTI6tWrU1NTY2NjfXx86tSpIypXXUdliVAhhL29/fDhw/Xt2E6ZMkVykU47O7s33daUfdtkYGAwdOhQ/e9mNjY2kiumCT17E1iyxDfKcXXIyy96LiUl5erVqykpKbdu3crIyMjKysrKynr69GlhYWFRUZFSqTQ2Nq5bt279+vVbtGjRsmXLVq1a2dvbv/322507d9bVCDMAAgAAIHgEBAAgAAAABAAAgAAAABAAAAACAABAAAAACAAAAAEAACAAAAAEAACAAAAAEAAAAAIAAAgADgEAEAAAAAIAAEAAAAAIAAAAAQAAIAAAAAQAAIAAAAAQAAAAAgAAQAAAAAgAAAABAAAgAAAABAAAgAAAABAAAAACAABAAAAACAAAAAEAACAAAAAEAAAQAAAAAgAAQAAAAAgAAAABAAAgAAAABAAAgAAAABAAAAACAABAAAAACAAAAAEAACAAAAAEAABAM/4DtgQE/1b3zYsAAAAASUVORK5CYII=';
const SMOKE_TEXT_PROVIDER_API_KEY = 'ios-smoke-provider-key';
const SMOKE_IMAGE_PROVIDER_API_KEY = 'ios-smoke-image-provider-key';
const SMOKE_SPEECH_PROVIDER_API_KEY = 'ios-smoke-speech-provider-key';
const SMOKE_SPEECH_AUDIO_FILE_NAME = 'tabitomo-speech-provider-smoke.wav';
const SMOKE_QR_IMPORT_PASSWORD = 'tabitomo-qr-import-smoke-password';
const SMOKE_QR_IMPORT_GENERAL_API_KEY = 'ios-smoke-qr-import-general-key';
const SMOKE_QR_IMPORT_TRANSLATION_API_KEY = 'ios-smoke-qr-import-translation-key';
const SMOKE_QR_IMPORT_SPEECH_API_KEY = 'ios-smoke-qr-import-speech-key';
const SMOKE_QR_IMPORT_OCR_API_KEY = 'ios-smoke-qr-import-ocr-key';
const SMOKE_QR_IMPORT_VLM_API_KEY = 'ios-smoke-qr-import-vlm-key';
const SMOKE_QR_IMPORT_SECRET_MARKERS = [
  SMOKE_QR_IMPORT_PASSWORD,
  SMOKE_QR_IMPORT_GENERAL_API_KEY,
  SMOKE_QR_IMPORT_TRANSLATION_API_KEY,
  SMOKE_QR_IMPORT_SPEECH_API_KEY,
  SMOKE_QR_IMPORT_OCR_API_KEY,
  SMOKE_QR_IMPORT_VLM_API_KEY,
];

const deviceTypeLabel = (deviceType: Device.DeviceType | null): string => {
  switch (deviceType) {
    case Device.DeviceType.PHONE:
      return 'phone';
    case Device.DeviceType.TABLET:
      return 'tablet';
    case Device.DeviceType.TV:
      return 'tv';
    case Device.DeviceType.DESKTOP:
      return 'desktop';
    case Device.DeviceType.UNKNOWN:
      return 'unknown';
    default:
      return 'unknown';
  }
};


const createSyntheticSpeechWav = (): Uint8Array => {
  const sampleRate = 16_000;
  const durationSeconds = 1.2;
  const sampleCount = Math.floor(sampleRate * durationSeconds);
  const samples = new Float32Array(sampleCount);
  for (let index = 0; index < sampleCount; index += 1) {
    const envelope = Math.sin(Math.PI * Math.min(1, index / 1200));
    const frequency = index < sampleCount / 2 ? 440 : 660;
    samples[index] = Math.sin((2 * Math.PI * frequency * index) / sampleRate) * 0.18 * envelope;
  }
  return speechWav(samples, sampleRate);
};

const getModelPackRuntimePlatform = (): ModelPackRuntimeEnvironment['platform'] => {
  if (Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web') {
    return Platform.OS;
  }
  return 'unknown';
};

const getAvailableModelPackRuntimes = (): readonly ModelPackRuntime[] => (
  Platform.OS === 'ios' ? IOS_AVAILABLE_MODEL_PACK_RUNTIMES : FALLBACK_AVAILABLE_MODEL_PACK_RUNTIMES
);

const getModelPackRuntimeEnvironment = (): ModelPackRuntimeEnvironment => ({
  platform: getModelPackRuntimePlatform(),
  iosVersion: Platform.OS === 'ios' ? Platform.Version : undefined,
  appVersion: TABITOMO_APP_VERSION,
  availableRuntimes: getAvailableModelPackRuntimes(),
});

const getSelectedLocalASRModelId = (settings: AISettings): 'whisper-base' | 'sensevoice-small' => (
  settings.speechRecognition.localEngine === 'sensevoice' ? 'sensevoice-small' : 'whisper-base'
);

/** The selected model, or Whisper for a language SenseVoice does not know. */
const localASRModelId = (settings: AISettings, source: LanguageCode): 'whisper-base' | 'sensevoice-small' => (
  localSpeechEngine(settings.speechRecognition, source) === 'sensevoice' ? 'sensevoice-small' : 'whisper-base'
);

const isNativeLocalModelId = (value: string): value is NativeLocalModelId => (
  value === 'whisper-base' || value === 'sensevoice-small' || value === 'ppocr-v6-small'
);

const selectInstalledModelPackById = (
  installed: readonly InstalledModelPack[],
  modelId: NativeLocalModelId,
  nativeBaselineRuntime?: ModelPackRuntime
): ModelPackActivation => (
  selectModelPackActivation(
    installed.filter((pack) => pack.id === modelId),
    getModelPackRuntimeEnvironment(),
    modelId === 'ppocr-v6-small' ? 'ocr' : 'asr',
    nativeBaselineRuntime
  )
);

const getReadyInstalledModelPackById = (
  installed: readonly InstalledModelPack[],
  modelId: NativeLocalModelId
): InstalledModelPack | null => {
  const activation = selectInstalledModelPackById(installed, modelId);
  return activation.status === 'installed-pack' ? activation.pack : null;
};

const getNativeBaselineModelPackRuntime = (feature: InstalledModelPack['feature']): ModelPackRuntime | undefined => {
  if (feature === 'asr') {
    return 'apple-speech';
  }
  if (feature === 'ocr') {
    return 'apple-vision';
  }
  return undefined;
};

const SMOKE_SETTINGS: AISettings = normalizeSettings({
  ...DEFAULT_SETTINGS,
  generalAI: {
    apiFormat: 'openai-chat',
    endpoint: 'https://example.test/v1',
    modelName: 'tabitomo-smoke-general',
    apiKey: 'smoke-general-key',
  },
  provider: 'custom',
  endpoint: 'https://example.test/v1',
  modelName: 'tabitomo-smoke-translation',
  apiKey: 'smoke-translation-key',
  speechRecognition: {
    ...DEFAULT_SETTINGS.speechRecognition,
    provider: 'openai-compatible',
    apiKey: 'smoke-speech-key',
    modelName: 'mock-transcription-model',
  },
  imageOCR: {
    ...DEFAULT_SETTINGS.imageOCR,
    provider: 'qwen',
    useGeneralAI: false,
    endpoint: 'https://example.test/v1',
    modelName: 'qwen3.5-ocr',
    apiKey: 'smoke-ocr-key',
  },
  vlm: {
    ...DEFAULT_SETTINGS.vlm,
    useGeneralAI: true,
    useCustom: false,
    enableThinking: false,
  },
});

const SMOKE_IMAGE_SETTINGS: AISettings = normalizeSettings({
  ...SMOKE_SETTINGS,
  vlm: {
    ...SMOKE_SETTINGS.vlm,
    useGeneralAI: false,
    useCustom: false,
  },
});

const SMOKE_LOCAL_RUNTIME_SETTINGS: AISettings = normalizeSettings({
  ...SMOKE_SETTINGS,
  speechRecognition: {
    ...SMOKE_SETTINGS.speechRecognition,
    provider: 'local',
    localEngine: 'whisper',
    localModelPath: 'ios-native-speech',
  },
  imageOCR: {
    ...SMOKE_SETTINGS.imageOCR,
    provider: 'local-ppocr',
    useGeneralAI: false,
    modelName: 'apple-vision',
    apiKey: '',
  },
});

const createTextProviderSmokeSettings = (endpoint: string): AISettings => normalizeSettings({
  ...SMOKE_SETTINGS,
  generalAI: {
    ...SMOKE_SETTINGS.generalAI,
    endpoint,
    modelName: 'tabitomo-native-provider-smoke',
    apiKey: SMOKE_TEXT_PROVIDER_API_KEY,
    apiFormat: 'openai-chat',
  },
  provider: 'custom',
  endpoint,
  modelName: 'tabitomo-native-provider-smoke',
  apiKey: SMOKE_TEXT_PROVIDER_API_KEY,
  translation: {
    ...SMOKE_SETTINGS.translation,
    outputMode: 'plain',
  },
});

const createImageProviderSmokeSettings = (endpoint: string): AISettings => {
  const ocrEndpoint = new URL(endpoint);
  ocrEndpoint.pathname = '/api/v1/services/aigc/multimodal-generation/generation';
  ocrEndpoint.search = '';
  ocrEndpoint.hash = '';

  return normalizeSettings({
    ...SMOKE_SETTINGS,
    generalAI: {
      ...SMOKE_SETTINGS.generalAI,
      endpoint,
      modelName: 'tabitomo-native-image-general-smoke',
      apiKey: SMOKE_IMAGE_PROVIDER_API_KEY,
      apiFormat: 'openai-chat',
    },
    provider: 'custom',
    endpoint,
    modelName: 'tabitomo-native-image-translation-smoke',
    apiKey: SMOKE_IMAGE_PROVIDER_API_KEY,
    translation: {
      ...SMOKE_SETTINGS.translation,
      outputMode: 'plain',
    },
    imageOCR: {
      ...SMOKE_SETTINGS.imageOCR,
      provider: 'qwen',
      useGeneralAI: false,
      endpoint: ocrEndpoint.toString(),
      modelName: 'qwen3.5-ocr',
      apiKey: SMOKE_IMAGE_PROVIDER_API_KEY,
    },
    vlm: {
      ...SMOKE_SETTINGS.vlm,
      useGeneralAI: false,
      useCustom: true,
      endpoint,
      modelName: 'tabitomo-native-image-vlm-smoke',
      apiKey: SMOKE_IMAGE_PROVIDER_API_KEY,
      enableThinking: false,
    },
  });
};

const createSpeechProviderSmokeSettings = (endpoint: string): AISettings => normalizeSettings({
  ...SMOKE_SETTINGS,
  speechRecognition: {
    ...SMOKE_SETTINGS.speechRecognition,
    provider: 'openai-compatible',
    endpoint,
    modelName: 'tabitomo-native-speech-smoke',
    apiKey: SMOKE_SPEECH_PROVIDER_API_KEY,
  },
});

const createQrImportSmokeSettings = (): AISettings => normalizeSettings({
  ...SMOKE_SETTINGS,
  generalAI: {
    ...SMOKE_SETTINGS.generalAI,
    endpoint: 'https://qr-import.example.test/v1',
    modelName: 'tabitomo-qr-import-general',
    apiKey: SMOKE_QR_IMPORT_GENERAL_API_KEY,
    apiFormat: 'openai-responses',
  },
  provider: 'custom',
  endpoint: 'https://qr-import.example.test/v1',
  modelName: 'tabitomo-qr-import-translation',
  apiKey: SMOKE_QR_IMPORT_TRANSLATION_API_KEY,
  translation: {
    ...SMOKE_SETTINGS.translation,
    outputMode: 'plain',
  },
  speechRecognition: {
    ...SMOKE_SETTINGS.speechRecognition,
    provider: 'openai-compatible',
    endpoint: 'https://qr-import.example.test/v1',
    modelName: 'tabitomo-qr-import-speech',
    apiKey: SMOKE_QR_IMPORT_SPEECH_API_KEY,
  },
  imageOCR: {
    ...SMOKE_SETTINGS.imageOCR,
    provider: 'custom',
    useGeneralAI: false,
    endpoint: 'https://qr-import.example.test/v1',
    modelName: 'tabitomo-qr-import-ocr',
    apiKey: SMOKE_QR_IMPORT_OCR_API_KEY,
  },
  vlm: {
    ...SMOKE_SETTINGS.vlm,
    useGeneralAI: false,
    useCustom: true,
    endpoint: 'https://qr-import.example.test/v1',
    modelName: 'tabitomo-qr-import-vlm',
    apiKey: SMOKE_QR_IMPORT_VLM_API_KEY,
    enableThinking: true,
  },
});

const getQrImportSmokeChecks = (settings: AISettings): Record<string, boolean> => ({
  generalAI: settings.generalAI.endpoint === 'https://qr-import.example.test/v1'
    && settings.generalAI.modelName === 'tabitomo-qr-import-general'
    && settings.generalAI.apiFormat === 'openai-responses',
  translation: settings.provider === 'custom'
    && settings.endpoint === 'https://qr-import.example.test/v1'
    && settings.modelName === 'tabitomo-qr-import-translation'
    && settings.translation.outputMode === 'plain',
  speech: settings.speechRecognition.provider === 'openai-compatible'
    && settings.speechRecognition.endpoint === 'https://qr-import.example.test/v1'
    && settings.speechRecognition.modelName === 'tabitomo-qr-import-speech',
  ocr: settings.imageOCR.provider === 'custom'
    && settings.imageOCR.useGeneralAI === false
    && settings.imageOCR.endpoint === 'https://qr-import.example.test/v1'
    && settings.imageOCR.modelName === 'tabitomo-qr-import-ocr',
  vlm: settings.vlm.useGeneralAI === false
    && settings.vlm.useCustom === true
    && settings.vlm.endpoint === 'https://qr-import.example.test/v1'
    && settings.vlm.modelName === 'tabitomo-qr-import-vlm'
    && settings.vlm.enableThinking === true,
  apiKeysPresent: Boolean(
    settings.generalAI.apiKey
    && settings.apiKey
    && settings.speechRecognition.apiKey
    && settings.imageOCR.apiKey
    && settings.vlm.apiKey
  ),
});

const SMOKE_INSTALLED_MODEL_PACKS: InstalledModelPack[] = [
  {
    id: 'ocr-apple-vision-ja',
    feature: 'ocr',
    runtime: 'apple-vision',
    version: '2026.07.1',
    minAppVersion: TABITOMO_APP_VERSION,
    minIOS: '17.0',
    label: 'Apple Vision Japanese OCR',
    description: 'Synthetic smoke pack for the iOS Vision baseline.',
    installedAt: '2026-07-09T00:00:00.000Z',
    rootUri: 'file:///tabitomo-smoke/model-packs/ocr-apple-vision-ja/2026.07.1',
    bytes: 4096,
    license: 'Apple system framework',
    manifestSha256: '111111',
    files: [
      {
        name: 'vision-runtime.json',
        uri: 'file:///tabitomo-smoke/model-packs/ocr-apple-vision-ja/2026.07.1/vision-runtime.json',
        sha256: '111111',
        bytes: 4096,
      },
    ],
  },
  {
    id: 'asr-whisper-base-ja-en',
    feature: 'asr',
    runtime: 'whisper-cpp-coreml',
    version: '2026.07.1',
    minAppVersion: TABITOMO_APP_VERSION,
    minIOS: '17.0',
    label: 'Whisper base JA/EN',
    description: 'Synthetic smoke pack used to verify incompatible model states.',
    installedAt: '2026-07-09T00:00:00.000Z',
    rootUri: 'file:///tabitomo-smoke/model-packs/asr-whisper-base-ja-en/2026.07.1',
    bytes: 145000000,
    license: 'TBD',
    manifestSha256: '222222',
    files: [
      {
        name: 'model.bin',
        uri: 'file:///tabitomo-smoke/model-packs/asr-whisper-base-ja-en/2026.07.1/model.bin',
        sha256: '222222',
        bytes: 145000000,
      },
    ],
  },
];

const SMOKE_FURIGANA_TOKENS: JapaneseFuriganaToken[] = [
  { text: '駅', reading: 'えき' },
  { text: 'はどこですか' },
];

const parseSmokeScene = (url: string): SmokeScene | null => {
  // Keep QA available on development devices and Release simulators only.
  if (!__DEV__ && (Platform.OS !== 'ios' || Device.isDevice !== false)) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'tabitomo:') {
    return null;
  }

  const candidate = parsed.searchParams.get('scene') || parsed.hostname || parsed.pathname.replace(/^\/+/, '');
  return (SMOKE_SCENES as readonly string[]).includes(candidate)
    ? candidate as SmokeScene
    : null;
};

const writeSmokeSceneAck = (scene: SmokeScene): void => {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    const file = new File(Paths.document, SMOKE_SCENE_ACK_FILE_NAME);
    file.create({ overwrite: true });
    file.write(JSON.stringify({
      scene,
      writtenAt: new Date().toISOString(),
    }, null, 2));
  } catch {
    // Simulator smoke still falls back to screenshots if the ack cannot be written.
  }
};

const writeModelPackSmokeResult = (result: Record<string, unknown>): void => {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    const file = new File(Paths.document, SMOKE_MODEL_PACK_RESULT_FILE_NAME);
    file.create({ overwrite: true });
    file.write(JSON.stringify({
      ...result,
      writtenAt: new Date().toISOString(),
    }, null, 2));
  } catch {
    // Simulator smoke should still surface failures through the visible status text.
  }
};

const writeLocalModelRuntimeSmokeResult = (result: Record<string, unknown>): void => {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    const file = new File(Paths.document, SMOKE_LOCAL_MODEL_RUNTIME_RESULT_FILE_NAME);
    file.create({ overwrite: true });
    file.write(JSON.stringify({
      ...result,
      writtenAt: new Date().toISOString(),
    }, null, 2));
  } catch {
    // The visible smoke state still reports failures if the result file cannot be written.
  }
};

const writeConfigRoundTripSmokeResult = (result: Record<string, unknown>): void => {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    const file = new File(Paths.document, SMOKE_CONFIG_ROUND_TRIP_RESULT_FILE_NAME);
    file.create({ overwrite: true });
    file.write(JSON.stringify({
      ...result,
      writtenAt: new Date().toISOString(),
    }, null, 2));
  } catch {
    // Simulator smoke should still surface failures through the visible status text.
  }
};

const writeTextProviderSmokeResult = (result: Record<string, unknown>): void => {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    const file = new File(Paths.document, SMOKE_TEXT_PROVIDER_RESULT_FILE_NAME);
    file.create({ overwrite: true });
    file.write(JSON.stringify({
      ...result,
      writtenAt: new Date().toISOString(),
    }, null, 2));
  } catch {
    // Simulator smoke should still surface failures through the visible status text.
  }
};

const writeImageProviderSmokeResult = (result: Record<string, unknown>): void => {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    const file = new File(Paths.document, SMOKE_IMAGE_PROVIDER_RESULT_FILE_NAME);
    file.create({ overwrite: true });
    file.write(JSON.stringify({
      ...result,
      writtenAt: new Date().toISOString(),
    }, null, 2));
  } catch {
    // Simulator smoke should still surface failures through the visible status text.
  }
};

const writeSpeechProviderSmokeResult = (result: Record<string, unknown>): void => {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    const file = new File(Paths.document, SMOKE_SPEECH_PROVIDER_RESULT_FILE_NAME);
    file.create({ overwrite: true });
    file.write(JSON.stringify({
      ...result,
      writtenAt: new Date().toISOString(),
    }, null, 2));
  } catch {
    // Simulator smoke should still surface failures through the visible status text.
  }
};

const writeQrImportSmokeResult = (result: Record<string, unknown>): void => {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    const file = new File(Paths.document, SMOKE_QR_IMPORT_RESULT_FILE_NAME);
    file.create({ overwrite: true });
    file.write(JSON.stringify({
      ...result,
      writtenAt: new Date().toISOString(),
    }, null, 2));
  } catch {
    // Simulator smoke should still surface failures through the visible status text.
  }
};

const sanitizeQrImportSmokeDiagnostic = (message: string): string => {
  let diagnostic = message;
  SMOKE_QR_IMPORT_SECRET_MARKERS.forEach((secret) => {
    diagnostic = diagnostic.split(secret).join('[redacted]');
  });
  return diagnostic
    .replace(/tabitomo-config:[A-Za-z0-9+/=_-]+/g, 'tabitomo-config:[redacted]')
    .slice(0, 500);
};

const isMissingSecureStoreEntitlementError = (error: unknown): boolean => (
  error instanceof Error && /required entitlement/i.test(error.message)
);

const isTextTranslationConfigured = (settings: AISettings): boolean => (
  hasGeneralAISettings(settings) || Boolean(hasProviderConnection(settings))
);

const getTextActionKey = (
  text: string,
  mode: TextMode,
  sourceLang: LanguageCode,
  targetLang: LanguageCode
): string => `${mode}:${sourceLang}:${targetLang}:${text}`;

const getTranslationCacheKey = (
  text: string,
  sourceLang: LanguageCode,
  targetLang: LanguageCode
): string => `${sourceLang}:${targetLang}:${text}`;

const isAbortError = (error: unknown): boolean => (
  error instanceof Error
  && (error.name === 'AbortError' || /abort/i.test(error.message))
);

const textModeTitle = (mode: TextMode): string => {
  if (mode === 'explanation') return t('Explanation');
  if (mode === 'qa') return t('Answer');
  return t('Translation');
};

const textModeActionLabel = (mode: TextMode): string => {
  if (mode === 'explanation') return t('Explain');
  if (mode === 'qa') return t('Answer');
  return t('Translate');
};

const textModePlaceholder = (mode: TextMode): string => {
  if (mode === 'explanation') return t('A word or phrase');
  if (mode === 'qa') return t('Ask a question');
  return t('Enter text');
};

const textModeEmptyText = (mode: TextMode): string => {
  if (mode === 'explanation') return t('Your explanation will appear here.');
  if (mode === 'qa') return t('Your answer will appear here.');
  return t('Your translated text will appear here.');
};

const textModeBusyText = (mode: TextMode): string => {
  if (mode === 'explanation') return t('Explaining...');
  if (mode === 'qa') return t('Answering...');
  return t('Translating...');
};

/** A smaller upright copy for display, OCR and upload. */
const preparePhoto = async (asset: ImagePicker.ImagePickerAsset): Promise<PreparedImageData> => {
  const longestSide = Math.max(asset.width || 0, asset.height || 0);
  const resize = longestSide > 1920
    ? [{ resize: asset.width >= asset.height ? { width: 1920 } : { height: 1920 } }]
    : [];
  const web = Platform.OS === 'web';
  const manipulated = await ImageManipulator.manipulateAsync(asset.uri, resize, {
    base64: web,
    compress: 0.85,
    format: ImageManipulator.SaveFormat.JPEG,
  }).finally(() => deletePhoto(asset.uri));
  return {
    uri: web ? `data:image/jpeg;base64,${manipulated.base64}` : manipulated.uri,
    size: {
      width: manipulated.width,
      height: manipulated.height,
    },
  };
};

/** Pickers and the image editor leave copies in the cache. Keep none of them. */
function deletePhoto(uri: string | null) {
  if (Platform.OS === 'web' || !uri?.startsWith(Paths.cache.uri)) return;
  try { new File(uri).delete(); } catch { /* iOS can already have cleared the cache. */ }
}

/** Only an upload needs the photo as text. On-device OCR reads the file. */
const photoDataUri = async (uri: string): Promise<string> => (
  uri.startsWith('data:') ? uri : `data:image/jpeg;base64,${await new File(uri).base64()}`
);

/** Show a streamed answer about twelve times a second. Each update formats the
 * whole answer again, and a fast model sends many more pieces than that. */
async function showStream(stream: AsyncIterable<string>, signal: AbortSignal, show: (text: string) => void): Promise<string> {
  let text = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    for await (const chunk of stream) {
      if (signal.aborted) return text;
      text += chunk;
      timer ??= setTimeout(() => {
        timer = undefined;
        if (!signal.aborted) show(text);
      }, 80);
    }
    if (!signal.aborted) show(text);
    return text;
  } finally { clearTimeout(timer); }
}

/** Closed sheets stay mounted for their closing animation. Do not run them for
 * every letter typed on the main screen. */
const whileHidden = (previous: { visible: boolean }, next: { visible: boolean }) => !previous.visible && !next.visible;

type AppStyles = ReturnType<typeof createStyles>;

const AppThemeContext = createContext<{ theme: AppTheme; styles: AppStyles } | null>(null);

function useAppTheme() {
  const context = useContext(AppThemeContext);
  if (!context) {
    throw new Error('useAppTheme must be used within AppThemeContext.');
  }
  return context;
}

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <NativePreferencesProvider><AppContent /></NativePreferencesProvider>
    </SafeAreaProvider>
  );
}

function AppContent() {
  const locale = useLocale();
  const colorScheme = useColorScheme();
  const { width: viewportWidth, fontScale } = useWindowDimensions();
  const { increaseContrast } = useNativePreferences();
  const theme = displayTheme(colorScheme === 'dark', increaseContrast);
  const styles = useMemo(() => createStyles(theme), [theme]);
  const themeContext = useMemo(() => ({ theme, styles }), [styles, theme]);
  const isCompactViewport = viewportWidth <= 430;
  const isNarrowViewport = viewportWidth <= 340;
  const usesLargeText = fontScale > 1.3;
  const sourceToolbarButtonSize = 44;
  const keyboardVisible = useKeyboardVisible();
  const workspaceInsets = useSafeAreaInsets();
  const [settings, setSettings] = useState<AISettings>(DEFAULT_SETTINGS);
  const [travelPage, setTravelPage] = useState<TravelPage>('plan');
  const [hasSavedProfile, setHasSavedProfile] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsInitialJumpId, setSettingsInitialJumpId] = useState<SettingsJumpId | null>(null);
  const [showWelcomeWizard, setShowWelcomeWizard] = useState(false);
  const [languagePickerTarget, setLanguagePickerTarget] = useState<LanguagePickerTarget>(null);
  const [sourceLang, setSourceLang] = useState<LanguageCode>(DEFAULT_SOURCE_LANGUAGE);
  const [targetLang, setTargetLang] = useState<LanguageCode>(DEFAULT_TARGET_LANGUAGE);
  const [sourceText, setSourceText] = useState('');
  const [sourceInputFocused, setSourceInputFocused] = useState(false);
  const [targetText, setTargetText] = useState('');
  const [resultCopied, setResultCopied] = useState(false);
  const [textMode, setTextMode] = useState<TextMode>('translation');
  const [resultFormat, setResultFormat] = useState<ResultFormat>('plain');
  const [furiganaTokens, setFuriganaTokens] = useState<JapaneseFuriganaToken[] | null>(null);
  const [isFuriganaLoading, setIsFuriganaLoading] = useState(false);
  const [imageMode, setImageMode] = useState<ImageMode>('vlm');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<ImageSize | null>(null);
  const [overlayItems, setOverlayItems] = useState<OverlayItem[]>([]);
  const [busyState, setBusyState] = useState<BusyState>('idle');
  const [notice, setNotice] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [configGuidanceOverride, setConfigGuidanceOverride] = useState<ConfigGuidance | null>(null);
  const [voicePreview, setVoicePreview] = useState<string | null>(null);
  const [smokeScene, setSmokeScene] = useState<SmokeScene | null>(null);
  const [smokeModelPackManifestUrl, setSmokeModelPackManifestUrl] = useState<string | null>(null);
  const [smokeTextProviderEndpoint, setSmokeTextProviderEndpoint] = useState<string | null>(null);
  const [smokeImageProviderEndpoint, setSmokeImageProviderEndpoint] = useState<string | null>(null);
  const [smokeSpeechProviderEndpoint, setSmokeSpeechProviderEndpoint] = useState<string | null>(null);
  const [showSmokeQrScanner, setShowSmokeQrScanner] = useState(false);
  const [showDeviceQA, setShowDeviceQA] = useState(false);
  const [showImageLightbox, setShowImageLightbox] = useState(false);

  const isVoiceRecording = busyState === 'recording';
  const sourceInputRef = useRef<TextInput>(null);
  const workspaceScrollRef = useRef<ScrollView>(null);
  const sourceLayoutRef = useRef({ sheetY: 0, inputY: 0 });
  const textActionAbortRef = useRef<AbortController | null>(null);
  const imageActionAbortRef = useRef<AbortController | null>(null);
  const textAutoRunTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultCopyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAutoTextRunKeyRef = useRef<string | null>(null);
  const translationCacheRef = useRef<Map<string, CachedTextResult>>(new Map());
  const imageLanguageContextRef = useRef(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const cancelWorkspaceRequest = () => {
    if (textActionAbortRef.current || imageActionAbortRef.current) setTargetText('');
    textActionAbortRef.current?.abort();
    imageActionAbortRef.current?.abort();
    textActionAbortRef.current = null;
    imageActionAbortRef.current = null;
    if (textAutoRunTimerRef.current) clearTimeout(textAutoRunTimerRef.current);
    textAutoRunTimerRef.current = null;
    lastAutoTextRunKeyRef.current = null;
    setWorkspaceError(null);
    setConfigGuidanceOverride(null);
    setBusyState((current) => current === 'translating' || current === 'image' ? 'idle' : current);
  };

  const handleEditSource = (text: string) => {
    cancelWorkspaceRequest();
    setSourceText(text);
    setTargetText('');
    setFuriganaTokens(null);
    setNotice(null);
  };

  const stopSpeaking = useEffectEvent(() => {
    if (!isSpeaking) return;
    void Speech.stop();
    setIsSpeaking(false);
  });
  useEffect(() => { stopSpeaking(); }, [targetText, targetLang]);
  useEffect(() => () => { void Speech.stop(); }, []);
  // Finished results of the current photo, by mode and languages.
  const photoResults = useRef(new Map<string, {
    source: string; target: string; items: OverlayItem[]; notice: string | null; format: ResultFormat;
  }>());
  useEffect(() => () => deletePhoto(imageUri), [imageUri]);
  useEffect(() => { photoResults.current.clear(); }, [imageUri, settings]);

  useEffect(() => {
    if (smokeScene !== 'main-keyboard' && smokeScene !== 'main-keyboard-dismiss') return;
    const timer = setTimeout(() => sourceInputRef.current?.focus(), 450);
    const dismissTimer = smokeScene === 'main-keyboard-dismiss' ? setTimeout(() => Keyboard.dismiss(), 3500) : undefined;
    return () => { clearTimeout(timer); clearTimeout(dismissTimer); };
  }, [smokeScene]);

  useEffect(() => {
    if (!usesLargeText || !sourceInputFocused || !keyboardVisible) return;
    // Wait for the keyboard to finish changing the available viewport.
    const timer = setTimeout(() => {
      const { sheetY, inputY } = sourceLayoutRef.current;
      workspaceScrollRef.current?.scrollTo({ y: Math.max(0, sheetY + inputY - 12), animated: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [keyboardVisible, sourceInputFocused, usesLargeText]);

  useEffect(() => {
    if (smokeScene !== 'safe-area-return') return;
    const timer = setTimeout(() => setShowSettings(false), 1800);
    return () => clearTimeout(timer);
  }, [smokeScene]);

  const applySmokeScene = useCallback((scene: SmokeScene, options: SmokeSceneOptions = {}) => {
    writeSmokeSceneAck(scene);
    setSmokeScene(scene);
    setTravelPage(scene === 'travel-guide' ? 'guide' : scene === 'travel-phrases' ? 'phrases'
      : scene.startsWith('travel-') ? 'plan' : 'translate');
    setSmokeModelPackManifestUrl(options.modelPackManifestUrl?.trim() || null);
    setSmokeTextProviderEndpoint(options.textProviderEndpoint?.trim() || null);
    setSmokeImageProviderEndpoint(options.imageProviderEndpoint?.trim() || null);
    setSmokeSpeechProviderEndpoint(options.speechProviderEndpoint?.trim() || null);
    setSettings(scene.startsWith('travel-') ? normalizeSettings() : scene === 'settings-jina'
      ? normalizeSettings({ ...SMOKE_SETTINGS, imageOCR: { ...selectOCRMode(SMOKE_SETTINGS, 'jina'), apiKey: 'jina-smoke-key' } })
      : scene === 'settings-image' ? SMOKE_IMAGE_SETTINGS : SMOKE_SETTINGS);
    setSettingsInitialJumpId(
      scene === 'settings-image' || scene === 'settings-jina' ? 'image' : scene === 'settings-config' ? 'config' : scene === 'settings-speech' ? 'speech' : scene === 'settings-hymt2' ? 'translation' : null
    );
    setShowWelcomeWizard(false);
    setShowSettings(
      scene === 'settings'
      || scene === 'safe-area-return'
      || scene === 'settings-keyboard'
      || scene === 'settings-speech'
      || scene === 'settings-image'
      || scene === 'settings-jina'
      || scene === 'settings-config'
      || scene === 'settings-qr'
      || scene === 'settings-qr-import'
      || scene === 'settings-config-roundtrip'
      || scene === 'settings-hymt2'
      || scene === 'settings-local'
      || scene === 'settings-model-packs'
      || scene === 'settings-model-pack-install'
    );
    setShowSmokeQrScanner(false);
    setShowDeviceQA(false);
    setShowImageLightbox(false);
    setLanguagePickerTarget(null);
    setBusyState('idle');
    setVoicePreview(null);
    setNotice(`Smoke preview: ${scene}`);
    setFuriganaTokens(null);
    setIsFuriganaLoading(false);
    imageLanguageContextRef.current = false;
    setImageUri(null);
    setImageSize(null);
    setOverlayItems([]);

    // Representative, non-sensitive content for screenshots of the actual native UI.
    // These simulator-only scenes never call a provider or imply inference validation.
    if (scene.startsWith('store-')) {
      setSettings(normalizeSettings({ ...SMOKE_SETTINGS, modelName: 'Travel demo',
        generalAI: { ...SMOKE_SETTINGS.generalAI, modelName: 'Travel demo' } }));
      setNotice(null);
      setSourceLang('ja');
      setTargetLang('en');
      setImageMode('vlm');
      if (scene === 'store-translation') {
        setTextMode('translation'); setResultFormat('plain');
        setSourceText('すみません、駅はどちらですか？');
        setTargetText('Excuse me, which way is the station?');
      } else if (scene === 'store-explanation') {
        setTextMode('explanation'); setResultFormat('markdown');
        setSourceText('すみません');
        setTargetText('## A small word with many uses\n\n**すみません** means “excuse me” or “I’m sorry,” depending on the situation.\n\n- Get someone’s attention before asking a question.\n- Apologize for a small inconvenience.\n- Acknowledge someone going out of their way to help.\n\n**At the station**\n\nすみません、駅はどちらですか？\n\n“Excuse me, which way is the station?”');
      } else {
        setTextMode('qa'); setResultFormat('markdown');
        setSourceText('How do I order a coffee politely in Japanese?');
        setTargetText('## At a café\n\n**コーヒーを一杯お願いします。**\n\nKōhī o ippai onegaishimasu.\n\n“One coffee, please.”\n\n**お願いします** makes the request polite and natural.\n\nFor an iced coffee, say **アイスコーヒーを一杯お願いします。**');
      }
      return;
    }

    if (scene === 'settings') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('vlm');
      setResultFormat('plain');
      setSourceText('駅はどこですか');
      setTargetText('Where is the station?');
      return;
    }

    if (scene === 'config-guidance') {
      setSettings(normalizeSettings(DEFAULT_SETTINGS));
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('explanation');
      setImageMode('vlm');
      setResultFormat('markdown');
      setSourceText('駅はどこですか');
      setTargetText('');
      setNotice('Smoke preview: missing General AI guidance.');
      return;
    }

    if (scene === 'settings-qr') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('vlm');
      setResultFormat('plain');
      setSourceText('設定をQRで共有したいです');
      setTargetText('I want to share settings by QR code.');
      return;
    }

    if (scene === 'settings-qr-import') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('vlm');
      setResultFormat('plain');
      setSourceText('QRから設定を読み込みます');
      setTargetText('Import settings from a QR code.');
      return;
    }

    if (scene === 'settings-config-roundtrip') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('vlm');
      setResultFormat('plain');
      setSourceText('設定を保存して読み戻します');
      setTargetText('Export, import, save, and reload settings.');
      return;
    }

    if (scene === 'settings-hymt2') {
      setSettings(normalizeSettings({
        ...SMOKE_SETTINGS,
        provider: 'custom', endpoint: 'https://openrouter.ai/api/v1',
        modelName: 'tencent/hy-mt2-7b', apiKey: 'ios-smoke-mt2-key',
        translation: { outputMode: 'plain' },
      }));
      return;
    }

    if (scene === 'settings-local') {
      setSettings(SMOKE_LOCAL_RUNTIME_SETTINGS);
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('ocr');
      setResultFormat('plain');
      setSourceText('ローカル認識を確認します');
      setTargetText('Checking local recognition.');
      return;
    }

    if (scene === 'settings-model-packs') {
      setSettings(SMOKE_LOCAL_RUNTIME_SETTINGS);
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('ocr');
      setResultFormat('plain');
      setSourceText('モデルパックを確認します');
      setTargetText('Checking model packs.');
      return;
    }

    if (scene === 'settings-model-pack-install') {
      setSettings(SMOKE_LOCAL_RUNTIME_SETTINGS);
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('ocr');
      setResultFormat('plain');
      setSourceText('小さなモデルパックをインストールします');
      setTargetText('Installing a tiny model pack.');
      return;
    }

    if (scene === 'text-provider-smoke') {
      const endpoint = options.textProviderEndpoint?.trim() || SMOKE_SETTINGS.generalAI.endpoint;
      setSettings(createTextProviderSmokeSettings(endpoint));
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('qa');
      setImageMode('vlm');
      setResultFormat('markdown');
      setSourceText('駅はどこですか');
      setTargetText('Running native provider smoke...');
      setNotice('Smoke: running Translation, Explanation, and Quick Q&A against a local mock provider.');
      return;
    }

    if (scene === 'image-provider-smoke') {
      const endpoint = options.imageProviderEndpoint?.trim() || SMOKE_SETTINGS.generalAI.endpoint;
      setSettings(createImageProviderSmokeSettings(endpoint));
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('ocr');
      setResultFormat('markdown');
      setSourceText('カフェ');
      setTargetText('Running native image provider smoke...');
      setImageUri(SMOKE_IMAGE_URI);
      setImageSize({ width: 400, height: 300 });
      setNotice('Smoke: running VLM, OCR, and OCR-line translation against a local mock provider.');
      return;
    }

    if (scene === 'speech-provider-smoke') {
      const endpoint = options.speechProviderEndpoint?.trim() || SMOKE_SETTINGS.generalAI.endpoint;
      setSettings(createSpeechProviderSmokeSettings(endpoint));
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('vlm');
      setResultFormat('plain');
      setSourceText('');
      setTargetText('Running native speech provider smoke...');
      setNotice('Smoke: running cloud ASR against a local mock provider.');
      return;
    }

    if (scene === 'setup-choice' || scene === 'setup-manual' || scene === 'setup-keyboard' || scene === 'setup-keyboard-dismiss' || scene === 'setup-expand' || scene === 'setup-collapse' || scene === 'setup-speech' || scene === 'setup-image' || scene === 'setup-import') {
      setShowWelcomeWizard(true);
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('vlm');
      setResultFormat('plain');
      setSourceText('');
      setTargetText('');
      setNotice(`Smoke preview: first-run ${scene.replace('setup-', '')}`);
      return;
    }

    if (scene === 'markdown') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('explanation');
      setImageMode('vlm');
      setResultFormat('markdown');
      setSourceText('駅はどこですか');
      setTargetText([
        '## Phrase breakdown',
        '- **駅** means station.',
        '- **どこ** asks where.',
        '1. Use `すみません` first for politeness.',
        '```',
        '駅はどこですか',
        '```',
      ].join('\n'));
      return;
    }

    if (scene === 'longtext') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('qa');
      setImageMode('vlm');
      setResultFormat('markdown');
      setSourceText([
        '旅行中に駅員さんへ相談したいです。',
        '大きな荷物があります。成田空港まで行きたいですが、乗り換えが少なくて、できればエレベーターを使えるルートを教えてください。',
        'あと、切符を買う場所と、改札で何を見せればいいかも知りたいです。',
      ].join('\n\n'));
      setTargetText([
        '## Suggested phrase',
        'すみません、成田空港まで行きたいです。荷物が大きいので、乗り換えが少なくてエレベーターを使える行き方を教えてください。',
        '',
        '## What to ask next',
        '- Ticket counter: ask `切符はどこで買えますか`.',
        '- Gate check: show the ticket or IC card and ask staff before tapping.',
        '- Accessibility: say **エレベーターを使いたいです** if stairs are difficult.',
      ].join('\n'));
      return;
    }

    if (scene === 'image') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('ocr');
      setResultFormat('plain');
      setSourceText('カフェ\n入口');
      setTargetText('Cafe\nEntrance');
      setImageUri(SMOKE_IMAGE_URI);
      setImageSize({ width: 400, height: 300 });
      setOverlayItems([
        {
          id: 'smoke-cafe',
          source: 'カフェ',
          translation: 'Cafe',
          location: [48, 54, 184, 54, 184, 112, 48, 112],
        },
        {
          id: 'smoke-entry',
          source: '入口',
          translation: 'Entrance',
          rotate_rect: [275, 194, 150, 52, -6],
        },
      ]);
      return;
    }

    if (scene === 'image-lightbox') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('ocr');
      setResultFormat('plain');
      setSourceText('カフェ\n入口');
      setTargetText('Cafe\nEntrance');
      setImageUri(SMOKE_IMAGE_URI);
      setImageSize({ width: 400, height: 300 });
      setOverlayItems([
        {
          id: 'smoke-cafe-lightbox',
          source: 'カフェ',
          translation: 'Cafe',
          location: [48, 54, 184, 54, 184, 112, 48, 112],
        },
        {
          id: 'smoke-entry-lightbox',
          source: '入口',
          translation: 'Entrance',
          rotate_rect: [275, 194, 150, 52, -6],
        },
      ]);
      setShowImageLightbox(true);
      return;
    }

    if (scene === 'language-picker') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('vlm');
      setResultFormat('plain');
      setSourceText('駅はどこですか');
      setTargetText('Where is the station?');
      setLanguagePickerTarget('target');
      return;
    }

    if (scene === 'qr-scanner') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('vlm');
      setResultFormat('plain');
      setSourceText('QRコードで設定を読み込みます');
      setTargetText('Import settings by QR code.');
      setShowSmokeQrScanner(true);
      return;
    }

    if (scene === 'device-qa') {
      setSourceLang('ja');
      setTargetLang('en');
      setTextMode('translation');
      setImageMode('ocr');
      setResultFormat('plain');
      setSourceText('真机チェック');
      setTargetText('Device QA');
      setShowDeviceQA(true);
      return;
    }

    if (scene === 'furigana') {
      setSourceLang('en');
      setTargetLang('ja');
      setTextMode('translation');
      setImageMode('vlm');
      setResultFormat('plain');
      setSourceText('Where is the station?');
      setTargetText('駅はどこですか');
      setFuriganaTokens(SMOKE_FURIGANA_TOKENS);
      return;
    }

    setSourceLang('ja');
    setTargetLang('en');
    setTextMode('translation');
    setImageMode('vlm');
    setResultFormat('plain');
    setSourceText('駅はどこですか');
    setTargetText('Where is the station?');
  }, []);

  useEffect(() => {
    let isMounted = true;
    loadMobileSettingsFromDevice()
      .then((stored) => {
        if (isMounted && stored) {
          setSettings(stored);
          setHasSavedProfile(true);
        }
      })
      .catch(() => {
        if (isMounted) setNotice(t('Could not read device settings. Your saved copy has been kept.'));
      })
      .finally(() => {
        if (isMounted) {
          setIsReady(true);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isReady || showSettings || showWelcomeWizard || smokeScene) return;
    let disposed = false;
    let syncing = false;
    const refresh = async () => {
      if (syncing || AppState.currentState !== 'active') return;
      syncing = true;
      try {
        const stored = await syncMobileSettings();
        if (!disposed && stored) setHasSavedProfile(true);
        if (!disposed && stored) setSettings(current => JSON.stringify(current) === JSON.stringify(stored) ? current : stored);
      } finally { syncing = false; }
    };
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    // Start after local startup or closing an editor. A slow iCloud fetch
    // must not gate the trip journal, first setup, or a local save.
    void refresh();
    // Retry a failed upload soon. Once synced, look for changes from other
    // devices every five minutes: each pass wakes the radio for ten iCloud calls.
    const timer = setInterval(() => {
      const { state, lastSyncedAt = 0 } = getMobileSettingsSyncStatus();
      if (state !== 'synced' || Date.now() - lastSyncedAt > 300_000) void refresh();
    }, 30_000);
    return () => { disposed = true; clearInterval(timer); subscription.remove(); };
  }, [isReady, showSettings, showWelcomeWizard, smokeScene]);

  useEffect(() => {
    setResultCopied(false);
    if (resultCopyResetTimerRef.current) {
      clearTimeout(resultCopyResetTimerRef.current);
      resultCopyResetTimerRef.current = null;
    }

    return () => {
      if (resultCopyResetTimerRef.current) {
        clearTimeout(resultCopyResetTimerRef.current);
        resultCopyResetTimerRef.current = null;
      }
    };
  }, [targetText]);

  useEffect(() => {
    if (smokeScene !== 'settings-config-roundtrip') {
      return;
    }

    let isCancelled = false;

    const runSmoke = async () => {
      const password = 'tabitomo-config-roundtrip-smoke';
      const expected = normalizeSettings({
        ...SMOKE_SETTINGS,
        generalAI: {
          ...SMOKE_SETTINGS.generalAI,
          endpoint: 'https://ios-smoke.example.test/v1',
          modelName: 'ios-smoke-general-roundtrip',
          apiKey: 'ios-smoke-general-key',
        },
        provider: 'custom',
        endpoint: 'https://ios-smoke-translation.example.test/v1',
        modelName: 'ios-smoke-translation-roundtrip',
        apiKey: 'ios-smoke-translation-key',
        translation: {
          ...SMOKE_SETTINGS.translation,
          outputMode: 'plain',
        },
        speechRecognition: {
          ...SMOKE_SETTINGS.speechRecognition,
          provider: 'openai-compatible',
          endpoint: 'https://ios-smoke-speech.example.test/v1',
          modelName: 'ios-smoke-speech-roundtrip',
          apiKey: 'ios-smoke-speech-key',
        },
        imageOCR: {
          ...SMOKE_SETTINGS.imageOCR,
          provider: 'custom',
          endpoint: 'https://ios-smoke-ocr.example.test/v1',
          modelName: 'ios-smoke-ocr-roundtrip',
          apiKey: 'ios-smoke-ocr-key',
          useGeneralAI: false,
        },
        vlm: {
          ...SMOKE_SETTINGS.vlm,
          useGeneralAI: false,
          useCustom: true,
          endpoint: 'https://ios-smoke-vlm.example.test/v1',
          modelName: 'ios-smoke-vlm-roundtrip',
          apiKey: 'ios-smoke-vlm-key',
          enableThinking: true,
        },
      });
      const buildChecks = (observed: AISettings) => ({
        generalModel: observed.generalAI.modelName === expected.generalAI.modelName,
        generalEndpoint: observed.generalAI.endpoint === expected.generalAI.endpoint,
        translationModel: observed.modelName === expected.modelName,
        translationOutputMode: observed.translation.outputMode === expected.translation.outputMode,
        speechProvider: observed.speechRecognition.provider === expected.speechRecognition.provider,
        speechModel: observed.speechRecognition.modelName === expected.speechRecognition.modelName,
        imageOCRProvider: observed.imageOCR.provider === expected.imageOCR.provider,
        imageOCRModel: observed.imageOCR.modelName === expected.imageOCR.modelName,
        vlmMode: observed.vlm.useCustom === expected.vlm.useCustom && observed.vlm.modelName === expected.vlm.modelName,
        apiKeysPersisted: observed.generalAI.apiKey === expected.generalAI.apiKey
          && observed.apiKey === expected.apiKey
          && observed.speechRecognition.apiKey === expected.speechRecognition.apiKey
          && observed.imageOCR.apiKey === expected.imageOCR.apiKey
          && observed.vlm.apiKey === expected.vlm.apiKey,
      });
      const assertChecks = (checks: Record<string, boolean>, label: string) => {
        const failedChecks = Object.entries(checks)
          .filter(([, passed]) => !passed)
          .map(([name]) => name);

        if (failedChecks.length > 0) {
          throw new Error(`${label} mismatch: ${failedChecks.join(', ')}`);
        }
      };
      const redactedSettingsSummary = (observed: AISettings) => ({
        generalAI: {
          apiFormat: observed.generalAI.apiFormat,
          endpoint: observed.generalAI.endpoint,
          modelName: observed.generalAI.modelName,
          hasApiKey: Boolean(observed.generalAI.apiKey),
        },
        translation: {
          provider: observed.provider,
          endpoint: observed.endpoint,
          modelName: observed.modelName,
          outputMode: observed.translation.outputMode,
          hasApiKey: Boolean(observed.apiKey),
        },
        speech: {
          provider: observed.speechRecognition.provider,
          endpoint: observed.speechRecognition.endpoint || null,
          modelName: observed.speechRecognition.modelName || null,
          hasApiKey: Boolean(observed.speechRecognition.apiKey),
        },
        imageOCR: {
          provider: observed.imageOCR.provider,
          useGeneralAI: observed.imageOCR.useGeneralAI,
          endpoint: observed.imageOCR.endpoint,
          modelName: observed.imageOCR.modelName,
          hasApiKey: Boolean(observed.imageOCR.apiKey),
        },
        vlm: {
          useGeneralAI: observed.vlm.useGeneralAI,
          useCustom: observed.vlm.useCustom,
          endpoint: observed.vlm.endpoint || null,
          modelName: observed.vlm.modelName || null,
          enableThinking: observed.vlm.enableThinking,
          hasApiKey: Boolean(observed.vlm.apiKey),
        },
      });
      const isMissingEntitlementError = (error: unknown) => (
        error instanceof Error && /required entitlement/i.test(error.message)
      );

      writeConfigRoundTripSmokeResult({
        passed: false,
        status: 'running',
      });

      try {
        if (!isCancelled) {
          setNotice('Smoke: exporting encrypted config...');
        }

        const payload = await exportConfigPayload(expected, password);
        const imported = await importConfigPayload(`tabitomo-config:${payload}`, password);
        const importChecks = buildChecks(imported);
        assertChecks(importChecks, 'Config import');

        let loaded: AISettings | null = null;
        let secureStorageStatus = 'persisted';

        try {
          await saveMobileSettings(imported);
          loaded = await loadMobileSettings();
        } catch (storageError) {
          if (!isMissingEntitlementError(storageError)) {
            throw storageError;
          }
          secureStorageStatus = 'skipped-secure-store-entitlement';
        }

        if (!loaded && secureStorageStatus === 'persisted') {
          throw new Error('Saved settings did not load.');
        }

        const observed = loaded || imported;
        const checks = buildChecks(observed);
        assertChecks(checks, secureStorageStatus === 'persisted' ? 'Config round-trip' : 'Config import');

        if (!isCancelled) {
          setSettings(observed);
          setNotice(secureStorageStatus === 'persisted'
            ? 'Smoke: settings export/import/save/load round-trip passed.'
            : 'Smoke: config import passed; unsigned simulator skipped SecureStore persistence.');
        }

        writeConfigRoundTripSmokeResult({
          passed: true,
          status: secureStorageStatus === 'persisted' ? 'passed' : 'skipped-secure-store-entitlement',
          payloadLength: payload.length,
          importedWithPrefix: true,
          secureStorage: {
            attempted: true,
            persisted: secureStorageStatus === 'persisted',
            reason: secureStorageStatus === 'persisted'
              ? null
              : 'Unsigned Release simulator build lacks the keychain entitlement required by expo-secure-store.',
          },
          importChecks,
          checks,
          persisted: secureStorageStatus === 'persisted',
          settings: redactedSettingsSummary(observed),
          privacy: {
            redacted: true,
            payloadOmitted: true,
            apiKeysOmitted: true,
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Config round-trip smoke failed.';
        if (!isCancelled) {
          setNotice(`Smoke failed: ${message}`);
        }
        writeConfigRoundTripSmokeResult({
          passed: false,
          status: 'failed',
          error: message,
          privacy: {
            redacted: true,
            payloadOmitted: true,
            apiKeysOmitted: true,
          },
        });
      }
    };

    void runSmoke();

    return () => {
      isCancelled = true;
    };
  }, [smokeScene]);

  useEffect(() => {
    if (smokeScene !== 'text-provider-smoke') {
      return;
    }

    let isCancelled = false;

    const collectStream = async (stream: AsyncGenerator<string, void, unknown>) => {
      let text = '';
      for await (const chunk of stream) {
        text += chunk;
      }
      return text;
    };

    const runSmoke = async () => {
      const endpoint = smokeTextProviderEndpoint || SMOKE_SETTINGS.generalAI.endpoint;
      const smokeSettings = createTextProviderSmokeSettings(endpoint);
      const expected = {
        translation: 'Where is the station?',
        explanation: 'This asks where the station is.',
        qa: 'Use: Where is the station?',
      };

      writeTextProviderSmokeResult({
        passed: false,
        status: 'running',
        privacy: {
          redacted: true,
          apiKeysOmitted: true,
        },
      });

      try {
        if (!isCancelled) {
          setSettings(smokeSettings);
          setBusyState('translating');
          setResultFormat('markdown');
          setTargetText('Running native provider smoke...');
          setNotice('Smoke: contacting local provider...');
        }

        const translation = await translateText('駅はどこですか', 'ja', 'en', smokeSettings);
        const explanation = await collectStream(explainTextStream('駅はどこですか', 'ja', 'en', smokeSettings));
        const qa = await collectStream(answerQuestionStream('How do I ask where the station is?', 'en', 'ja', smokeSettings));
        const checks = {
          translation: translation.trim() === expected.translation,
          explanation: explanation.trim() === expected.explanation,
          qa: qa.trim() === expected.qa,
        };
        const failed = Object.entries(checks)
          .filter(([, passed]) => !passed)
          .map(([name]) => name);

        if (failed.length > 0) {
          throw new Error(`Provider smoke mismatch: ${failed.join(', ')}`);
        }

        if (!isCancelled) {
          setTargetText([
            '## Native provider smoke passed',
            `- Translation: ${translation}`,
            `- Explanation stream: ${explanation}`,
            `- Quick Q&A stream: ${qa}`,
          ].join('\n'));
          setNotice('Smoke: native provider flows passed.');
        }

        writeTextProviderSmokeResult({
          passed: true,
          status: 'passed',
          checks,
          outputLengths: {
            translation: translation.length,
            explanation: explanation.length,
            qa: qa.length,
          },
          outputs: {
            translation,
            explanation,
            qa,
          },
          privacy: {
            redacted: true,
            apiKeysOmitted: true,
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Native provider smoke failed.';
        if (!isCancelled) {
          setTargetText(`Native provider smoke failed.\n\n${message}`);
          setNotice(`Smoke failed: ${message}`);
        }
        writeTextProviderSmokeResult({
          passed: false,
          status: 'failed',
          error: message,
          privacy: {
            redacted: true,
            apiKeysOmitted: true,
          },
        });
      } finally {
        if (!isCancelled) {
          setBusyState('idle');
        }
      }
    };

    void runSmoke();

    return () => {
      isCancelled = true;
    };
  }, [smokeScene, smokeTextProviderEndpoint]);

  useEffect(() => {
    if (smokeScene !== 'image-provider-smoke') {
      return;
    }

    let isCancelled = false;

    const collectStream = async (stream: AsyncGenerator<string, void, unknown>) => {
      let text = '';
      for await (const chunk of stream) {
        text += chunk;
      }
      return text;
    };

    const runSmoke = async () => {
      const endpoint = smokeImageProviderEndpoint || SMOKE_SETTINGS.generalAI.endpoint;
      const smokeSettings = createImageProviderSmokeSettings(endpoint);
      const expected = {
        vlm: 'Cafe\nEntrance',
        ocrText: 'カフェ',
        ocrTranslation: 'Cafe',
      };

      writeImageProviderSmokeResult({
        passed: false,
        status: 'running',
        privacy: {
          redacted: true,
          apiKeysOmitted: true,
          imagePayloadOmitted: true,
        },
      });

      try {
        if (!isCancelled) {
          setSettings(smokeSettings);
          setBusyState('image');
          setResultFormat('markdown');
          setImageMode('ocr');
          setImageUri(SMOKE_IMAGE_URI);
          setImageSize({ width: 400, height: 300 });
          setOverlayItems([]);
          setTargetText('Running native image provider smoke...');
          setNotice('Smoke: contacting local image provider...');
        }

        const vlm = await collectStream(streamTranslateImageWithVLM(SMOKE_IMAGE_URI, 'ja', 'en', smokeSettings));
        const ocrLines = await performOCR(SMOKE_IMAGE_URI, smokeSettings);
        const translatedItems = await Promise.all(
          ocrLines.map(async (item, index) => ({
            id: `${index}-${item.text.slice(0, 10)}`,
            source: item.text,
            translation: await translateText(item.text, 'ja', 'en', smokeSettings),
            location: item.location,
            rotate_rect: item.rotate_rect,
          }))
        );
        const firstLine = ocrLines[0];
        const firstTranslation = translatedItems[0]?.translation || '';
        const checks = {
          vlm: vlm.trim() === expected.vlm,
          ocrCount: ocrLines.length === 1,
          ocrText: firstLine?.text === expected.ocrText,
          ocrGeometry: Array.isArray(firstLine?.location) && firstLine.location.length === 8,
          ocrTranslation: firstTranslation.trim() === expected.ocrTranslation,
        };
        const failed = Object.entries(checks)
          .filter(([, passed]) => !passed)
          .map(([name]) => name);

        if (failed.length > 0) {
          throw new Error(`Image provider smoke mismatch: ${failed.join(', ')}`);
        }

        if (!isCancelled) {
          setOverlayItems(translatedItems);
          setSourceText(ocrLines.map((item) => item.text).join('\n'));
          setTargetText([
            '## Native image provider smoke passed',
            '',
            '### VLM',
            vlm,
            '',
            '### OCR overlay',
            translatedItems.map((item) => `- ${item.source} -> ${item.translation}`).join('\n'),
          ].join('\n'));
          setNotice('Smoke: native image provider flows passed.');
        }

        writeImageProviderSmokeResult({
          passed: true,
          status: 'passed',
          checks,
          outputLengths: {
            vlm: vlm.length,
            ocrLines: ocrLines.length,
            translations: translatedItems.length,
          },
          outputs: {
            vlm,
            ocrTexts: ocrLines.map((item) => item.text),
            translations: translatedItems.map((item) => item.translation),
          },
          geometry: ocrLines.map((item) => ({
            hasLocation: Array.isArray(item.location),
            hasRotateRect: Array.isArray(item.rotate_rect),
          })),
          privacy: {
            redacted: true,
            apiKeysOmitted: true,
            imagePayloadOmitted: true,
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Native image provider smoke failed.';
        if (!isCancelled) {
          setTargetText(`Native image provider smoke failed.\n\n${message}`);
          setNotice(`Smoke failed: ${message}`);
        }
        writeImageProviderSmokeResult({
          passed: false,
          status: 'failed',
          error: message,
          privacy: {
            redacted: true,
            apiKeysOmitted: true,
            imagePayloadOmitted: true,
          },
        });
      } finally {
        if (!isCancelled) {
          setBusyState('idle');
        }
      }
    };

    void runSmoke();

    return () => {
      isCancelled = true;
    };
  }, [smokeImageProviderEndpoint, smokeScene]);

  useEffect(() => {
    if (smokeScene !== 'speech-provider-smoke') {
      return;
    }

    let isCancelled = false;

    const runSmoke = async () => {
      const endpoint = smokeSpeechProviderEndpoint || SMOKE_SETTINGS.generalAI.endpoint;
      const smokeSettings = createSpeechProviderSmokeSettings(endpoint);
      const expectedTranscript = '駅はどこですか';

      writeSpeechProviderSmokeResult({
        passed: false,
        status: 'running',
        privacy: {
          redacted: true,
          apiKeysOmitted: true,
          localFileUriOmitted: true,
        },
      });

      try {
        if (!isCancelled) {
          setSettings(smokeSettings);
          setBusyState('transcribing');
          setSourceText('');
          setTargetText('Running native speech provider smoke...');
          setNotice('Smoke: contacting local speech provider...');
        }

        const audioFile = new File(Paths.document, SMOKE_SPEECH_AUDIO_FILE_NAME);
        audioFile.create({ overwrite: true });
        audioFile.write(createSyntheticSpeechWav());

        const transcript = await transcribeAudioFile(audioFile, smokeSettings);
        const checks = {
          transcript: transcript.trim() === expectedTranscript,
          provider: smokeSettings.speechRecognition.provider === 'openai-compatible',
          model: smokeSettings.speechRecognition.modelName === 'tabitomo-native-speech-smoke',
        };
        const failed = Object.entries(checks)
          .filter(([, passed]) => !passed)
          .map(([name]) => name);

        if (failed.length > 0) {
          throw new Error(`Speech provider smoke mismatch: ${failed.join(', ')}`);
        }

        if (!isCancelled) {
          setSourceText(transcript);
          setTargetText(`Speech provider smoke passed.\n\nTranscript: ${transcript}`);
          setNotice('Smoke: native speech provider flow passed.');
        }

        writeSpeechProviderSmokeResult({
          passed: true,
          status: 'passed',
          checks,
          transcriptLength: transcript.length,
          transcript,
          provider: {
            name: smokeSettings.speechRecognition.provider,
            modelName: smokeSettings.speechRecognition.modelName,
            hasApiKey: Boolean(smokeSettings.speechRecognition.apiKey),
          },
          privacy: {
            redacted: true,
            apiKeysOmitted: true,
            localFileUriOmitted: true,
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Native speech provider smoke failed.';
        if (!isCancelled) {
          setTargetText(`Native speech provider smoke failed.\n\n${message}`);
          setNotice(`Smoke failed: ${message}`);
        }
        writeSpeechProviderSmokeResult({
          passed: false,
          status: 'failed',
          error: message,
          privacy: {
            redacted: true,
            apiKeysOmitted: true,
            localFileUriOmitted: true,
          },
        });
      } finally {
        if (!isCancelled) {
          setBusyState('idle');
        }
      }
    };

    void runSmoke();

    return () => {
      isCancelled = true;
    };
  }, [smokeScene, smokeSpeechProviderEndpoint]);

  useEffect(() => {
    if (smokeScene !== 'local-model-runtime-smoke') {
      return;
    }

    let isCancelled = false;

    const runSmoke = async () => {
      writeLocalModelRuntimeSmokeResult({
        passed: false,
        status: 'running',
        privacy: {
          mediaOmitted: true,
          recognizedTextOmitted: true,
          localFileUrisOmitted: true,
        },
      });

      try {
        if (!isCancelled) {
          setBusyState('transcribing');
          setSourceText('');
          setTargetText('Downloading and validating fixed local models...');
          setNotice('Smoke: downloading Whisper Base...');
        }

        let installed = await loadInstalledModelPacks();
        const installAndValidate = async (modelId: OfflineModelId, sourceUris?: string[]) => {
          // The smoke script can supply the files, so a slow connection does not fail the check.
          const supplied = new Directory(Paths.document, 'tabitomo-smoke-models', modelId);
          const result = await installOfflineModel({
            modelId,
            sourceUris: sourceUris ?? (supplied.exists ? supplied.list().map((entry) => entry.uri) : undefined),
            existingInstalled: installed,
            onStatus: (status) => {
              if (!isCancelled) setNotice(`Smoke ${modelId}: ${status}`);
            },
            validateInstalledPack: async (pack) => {
              await unloadNativeLocalModelAsync(modelId, pack.rootUri);
              try {
                await validateNativeLocalModelPackAsync(modelId, pack.rootUri);
              } catch (error) {
                await unloadNativeLocalModelAsync(modelId, pack.rootUri);
                throw error;
              }
            },
          });
          installed = result.installed;
          await saveInstalledModelPacks(installed);
          return result.installedPack;
        };

        const audioFile = new File(Paths.document, 'tabitomo-local-model-airport.wav');
        if (!audioFile.exists) throw new Error('Missing simulator speech fixture.');
        const matched = (text: string) => /ticket.*airport/i.test(text);

        const whisperPack = await installAndValidate('whisper-base');
        const whisper = await transcribeWithNativeLocalModelAsync(
          audioFile.uri,
          'whisper-base',
          whisperPack.rootUri,
          { language: 'auto', task: 'transcribe' }
        );

        const senseVoicePack = await installAndValidate('sensevoice-small');
        const senseVoice = await transcribeWithNativeLocalModelAsync(
          audioFile.uri,
          'sensevoice-small',
          senseVoicePack.rootUri,
          { language: 'auto', useInverseTextNormalization: true }
        );

        const imageBase64 = DEVICE_QA_PROVIDER_IMAGE_URI.split(',')[1] || '';
        if (!imageBase64 || imageBase64.length % 4 !== 0) {
          throw new Error('The deterministic CAFE PNG fixture is not valid base64.');
        }
        const imageBinary = atob(imageBase64);
        const imageBytes = Uint8Array.from(imageBinary, (character) => character.charCodeAt(0));
        const imageFile = new File(Paths.document, 'tabitomo-local-model-runtime-smoke.png');
        imageFile.create({ overwrite: true });
        imageFile.write(imageBytes);

        const downloadedOCR = await installAndValidate('ppocr-v6-small');
        const ocrPack = await installAndValidate('ppocr-v6-small', downloadedOCR.files.map(f => f.uri).reverse());
        const ocr = await recognizeTextWithNativePPOCRAsync(imageFile.uri, 'ppocr-v6-small', ocrPack.rootUri);
        if (ocr.items.length === 0) {
          throw new Error('PP-OCR completed but detected no text in the deterministic CAFE fixture.');
        }
        // A flipped or mirrored image still produces boxes, but not the right letters.
        if (!/caf[eé]/i.test(ocr.items.map((item) => item.text).join(' '))) {
          throw new Error('PP-OCR detected text but did not read the deterministic CAFE fixture.');
        }

        const result = {
          passed: true,
          status: 'passed',
          models: {
            whisper: {
              modelId: whisper.modelId,
              runtime: whisper.runtime,
              durationMs: whisper.durationMs,
              transcriptLength: whisper.text.trim().length,
              matched: matched(whisper.text),
            },
            senseVoice: {
              modelId: senseVoice.modelId,
              runtime: senseVoice.runtime,
              durationMs: senseVoice.durationMs,
              transcriptLength: senseVoice.text.trim().length,
              matched: matched(senseVoice.text),
            },
            ppocr: {
              modelId: ocr.modelId,
              runtime: ocr.runtime,
              durationMs: ocr.durationMs,
              lines: ocr.items.length,
            },
          },
          privacy: {
            mediaOmitted: true,
            recognizedTextOmitted: true,
            localFileUrisOmitted: true,
          },
        };
        writeLocalModelRuntimeSmokeResult(result);
        if (!isCancelled) {
          setBusyState('idle');
          setTargetText([
            '## Local model runtime smoke passed',
            `- Whisper Base: ${whisper.durationMs} ms`,
            `- SenseVoice Small: ${senseVoice.durationMs} ms`,
            `- PP-OCR v6 Small: ${ocr.durationMs} ms, ${ocr.items.length} line(s)`,
          ].join('\n'));
          setNotice('Smoke: all fixed local models executed successfully.');
        }
      } catch (error) {
        const message = (error instanceof Error ? error.message : 'Local model runtime smoke failed.')
          .replace(/file:\/\/[^\s"')]+/g, '[local-file-uri]');
        writeLocalModelRuntimeSmokeResult({
          passed: false,
          status: 'failed',
          error: message,
          privacy: {
            mediaOmitted: true,
            recognizedTextOmitted: true,
            localFileUrisOmitted: true,
          },
        });
        if (!isCancelled) {
          setBusyState('idle');
          setTargetText(`Local model runtime smoke failed.\n\n${message}`);
          setNotice(`Smoke failed: ${message}`);
        }
      }
    };

    void runSmoke();

    return () => {
      isCancelled = true;
    };
  }, [smokeScene]);

  useEffect(() => {
    if (smokeScene !== 'local-model-benchmark') return;
    setBusyState('transcribing');
    runModelBenchmark(getReadyInstalledModelPackById, setNotice)
      .catch((error: unknown) => ({
        passed: false, status: 'failed',
        error: (error instanceof Error ? error.message : 'Benchmark failed.').replace(/file:\/\/[^\s"')]+/g, '[local-file-uri]'),
      }))
      .then((result) => {
        writeLocalModelRuntimeSmokeResult(result);
        setNotice(`Benchmark ${result.status}`);
        setBusyState('idle');
      });
  }, [smokeScene]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    const applySmokeURL = (url: string | null) => {
      if (!url) {
        return;
      }

      const scene = parseSmokeScene(url);
      if (!scene || scene.startsWith('travel-live')) {
        return;
      }

      applySmokeScene(scene);
    };

    Linking.getInitialURL().then(applySmokeURL).catch(() => undefined);
    const subscription = Linking.addEventListener('url', (event) => applySmokeURL(event.url));

    return () => {
      subscription.remove();
    };
  }, [applySmokeScene, isReady]);

  useEffect(() => {
    if (!isReady || Platform.OS === 'web') {
      return;
    }

    let isMounted = true;
    const smokeSceneFile = new File(Paths.document, SMOKE_SCENE_FILE_NAME);

    if (!smokeSceneFile.exists) {
      return;
    }

    smokeSceneFile
      .json()
      .then((payload) => {
        if (!isMounted || !payload || typeof payload !== 'object') {
          return;
        }

        const scene = (payload as { scene?: unknown }).scene;
        const modelPackManifestUrl = (payload as { modelPackManifestUrl?: unknown }).modelPackManifestUrl;
        const textProviderEndpoint = (payload as { textProviderEndpoint?: unknown }).textProviderEndpoint;
        const imageProviderEndpoint = (payload as { imageProviderEndpoint?: unknown }).imageProviderEndpoint;
        const speechProviderEndpoint = (payload as { speechProviderEndpoint?: unknown }).speechProviderEndpoint;
        if (typeof scene === 'string') {
          const parsedScene = parseSmokeScene(`tabitomo://smoke?scene=${encodeURIComponent(scene)}`);
          if (parsedScene) {
            applySmokeScene(parsedScene, {
              modelPackManifestUrl: typeof modelPackManifestUrl === 'string' ? modelPackManifestUrl : undefined,
              textProviderEndpoint: typeof textProviderEndpoint === 'string' ? textProviderEndpoint : undefined,
              imageProviderEndpoint: typeof imageProviderEndpoint === 'string' ? imageProviderEndpoint : undefined,
              speechProviderEndpoint: typeof speechProviderEndpoint === 'string' ? speechProviderEndpoint : undefined,
            });
          }
        }
      })
      .catch(() => undefined);

    return () => {
      isMounted = false;
    };
  }, [applySmokeScene, isReady]);

  useEffect(() => {
    if (smokeScene === 'furigana') {
      return;
    }

    if (!targetText || targetLang !== 'ja' || resultFormat !== 'plain' || !hasJapaneseText(targetText)) {
      setFuriganaTokens(null);
      setIsFuriganaLoading(false);
      return;
    }

    const abortController = new AbortController();
    let isMounted = true;
    setIsFuriganaLoading(true);

    annotateJapaneseFurigana(targetText, settings, abortController.signal)
      .then((tokens) => {
        if (isMounted) {
          setFuriganaTokens(hasFuriganaReadings(tokens) ? tokens : null);
        }
      })
      .catch((error) => {
        if (isMounted && !(error instanceof Error && error.name === 'AbortError')) {
          setFuriganaTokens(null);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsFuriganaLoading(false);
        }
      });

    return () => {
      isMounted = false;
      abortController.abort();
    };
  }, [resultFormat, settings, smokeScene, targetLang, targetText]);

  const canRunTextMode = useMemo(() => {
    const hasText = Boolean(sourceText.trim());
    if (textMode === 'translation') {
      return hasText && isTextTranslationConfigured(settings);
    }
    return hasText && hasGeneralAISettings(settings);
  }, [settings, sourceText, textMode]);

  const openSettingsAt = useCallback((target: SettingsJumpId | null = null) => {
    setSettingsInitialJumpId(target);
    setShowSettings(true);
  }, []);

  const textConfigGuidance = useMemo<ConfigGuidance | null>(() => {
    if (textMode === 'translation' && !isTextTranslationConfigured(settings)) {
      return {
        title: t('Translation setup needed'),
        message: t('Choose a provider in Settings to start translating.'),
        actionLabel: t('Open Settings'),
        target: settings.provider === 'custom' ? 'translation' : 'general',
      };
    }

    if (textMode !== 'translation' && !hasGeneralAISettings(settings)) {
      return {
        title: textMode === 'qa' ? t('Answer setup needed') : t('Explanation setup needed'),
        message: t('Add General AI in Settings to use explanations, Q&A, and furigana.'),
        actionLabel: t('Open Settings'),
        target: 'general',
      };
    }

    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t() reads the locale
  }, [locale, settings, textMode]);

  const activeConfigGuidance = configGuidanceOverride ?? textConfigGuidance;

  const showError = (message: string) => {
    setWorkspaceError(message);
    setNotice(message);
    Alert.alert('tabitomo', message);
  };

  const handleSaveSettings = async (nextSettings: AISettings) => {
    const normalized = normalizeSettings(nextSettings);
    const persisted = await saveMobileSettingsOnDevice(normalized, settings);
    cancelWorkspaceRequest();
    translationCacheRef.current.clear();
    setHasSavedProfile(true);
    setSettings(persisted);
    setShowSettings(false);
    setSettingsInitialJumpId(null);
    setConfigGuidanceOverride(null);
    setShowWelcomeWizard(false);
    setNotice(t('Settings saved securely on this device.'));
  };

  const handleWelcomeComplete = async (nextSettings: AISettings) => {
    const normalized = normalizeSettings(nextSettings);
    const persisted = await saveMobileSettingsOnDevice(normalized, settings);
    setHasSavedProfile(true);
    setSettings(persisted);
    setShowWelcomeWizard(false);
    setNotice(t('Setup saved securely on this device.'));
  };

  const handleWelcomeSkip = () => {
    setShowWelcomeWizard(false);
    setNotice(null);
  };

  useEffect(() => {
    if (!notice || smokeScene) {
      return;
    }

    const timer = setTimeout(() => setNotice(null), 3200);
    return () => clearTimeout(timer);
  }, [notice, smokeScene]);

  useEffect(() => {
    setConfigGuidanceOverride(null);
  }, [settings, textMode]);

  const handleSelectTextMode = (nextMode: TextMode) => {
    if (nextMode === textMode) {
      return;
    }

    if (imageLanguageContextRef.current) {
      imageLanguageContextRef.current = false;
      setSourceLang(targetLang);
      setTargetLang(sourceLang);
    }

    cancelWorkspaceRequest();
    setTextMode(nextMode);
    setTargetText('');
    setResultFormat(nextMode === 'translation' ? 'plain' : 'markdown');
    setFuriganaTokens(null);
    setNotice(null);

    if (nextMode !== 'translation') {
      setImageUri(null);
      setImageSize(null);
      setOverlayItems([]);
    }
  };

  const enterImageLanguageContext = (): { source: LanguageCode; target: LanguageCode } => {
    if (!imageLanguageContextRef.current) {
      imageLanguageContextRef.current = true;
      setSourceLang(targetLang);
      setTargetLang(sourceLang);
      return { source: targetLang, target: sourceLang };
    }

    return { source: sourceLang, target: targetLang };
  };

  const leaveImageLanguageContext = () => {
    if (!imageLanguageContextRef.current) {
      return;
    }

    imageLanguageContextRef.current = false;
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
  };

  const getCachedTranslation = (
    text: string,
    from: LanguageCode,
    to: LanguageCode
  ): string | null => {
    const key = getTranslationCacheKey(text, from, to);
    const cached = translationCacheRef.current.get(key);

    if (cached && Date.now() - cached.timestamp < TEXT_CACHE_DURATION_MS) {
      return cached.result;
    }

    if (cached) {
      translationCacheRef.current.delete(key);
    }

    return null;
  };

  const cacheTranslation = (
    text: string,
    from: LanguageCode,
    to: LanguageCode,
    result: string
  ) => {
    const key = getTranslationCacheKey(text, from, to);
    translationCacheRef.current.set(key, {
      result,
      timestamp: Date.now(),
    });

    if (translationCacheRef.current.size > TEXT_CACHE_MAX_ENTRIES) {
      const entries = Array.from(translationCacheRef.current.entries())
        .sort((a, b) => a[1].timestamp - b[1].timestamp);
      entries.slice(0, TEXT_CACHE_PRUNE_COUNT)
        .forEach(([entryKey]) => translationCacheRef.current.delete(entryKey));
    }
  };

  const handleRunTextMode = async (
    text = sourceText,
    mode = textMode,
    options: { silent?: boolean } = {}
  ) => {
    const trimmedText = text.trim();
    if (!trimmedText) {
      setTargetText('');
      return;
    }

    if (mode === 'translation' && sourceLang === targetLang) {
      if (options.silent) {
        return;
      }
      showError(t('Source and target languages must be different.'));
      return;
    }

    if (mode === 'translation' && !isTextTranslationConfigured(settings)) {
      if (options.silent) {
        return;
      }
      showError(t('Configure General AI or Translation settings first.'));
      openSettingsAt(settings.provider === 'custom' ? 'translation' : 'general');
      return;
    }

    if (mode !== 'translation' && !hasGeneralAISettings(settings)) {
      if (options.silent) {
        return;
      }
      showError(t('Add General AI in Settings to use explanations, Q&A, and furigana.'));
      openSettingsAt('general');
      return;
    }

    if (!options.silent) {
      if (textAutoRunTimerRef.current) {
        clearTimeout(textAutoRunTimerRef.current);
        textAutoRunTimerRef.current = null;
      }
      lastAutoTextRunKeyRef.current = getTextActionKey(trimmedText, mode, sourceLang, targetLang);
    }

    textActionAbortRef.current?.abort();
    const abortController = new AbortController();
    textActionAbortRef.current = abortController;

    try {
      setBusyState('translating');
      setWorkspaceError(null);
      setNotice(null);
      setTargetText('');
      setFuriganaTokens(null);
      setResultFormat(mode === 'translation' ? 'plain' : 'markdown');

      if (mode === 'translation') {
        const cached = getCachedTranslation(trimmedText, sourceLang, targetLang);
        if (cached) {
          if (!abortController.signal.aborted) {
            setTargetText(cached);

          }
          return;
        }

        const result = await translateText(
          trimmedText,
          sourceLang,
          targetLang,
          settings,
          abortController.signal
        );
        if (!abortController.signal.aborted) {
          setTargetText(result);
          cacheTranslation(trimmedText, sourceLang, targetLang, result);
        }
        return;
      }

      const stream = mode === 'explanation'
        ? explainTextStream(trimmedText, sourceLang, targetLang, settings, abortController.signal)
        : answerQuestionStream(trimmedText, sourceLang, targetLang, settings, abortController.signal);
      await showStream(stream, abortController.signal, setTargetText);
    } catch (error) {
      if (abortController.signal.aborted || isAbortError(error)) {
        return;
      }
      setTargetText('');
      const message = errorText(error, 'The request failed. Try again.');
      if (options.silent) {
        setWorkspaceError(message);
        setNotice(message);
      } else {
        showError(message);
      }
    } finally {
      if (textActionAbortRef.current === abortController) {
        textActionAbortRef.current = null;
        setBusyState('idle');
      }
    }
  };

  useEffect(() => () => {
    textActionAbortRef.current?.abort();
    imageActionAbortRef.current?.abort();
    if (textAutoRunTimerRef.current) {
      clearTimeout(textAutoRunTimerRef.current);
      textAutoRunTimerRef.current = null;
    }
  }, []);

  const holdCurrentDraft = () => {
    cancelWorkspaceRequest();
    // An existing draft is not a new request to the newly selected server.
    lastAutoTextRunKeyRef.current = getTextActionKey(sourceText.trim(), textMode, sourceLang, targetLang);
  };

  const voice = useVoiceInput({
    settings, sourceLang, locale: speechLocale(sourceLang), modelId: localASRModelId(settings, sourceLang),
    getPack: async id => getReadyInstalledModelPackById(await loadInstalledModelPacks(), id),
    onSetup: () => {
      showError(t('Choose a speech server and model. Remote services also need an API key.'));
      openSettingsAt('speech');
    },
    onStart: () => { Keyboard.dismiss(); holdCurrentDraft(); },
    onPartial: setVoicePreview,
    onFinal: text => {
      setVoicePreview(null);
      setSourceText(text);
      setNotice(t('Speech transcribed.'));
      void handleRunTextMode(text);
    },
    onError: showError, notify: setNotice,
    setBusy: value => {
      if (value === 'idle') setVoicePreview(null);
      setBusyState(value);
    },
  });
  const activeProfile = useRef(settings);
  const stopProfileWork = useEffectEvent(() => {
    holdCurrentDraft();
    voice.cancel();
    translationCacheRef.current.clear();
  });
  useEffect(() => {
    if (activeProfile.current === settings) return;
    activeProfile.current = settings;
    stopProfileWork();
  }, [settings]);

  const changeTravelPage = (page: TravelPage) => {
    if (travelPage === 'translate' && page !== 'translate') {
      holdCurrentDraft();
      voice.cancel();
      void Speech.stop();
      setIsSpeaking(false);
    }
    setTravelPage(page);
  };

  const runAutoTextMode = useEffectEvent(handleRunTextMode);

  useEffect(() => {
    if (
      travelPage !== 'translate'
      || smokeScene
      || showSettings
      || showWelcomeWizard
      || languagePickerTarget
      || imageUri
      || busyState !== 'idle'
      || isVoiceRecording
    ) {
      return;
    }

    const trimmedText = sourceText.trim();
    if (!trimmedText) {
      lastAutoTextRunKeyRef.current = null;
      if (textAutoRunTimerRef.current) {
        clearTimeout(textAutoRunTimerRef.current);
        textAutoRunTimerRef.current = null;
      }
      setTargetText('');
      setFuriganaTokens(null);
      return;
    }

    if (textMode === 'translation' && sourceLang === targetLang) {
      return;
    }

    const canAutoRun = textMode === 'translation'
      ? isTextTranslationConfigured(settings)
      : hasGeneralAISettings(settings);
    if (!canAutoRun) {
      return;
    }

    const actionKey = getTextActionKey(trimmedText, textMode, sourceLang, targetLang);
    if (lastAutoTextRunKeyRef.current === actionKey) {
      return;
    }

    if (textAutoRunTimerRef.current) {
      clearTimeout(textAutoRunTimerRef.current);
    }

    textAutoRunTimerRef.current = setTimeout(() => {
      textAutoRunTimerRef.current = null;
      lastAutoTextRunKeyRef.current = actionKey;
      void runAutoTextMode(trimmedText, textMode, { silent: true });
    }, TEXT_AUTO_RUN_DELAY_MS);

    return () => {
      if (textAutoRunTimerRef.current) {
        clearTimeout(textAutoRunTimerRef.current);
        textAutoRunTimerRef.current = null;
      }
    };
  }, [
    busyState,
    imageUri,
    languagePickerTarget,
    isVoiceRecording,
    settings,
    showSettings,
    showWelcomeWizard,
    smokeScene,
    travelPage,
    sourceLang,
    sourceText,
    targetLang,
    textMode,
  ]);

  const handleSwapLanguages = () => {
    cancelWorkspaceRequest();
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
    if (!imageUri) {
      // Without a result, swapping would erase what the user typed.
      if (targetText.trim()) {
        setSourceText(targetText);
        setTargetText(sourceText);
      }
    } else {
      setTargetText('');
      setOverlayItems([]);
    }
  };

  const handleSpeak = async () => {
    const text = targetText || sourceText;
    if (!text.trim()) {
      return;
    }
    await Speech.stop();
    if (isSpeaking) {
      setIsSpeaking(false);
      return;
    }
    setIsSpeaking(true);
    Speech.speak(text, {
      language: speechLocale(targetText ? targetLang : sourceLang),
      rate: 0.95,
      onDone: () => setIsSpeaking(false),
      onStopped: () => setIsSpeaking(false),
      onError: () => { setIsSpeaking(false); showError(t('Could not play audio. Try again.')); },
    });
  };

  const handleCopy = async () => {
    if (!targetText.trim()) {
      return;
    }
    try {
      await Clipboard.setStringAsync(targetText);
    } catch {
      showError(t('Could not copy the result. Try again.'));
      return;
    }
    if (resultCopyResetTimerRef.current) {
      clearTimeout(resultCopyResetTimerRef.current);
    }
    setResultCopied(true);
    resultCopyResetTimerRef.current = setTimeout(() => {
      setResultCopied(false);
      resultCopyResetTimerRef.current = null;
    }, 2000);
    setNotice(t('Result copied.'));
  };

  const resetImageWorkspace = () => {
    textActionAbortRef.current?.abort();
    textActionAbortRef.current = null;
    if (textAutoRunTimerRef.current) {
      clearTimeout(textAutoRunTimerRef.current);
      textAutoRunTimerRef.current = null;
    }
    lastAutoTextRunKeyRef.current = null;

    setTextMode('translation');
    setSourceText('');
    setTargetText('');
    setOverlayItems([]);
    setFuriganaTokens(null);
    setNotice(null);
  };

  const handlePickImage = async (source: 'camera' | 'library') => {
    // Closing the picker must not send a finished question again.
    const settled = Boolean(targetText || workspaceError);
    const previousError = workspaceError;
    if (settled) holdCurrentDraft();
    else cancelWorkspaceRequest();
    const pickerController = new AbortController();
    imageActionAbortRef.current = pickerController;

    try {
      setBusyState('image');
      setNotice(null);

      // iOS does not ask by itself when the picker opens the camera.
      if (source === 'camera' && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (pickerController.signal.aborted) return;
        if (!permission.granted) {
          setWorkspaceError(previousError);
          Alert.alert(t('Camera access'), t('Allow camera access in Settings to take a photo.'), [
            { text: t('Cancel'), style: 'cancel' },
            { text: t('Open device settings'), onPress: () => { void Linking.openSettings().catch(() => {}); } },
          ]);
          return;
        }
      }

      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.9,
            base64: false,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            // Any other value makes the picker encode the full photo once more.
            quality: 1,
            base64: false,
          });

      if (pickerController.signal.aborted) return;
      if (result.canceled || !result.assets[0]) {
        setWorkspaceError(previousError);
        return;
      }

      const prepared = await preparePhoto(result.assets[0]);
      if (pickerController.signal.aborted) {
        deletePhoto(prepared.uri);
        return;
      }
      resetImageWorkspace();
      const languageContext = enterImageLanguageContext();
      setImageUri(prepared.uri);
      setImageSize(prepared.size);
      await handleProcessImage(prepared.uri, languageContext);
    } catch (error) {
      if (!pickerController.signal.aborted) {
        // Keep the message. An automatic retry of the draft would clear it.
        holdCurrentDraft();
        showError(errorText(error, t('Image translation failed.')));
      }
    } finally {
      if (imageActionAbortRef.current === pickerController) {
        imageActionAbortRef.current = null;
        setBusyState('idle');
      }
    }
  };

  const handleDeviceQAImagePrepared = (prepared: PreparedImageData) => {
    resetImageWorkspace();
    setImageMode('ocr');
    setImageUri(prepared.uri);
    setImageSize(prepared.size);
    setResultFormat('plain');
    setNotice('Device QA image ready for Vision OCR or OCR overlay.');
  };

  const handleProcessImage = async (
    photoUri = imageUri,
    languageContext?: { source: LanguageCode; target: LanguageCode },
    mode: ImageMode = imageMode
  ) => {
    if (!photoUri) {
      return;
    }

    if (textMode !== 'translation') {
      setTextMode('translation');
    }

    const processSourceLang = languageContext?.source ?? sourceLang;
    const processTargetLang = languageContext?.target ?? targetLang;

    if (processSourceLang === processTargetLang) {
      showError(t('Source and target languages must be different.'));
      return;
    }

    cancelWorkspaceRequest();
    const controller = new AbortController();
    imageActionAbortRef.current = controller;
    const signal = controller.signal;
    setBusyState('image');
    setNotice(null);
    setConfigGuidanceOverride(null);
    setOverlayItems([]);
    setTargetText('');
    setFuriganaTokens(null);
    setSourceText('');
    try {
      const setupIssue = imageSetupIssue(settings, mode, Platform.OS === 'ios');
      if (setupIssue) {
        setConfigGuidanceOverride({
          title: mode === 'ocr' ? t('OCR setup needed') : t('Vision translation setup needed'),
          message: setupIssue,
          actionLabel: t('Open Settings'),
          target: 'image',
        });
        return;
      }
      const vlmUsesLocalOCR = mode === 'vlm'
        && !settings.vlm.useGeneralAI
        && !settings.vlm.useCustom
        && !settings.imageOCR.useGeneralAI
        && settings.imageOCR.provider === 'local-ppocr';

      if (mode === 'vlm' && !vlmUsesLocalOCR) {
        setResultFormat('markdown');
        const answer = await showStream(
          streamTranslateImageWithVLM(await photoDataUri(photoUri), processSourceLang, processTargetLang, settings, signal),
          signal, setTargetText,
        );
        if (!signal.aborted) {
          photoResults.current.set(photoResultKey(mode, processSourceLang, processTargetLang), { source: '', target: answer, items: [], notice: null, format: 'markdown' });
        }
        return;
      }

      let ocrTexts: OCRTextLocation[];
      let readBy: string | null = null;
      if (settings.imageOCR.provider === 'local-ppocr' && !settings.imageOCR.useGeneralAI) {
        if (Platform.OS !== 'ios') {
          throw new Error(t('Local PP-OCR currently requires the native iOS build. Use cloud OCR on this platform.'));
        }
        const result = await readPhotoOnDevice(photoUri, processSourceLang, async () => (
          getReadyInstalledModelPackById(await loadInstalledModelPacks(), 'ppocr-v6-small')
        ));
        if (signal.aborted) return;
        ocrTexts = result.lines;
        readBy = result.notice;
        setNotice(readBy);
      } else {
        ocrTexts = await performOCR(await photoDataUri(photoUri), settings, signal);
      }

      if (signal.aborted) return;
      if (!ocrTexts.length) {
        setNotice(t('No readable text found.'));
        return;
      }

      const showTranslations = (translations: readonly (string | undefined)[]) => {
        if (signal.aborted) return null;
        const items = ocrTexts.flatMap((item, index) => translations[index] === undefined ? [] : [{
          id: String(index), source: item.text, translation: translations[index],
          location: item.location, rotate_rect: item.rotate_rect,
        }]);
        const shown = { items: vlmUsesLocalOCR ? [] : items, target: items.map((item) => item.translation).join('\n') };
        setOverlayItems(shown.items);
        setTargetText(shown.target);
        return shown;
      };
      const source = ocrTexts.map((item) => item.text).join('\n');
      setSourceText(source);
      setResultFormat('plain');
      setFuriganaTokens(null);
      // A long menu takes several requests. Show each part when it arrives.
      const shown = showTranslations(await translateOCRLines(ocrTexts, processSourceLang, processTargetLang, settings, signal, showTranslations));
      if (shown) photoResults.current.set(photoResultKey(mode, processSourceLang, processTargetLang), { ...shown, source, notice: readBy, format: 'plain' });
    } catch (error) {
      if (!signal.aborted && !isAbortError(error)) {
        setTargetText('');
        setOverlayItems([]);
        showError(errorText(error, t('Image translation failed.')));
      }
    } finally {
      if (imageActionAbortRef.current === controller) {
        imageActionAbortRef.current = null;
        setBusyState('idle');
      }
    }
  };

  const handleSelectImageMode = (mode: ImageMode) => {
    setImageMode(mode);
    if (!imageUri) return;
    // Going back to a finished result must not read and pay for the photo again.
    const saved = photoResults.current.get(photoResultKey(mode, sourceLang, targetLang));
    if (!saved) {
      void handleProcessImage(imageUri, undefined, mode);
      return;
    }
    cancelWorkspaceRequest();
    setSourceText(saved.source);
    setTargetText(saved.target);
    setOverlayItems(saved.items);
    setResultFormat(saved.format);
    setFuriganaTokens(null);
    setNotice(saved.notice);
  };


  const handleClear = () => {
    cancelWorkspaceRequest();
    setSourceText('');
    setTargetText('');
    setImageUri(null);
    setImageSize(null);
    setOverlayItems([]);
    setResultFormat('plain');
    setFuriganaTokens(null);
    leaveImageLanguageContext();
    setNotice(null);
  };

  const selectLanguage = (code: LanguageCode) => {
    cancelWorkspaceRequest();
    setTargetText('');
    setOverlayItems([]);
    if (languagePickerTarget === 'source') {
      setSourceLang(code);
    }
    if (languagePickerTarget === 'target') {
      setTargetLang(code);
    }
    setLanguagePickerTarget(null);
  };

  if (!isReady) {
    return (
      <AppThemeContext.Provider value={themeContext}>
        <View style={[styles.root, { backgroundColor: theme.travelCanvas }]}>
          <StatusBar style={theme.statusBarStyle} />
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={theme.accent} />
            <Text style={styles.loadingText}>{t('Loading tabitomo...')}</Text>
          </View>
        </View>
      </AppThemeContext.Provider>
    );
  }

  const splitTranslation = viewportWidth >= 744 && !usesLargeText;
  const usesTargetOnlyLanguageBar = textMode === 'explanation' || textMode === 'qa';
  const inputActions = (
    <View style={[styles.sourceToolbar, usesLargeText && styles.sourceToolbarLargeText]}>
      <View style={[styles.sourceToolbarGroup, isCompactViewport && styles.sourceToolbarGroupCompact]}>
        <IconButton
          icon={isVoiceRecording ? MicOff : Mic}
          label={isVoiceRecording ? t('Stop') : t('Speak')}
          onPress={isVoiceRecording ? voice.stop : voice.start}
          disabled={!!imageUri || busyState === 'translating' || busyState === 'image' || busyState === 'transcribing'}
          emphasized={isVoiceRecording}
          compact
          quiet
          compactSize={sourceToolbarButtonSize}
        />
        <IconButton
          icon={Camera}
          label={t('Camera')}
          onPress={() => handlePickImage('camera')}
          disabled={isBusy(busyState)}
          compact
          quiet
          compactSize={sourceToolbarButtonSize}
        />
        <IconButton
          icon={ImageIcon}
          label={t('Album')}
          onPress={() => handlePickImage('library')}
          disabled={isBusy(busyState)}
          compact
          quiet
          compactSize={sourceToolbarButtonSize}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={textModeActionLabel(textMode)}
        onPress={() => { actionFeedback(); Keyboard.dismiss(); if (imageUri) void handleProcessImage(); else void handleRunTextMode(); }}
        disabled={(!imageUri && !canRunTextMode) || isBusy(busyState)}
        accessibilityState={{ disabled: (!imageUri && !canRunTextMode) || isBusy(busyState), busy: isBusy(busyState) }}
        style={({ pressed }) => [styles.translateButton, usesLargeText && styles.translateButtonLargeText, ((!imageUri && !canRunTextMode) || isBusy(busyState)) && styles.translateButtonDisabled, pressed && styles.buttonPressed]}
      >
        <Text style={styles.translateButtonText}>{textModeActionLabel(textMode)}</Text>
      </Pressable>
    </View>
  );

  const workspaceNavigation = <>
    <View style={splitTranslation && styles.tabletModes} pointerEvents={isVoiceRecording || busyState === 'transcribing' ? 'none' : 'auto'} accessibilityElementsHidden={isVoiceRecording}><TextModeSwitcher mode={textMode} onChange={handleSelectTextMode} /></View>
    <View style={[styles.languageBar, usesLargeText && styles.languageBarLargeText, usesTargetOnlyLanguageBar && styles.languageBarTargetOnly]}>
      {usesTargetOnlyLanguageBar ? (
        <View style={[styles.targetLanguageOnly, usesLargeText && styles.targetLanguageOnlyLargeText]}>
          <Text numberOfLines={usesLargeText ? undefined : 1} style={styles.languageBarLabel}>{t('Target Language')}</Text>
          <View style={[styles.targetLanguageButtonRow, usesLargeText && styles.targetLanguageButtonRowLargeText]}>
            <LanguageButton disabled={isVoiceRecording || busyState === 'transcribing'} code={targetLang} align="right" onPress={() => setLanguagePickerTarget('target')} />
          </View>
        </View>
      ) : (
        <>
          <LanguageButton disabled={isVoiceRecording || busyState === 'transcribing'} code={sourceLang} onPress={() => setLanguagePickerTarget('source')} />
          <IconButton icon={ArrowLeftRight} label={t('Swap')} onPress={handleSwapLanguages} disabled={isVoiceRecording || busyState === 'transcribing'} compact quiet />
          <LanguageButton disabled={isVoiceRecording || busyState === 'transcribing'} code={targetLang} onPress={() => setLanguagePickerTarget('target')} />
        </>
      )}
    </View>
  </>;

  return (
    <SafeAreaAuditContext.Provider value={smokeScene}>
    <AppThemeContext.Provider value={themeContext}>
      <View style={[styles.root, { backgroundColor: theme.travelCanvas }]}>
          <StatusBar style={theme.statusBarStyle} />
          <KeyboardAvoidingView enabled={!showSettings && !showWelcomeWizard && languagePickerTarget === null && !showDeviceQA && !showSmokeQrScanner} style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? -workspaceInsets.bottom : 0}>
          <SafeAreaLayout name="workspace" topSpacing={8} keyboardAware stableBottomInset>
            <TravelRoot covered={showSettings || showWelcomeWizard || showDeviceQA || showSmokeQrScanner} page={travelPage} onPage={changeTravelPage} settings={settings} theme={theme}
              task={imageUri ? 'image' : usesTargetOnlyLanguageBar ? 'general' : 'translation'}
              onSettings={target => openSettingsAt(target ?? null)}
              cloudControls={Platform.OS === 'ios' ? <TravelCloudControls compact
                disabled={!!smokeScene && Device.isDevice} /> : undefined}
              onConnect={() => hasSavedProfile ? openSettingsAt('general') : setShowWelcomeWizard(true)}
              locked={isVoiceRecording || busyState === 'transcribing'} keyboard={keyboardVisible}
              smoke={smokeScene} Sheet={PopupPanel} sheetStyle={styles.settingsSheet}>
            <View style={[styles.appShell, viewportWidth >= 744 && { maxWidth: splitTranslation ? 1100 : 700 }]}>
              <View style={[styles.appBody, isCompactViewport && styles.appBodyCompact, { paddingBottom: isCompactViewport ? 10 : 12 }]}>
                {!usesLargeText && workspaceNavigation}

                <ScrollView
                  ref={workspaceScrollRef}
                  style={[styles.workspace, { marginHorizontal: isCompactViewport ? -16 : -20 }]}
                  contentContainerStyle={[styles.workspaceContent, { paddingHorizontal: isCompactViewport ? 16 : 20 }]}
                  keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={usesLargeText}
                >
                  {usesLargeText && workspaceNavigation}
                  <View style={splitTranslation ? styles.translationColumns : styles.translationSheet} onLayout={(event) => { sourceLayoutRef.current.sheetY = event.nativeEvent.layout.y; }}>
                  <View style={splitTranslation && styles.translationColumn}>
                    <View style={[styles.panel, isCompactViewport && styles.panelCompact, splitTranslation && styles.tabletPanel, sourceInputFocused && styles.panelFocused]}>
                      <View style={[styles.panelHeader, usesLargeText && styles.panelHeaderLargeText]}>
                        <View style={styles.panelTitleRow}>
                          <Text style={styles.panelTitle}>{imageUri ? t('Photo') : textMode === 'qa' ? t('Your question') : t('Source')}</Text>
                        </View>
                        {!imageUri && textMode === 'qa' && <GuideQuestionLink question={sourceText}
                          disabled={isVoiceRecording || busyState === 'transcribing'} notify={setNotice} />}
                        {(!!sourceText || !!imageUri) && <Pressable accessibilityRole="button" accessibilityLabel={t('Clear')} disabled={isVoiceRecording || busyState === 'transcribing'} onPress={handleClear} style={({ pressed }) => [styles.clearButton, (isVoiceRecording || busyState === 'transcribing') && styles.disabled, pressed && styles.buttonPressed]}>
                          <Text style={styles.clearButtonText}>{t('Clear')}</Text>
                        </Pressable>}
                      </View>
                      {!imageUri && <View
                        onLayout={(event) => { sourceLayoutRef.current.inputY = event.nativeEvent.layout.y; }}
                        style={[
                          styles.sourceInputFrame,
                          isCompactViewport && styles.sourceInputFrameCompact,
                          isNarrowViewport && styles.sourceInputFrameNarrow,
                        ]}
                      >
                        <TextInput
                          ref={sourceInputRef}
                          accessibilityLabel={t('Source text')}
                          value={voicePreview ?? sourceText}
                          onChangeText={handleEditSource}
                          editable={!isVoiceRecording && busyState !== 'transcribing'}
                          multiline
                          placeholder={textModePlaceholder(textMode)}
                          placeholderTextColor={theme.sourcePlaceholder}
                          textAlignVertical="top"
                          onFocus={() => setSourceInputFocused(true)}
                          onBlur={() => setSourceInputFocused(false)}
                          style={[styles.sourceInput, isCompactViewport && styles.sourceInputCompact, isNarrowViewport && styles.sourceInputNarrow, splitTranslation && styles.tabletInput]}
                        />

                      </View>}
                      {imageUri && !!sourceText && <Text selectable style={styles.markdownParagraph}>{sourceText}</Text>}
                    </View>

                    {imageUri && (
                      <>
                        <ImagePreview
                          uri={imageUri}
                          imageSize={imageSize}
                          items={overlayItems}
                          onPress={() => setShowImageLightbox(true)}
                        />
                        <View style={styles.imageToolbar}>
                          <View style={styles.imageModeBar}>
                            <SegmentButton label={t('Vision translation')} active={imageMode === 'vlm'} onPress={() => handleSelectImageMode('vlm')} />
                            <SegmentButton label={supportsOCROverlay(settings.imageOCR) ? t('OCR overlay') : t('OCR text')} active={imageMode === 'ocr'} onPress={() => handleSelectImageMode('ocr')} />
                          </View>
                        </View>
                      </>
                    )}

                    {splitTranslation && <View style={styles.tabletToolbar}>{inputActions}</View>}
                  </View>
                  <View style={[styles.resultPanel, isNarrowViewport && styles.resultPanelNarrow, splitTranslation && styles.translationColumn]}>
                    <View style={[styles.panelHeader, usesLargeText && styles.panelHeaderLargeText]}>
                      <View style={styles.panelTitleRow}>
                        <Text style={styles.panelTitle}>{textModeTitle(textMode)}</Text>
                      </View>
                      <Text style={styles.panelMeta}>{languageName(targetLang)}</Text>
                    </View>
                    {workspaceError && <Text accessibilityRole="alert" style={styles.configStatus}>{workspaceError}</Text>}
                    {targetText ? (
                      resultFormat === 'markdown'
                        ? <MarkdownText text={targetText} />
                        : furiganaTokens
                          ? <FuriganaText tokens={furiganaTokens} />
                          : <Text style={styles.resultText}>{targetText}</Text>
                    ) : busyState === 'translating' || busyState === 'image' ? (
                      <View accessibilityLiveRegion="polite" style={styles.resultEmpty}>
                        <ActivityIndicator size="large" color={theme.accent} />
                        <Text style={styles.resultEmptyTitle}>{busyState === 'image' ? t('Reading your photo…') : textModeBusyText(textMode)}</Text>
                      </View>
                    ) : activeConfigGuidance ? (
                      <ConfigGuidanceCard
                        guidance={activeConfigGuidance}
                        onPress={() => openSettingsAt(activeConfigGuidance.target)}
                      />
                    ) : (
                      <View accessible accessibilityLabel={textModeEmptyText(textMode)} style={[styles.resultEmpty, isNarrowViewport && styles.resultEmptyNarrow]}>
                        <Text accessibilityElementsHidden style={styles.resultEmptyMark}>—</Text>
                      </View>
                    )}
                    {isFuriganaLoading && <Text style={styles.furiganaStatus}>{t('Adding furigana...')}</Text>}
                    {!!targetText && (busyState === 'translating' || busyState === 'image') && <View accessibilityLiveRegion="polite" style={styles.resultProgress}><ActivityIndicator size="small" color={theme.accentStrong} /><Text style={styles.settingsHelp}>{t('Generating…')}</Text></View>}
                    {!!targetText && (
                      <View style={styles.resultActions}>
                        <IconButton icon={isSpeaking ? MicOff : Volume2} label={isSpeaking ? t('Stop audio') : t('Listen')} onPress={handleSpeak} compact disabled={busyState === 'translating' || busyState === 'image'} />
                        <IconButton
                          icon={resultCopied ? Check : Copy}
                          label={resultCopied ? t('Copied') : t('Copy')}
                          onPress={handleCopy}
                          compact
                        />
                      </View>
                    )}
                  </View>
                  </View>
                  {usesLargeText && notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
                </ScrollView>

                {!usesLargeText && notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
                {!splitTranslation && <NativeMaterial theme={theme} style={styles.inputDock}>{inputActions}</NativeMaterial>}
              </View>
            </View>
            </TravelRoot>

            {(busyState === 'recording' || busyState === 'transcribing') && (
              <View pointerEvents="none" accessibilityLiveRegion="polite" style={styles.busyOverlay}>
                <ActivityIndicator color={theme.inverseText} />
                <Text style={styles.busyText}>
                  {busyState === 'recording' ? t('Recording...') : t('Transcribing...')}
                </Text>
              </View>
            )}
        </SafeAreaLayout>
          </KeyboardAvoidingView>

        <LanguagePicker
          visible={languagePickerTarget !== null}
          selected={languagePickerTarget === 'target' ? targetLang : sourceLang}
          onSelect={selectLanguage}
          onClose={() => setLanguagePickerTarget(null)}
        />

        <SettingsSheet
          visible={showSettings}
          settings={settings}
          sourceLang={sourceLang}
          initialJumpId={settingsInitialJumpId}
          onClose={() => {
            setShowSettings(false);
            setSettingsInitialJumpId(null);
          }}
          onSave={handleSaveSettings}
          onSettingsDeleted={() => {
            cancelWorkspaceRequest();
            leaveImageLanguageContext();
            translationCacheRef.current.clear();
            setSettings(normalizeSettings(DEFAULT_SETTINGS));
            setHasSavedProfile(false);
            setSourceText(''); setTargetText(''); setFuriganaTokens(null);
            setImageUri(null); setImageSize(null); setOverlayItems([]);
            setShowSettings(false);
          }}
          smokeVariant={smokeScene === 'settings-qr'
            ? 'qr-export'
            : smokeScene === 'settings-qr-import'
              ? 'qr-import'
              : smokeScene === 'settings-config-roundtrip'
                ? 'config-roundtrip'
                  : smokeScene === 'settings-local'
                    ? 'local-runtime'
                    : smokeScene === 'settings-model-packs'
                      ? 'model-packs'
                      : smokeScene === 'settings-model-pack-install'
                        ? 'model-pack-install'
                        : undefined}
          smokeModelPackManifestUrl={smokeModelPackManifestUrl || undefined}
        />

        <SetupWizard
          visible={showWelcomeWizard}
          onComplete={handleWelcomeComplete}
          onSkip={handleWelcomeSkip}
          smokeInitialStep={smokeScene === 'setup-speech' ? 'speech' : smokeScene === 'setup-image' ? 'image' : smokeScene === 'setup-import'
            ? 'import'
            : (smokeScene === 'setup-manual' || smokeScene === 'setup-keyboard' || smokeScene === 'setup-keyboard-dismiss' || smokeScene === 'setup-collapse')
              ? 'translation'
              : smokeScene === 'setup-choice'
                ? 'choice'
                : undefined}
        />

        {showSmokeQrScanner && <QRScannerSheet
          visible
          onClose={() => setShowSmokeQrScanner(false)}
          onScanned={(payload) => {
            setShowSmokeQrScanner(false);
            setNotice(`Smoke QR scanned: ${payload.slice(0, 24)}`);
          }}
        />}

        {showDeviceQA && <DeviceQASheet
          visible
          settings={settings}
          sourceLang={sourceLang}
          targetLang={targetLang}
          currentImageUri={imageUri}
          onClose={() => setShowDeviceQA(false)}
          onImagePrepared={handleDeviceQAImagePrepared}
        />}
        <ImageLightbox
          visible={showImageLightbox}
          uri={imageUri}
          imageSize={imageSize}
          items={overlayItems}
          onClose={() => setShowImageLightbox(false)}
        />
      </View>
    </AppThemeContext.Provider>
    </SafeAreaAuditContext.Provider>
  );
}

function IconButton({
  icon: Icon,
  label,
  onPress,
  disabled = false,
  emphasized = false,
  compact = false,
  quiet = false,
  compactSize,
}: {
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  emphasized?: boolean;
  compact?: boolean;
  quiet?: boolean;
  compactSize?: number;
}) {
  const { styles, theme } = useAppTheme();
  const color = emphasized ? theme.inverseText : quiet ? theme.mutedText : theme.accentStrong;
  const iconSize = compact ? 20 : 21;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => { selectionFeedback(); onPress(); }}
      disabled={disabled}
      hitSlop={compactSize ? Math.max(3, (44 - compactSize) / 2) : undefined}
      style={({ pressed }) => [
        compact ? styles.iconButtonCompact : styles.iconButton,
        compact && compactSize ? { width: compactSize, height: compactSize } : null,
        quiet && styles.iconButtonQuiet,
        emphasized && styles.iconButtonEmphasized,
        disabled && styles.disabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      <Icon size={iconSize} color={disabled ? theme.disabledIcon : color} strokeWidth={1.8} />
      {!compact && <Text style={[styles.iconButtonLabel, emphasized && styles.iconButtonLabelEmphasized]}>{label}</Text>}
    </Pressable>
  );
}

function ConfigGuidanceCard({
  guidance,
  onPress,
}: {
  guidance: ConfigGuidance;
  onPress: () => void;
}) {
  const { styles, theme } = useAppTheme();
  return (
    <View style={styles.configGuidanceCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={guidance.actionLabel}
        accessibilityHint={guidance.message}
        onPress={onPress}
        style={({ pressed }) => [
          styles.configGuidanceButton,
          pressed && styles.buttonPressed,
        ]}
      >
        <Text style={styles.configGuidanceButtonText}>{guidance.actionLabel}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={guidance.title} onPress={() => Alert.alert(guidance.title, guidance.message)} style={styles.configGuidanceHelp}>
        <CircleHelp size={18} color={theme.mutedText} strokeWidth={1.7} />
      </Pressable>
    </View>
  );
}

function LanguageButton({ code, onPress, disabled = false, align = 'center' }: { code: LanguageCode; onPress: () => void; disabled?: boolean; align?: 'center' | 'right' }) {
  const { styles, theme } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const label = t('{language} language', { language: languageName(code) });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.languageButton, disabled && styles.disabled, align === 'right' && styles.languageButtonRight, pressed && styles.buttonPressed]}
      onPress={() => { selectionFeedback(); onPress(); }}
    >
      <Text numberOfLines={fontScale > 1.3 ? undefined : 1} style={styles.languageName}>{languageName(code)}</Text>
      <ChevronDown size={13} color={theme.subtleText} strokeWidth={1.8} />
    </Pressable>
  );
}

function SegmentButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { styles } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('{mode} image mode', { mode: label })}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [styles.segmentButton, active && styles.segmentButtonActive, pressed && styles.buttonPressed]}
    >
      <Text style={[styles.segmentButtonText, active && styles.segmentButtonTextActive]}>{label}</Text>
    </Pressable>
  );
}

function TextModeSwitcher({ mode, onChange }: { mode: TextMode; onChange: (mode: TextMode) => void }) {
  const { styles, theme } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  if (Platform.OS !== 'ios' || fontScale > 1.3) return <PortableTextModeSwitcher mode={mode} onChange={onChange} />;
  const modes: TextMode[] = ['translation', 'explanation', 'qa'];
  return <SegmentedControl
    accessibilityLabel={t('Assistant mode')}
    values={[t('Translate'), t('Explain'), t('Q&A')]}
    selectedIndex={modes.indexOf(mode)}
    appearance={theme.name}
    fontStyle={{ fontSize: 14 * fontScale, color: theme.mutedText, fontWeight: '500' }}
    activeFontStyle={{ fontSize: 14 * fontScale, color: theme.accentStrong, fontWeight: '600' }}
    style={styles.nativeModeControl}
    onChange={(event) => { selectionFeedback(); onChange(modes[event.nativeEvent.selectedSegmentIndex]); }}
  />;
}

function PortableTextModeSwitcher({ mode, onChange }: { mode: TextMode; onChange: (mode: TextMode) => void }) {
  const { styles } = useAppTheme();
  const { reduceMotion } = useNativePreferences();
  const { fontScale } = useWindowDimensions();
  const usesLargeText = fontScale > 1.3;
  const [trackWidth, setTrackWidth] = useState(0);
  const modeIndex = mode === 'translation' ? 0 : mode === 'explanation' ? 1 : 2;
  const indicatorPosition = useRef(new Animated.Value(modeIndex)).current;
  const scrollRef = useRef<ScrollView>(null);
  const tabOffsets = useRef<Partial<Record<TextMode, number>>>({});
  const revealActiveMode = useCallback(() => {
    if (usesLargeText) scrollRef.current?.scrollTo({ x: tabOffsets.current[mode] || 0, animated: !reduceMotion });
  }, [mode, reduceMotion, usesLargeText]);
  useEffect(revealActiveMode, [revealActiveMode]);
  const options = [
    { mode: 'translation' as const, label: t('Translate'), icon: Languages },
    { mode: 'explanation' as const, label: t('Explain'), icon: ScanText },
    { mode: 'qa' as const, label: t('Q&A'), icon: MessageCircle },
  ];

  useEffect(() => {
    if (reduceMotion) { indicatorPosition.setValue(modeIndex); return; }
    const animation = Animated.spring(indicatorPosition, {
      toValue: modeIndex,
      damping: 18,
      stiffness: 240,
      mass: 0.65,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();

    return () => animation.stop();
  }, [indicatorPosition, modeIndex, reduceMotion]);

  const segmentWidth = Math.max(0, (trackWidth - 8) / options.length);
  const indicatorTranslateX = indicatorPosition.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [0, segmentWidth, segmentWidth * 2],
  });

  const controls = (
    <View
      accessibilityRole="tablist"
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      style={[styles.textModeBar, usesLargeText && styles.textModeBarLargeText]}
    >
      {trackWidth > 0 && !usesLargeText && (
        <Animated.View
          style={[
            styles.textModeIndicator,
            {
              width: segmentWidth,
              transform: [{ translateX: indicatorTranslateX }],
            },
          ]}
        />
      )}
      {options.map((option) => {
        const active = option.mode === mode;
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityLabel={t('{mode} text mode', { mode: option.label })}
            accessibilityState={{ selected: active }}
            key={option.mode}
            onLayout={(event) => { tabOffsets.current[option.mode] = event.nativeEvent.layout.x; if (active) revealActiveMode(); }}
            onPress={() => onChange(option.mode)}
            style={({ pressed }) => [
              styles.textModeButton,
              usesLargeText && styles.textModeButtonLargeText,
              usesLargeText && active && styles.choiceActive,
              pressed && styles.textModeButtonPressed,
            ]}
          >
            <Text style={[styles.textModeButtonText, active && styles.textModeButtonTextActive]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  return usesLargeText ? <ScrollView ref={scrollRef} horizontal style={styles.textModeScroll}
    keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} onContentSizeChange={revealActiveMode}>
    {controls}
  </ScrollView> : controls;
}

type PopupPanelProps = {
  visible: boolean;
  onClose: () => void;
  panelStyle: StyleProp<ViewStyle>;
  baseBottomPadding?: number;
  children: React.ReactNode;
  dismissible?: boolean;
  compactHeight?: number;
  keyboardAvoidance?: boolean;
};

function PopupPanel(props: PopupPanelProps) {
  if (Platform.OS === 'ios') return <NativePopupPanel {...props} />;
  return <AnimatedPopupPanel {...props} />;
}

function NativePopupPanel({ visible, onClose, panelStyle, children, dismissible = true, compactHeight, keyboardAvoidance = true }: PopupPanelProps) {
  const { styles, theme } = useAppTheme();
  const { reduceMotion } = useNativePreferences();
  const sheet = useSheetHeight(compactHeight, reduceMotion);
  const content = <SafeAreaLayout name="sheet" keyboardAware={keyboardAvoidance} bottomSpacing={12} backgroundColor={theme.field}>
    <View accessibilityElementsHidden style={styles.sheetGrabber} />
    <View accessibilityViewIsModal style={[panelStyle, styles.nativeSheetContent]}>{children}</View>
  </SafeAreaLayout>;
  return <Modal visible={visible} presentationStyle={Platform.OS === 'ios' && Platform.isPad ? 'formSheet' : 'pageSheet'} animationType={reduceMotion ? 'none' : 'slide'} onShow={sheet.onShow} allowSwipeDismissal={dismissible} onRequestClose={() => { if (dismissible) onClose(); }}>
    <SafeAreaProvider>
      <View ref={sheet.host} collapsable={false} onLayout={sheet.onLayout} style={styles.root}>
        {keyboardAvoidance ? <SheetKeyboardAvoidingView backgroundColor={theme.field}>{content}</SheetKeyboardAvoidingView> : content}
      </View>
    </SafeAreaProvider>
  </Modal>;
}

function AnimatedPopupPanel({
  visible,
  onClose,
  panelStyle,
  baseBottomPadding = 10,
  children,
  dismissible = true,
}: PopupPanelProps) {
  const { styles } = useAppTheme();
  const { reduceMotion } = useNativePreferences();
  const insets = useSafeAreaInsets();
  const sheetOffscreenY = useRef(Math.max(480, Dimensions.get('screen').height)).current;
  const [rendered, setRendered] = useState(visible);
  const renderedRef = useRef(visible);
  const backdropOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const sheetTranslateY = useRef(new Animated.Value(visible ? 0 : sheetOffscreenY)).current;

  useEffect(() => {
    let frame: number | undefined;
    let animation: Animated.CompositeAnimation | undefined;

    backdropOpacity.stopAnimation();
    sheetTranslateY.stopAnimation();

    if (visible) {
      const isFreshEntrance = !renderedRef.current;
      renderedRef.current = true;
      setRendered(true);

      if (isFreshEntrance) {
        backdropOpacity.setValue(0);
        sheetTranslateY.setValue(sheetOffscreenY);
      }

      frame = requestAnimationFrame(() => {
        animation = Animated.parallel([
          Animated.timing(backdropOpacity, {
            toValue: 1,
            duration: reduceMotion ? 0 : 180,
            easing: Easing.out(Easing.quad),
            useNativeDriver: Platform.OS !== 'web',
          }),
          Animated.timing(sheetTranslateY, {
            toValue: 0,
            duration: reduceMotion ? 0 : 320,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: Platform.OS !== 'web',
          }),
        ]);
        animation.start();
      });
    } else if (renderedRef.current) {
      animation = Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: reduceMotion ? 0 : 240,
          easing: Easing.in(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(sheetTranslateY, {
          toValue: sheetOffscreenY,
          duration: reduceMotion ? 0 : 280,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]);
      animation.start(({ finished }) => {
        if (finished) {
          renderedRef.current = false;
          setRendered(false);
        }
      });
    }

    return () => {
      if (frame !== undefined) {
        cancelAnimationFrame(frame);
      }
      animation?.stop();
    };
  }, [backdropOpacity, sheetOffscreenY, sheetTranslateY, visible, reduceMotion]);

  if (!rendered) {
    return null;
  }

  return (
    <Modal
      visible
      transparent
      animationType="none"
      hardwareAccelerated
      presentationStyle="overFullScreen"
      onRequestClose={() => { if (dismissible) onClose(); }}
    >
      <View style={styles.languageModalRoot}>
        <Animated.View style={[styles.languageModalBackdrop, { opacity: backdropOpacity }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Dismiss panel')} disabled={!dismissible} onPress={onClose} style={StyleSheet.absoluteFill} />
        </Animated.View>
        <Animated.View
          style={[
            panelStyle,
            {
              paddingBottom: Math.max(baseBottomPadding, insets.bottom + 10),
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const LanguagePicker = memo(function LanguagePicker({
  visible,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selected: LanguageCode;
  onSelect: (code: LanguageCode) => void;
  onClose: () => void;
}) {
  const { styles, theme } = useAppTheme();
  const [displayedSelected, setDisplayedSelected] = useState(selected);
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const matches = languageOptions().filter(({ code, name }) =>
    `${name} ${SUPPORTED_LANGUAGES[code]} ${code}`.toLowerCase().includes(search));

  useEffect(() => {
    if (visible) {
      setDisplayedSelected(selected);
      setQuery('');
    }
  }, [selected, visible]);

  return (
    <PopupPanel
      visible={visible}
      onClose={onClose}
      panelStyle={styles.sheet}
      baseBottomPadding={18}
    >
      <View style={styles.sheetHeader}>
        <Text maxFontSizeMultiplier={2} style={styles.sheetTitle}>{t('Choose language')}</Text>
        <IconButton icon={X} label={t('Close')} onPress={onClose} compact />
      </View>
      <TextInput accessibilityLabel={t('Search languages')} placeholder={t('Search languages')} placeholderTextColor={theme.mutedText} value={query} onChangeText={setQuery} clearButtonMode="while-editing" autoCorrect={false} style={styles.languageSearch} />
      <ScrollView style={styles.languageList} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {matches.map((language) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={language.name}
            accessibilityState={{ selected: displayedSelected === language.code }}
            key={language.code}
            onPress={() => {
              selectionFeedback();
              setDisplayedSelected(language.code);
              onSelect(language.code);
            }}
            style={({ pressed }) => [
              styles.languageRow,
              displayedSelected === language.code && styles.languageRowActive,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text style={styles.languageRowName}>{language.name}</Text>
            {displayedSelected === language.code && <Check size={19} color={theme.accentStrong} />}
          </Pressable>
        ))}
        {!matches.length && <Text style={styles.settingsHelp}>{t('No matching languages.')}</Text>}
      </ScrollView>
    </PopupPanel>
  );
}, whileHidden);

async function pickConfigFile(): Promise<string | undefined> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/plain', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true, multiple: false, base64: false,
  });
  if (result.canceled) return;
  const asset = result.assets[0];
  if (!asset) throw new Error(t('No config file was selected.'));
  let payload: string;
  if (Platform.OS === 'web') {
    try {
      if (!asset.file) throw new Error(t('Unable to read this settings file.'));
      payload = await asset.file.text();
    } finally {
      if (asset.uri.startsWith('blob:')) URL.revokeObjectURL(asset.uri);
    }
  } else {
    const copy = new File(asset.uri);
    try { payload = await copy.text(); }
    finally {
      // Remove only the disposable sandbox copy made by the picker.
      if (copy.uri.startsWith(Paths.cache.uri.replace(/\/+$/, '') + '/')) {
        try { if (copy.exists) copy.delete(); } catch { /* The OS also evicts cache files. */ }
      }
    }
  }
  if (!payload.trim()) throw new Error(t('The selected config file is empty.'));
  return payload.trim();
}

const SetupWizard = memo(function SetupWizard({
  visible,
  onComplete,
  onSkip,
  smokeInitialStep,
}: {
  visible: boolean;
  onComplete: (settings: AISettings) => void | Promise<void>;
  onSkip: () => void;
  smokeInitialStep?: SetupWizardStep;
}) {
  const { styles, theme } = useAppTheme();
  const auditScene = useContext(SafeAreaAuditContext);
  const { height: windowHeight } = useWindowDimensions();
  const [choiceHeight, setChoiceHeight] = useState(240);
  const [headerHeight, setHeaderHeight] = useState(54);
  const setupScrollRef = useRef<ScrollView>(null);
  const [step, setStep] = useState<SetupWizardStep>('choice');
  const [configMode, setConfigMode] = useState<SetupConfigMode>('general');
  const [draft, setDraft] = useState<AISettings>(DEFAULT_SETTINGS);
  const [configPassword, setConfigPassword] = useState('');
  const [configPayload, setConfigPayload] = useState('');
  const [configStatus, setConfigStatus] = useState<string | null>(null);
  const [isConfigBusy, setIsConfigBusy] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showQrScanner, setShowQrScanner] = useState(false);

  useEffect(() => {
    if (visible) {
      setSaveError(null);
      setStep(smokeInitialStep || 'choice');
      setConfigMode('general');
      setDraft(normalizeSettings(DEFAULT_SETTINGS));
      setConfigPassword('');
      setConfigPayload('');
      setConfigStatus(null);
      setIsConfigBusy(false);
      setShowQrScanner(false);
    }
  }, [smokeInitialStep, visible]);

  useEffect(() => {
    setupScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [step]);
  const changeStep = (next: SetupWizardStep) => {
    Keyboard.dismiss();
    selectionFeedback();
    setStep(next);
  };
  const goBack = () => changeStep(step === 'speech' ? 'translation' : step === 'image' ? 'speech' : 'choice');

  useEffect(() => {
    if (!visible || (auditScene !== 'setup-expand' && auditScene !== 'setup-collapse')) return;
    const timer = setTimeout(() => setStep(auditScene === 'setup-expand' ? 'translation' : 'choice'), 1500);
    return () => clearTimeout(timer);
  }, [auditScene, visible]);

  const updateSpeech = (patch: Partial<AISettings['speechRecognition']>) => {
    setDraft((current) => ({ ...current, speechRecognition: { ...current.speechRecognition, ...patch } }));
  };

  const updateVLM = (patch: Partial<AISettings['vlm']>) => {
    setDraft((current) => ({ ...current, vlm: { ...current.vlm, ...patch } }));
  };

  const canContinueTranslation = configMode === 'general'
    ? hasGeneralAISettings(draft)
    : Boolean(hasProviderConnection(draft));

  const completeWithDraft = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await onComplete(normalizeSettings(configMode === 'general' ? clearTranslationOverride(draft) : draft));
    } catch (error) {
      setSaveError(errorText(error, t('Could not save setup. Try again.')));
    } finally { setIsSaving(false); }
  };

  const requireConfigPassword = () => {
    if (!configPassword) {
      setConfigStatus(t('Enter the config password first.'));
      return false;
    }
    return true;
  };

  const handlePasteConfig = async () => {
    setIsConfigBusy(true);
    try {
      const value = (await Clipboard.getStringAsync()).trim();
      setConfigPayload(value);
      setConfigStatus(value ? t('Clipboard payload pasted.') : t('Clipboard is empty.'));
    } catch {
      setConfigStatus(t('Clipboard unavailable. Paste directly in the text field.'));
    } finally {
      setIsConfigBusy(false);
    }
  };

  const handleImportConfig = async (payload = configPayload) => {
    if (!requireConfigPassword()) return;
    if (!payload.trim()) {
      setConfigStatus(t('Paste, select, or scan an encrypted config payload first.'));
      return;
    }

    try {
      setIsConfigBusy(true);
      const imported = await importConfigPayload(payload, configPassword);
      await onComplete(imported);
      setConfigStatus(t('Settings imported.'));
    } catch (error) {
      setConfigStatus(errorText(error, t('Config import failed.')));
    } finally {
      setIsConfigBusy(false);
    }
  };

  const handleImportConfigFile = async () => {
    if (!requireConfigPassword()) return;
    try {
      setIsConfigBusy(true);
      const payload = await pickConfigFile();
      if (!payload) {
        setConfigStatus(t('Config file import cancelled.'));
        return;
      }
      setConfigPayload(payload);
      await handleImportConfig(payload);
    } catch (error) {
      setConfigStatus(errorText(error, t('Config file import failed.')));
    } finally {
      setIsConfigBusy(false);
    }
  };

  const handleScannedConfig = async (payload: string) => {
    setShowQrScanner(false);
    setConfigPayload(payload);
    await handleImportConfig(payload);
  };

  return (
    <>
    <PopupPanel visible={visible} onClose={onSkip} dismissible={!isSaving && !isConfigBusy} panelStyle={[styles.setupSheet, step !== 'choice' && styles.setupSheetExpanded]} compactHeight={step === 'choice' ? Math.min(windowHeight * 0.85, choiceHeight + headerHeight + 70) : undefined} keyboardAvoidance={false}>
          <View testID="setup-header" onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)} style={styles.setupHeader}>
            {SystemButton ? <SystemButton style={{ width: 44, height: 44 }}
              configuration={JSON.stringify({ title: step === 'choice' ? t('Skip') : t('Back'), style: 'glass',
                symbol: step === 'choice' ? 'xmark' : 'chevron.left', disabled: isSaving || isConfigBusy })}
              onAction={step === 'choice' ? onSkip : goBack} /> :
              step !== 'choice' && <IconButton icon={ChevronLeft} label={t('Back')} onPress={goBack} disabled={isSaving || isConfigBusy} compact />}
            <View style={styles.sheetHeaderText}>
              <Text accessibilityRole="header" maxFontSizeMultiplier={2} style={SystemButton ? styles.setupNativeTitle : styles.setupTitle}>{step === 'choice' ? t('Set up tabitomo') : step === 'translation' ? t('Connect a model') : step === 'import' ? t('Import config') : step === 'speech' ? t('Speech input') : t('Image translation')}</Text>
            </View>
            {SystemButton ? step === 'choice' ? <View style={{ width: 44 }} /> :
              <SystemButton style={{ width: 44, height: 44 }}
                configuration={JSON.stringify({ title: t('Skip'), symbol: 'xmark', style: 'glass', disabled: isSaving || isConfigBusy })}
                onAction={onSkip} /> :
              <IconButton icon={X} label={t('Skip')} onPress={onSkip} disabled={isSaving || isConfigBusy} compact quiet />}
          </View>


          <ScrollView ref={setupScrollRef} testID="setup-scroll" style={step === 'choice' ? styles.setupChoiceScroll : styles.setupFormScroll} automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false} contentContainerStyle={styles.setupContent}>
            <View onLayout={step === 'choice' ? (event) => setChoiceHeight(event.nativeEvent.layout.height + 14) : undefined} style={styles.setupContentGroup}>
            {step === 'choice' && (
              <>
                <View style={styles.setupChoiceGroup}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Connect AI')}
                    onPress={() => changeStep('translation')}
                    style={({ pressed }) => [styles.setupChoice, pressed && styles.buttonPressed]}
                  >
                    <View style={styles.setupChoiceIcon}><Plug size={22} color={theme.accentStrong} strokeWidth={1.8} /></View>
                    <View style={styles.setupChoiceTextWrap}>
                      <Text style={styles.setupChoiceTitle}>{t('Connect AI')}</Text>
                    </View>
                    <ChevronRight size={18} color={theme.mutedText} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Import config')}
                    onPress={() => changeStep('import')}
                    style={({ pressed }) => [styles.setupChoice, styles.setupChoiceNext, pressed && styles.buttonPressed]}
                  >
                    <View style={styles.setupChoiceIcon}><Import size={21} color={theme.accentStrong} strokeWidth={1.8} /></View>
                    <View style={styles.setupChoiceTextWrap}>
                      <Text style={styles.setupChoiceTitle}>{t('Import config')}</Text>
                    </View>
                    <ChevronRight size={18} color={theme.mutedText} />
                  </Pressable>
                </View>
                <AppLanguage theme={theme} />
                <View style={styles.setupFooter}>
                  <PrivacyControls compact theme={theme} leading={Platform.OS === 'ios' ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t('About iCloud sync')} onPress={() => Alert.alert(t('iCloud sync'), sentences([getMobileSettingsSyncEnabled() ? t('Sync is on.') : t('Sync is off.'), t('When enabled, settings and API keys are encrypted in your private iCloud database. You can change this in Settings.')]))} style={styles.setupSyncInfo}>
                      <Cloud size={16} color={theme.mutedText} strokeWidth={1.7} />
                      <Text style={styles.setupFootnote}>{getMobileSettingsSyncEnabled() ? t('iCloud on') : t('iCloud off')}</Text>
                      <CircleHelp size={13} color={theme.mutedText} />
                    </Pressable>
                  ) : undefined} />
                </View>
              </>
            )}

            {step === 'translation' && (
              <View style={styles.setupForm}>
                <ChoiceRow
                  segmented options={['general', 'translation']}
                  value={configMode}
                  labels={{ general: t('General AI'), translation: t('Translation only') }}
                  onChange={(value) => setConfigMode(value)}
                />
                {configMode === 'general' ? (
                  <>
                    {visible && <ModelFields settings={draft} onChange={setDraft} />}
                  </>
                ) : (
                  <>
                    <TranslationConnectionFields settings={draft} onChange={setDraft} />
                  </>
                )}
              </View>
            )}

            {step === 'speech' && (
              <SettingsSection title={t('Speech input')}>
                <ChoiceRow
                  segmented options={['web-speech', 'openai-compatible', 'local']}
                  labels={{ 'web-speech': t('Native'), 'openai-compatible': t('Server'), local: t('Local') }}
                  value={draft.speechRecognition.provider}
                  onChange={(provider) => updateSpeech({ provider: provider as SpeechRecognitionProvider })}
                />
                {draft.speechRecognition.provider === 'openai-compatible' && (
                  <>
                    <SpeechConnection value={draft.speechRecognition} patch={updateSpeech} />
                  </>
                )}
                {draft.speechRecognition.provider === 'local' && (
                  <Text style={styles.wizardHint}>{t('Download a speech model in Settings.')}</Text>
                )}
              </SettingsSection>
            )}

            {step === 'image' && (
              <>
                <SettingsSection title={t('Image OCR')} help={t(OCR_HELP)}>
                  <OCRFields settings={draft} onChange={setDraft} />
                </SettingsSection>

                <SettingsSection title={t('VLM image translation')}>
                  <ChoiceRow segmented options={VISION_SOURCES} labels={labels(VISION_LABELS)} value={visionSource(draft.vlm)}
                    onChange={mode => updateVLM(selectVisionSource(mode))} />
                  <SettingToggle label={t('Show thinking')} value={draft.vlm.enableThinking} onValueChange={(enableThinking) => updateVLM({ enableThinking })} />
                  {!draft.vlm.useGeneralAI && !draft.vlm.useCustom && ['local-ppocr', 'jina'].includes(draft.imageOCR.provider) && (
                    <Text style={styles.settingsHelp}>{t('Choose General AI or Custom for direct image translation.')}</Text>
                  )}
                  {draft.vlm.useCustom && (
                    <>
                      <Field label={t('VLM endpoint')} value={draft.vlm.endpoint || ''} onChangeText={(endpoint) => updateVLM({ endpoint, apiKey: '' })} placeholder="https://api.example.com/v1" />
                      <Field label={t('VLM model')} value={draft.vlm.modelName || ''} onChangeText={(modelName) => updateVLM({ modelName })} placeholder={t('Vision model ID')} />
                      <Field label={t('VLM API key')} value={draft.vlm.apiKey || ''} onChangeText={(apiKey) => updateVLM({ apiKey })} secureTextEntry placeholder={t('Optional custom VLM key')} />
                    </>
                  )}
                </SettingsSection>
              </>
            )}

            {step === 'import' && (
              <SettingsSection title={t('Import encrypted config')} help={t('Import a .ttconfig file or QR from tabitomo on any device. Use the password chosen during export; it is not stored.')}>
                <Field
                  label={t('Password')} value={configPassword} editable={!isConfigBusy}
                  onChangeText={value => { setConfigPassword(value); setConfigStatus(null); }}
                  secureTextEntry placeholder={t('Required for import')}
                />
                <View style={styles.configActionGrid}>
                  <ConfigAction icon={Import} label={t('Paste')} onPress={handlePasteConfig} disabled={isConfigBusy} />
                  <ConfigAction icon={Upload} label={t('Import file')} onPress={handleImportConfigFile} disabled={isConfigBusy} />
                  <ConfigAction icon={QrCode} label={t('Scan QR')} onPress={() => setShowQrScanner(true)} disabled={isConfigBusy} />
                </View>
                <TextInput
                  value={configPayload}
                  editable={!isConfigBusy} onChangeText={setConfigPayload}
                  placeholder={t('Encrypted .ttconfig payload')}
                  placeholderTextColor={theme.placeholder}
                  multiline
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.payloadInput}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('Import pasted payload')}
                  style={({ pressed }) => [
                    styles.importPayloadButton,
                    (!configPayload || isConfigBusy) && styles.disabled,
                    pressed && configPayload && !isConfigBusy && styles.buttonPressed,
                  ]}
                  disabled={!configPayload || isConfigBusy}
                  onPress={() => handleImportConfig()}
                >
                  <Text style={styles.importPayloadButtonText}>{t('Import pasted payload')}</Text>
                </Pressable>
                {configStatus && <Text style={styles.configStatus}>{configStatus}</Text>}
              </SettingsSection>
            )}
          </View>

          {saveError && <Text accessibilityRole="alert" style={styles.configStatus}>{saveError}</Text>}
          {step !== 'choice' && step !== 'import' && (
            <View style={styles.wizardActions}>
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.wizardButtonPrimary,
                  step === 'translation' && !canContinueTranslation && styles.disabled,
                  pressed && !(step === 'translation' && !canContinueTranslation) && styles.buttonPressed,
                ]}
                disabled={isSaving || (step === 'translation' && !canContinueTranslation)}
                onPress={() => step === 'speech' ? changeStep('image') : void completeWithDraft()}
              >
                <Text style={styles.wizardButtonPrimaryText}>{isSaving ? t('Saving…') : step === 'translation' || step === 'image' ? t('Finish setup') : t('Continue')}</Text>
              </Pressable>
            </View>
          )}

          {step === 'translation' && <Pressable accessibilityRole="button" disabled={isSaving || !canContinueTranslation} onPress={() => changeStep('speech')} style={styles.setupOptionalButton}><Text style={styles.choiceText}>{t('Speech & image options')}</Text></Pressable>}

          {step === 'import' && <Pressable accessibilityRole="button" disabled={isConfigBusy} style={({ pressed }) => [styles.setupLaterButton, pressed && styles.buttonPressed]} onPress={onSkip}><Text style={styles.wizardButtonText}>{t('Set up later')}</Text></Pressable>}
          </ScrollView>
      <QRScannerSheet
        visible={showQrScanner}
        onClose={() => setShowQrScanner(false)}
        onScanned={handleScannedConfig}
      />
    </PopupPanel>
    </>
  );
}, whileHidden);

function ImagePreview({
  uri,
  imageSize,
  items,
  onPress,
}: {
  uri: string;
  imageSize: ImageSize | null;
  items: OverlayItem[];
  onPress: () => void;
}) {
  const { styles } = useAppTheme();
  const aspectRatio = imageSize ? imageSize.width / imageSize.height : 4 / 3;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Open translated image preview')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.imagePreview,
        { aspectRatio },
        pressed && styles.buttonPressed,
      ]}
    >
      <Image source={{ uri }} resizeMode="cover" style={styles.previewImage} />
      {imageSize && items.map((item) => (
        <OverlayLabel key={item.id} item={item} imageSize={imageSize} />
      ))}
    </Pressable>
  );
}

function ImageLightbox({
  visible,
  uri,
  imageSize,
  items,
  onClose,
}: {
  visible: boolean;
  uri: string | null;
  imageSize: ImageSize | null;
  items: OverlayItem[];
  onClose: () => void;
}) {
  const { styles, theme } = useAppTheme();
  const aspectRatio = imageSize ? imageSize.width / imageSize.height : 4 / 3;

  if (!uri) {
    return null;
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaProvider style={styles.lightboxBackdrop}>
        <SafeAreaLayout name="lightbox">
          <StatusBar style="light" />
          <View style={styles.lightboxHeader}>
            <View style={styles.lightboxHeading}>
              <Text maxFontSizeMultiplier={2} style={styles.lightboxTitle}>{t('Translated Image')}</Text>
              <Text maxFontSizeMultiplier={2} style={styles.lightboxSubtitle}>
                {items.length ? plural(items.length, '{n} overlay label', '{n} overlay labels') : t('Original image preview')}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Close translated image preview')}
              onPress={onClose}
              style={({ pressed }) => [styles.lightboxCloseButton, pressed && styles.buttonPressed]}
            >
              <X size={22} color={theme.inverseText} strokeWidth={2.6} />
            </Pressable>
          </View>
          <View style={styles.lightboxBody}>
            <View style={[styles.lightboxImageFrame, { aspectRatio }]}>
              <Image source={{ uri }} resizeMode="contain" style={styles.previewImage} />
              {imageSize && items.map((item) => (
                <OverlayLabel key={`lightbox-${item.id}`} item={item} imageSize={imageSize} />
              ))}
            </View>
          </View>
        </SafeAreaLayout>
      </SafeAreaProvider>
    </Modal>
  );
}

function OverlayLabel({ item, imageSize }: { item: OverlayItem; imageSize: ImageSize }) {
  const { styles } = useAppTheme();
  const frame = getOverlayFrame(item, imageSize);
  if (!frame) {
    return null;
  }

  return (
    <View pointerEvents="none" style={[styles.overlayLabel, frame.style]}>
      <Text
        allowFontScaling={false}
        numberOfLines={frame.maxLines}
        adjustsFontSizeToFit
        minimumFontScale={0.55}
        style={styles.overlayText}
      >
        {item.translation}
      </Text>
    </View>
  );
}

function FuriganaText({ tokens }: { tokens: JapaneseFuriganaToken[] }) {
  const { styles } = useAppTheme();
  const lines = splitFuriganaLines(tokens);

  return (
    <View style={styles.furiganaContainer}>
      {lines.map((line, lineIndex) => (
        <View key={`furigana-line-${lineIndex}`} style={styles.furiganaLine}>
          {line.length ? line.map((token, tokenIndex) => (
            token.reading ? (
              <View key={`furigana-token-${lineIndex}-${tokenIndex}`} style={styles.furiganaToken}>
                <Text style={styles.furiganaReading}>{token.reading}</Text>
                <Text style={styles.furiganaBase}>{token.text}</Text>
              </View>
            ) : (
              <Text key={`furigana-token-${lineIndex}-${tokenIndex}`} style={styles.furiganaPlain}>
                {token.text}
              </Text>
            )
          )) : <View style={styles.furiganaBlankLine} />}
        </View>
      ))}
    </View>
  );
}

function splitFuriganaLines(tokens: JapaneseFuriganaToken[]): JapaneseFuriganaToken[][] {
  const lines: JapaneseFuriganaToken[][] = [[]];

  tokens.forEach((token) => {
    const parts = token.text.split('\n');
    parts.forEach((part, index) => {
      if (index > 0) {
        lines.push([]);
      }

      if (part.length) {
        lines[lines.length - 1].push({ ...token, text: part });
      }
    });
  });

  return lines;
}

function MarkdownText({ text }: { text: string }) {
  const { styles } = useAppTheme();
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let inCodeBlock = false;

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    const key = `md-${index}`;

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      return;
    }

    if (!trimmed) {
      blocks.push(<View key={key} style={styles.markdownGap} />);
      return;
    }

    if (inCodeBlock) {
      blocks.push(
        <Text key={key} style={styles.markdownCodeBlock}>
          {line}
        </Text>
      );
      return;
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      blocks.push(
        <Text
          key={key}
          style={[
            styles.markdownHeading,
            heading[1].length > 1 && styles.markdownHeadingSmall,
          ]}
        >
          {renderInlineMarkdown(heading[2], key, styles)}
        </Text>
      );
      return;
    }

    const bullet = trimmed.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      blocks.push(
        <View key={key} style={styles.markdownListRow}>
          <Text style={styles.markdownBullet}>•</Text>
          <Text style={styles.markdownListText}>{renderInlineMarkdown(bullet[1], key, styles)}</Text>
        </View>
      );
      return;
    }

    const ordered = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (ordered) {
      blocks.push(
        <View key={key} style={styles.markdownListRow}>
          <Text style={styles.markdownNumber}>{ordered[1]}.</Text>
          <Text style={styles.markdownListText}>{renderInlineMarkdown(ordered[2], key, styles)}</Text>
        </View>
      );
      return;
    }

    blocks.push(
      <Text key={key} style={styles.markdownParagraph}>
        {renderInlineMarkdown(line, key, styles)}
      </Text>
    );
  });

  return <View style={styles.markdownContainer}>{blocks}</View>;
}

function renderInlineMarkdown(text: string, keyPrefix: string, styles: AppStyles) {
  const segments: React.ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) {
      segments.push(text.slice(cursor, match.index));
    }

    const token = match[0];
    if (token.startsWith('`')) {
      segments.push(
        <Text key={`${keyPrefix}-code-${match.index}`} style={styles.markdownInlineCode}>
          {token.slice(1, -1)}
        </Text>
      );
    } else {
      segments.push(
        <Text key={`${keyPrefix}-strong-${match.index}`} style={styles.markdownStrong}>
          {token.slice(2, -2)}
        </Text>
      );
    }

    cursor = match.index + token.length;
  }

  if (cursor < text.length) {
    segments.push(text.slice(cursor));
  }

  return segments;
}

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

function getOverlayFrame(item: OverlayItem, imageSize: ImageSize) {
  if (imageSize.width <= 0 || imageSize.height <= 0) {
    return null;
  }

  let x: number;
  let y: number;
  let width: number;
  let height: number;
  let angle: number;

  if (item.rotate_rect) {
    const [cx, cy, w, h, rotateAngle] = item.rotate_rect;
    x = cx - w / 2;
    y = cy - h / 2;
    width = w;
    height = h;
    angle = rotateAngle || 0;
  } else if (item.location) {
    const xs = [item.location[0], item.location[2], item.location[4], item.location[6]];
    const ys = [item.location[1], item.location[3], item.location[5], item.location[7]];
    x = Math.min(...xs);
    y = Math.min(...ys);
    width = Math.max(...xs) - x;
    height = Math.max(...ys) - y;
    angle = Math.atan2(item.location[3] - item.location[1], item.location[2] - item.location[0]) * 180 / Math.PI;
  } else {
    return null;
  }

  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
    return null;
  }

  const leftPercent = clamp((x / imageSize.width) * 100, 0, 99);
  const topPercent = clamp((y / imageSize.height) * 100, 0, 99);
  const widthPercent = clamp((width / imageSize.width) * 100, 8, Math.max(8, 100 - leftPercent));
  const heightPercent = clamp((height / imageSize.height) * 100, 4, Math.max(4, 100 - topPercent));
  const maxLines = clamp(Math.round(heightPercent / 4), 1, 5);

  const style: ViewStyle = {
    left: `${leftPercent}%` as DimensionValue,
    top: `${topPercent}%` as DimensionValue,
    width: `${widthPercent}%` as DimensionValue,
    height: `${heightPercent}%` as DimensionValue,
    minHeight: 24,
    transform: [{ rotate: `${angle}deg` }],
  };

  return {
    maxLines,
    style,
  };
}

const SettingsSheet = memo(function SettingsSheet({
  visible,
  settings,
  sourceLang,
  initialJumpId,
  onClose,
  onSave,
  onSettingsDeleted,
  smokeVariant,
  smokeModelPackManifestUrl,
}: {
  visible: boolean;
  settings: AISettings;
  sourceLang: LanguageCode;
  initialJumpId?: SettingsJumpId | null;
  onClose: () => void;
  onSave: (settings: AISettings) => void | Promise<void>;
  onSettingsDeleted: () => void;
  smokeVariant?: SettingsSmokeVariant;
  smokeModelPackManifestUrl?: string;
}) {
  const { styles, theme } = useAppTheme();
  const [draft, setDraft] = useState<AISettings>(settings);
  const whisperHint = whisperLanguageHint(draft.speechRecognition.whisperLanguage);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try { await onSave(draft); }
    catch (error) { setSaveError(errorText(error, t('Could not save settings. Try again.'))); }
    finally { setIsSaving(false); }
  };
  const [configPassword, setConfigPassword] = useState('');
  const [configPayload, setConfigPayload] = useState('');
  const [qrPayload, setQrPayload] = useState<string | null>(null);
  const [qrImportSmokePayload, setQrImportSmokePayload] = useState<string | null>(null);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [configStatus, setConfigStatus] = useState<string | null>(null);
  const [isConfigBusy, setIsConfigBusy] = useState(false);
  const [localRuntimeStatuses, setLocalRuntimeStatuses] = useState<Partial<Record<SettingsLocalRuntimeCheckId, string>>>({});
  const [localRuntimeBusy, setLocalRuntimeBusy] = useState<SettingsLocalRuntimeCheckId | null>(null);
  const [installedModelPacks, setInstalledModelPacks] = useState<InstalledModelPack[]>([]);
  const [, setModelPackRootUri] = useState(getModelPackRootUri());
  const [modelPackStatus, setModelPackStatus] = useState<string | null>(null);
  const [modelPackBusyKey, setModelPackBusyKey] = useState<string | null>(null);
  const [modelPackManifestUrl, setModelPackManifestUrl] = useState('');
  const [modelPackSmokeRunKey, setModelPackSmokeRunKey] = useState<string | null>(null);
  const [activeSettingsCategory, setActiveSettingsCategory] = useState<SettingsCategoryId>('general');
  const cloudAction = useRef(0);
  const [cloudSyncStatus, setCloudSyncStatus] = useState(getMobileSettingsSyncStatus());
  const [cloudSyncEnabled, setCloudSyncEnabled] = useState(getMobileSettingsSyncEnabled());
  const [settingsContentReady, setSettingsContentReady] = useState(Platform.OS === 'web');

  useEffect(() => {
    if (!visible) {
      setSettingsContentReady(Platform.OS === 'web');
      return;
    }
    if (Platform.OS === 'web') {
      setSettingsContentReady(true);
      return;
    }
    setSettingsContentReady(false);
    const task = InteractionManager.runAfterInteractions(() => setSettingsContentReady(true));
    return () => task.cancel();
  }, [visible]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    if (initialJumpId) {
      setActiveSettingsCategory(getSettingsCategoryForJump(initialJumpId));
      return;
    }
    if (smokeVariant === 'qr-export' || smokeVariant === 'qr-import' || smokeVariant === 'config-roundtrip') {
      setActiveSettingsCategory('config');
      return;
    }
    if (smokeVariant === 'local-runtime' || smokeVariant === 'model-packs' || smokeVariant === 'model-pack-install') {
      setActiveSettingsCategory('offline');
      return;
    }
    setActiveSettingsCategory('general');
  }, [initialJumpId, smokeVariant, visible]);

  useEffect(() => {
    const request = ++cloudAction.current;
    if (!visible) return;
    const task = InteractionManager.runAfterInteractions(() => {
      void loadMobileSettingsSyncEnabled().then(async enabled => {
        if (request !== cloudAction.current) return;
        setCloudSyncEnabled(enabled);
        const status = await refreshMobileSettingsSyncStatus();
        if (request !== cloudAction.current) return;
        // A changed account or deletion marker may have turned sync off.
        setCloudSyncEnabled(getMobileSettingsSyncEnabled());
        setCloudSyncStatus(status);
      }).catch(() => {
        if (request === cloudAction.current) setCloudSyncStatus({ state: 'unavailable', detail: t('Could not read iCloud status. Local settings are still available.') });
      });
    });
    return () => task.cancel();
  }, [visible]);

  const refreshInstalledModelPacks = useCallback(async () => {
    try {
      setModelPackRootUri(ensureModelPackRootDirectory());
      setInstalledModelPacks(await loadInstalledModelPacks());
      setModelPackStatus(null);
    } catch (error) {
      setModelPackRootUri(getModelPackRootUri());
      setInstalledModelPacks([]);
      setModelPackStatus(errorText(error, t('Could not load local model packs.')));
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setDraft(settings);
      setSaveError(null);
      setConfigPassword(smokeVariant === 'qr-import' ? SMOKE_QR_IMPORT_PASSWORD : '');
      setConfigPayload('');
      setQrImportSmokePayload(null);
      setConfigStatus(smokeVariant === 'qr-import' ? 'Smoke: preparing encrypted QR import payload...' : null);
      setQrPayload(null);
      setShowQrScanner(false);
      setIsConfigBusy(false);
      setLocalRuntimeStatuses({});
      setLocalRuntimeBusy(null);
      setModelPackStatus(null);
      setModelPackSmokeRunKey(null);
      setModelPackManifestUrl(smokeVariant === 'model-pack-install' ? smokeModelPackManifestUrl || '' : '');
      if (smokeVariant === 'model-packs') {
        setModelPackRootUri('file:///tabitomo-smoke/model-packs');
        setInstalledModelPacks(SMOKE_INSTALLED_MODEL_PACKS);
        setModelPackStatus('Smoke preview: model-pack compatibility states are synthetic.');
      } else if (smokeVariant === 'model-pack-install') {
        setModelPackStatus(smokeModelPackManifestUrl
          ? 'Smoke install will run automatically with a tiny local model pack.'
          : 'Smoke install is missing a model-pack manifest URL.');
        const task = InteractionManager.runAfterInteractions(() => {
          void refreshInstalledModelPacks();
        });
        return () => task.cancel();
      } else {
        const task = InteractionManager.runAfterInteractions(() => {
          void refreshInstalledModelPacks();
        });
        return () => task.cancel();
      }
    }
  }, [initialJumpId, refreshInstalledModelPacks, settings, smokeModelPackManifestUrl, smokeVariant, visible]);

  const updateTranslation = (patch: Partial<AISettings>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  const updateSpeech = (patch: Partial<AISettings['speechRecognition']>) => {
    setDraft((current) => ({ ...current, speechRecognition: { ...current.speechRecognition, ...patch } }));
  };

  const updateVLM = (patch: Partial<AISettings['vlm']>) => {
    setDraft((current) => ({ ...current, vlm: { ...current.vlm, ...patch } }));
  };

  const requireConfigPassword = (password = configPassword) => {
    if (!password) {
      setConfigStatus(t('Enter an export/import password first.'));
      return false;
    }
    return true;
  };

  useEffect(() => {
    if (!smokeVariant) setQrPayload(null);
  }, [draft, configPassword, smokeVariant]);

  const exportCurrentConfigPayload = async () => {
    const payload = await exportConfigPayload(draft, configPassword);
    setConfigPayload(payload);
    setQrPayload(payload.length <= CONFIG_QR_MAX_BYTES ? payload : null);
    return payload;
  };

  const handleExportConfig = async () => {
    if (!requireConfigPassword()) return;
    try {
      setIsConfigBusy(true);
      const payload = await exportCurrentConfigPayload();
      await Clipboard.setStringAsync(payload);
      setConfigStatus(payload.length <= CONFIG_QR_MAX_BYTES
        ? t('Encrypted .ttconfig payload copied. QR is ready below.')
        : t('Encrypted .ttconfig payload copied. It is too large for QR.'));
    } catch (error) {
      setConfigStatus(errorText(error, t('Config export failed.')));
    } finally {
      setIsConfigBusy(false);
    }
  };

  const handleShareConfigFile = async () => {
    if (!requireConfigPassword()) return;

    try {
      setIsConfigBusy(true);
      const payload = await exportCurrentConfigPayload();
      if (!(await Sharing.isAvailableAsync())) {
        await Clipboard.setStringAsync(payload);
        setConfigStatus(payload.length <= CONFIG_QR_MAX_BYTES
          ? t('File sharing is unavailable here. Payload was copied and QR is ready below.')
          : t('File sharing is unavailable here. Payload was copied.'));
        return;
      }
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = new File(Paths.cache, `tabitomo-config-${timestamp}.ttconfig`);
      try {
        file.create({ overwrite: true });
        file.write(payload);
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/plain',
          UTI: 'public.plain-text',
          dialogTitle: t('Export tabitomo settings'),
        });
        setConfigStatus(t('Prepared the encrypted settings file.'));
      } finally {
        if (file.exists) file.delete();
      }
    } catch (error) {
      setConfigStatus(errorText(error, t('Config file export failed.')));
    } finally {
      setIsConfigBusy(false);
    }
  };

  const handlePasteConfig = async () => {
    setIsConfigBusy(true);
    try {
      const value = (await Clipboard.getStringAsync()).trim();
      setConfigPayload(value);
      setConfigStatus(value ? t('Clipboard payload pasted.') : t('Clipboard is empty.'));
    } catch {
      setConfigStatus(t('Clipboard unavailable. Paste directly in the text field.'));
    } finally {
      setIsConfigBusy(false);
    }
  };

  const handleImportConfig = async (
    payload = configPayload,
    password = configPassword,
    options: { allowMissingSecureStoreEntitlement?: boolean } = {},
  ): Promise<SettingsImportResult> => {
    if (!requireConfigPassword(password)) {
      return { settings: null, phase: 'password', error: 'Missing config password.' };
    }
    if (!payload.trim()) {
      setConfigStatus(t('Paste or scan an encrypted config payload first.'));
      return { settings: null, phase: 'payload', error: 'Missing config payload.' };
    }

    try {
      setIsConfigBusy(true);
      const imported = await importConfigPayload(payload, password);
      setDraft(imported);
      try {
        await onSave(imported);
      } catch (error) {
        const message = errorText(error, t('Could not save settings. Try again.'));
        if (options.allowMissingSecureStoreEntitlement && isMissingSecureStoreEntitlementError(error)) {
          setConfigStatus('Settings imported; unsigned simulator skipped SecureStore persistence.');
          return { settings: imported, phase: 'save-skipped-secure-store-entitlement' };
        }
        setConfigStatus(message);
        return { settings: null, phase: 'save', error: message };
      }
      setConfigStatus(t('Settings imported and saved.'));
      return { settings: imported, phase: 'saved' };
    } catch (error) {
      const message = errorText(error, t('Config import failed.'));
      setConfigStatus(message);
      return { settings: null, phase: 'decrypt', error: message };
    } finally {
      setIsConfigBusy(false);
    }
  };

  const handleImportConfigFile = async () => {
    if (!requireConfigPassword()) return;
    try {
      setIsConfigBusy(true);
      const payload = await pickConfigFile();
      if (!payload) {
        setConfigStatus(t('Config file import cancelled.'));
        return;
      }
      setConfigPayload(payload);
      await handleImportConfig(payload);
    } catch (error) {
      setConfigStatus(errorText(error, t('Config file import failed.')));
    } finally {
      setIsConfigBusy(false);
    }
  };

  const handleScannedConfig = async (payload: string) => {
    setShowQrScanner(false);
    setConfigPayload(payload);
    const password = smokeVariant === 'qr-import' ? SMOKE_QR_IMPORT_PASSWORD : configPassword;
    const importResult = await handleImportConfig(payload, password, {
      allowMissingSecureStoreEntitlement: smokeVariant === 'qr-import',
    });

    if (smokeVariant !== 'qr-import') {
      return;
    }

    if (!importResult.settings) {
      writeQrImportSmokeResult({
        passed: false,
        status: 'failed',
        error: 'QR import returned no imported settings.',
        phase: importResult.phase,
        diagnostic: sanitizeQrImportSmokeDiagnostic(importResult.error),
        payloadLength: payload.length,
        passwordPresent: Boolean(password),
        privacy: {
          redacted: true,
          apiKeysOmitted: true,
          payloadOmitted: true,
        },
      });
      return;
    }

    const checks = getQrImportSmokeChecks(importResult.settings);
    const failed = Object.entries(checks)
      .filter(([, passed]) => !passed)
      .map(([name]) => name);

    writeQrImportSmokeResult({
      passed: failed.length === 0,
      status: failed.length === 0 ? 'passed' : 'failed',
      checks,
      failed,
      payloadLength: payload.length,
      storage: importResult.phase === 'saved' ? 'persisted' : 'skipped-secure-store-entitlement',
      privacy: {
        redacted: true,
        apiKeysOmitted: true,
        payloadOmitted: true,
      },
    });
  };

  const runLocalRuntimeCheck = async (
    id: SettingsLocalRuntimeCheckId,
    task: () => Promise<string>
  ) => {
    setLocalRuntimeBusy(id);
    setLocalRuntimeStatuses((current) => ({ ...current, [id]: t('Checking…') }));
    try {
      const status = await task();
      setLocalRuntimeStatuses((current) => ({ ...current, [id]: status }));
    } catch (error) {
      setLocalRuntimeStatuses((current) => ({
        ...current,
        [id]: errorText(error, t('The check failed. Try again.')),
      }));
    } finally {
      setLocalRuntimeBusy(null);
    }
  };

  const checkLocalASRRuntime = async () => {
    if (Platform.OS !== 'ios') {
      return t('This check needs the iOS app.');
    }
    const modelId = localASRModelId(draft, sourceLang);
    const pack = getReadyInstalledModelPackById(installedModelPacks, modelId);
    if (pack) {
      const validation = await validateNativeLocalModelPackAsync(modelId, pack.rootUri);
      return t('{name} is ready.', { name: `${pack.label || pack.id} ${pack.version} (${validation.runtime})` });
    }
    const locale = speechLocale(sourceLang);
    const [speechAvailable, onDeviceAvailable] = await Promise.all([
      isNativeSpeechAvailableAsync(locale),
      isNativeOnDeviceSpeechAvailableAsync(locale),
    ]);
    if (onDeviceAvailable) {
      return t('{name} is not ready. Apple on-device Speech is used for {language}.', {
        name: getOfflineModelDefinition(modelId).label, language: languageInText(sourceLang),
      });
    }
    if (speechAvailable) {
      return t('Apple Speech supports {language}, but not on device.', { language: languageInText(sourceLang) });
    }
    return t('Apple Speech does not support {language} here.', { language: languageInText(sourceLang) });
  };

  const checkLocalOCRRuntime = async () => {
    if (Platform.OS !== 'ios') {
      return t('This check needs the iOS app.');
    }
    const [engine] = deviceOCREngines(sourceLang, await canVisionReadLanguageAsync(sourceLang));
    if (!engine) {
      return t('This OCR cannot read {language}. Choose another OCR option in Settings.', { language: languageInText(sourceLang) });
    }
    const pack = getReadyInstalledModelPackById(installedModelPacks, 'ppocr-v6-small');
    if (pack) {
      const validation = await validateNativeLocalModelPackAsync('ppocr-v6-small', pack.rootUri);
      const ready = t('{name} is ready.', { name: `${pack.label || 'PP-OCR v6 Small'} ${pack.version} (${validation.runtime})` });
      return engine === 'ppocr' ? ready
        : sentences([ready, t('Apple Vision is used for {language}.', { language: languageInText(sourceLang) })]);
    }
    return t('{name} is not ready. Apple Vision is used for {language}.', {
      name: ppocrOfflineModel.label, language: languageInText(sourceLang),
    });
  };

  const handleDeleteModelPack = async (pack: InstalledModelPack) => {
    const packKey = getModelPackKey(pack);
    setModelPackBusyKey(packKey);
    setModelPackStatus(t('Removing {name}…', { name: pack.label || pack.id }));
    try {
      if (isNativeLocalModelId(pack.id)) {
        await unloadNativeLocalModelAsync(pack.id, pack.rootUri);
      }
      deleteInstalledModelPackFiles(pack);
      const nextInstalled = installedModelPacks.filter((installed) => getModelPackKey(installed) !== packKey);
      await saveInstalledModelPacks(nextInstalled);
      setInstalledModelPacks(nextInstalled);
      setModelPackStatus(t('{name} removed.', { name: pack.label || pack.id }));
    } catch (error) {
      setModelPackStatus(errorText(error, t('Could not remove local model pack.')));
    } finally {
      setModelPackBusyKey(null);
    }
  };

  const handleInstallOfflineModel = async (modelId: OfflineModelId, fromFiles = false) => {
    if (modelPackBusyKey) return;
    const model = getOfflineModelDefinition(modelId);
    setModelPackBusyKey(model.id);
    setModelPackStatus(t('Preparing {name}…', { name: model.label }));
    let sourceUris: string[] | undefined;
    try {
      if (fromFiles) {
        const selection = await DocumentPicker.getDocumentAsync({
          type: '*/*', multiple: true, copyToCacheDirectory: true,
        });
        if (selection.canceled) { setModelPackStatus(null); return; }
        sourceUris = selection.assets.map(asset => asset.uri);
      }
      const result = await installOfflineModel({
        modelId, sourceUris,
        existingInstalled: installedModelPacks,
        validateInstalledPack: async (installedPack) => {
          await unloadNativeLocalModelAsync(model.id, installedPack.rootUri);
          try {
            await validateNativeLocalModelPackAsync(model.id, installedPack.rootUri);
          } catch (error) {
            await unloadNativeLocalModelAsync(model.id, installedPack.rootUri);
            throw new Error(t('{name} could not be loaded: {error}', {
              name: model.label, error: errorText(error, t('Unknown error')),
            }));
          }
        },
        onStatus: setModelPackStatus,
      });
      const superseded = result.installed.filter((pack) => (
        pack.id === result.installedPack.id
        && getModelPackKey(pack) !== getModelPackKey(result.installedPack)
      ));
      for (const pack of superseded) {
        if (isNativeLocalModelId(pack.id)) {
          await unloadNativeLocalModelAsync(pack.id, pack.rootUri);
        }
        deleteInstalledModelPackFiles(pack);
      }
      const installed = result.installed.filter((pack) => (
        pack.id !== result.installedPack.id
        || getModelPackKey(pack) === getModelPackKey(result.installedPack)
      ));
      await saveInstalledModelPacks(installed);
      setInstalledModelPacks(installed);
      setModelPackStatus(t('{name} was installed and verified.', { name: model.label }));
    } catch (error) {
      setModelPackStatus(errorText(error, t('{name} could not be installed.', { name: model.label })));
    } finally {
      // Only clear copies created by the document picker inside our own cache.
      for (const uri of sourceUris ?? []) {
        if (uri.startsWith(Paths.cache.uri.replace(/\/+$/, '') + '/')) {
          try { const copy = new File(uri); if (copy.exists) copy.delete(); } catch { /* The OS also evicts cache files. */ }
        }
      }
      setModelPackBusyKey(null);
    }
  };

  const handleCloudSyncChange = async (enabled: boolean) => {
    const request = ++cloudAction.current;
    setCloudSyncEnabled(enabled);
    try {
      await setMobileSettingsSyncEnabled(enabled);
      if (request !== cloudAction.current) return;
      const status = await refreshMobileSettingsSyncStatus();
      if (request !== cloudAction.current) return;
      setCloudSyncEnabled(getMobileSettingsSyncEnabled());
      setCloudSyncStatus(status);
    } catch (error) {
      if (request !== cloudAction.current) return;
      setCloudSyncEnabled(getMobileSettingsSyncEnabled());
      setCloudSyncStatus({
        state: 'error',
        detail: error instanceof Error ? t(error.message).replace(/CloudKit/gi, 'iCloud') : t('Could not update iCloud sync.'),
      });
    }
  };

  const installedModelPackBytes = getInstalledModelPackBytes(installedModelPacks);
  const modelPackRuntimeEnvironment = useMemo<ModelPackRuntimeEnvironment>(getModelPackRuntimeEnvironment, []);
  const modelPackCompatibilityByKey = useMemo(() => {
    const entries = installedModelPacks.map((pack) => [
      getModelPackKey(pack),
      evaluateInstalledModelPackCompatibility(pack, modelPackRuntimeEnvironment),
    ] as const);
    return new Map(entries);
  }, [installedModelPacks, modelPackRuntimeEnvironment]);
  const asrModelPackActivation = useMemo(() => (
    selectModelPackActivation(
      installedModelPacks.filter((pack) => pack.id === getSelectedLocalASRModelId(draft)),
      modelPackRuntimeEnvironment,
      'asr',
      getNativeBaselineModelPackRuntime('asr')
    )
  ), [draft, installedModelPacks, modelPackRuntimeEnvironment]);
  const ocrModelPackActivation = useMemo(() => (
    selectModelPackActivation(
      installedModelPacks.filter((pack) => pack.id === 'ppocr-v6-small'),
      modelPackRuntimeEnvironment,
      'ocr',
      getNativeBaselineModelPackRuntime('ocr')
    )
  ), [installedModelPacks, modelPackRuntimeEnvironment]);
  const readyModelPackCount = installedModelPacks.filter((pack) => (
    modelPackCompatibilityByKey.get(getModelPackKey(pack))?.canActivate
  )).length;
  const selectedWhisperModelId: OfflineModelId = 'whisper-base';
  const speechOfflineModels = [
    getOfflineModelDefinition(selectedWhisperModelId),
    getOfflineModelDefinition('sensevoice-small'),
  ];
  const ppocrOfflineModel = getOfflineModelDefinition('ppocr-v6-small');
  useEffect(() => {
    if (!visible || (smokeVariant !== 'qr-import' && smokeVariant !== 'qr-export')) {
      return;
    }

    let isCancelled = false;

    const runSmoke = async () => {
      if (smokeVariant === 'qr-import') writeQrImportSmokeResult({
        passed: false,
        status: 'running',
        privacy: {
          redacted: true,
          apiKeysOmitted: true,
          payloadOmitted: true,
        },
      });

      try {
        const payload = await exportConfigPayload(createQrImportSmokeSettings(), SMOKE_QR_IMPORT_PASSWORD);

        if (isCancelled) {
          return;
        }

        setQrPayload(payload.length <= CONFIG_QR_MAX_BYTES ? payload : null);
        if (smokeVariant === 'qr-export') return;
        setConfigPayload(payload);
        setQrImportSmokePayload(payload);
        setConfigStatus('Smoke: generated encrypted QR payload; scanning it through the native QR callback...');
        setShowQrScanner(true);
      } catch (error) {
        writeQrImportSmokeResult({
          passed: false,
          status: 'failed',
          error: error instanceof Error ? error.message : 'QR import smoke setup failed.',
          privacy: {
            redacted: true,
            apiKeysOmitted: true,
            payloadOmitted: true,
          },
        });
      }
    };

    void runSmoke();

    return () => {
      isCancelled = true;
    };
  }, [smokeVariant, visible]);

  useEffect(() => {
    if (!visible || smokeVariant !== 'model-pack-install') {
      return;
    }

    const manifestUrl = smokeModelPackManifestUrl?.trim();
    if (!manifestUrl || modelPackSmokeRunKey === manifestUrl) {
      return;
    }

    let isCancelled = false;
    setModelPackSmokeRunKey(manifestUrl);

    const runSmoke = async () => {
      setModelPackBusyKey(MODEL_PACK_INSTALL_BUSY_KEY);
      setModelPackStatus('Smoke: preparing tiny model-pack install...');
      writeModelPackSmokeResult({
        passed: false,
        status: 'running',
        manifestUrl,
      });

      try {
        const existingInstalled = await loadInstalledModelPacks();
        const firstResult = await installModelPackFromManifestUrl({
          manifestUrl,
          existingInstalled,
          onStatus: (status) => {
            if (!isCancelled) {
              setModelPackStatus(`Smoke: ${status}`);
            }
          },
        });

        if (!isCancelled) {
          setModelPackStatus(`Smoke: first install passed for ${firstResult.installedPack.id}; replacing tiny pack...`);
        }

        const result = await installModelPackFromManifestUrl({
          manifestUrl,
          existingInstalled: firstResult.installed,
          onStatus: (status) => {
            if (!isCancelled) {
              setModelPackStatus(`Smoke replace: ${status}`);
            }
          },
        });
        const packKey = getModelPackKey(result.installedPack);

        for (const file of result.installedPack.files) {
          if (!new File(file.uri).exists) {
            throw new Error(`Installed file "${file.name}" was not written.`);
          }
        }
        const leftoverInstallArtifacts = listModelPackInstallArtifactUris(result.installedPack);
        if (leftoverInstallArtifacts.length > 0) {
          throw new Error(`Model-pack replacement left install artifacts: ${leftoverInstallArtifacts.join(', ')}`);
        }

        await saveInstalledModelPacks(result.installed);
        const compatibility = evaluateInstalledModelPackCompatibility(result.installedPack, modelPackRuntimeEnvironment);
        if (!compatibility.canActivate) {
          throw new Error(`Installed smoke pack is not ready: ${compatibility.reason}`);
        }
        const activation = selectModelPackActivation(
          result.installed,
          modelPackRuntimeEnvironment,
          result.installedPack.feature,
          getNativeBaselineModelPackRuntime(result.installedPack.feature)
        );
        if (activation.status !== 'installed-pack' || !activation.pack || getModelPackKey(activation.pack) !== packKey) {
          throw new Error(`Installed smoke pack was not selected for activation: ${activation.reason}`);
        }

        if (!isCancelled) {
          setInstalledModelPacks(result.installed);
          setModelPackStatus(`Smoke install passed for ${result.installedPack.id}; deleting tiny pack...`);
        }

        deleteInstalledModelPackFiles(result.installedPack);
        const nextInstalled = result.installed.filter((pack) => getModelPackKey(pack) !== packKey);
        await saveInstalledModelPacks(nextInstalled);

        for (const file of result.installedPack.files) {
          if (new File(file.uri).exists) {
            throw new Error(`Deleted file "${file.name}" still exists.`);
          }
        }
        const leftoverDeleteArtifacts = listModelPackInstallArtifactUris(result.installedPack);
        if (leftoverDeleteArtifacts.length > 0) {
          throw new Error(`Model-pack delete left install artifacts: ${leftoverDeleteArtifacts.join(', ')}`);
        }

        if (!isCancelled) {
          setInstalledModelPacks(nextInstalled);
          setModelPackStatus(`Smoke install/delete passed: ${result.installedPack.id} verified and removed.`);
        }
        writeModelPackSmokeResult({
          passed: true,
          status: 'passed',
          manifestUrl,
          packKey,
          bytes: result.installedPack.bytes,
          compatibility: compatibility.status,
          activation: {
            status: activation.status,
            runtime: activation.runtime,
            packKey: activation.pack ? getModelPackKey(activation.pack) : null,
            reason: activation.reason,
          },
          deleted: true,
          replacementClean: true,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Model-pack smoke failed.';
        if (!isCancelled) {
          setModelPackStatus(`Smoke failed: ${message}`);
        }
        writeModelPackSmokeResult({
          passed: false,
          status: 'failed',
          manifestUrl,
          error: message,
        });
      } finally {
        if (!isCancelled) {
          setModelPackBusyKey(null);
        }
      }
    };

    void runSmoke();

    return () => {
      isCancelled = true;
    };
  }, [
    modelPackRuntimeEnvironment,
    modelPackSmokeRunKey,
    smokeModelPackManifestUrl,
    smokeVariant,
    visible,
  ]);

  return (
    <>
      <PopupPanel
        visible={visible}
        onClose={onClose}
        dismissible={!isSaving && !isConfigBusy}
        panelStyle={styles.settingsSheet}
        baseBottomPadding={10}
      >
          {SystemButton ? <SettingsToolbar active={activeSettingsCategory} onChange={setActiveSettingsCategory}
            busy={isSaving || isConfigBusy} onClose={onClose} onSave={() => void handleSave()} /> : <>
          <View style={[styles.sheetHeader, styles.settingsHeader]}>
            <View style={styles.sheetHeaderText}>
              <Text maxFontSizeMultiplier={2} style={styles.sheetTitle}>{t('Settings')}</Text>
            </View>
            <IconButton icon={X} label={t('Close')} onPress={onClose} disabled={isSaving || isConfigBusy} compact />
          </View>

          <SettingsCategoryBar
            active={activeSettingsCategory}
            onChange={setActiveSettingsCategory}
          />
          </>}

          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            key={activeSettingsCategory}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.settingsContent}
          >
            {!settingsContentReady ? (
              <View style={styles.settingsContentLoading}>
                <ActivityIndicator color={theme.accent} />
              </View>
            ) : (
              <>
            {activeSettingsCategory === 'config' && smokeVariant === 'qr-export' && (
              <SettingsSection title={t('Import / Export')}>
                {qrPayload && <QRCodePreview payload={qrPayload} />}
              </SettingsSection>
            )}

            {activeSettingsCategory === 'config' && smokeVariant === 'config-roundtrip' && (
              <SettingsSection title={'Config round-trip smoke'}>
                <Text style={styles.settingsHelp}>
                  {'Exports encrypted settings, imports the prefixed payload, saves it to native storage, reloads it, and writes a redacted result for the iOS simulator smoke.'}
                </Text>
              </SettingsSection>
            )}

            {activeSettingsCategory === 'offline' && smokeVariant === 'model-packs' && (
              <SettingsSection title={'Local model pack preview'}>
                <Text style={styles.settingsHelp}>
                  {'Synthetic installed packs verify ready, fallback, and incompatible model states.'}
                </Text>
                <LocalModelStatusRow
                  icon={Mic}
                  label={t('Active ASR')}
                  detail={modelPackActivationDetail(asrModelPackActivation)}
                />
                <LocalModelStatusRow
                  icon={ScanText}
                  label={t('Active OCR')}
                  detail={modelPackActivationDetail(ocrModelPackActivation)}
                />
                <LocalModelStatusRow
                  icon={Download}
                  label={'Custom packs'}
                  detail={`${installedModelPacks.length} installed · ${readyModelPackCount} ready · ${formatModelPackBytes(installedModelPackBytes)}`}
                />
                {installedModelPacks.map((pack) => {
                  const packKey = getModelPackKey(pack);
                  const compatibility = modelPackCompatibilityByKey.get(packKey)
                    ?? evaluateInstalledModelPackCompatibility(pack, modelPackRuntimeEnvironment);
                  return (
                    <InstalledModelPackRow
                      key={packKey}
                      pack={pack}
                      compatibility={compatibility}
                      busy={false}
                      disabled
                      onDelete={() => undefined}
                    />
                  );
                })}
                {modelPackStatus && <Text style={styles.configStatus}>{modelPackStatus}</Text>}
              </SettingsSection>
            )}

            {activeSettingsCategory === 'offline' && smokeVariant === 'model-pack-install' && (
              <SettingsSection title={'Local model install smoke'}>
                <Text style={styles.settingsHelp}>
                  {'Downloads a tiny local manifest, verifies bytes and SHA-256, stages the pack, checks readiness, then deletes it.'}
                </Text>
                <LocalModelStatusRow
                  icon={Download}
                  label={'Tiny pack'}
                  detail={modelPackBusyKey === MODEL_PACK_INSTALL_BUSY_KEY
                    ? 'Install/delete smoke is running...'
                    : `${installedModelPacks.length} installed · ${readyModelPackCount} ready · ${formatModelPackBytes(installedModelPackBytes)}`}
                />
                <Text style={styles.modelPackRoot} numberOfLines={2}>
                  {modelPackManifestUrl || 'No manifest URL provided.'}
                </Text>
                {modelPackStatus && <Text style={styles.configStatus}>{modelPackStatus}</Text>}
              </SettingsSection>
            )}

            {activeSettingsCategory === 'offline' && smokeVariant === 'local-runtime' && (
              <SettingsSection title={'Native local runtime preview'}>
                <Text style={styles.settingsHelp}>
                  {'Local ASR and Local PP-OCR are selected. These checks load a downloaded model when present and report the native fallback otherwise.'}
                </Text>
                <RuntimeCheckButton
                  icon={Mic}
                  label={t('Check local ASR')}
                  detail={'Loads the selected Whisper or SenseVoice model, or reports the Apple Speech fallback.'}
                  running={false}
                  disabled={false}
                  onPress={() => runLocalRuntimeCheck('asr', checkLocalASRRuntime)}
                />
                <RuntimeCheckButton
                  icon={ScanText}
                  label={t('Check local OCR')}
                  detail={'Loads PP-OCR v6 Small, or reports the Apple Vision fallback.'}
                  running={false}
                  disabled={false}
                  onPress={() => runLocalRuntimeCheck('ocr', checkLocalOCRRuntime)}
                />
              </SettingsSection>
            )}

            {activeSettingsCategory === 'general' && <AppLanguage theme={theme} />}
            {activeSettingsCategory === 'general' && <SettingsSection
              title={t('General AI')}
              help={sentences([t('Choose a chat model for trip ideas, guidance, phrases and translation. Photo translation needs an image-capable model. A local server may forward requests depending on its settings.'), t('Web searches send the query and area to DeepSeek.'), t('On-device AI needs Apple Intelligence enabled on a supported iPhone with iOS 26 or later.')])}
            >
              {visible && <ModelFields settings={draft} onChange={setDraft} />}
            </SettingsSection>}

            {activeSettingsCategory === 'translation' && <SettingsSection
              title={t('Translation model')}
              help={t('Use General AI or connect a separate translation model with its endpoint, API key and model ID. Load the provider catalog or enter a model ID manually. Plain text works with specialized translation models, including Hy-MT3 and TranslateGemma. Structured output is available under More options.')}
            >
              <ChoiceRow
                segmented options={['general', 'custom']}
                labels={{ general: t('General AI'), custom: t('Separate model') }}
                value={hasTranslationOverride(draft) ? 'custom' : 'general'}
                onChange={(mode) => mode === 'general'
                  ? setDraft((current) => normalizeSettings(clearTranslationOverride(current)))
                  : updateTranslation({ provider: 'custom' })}
              />
              {hasTranslationOverride(draft) && <TranslationConnectionFields settings={draft} onChange={setDraft} />}

            </SettingsSection>}

            {activeSettingsCategory === 'speech' && (
            <SettingsSection
              title={t('Speech')}
              help={t('Native uses Apple Speech. Server sends recordings to an OpenAI-compatible audio/transcriptions endpoint. Local runs a downloaded Whisper or SenseVoice model, with Apple Speech as the backup. “auto” listens for the source language.')}
            >
              <ChoiceRow
                segmented options={['web-speech', 'openai-compatible', 'local']}
                labels={{ 'web-speech': t('Native'), 'openai-compatible': t('Server'), local: t('Local') }}
                value={draft.speechRecognition.provider}
                onChange={(provider) => updateSpeech({ provider: provider as SpeechRecognitionProvider })}
              />
              {draft.speechRecognition.provider === 'openai-compatible' && (
                <>
                  <SpeechConnection value={draft.speechRecognition} patch={updateSpeech} />
                </>
              )}
              {draft.speechRecognition.provider === 'local' && (
                <>
                  <ChoiceRow
                    options={['whisper', 'sensevoice']}
                    value={draft.speechRecognition.localEngine || 'whisper'}
                    labels={{ whisper: 'Whisper', sensevoice: 'SenseVoice' }}
                    onChange={(localEngine) => updateSpeech({ localEngine: localEngine as LocalAsrEngine })}
                  />
                  {speechOfflineModels
                    .filter((model) => draft.speechRecognition.localEngine === 'sensevoice'
                      ? model.id === 'sensevoice-small'
                      : model.id === selectedWhisperModelId)
                    .map((model) => {
                      const installed = installedModelPacks.find((pack) => pack.id === model.packId);
                      return (
                        <OfflineModelRow
                          key={model.id}
                          model={model}
                          installed={installed}
                          busy={modelPackBusyKey === model.id}
                          disabled={modelPackBusyKey !== null && modelPackBusyKey !== model.id}
                          onDownload={() => handleInstallOfflineModel(model.id)}
                          onDelete={() => installed && handleDeleteModelPack(installed)}
                        />
                      );
                    })}
                  {draft.speechRecognition.localEngine === 'sensevoice' ? (
                    <>
                      <ChoiceRow
                        options={['auto', 'zh', 'en', 'ja', 'ko', 'yue']}
                        value={draft.speechRecognition.senseVoiceLanguage || 'auto'}
                        labels={{ auto: t('Source language'), zh: t('Chinese'), en: languageName('en'), ja: languageName('ja'), ko: languageName('ko'), yue: languageName('yue') }}
                        onChange={(senseVoiceLanguage) => updateSpeech({ senseVoiceLanguage: senseVoiceLanguage as SenseVoiceLanguage })}
                      />
                      <SettingToggle
                        label={t('SenseVoice ITN')}
                        value={draft.speechRecognition.senseVoiceUseItn ?? true}
                        onValueChange={(senseVoiceUseItn) => updateSpeech({ senseVoiceUseItn })}
                      />
                    </>
                  ) : (
                    <>
                      <Field
                        label={t('Whisper language')}
                        value={draft.speechRecognition.whisperLanguage ?? 'auto'}
                        onChangeText={(whisperLanguage) => updateSpeech({ whisperLanguage })}
                        placeholder={'auto / en / ja / zh'}
                      />
                      {!!whisperHint && <Text style={styles.settingsHelp}>{whisperHint}</Text>}
                      <ChoiceRow
                        options={['transcribe', 'translate']}
                        value={draft.speechRecognition.whisperTask || 'transcribe'}
                        labels={{ transcribe: t('Transcribe'), translate: t('Translate') }}
                        onChange={(whisperTask) => updateSpeech({ whisperTask: whisperTask as WhisperTask })}
                      />
                    </>
                  )}
                  {modelPackStatus && <Text style={styles.configStatus}>{modelPackStatus}</Text>}
                </>
              )}
            </SettingsSection>
            )}

            {activeSettingsCategory === 'image' && (
            <SettingsSection title={t('Image OCR')} help={sentences([t(OCR_HELP), t('Local OCR uses downloaded PP-OCR, with Apple Vision as fallback when the model is unavailable.')])}>
              <OCRFields settings={draft} onChange={setDraft} />
              {draft.imageOCR.provider === 'local-ppocr' && !draft.imageOCR.useGeneralAI && (() => {
                const installed = installedModelPacks.find((pack) => pack.id === ppocrOfflineModel.packId);
                return (
                  <>
                    <OfflineModelRow
                      model={ppocrOfflineModel}
                      installed={installed}
                      busy={modelPackBusyKey === ppocrOfflineModel.id}
                      disabled={modelPackBusyKey !== null && modelPackBusyKey !== ppocrOfflineModel.id}
                      onDownload={() => handleInstallOfflineModel(ppocrOfflineModel.id)}
                      onDelete={() => installed && handleDeleteModelPack(installed)}
                    />
                    {modelPackStatus && <Text style={styles.configStatus}>{modelPackStatus}</Text>}
                  </>
                );
              })()}
            </SettingsSection>
            )}

            {activeSettingsCategory === 'offline' && (
              <>
            <SettingsSection title={t('Offline checks')} help={t('Check local speech and OCR availability for {language}. Results include any native fallback.', { language: languageInText(sourceLang) })}>
              <RuntimeCheckButton
                icon={Mic}
                label={t('Check local ASR')}
                detail={localRuntimeStatuses.asr || ''}
                running={localRuntimeBusy === 'asr'}
                disabled={localRuntimeBusy !== null && localRuntimeBusy !== 'asr'}
                onPress={() => runLocalRuntimeCheck('asr', checkLocalASRRuntime)}
              />
              <RuntimeCheckButton
                icon={ScanText}
                label={t('Check local OCR')}
                detail={localRuntimeStatuses.ocr || ''}
                running={localRuntimeBusy === 'ocr'}
                disabled={localRuntimeBusy !== null && localRuntimeBusy !== 'ocr'}
                onPress={() => runLocalRuntimeCheck('ocr', checkLocalOCRRuntime)}
              />
            </SettingsSection>

            <SettingsSection
              title={t('Local models')}
              help={t('Download pinned files from Hugging Face or import all matching files together. Each model is verified on this device. Models stay out of iCloud settings sync and configuration exports.')}
            >
              <LocalModelStatusRow
                icon={Mic}
                label={t('Active ASR')}
                detail={modelPackActivationDetail(asrModelPackActivation)}
              />
              <LocalModelStatusRow
                icon={ScanText}
                label={t('Active OCR')}
                detail={modelPackActivationDetail(ocrModelPackActivation)}
              />
              <LocalModelStatusRow
                icon={Download}
                label={t('Installed models')}
                detail={[t('{n} installed', { n: installedModelPacks.length }), t('{n} ready', { n: readyModelPackCount }), formatModelPackBytes(installedModelPackBytes)].join(' · ')}
              />
              {[...speechOfflineModels, ppocrOfflineModel].map((model) => {
                const installed = installedModelPacks.find((pack) => pack.id === model.packId);
                return (
                  <OfflineModelRow
                    key={model.id}
                    model={model}
                    installed={installed}
                    busy={modelPackBusyKey === model.id}
                    disabled={modelPackBusyKey !== null && modelPackBusyKey !== model.id}
                    onDownload={() => handleInstallOfflineModel(model.id)}
                    onImport={() => handleInstallOfflineModel(model.id, true)}
                    onDelete={() => installed && handleDeleteModelPack(installed)}
                  />
                );
              })}
              {modelPackStatus && <Text style={styles.configStatus}>{modelPackStatus}</Text>}
            </SettingsSection>
              </>
            )}

            {activeSettingsCategory === 'image' && (
            <SettingsSection
              title={t('VLM image translation')}
              help={t('A VLM translates an image directly. General AI reuses the main model. OCR settings reuse your configured vision model. The legacy Qwen adapter uses its corresponding vision endpoint. Custom uses a dedicated vision model.')}
            >
              <ChoiceRow segmented options={VISION_SOURCES} labels={labels(VISION_LABELS)} value={visionSource(draft.vlm)}
                onChange={mode => updateVLM(selectVisionSource(mode))} />
              <SettingToggle label={t('Show thinking')} value={draft.vlm.enableThinking} onValueChange={(enableThinking) => updateVLM({ enableThinking })} />
              {!draft.vlm.useGeneralAI && !draft.vlm.useCustom && (
                <View style={styles.linkedSettingsPanel}>
                  <Text style={styles.linkedSettingsTitle}>{t('OCR settings used by VLM')}</Text>
                  {['local-ppocr', 'jina'].includes(draft.imageOCR.provider) && <Text style={styles.settingsHelp}>{t('Choose General AI or Custom for direct image translation.')}</Text>}
                  <OCRFields settings={draft} onChange={setDraft} />
                </View>
              )}
              {draft.vlm.useCustom && (
                <>
                  <Field label={t('VLM endpoint')} value={draft.vlm.endpoint || ''} onChangeText={(endpoint) => updateVLM({ endpoint, apiKey: '' })} placeholder={t('Optional custom VLM endpoint')} />
                  <Field label={t('VLM model')} value={draft.vlm.modelName || ''} onChangeText={(modelName) => updateVLM({ modelName })} placeholder={t('Vision model ID')} />
                  <Field label={t('VLM API key')} value={draft.vlm.apiKey || ''} onChangeText={(apiKey) => updateVLM({ apiKey })} secureTextEntry placeholder={t('Optional custom VLM key')} />
                </>
              )}
            </SettingsSection>
            )}

            {activeSettingsCategory === 'config' && (
              <>
            {Platform.OS === 'ios' && <TravelCloudControls disabled={isConfigBusy || isSaving} />}
            <PrivacyControls theme={theme} disabled={isConfigBusy || isSaving} onBusyChange={setIsConfigBusy} onSettingsDeleted={onSettingsDeleted} onCloudDeleted={() => { cloudAction.current++; setCloudSyncEnabled(getMobileSettingsSyncEnabled()); setCloudSyncStatus(getMobileSettingsSyncStatus()); }} />
            <SettingsSection
              title={t('iCloud for settings')}
              help={t('Enabled by default. Includes API keys stored in encrypted iCloud fields. Changes are merged by settings section; the newer edit wins. Sync retries while the app is active and pauses if your iCloud account changes or the cloud copy is deleted. Downloaded model files never sync. Turning this off keeps the current local settings and stops uploading or applying changes.')}
            >
              <SettingToggle
                label={t('Sync settings with iCloud')}
                value={cloudSyncEnabled}
                disabled={Platform.OS !== 'ios' || isConfigBusy || isSaving}
                onValueChange={(enabled) => void handleCloudSyncChange(enabled)}
              />
              <LocalModelStatusRow
                icon={Cloud}
                label={cloudSyncEnabled ? t('Settings sync') : t('Settings sync off')}
                detail={t(cloudSyncStatus.detail)}
              />
            </SettingsSection>

            <SettingsSection
              title={t('Import / Export')}
              help={t('Export creates an encrypted .ttconfig payload compatible with tabitomo Web and Mobile. The password encrypts the payload and is not stored. Trips, footprints, downloaded models and sync preferences are excluded.')}
            >
              <Field
                label={t('Password')} value={configPassword} editable={!isConfigBusy}
                onChangeText={value => { setConfigPassword(value); setConfigStatus(null); }}
                secureTextEntry placeholder={t('Required for export/import')}
              />
              <View style={styles.configActionGrid}>
                <ConfigAction icon={Download} label={t('Export')} onPress={handleExportConfig} disabled={isConfigBusy} />
                <ConfigAction icon={Share2} label={t('Share file')} onPress={handleShareConfigFile} disabled={isConfigBusy} />
                <ConfigAction icon={Copy} label={t('Copy')} onPress={() => {
                  void Clipboard.setStringAsync(configPayload).then(() => setConfigStatus(t('Copied encrypted settings.')))
                    .catch(() => setConfigStatus(t('Clipboard unavailable. Select the text to copy it.')));
                }} disabled={!configPayload || isConfigBusy} />
                <ConfigAction icon={Import} label={t('Paste')} onPress={handlePasteConfig} disabled={isConfigBusy} />
                <ConfigAction icon={Upload} label={t('Import file')} onPress={handleImportConfigFile} disabled={isConfigBusy} />
                <ConfigAction icon={QrCode} label={t('Scan QR')} onPress={() => setShowQrScanner(true)} disabled={isConfigBusy} />
              </View>
              <TextInput
                accessibilityLabel={t('Encrypted config payload')}
                value={configPayload}
                editable={!isConfigBusy} onChangeText={setConfigPayload}
                placeholder={t('Encrypted .ttconfig payload')}
                placeholderTextColor={theme.placeholder}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.payloadInput}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Import pasted payload')}
                style={({ pressed }) => [
                  styles.importPayloadButton,
                  (!configPayload || isConfigBusy) && styles.disabled,
                  pressed && configPayload && !isConfigBusy && styles.buttonPressed,
                ]}
                disabled={!configPayload || isConfigBusy}
                onPress={() => handleImportConfig()}
              >
                <Text style={styles.importPayloadButtonText}>{t('Import pasted payload')}</Text>
              </Pressable>
              {qrPayload && qrPayload === configPayload && <QRCodePreview payload={qrPayload} />}
              {configStatus && <Text style={styles.configStatus}>{configStatus}</Text>}
            </SettingsSection>
              </>
            )}
              </>
            )}
          </ScrollView>

          {saveError && <Text accessibilityRole="alert" style={styles.configStatus}>{saveError}</Text>}
          {!SystemButton && <View style={styles.settingsFooter}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Cancel')}
              style={({ pressed }) => [styles.footerButton, pressed && styles.buttonPressed]}
              disabled={isSaving || isConfigBusy}
              onPress={onClose}
            >
              <Text style={styles.footerButtonText}>{t('Cancel')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Save settings')}
              style={({ pressed }) => [
                styles.footerButtonPrimary,
                styles.settingsSaveButton,
                pressed && styles.buttonPressed,
              ]}
              disabled={isSaving || isConfigBusy}
              onPress={() => void handleSave()}
            >
              <Text style={styles.footerButtonPrimaryText}>{isSaving ? t('Saving…') : t('Save')}</Text>
            </Pressable>
          </View>}
      <QRScannerSheet
        visible={showQrScanner}
        onClose={() => setShowQrScanner(false)}
        onScanned={handleScannedConfig}
        smokeAutoScanPayload={smokeVariant === 'qr-import' ? qrImportSmokePayload || undefined : undefined}
      />
      </PopupPanel>
    </>
  );
}, whileHidden);

function QRCodePreview({ payload }: { payload: string }) {
  const { styles, theme } = useAppTheme();
  const qr = useMemo<QRCodeModel>(() => QRCode.create(payload, { errorCorrectionLevel: 'M' }), [payload]);
  const size = qr.modules.size;
  const quietZone = 4;
  // A level-M export can fill a 177 × 177 matrix. Draw contiguous dark
  // runs in a single path instead of mounting thousands of native views.
  const pixels = useMemo(() => {
    const lines: string[] = [];
    for (let y = 0; y < size; y++) {
      let x = 0;
      while (x < size) {
        if (!qr.modules.data[y * size + x]) { x++; continue; }
        const from = x;
        while (x < size && qr.modules.data[y * size + x]) x++;
        lines.push(`M${from + quietZone} ${y + quietZone}h${x - from}v1h-${x - from}z`);
      }
    }
    return lines.join('');
  }, [qr, size]);
  const viewBoxSize = size + quietZone * 2;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={t('Generated config QR')}
      style={styles.qrPreview}
    >
      <Svg width={220} height={220} viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}>
        <Rect x={0} y={0} width={viewBoxSize} height={viewBoxSize} fill={theme.qrLight} />
        <Path d={pixels} fill={theme.qrDark} />
      </Svg>
      <Text style={styles.qrCaption}>{t('Scan this from web or another device.')}</Text>
    </View>
  );
}

function QRScannerSheet({
  visible,
  onClose,
  onScanned,
  smokeAutoScanPayload,
}: {
  visible: boolean;
  onClose: () => void;
  onScanned: (payload: string) => void | Promise<void>;
  smokeAutoScanPayload?: string;
}) {
  const { styles } = useAppTheme();
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [permissionPending, setPermissionPending] = useState(true);
  // Native barcode events can arrive twice before React commits a state change.
  const accepting = useRef(false);
  const close = () => { accepting.current = false; onClose(); };
  const background = useEffectEvent(close);
  const accept = (payload: string) => {
    if (!visible || !payload || !accepting.current) return;
    accepting.current = false;
    void onScanned(payload);
  };
  const injectFixture = useEffectEvent(accept);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    accepting.current = true;
    setPermissionPending(true);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') background();
    });
    ExpoCamera.requestCameraPermissionsAsync().then(permission => {
      if (active) setPermissionGranted(permission.granted);
    }).catch(() => { if (active) setPermissionGranted(false); })
      .finally(() => { if (active) setPermissionPending(false); });
    return () => {
      active = accepting.current = false;
      subscription.remove();
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || !smokeAutoScanPayload) return;
    const timeout = setTimeout(() => injectFixture(smokeAutoScanPayload), 250);
    return () => clearTimeout(timeout);
  }, [smokeAutoScanPayload, visible]);

  return (
    <PopupPanel visible={visible} onClose={close} panelStyle={styles.qrScannerSheet}>
          <View style={styles.sheetHeader}>
            <View style={styles.sheetHeaderText}>
              <Text maxFontSizeMultiplier={2} style={styles.sheetTitle}>{t('Scan settings QR')}</Text>
            </View>
            <IconButton icon={X} label={t('Close')} onPress={close} compact />
          </View>
          {!visible ? null : permissionPending ? <ActivityIndicator accessibilityLabel={t('Requesting camera access')} /> : permissionGranted ? (
            <View style={styles.cameraShell}>
              <CameraView
                style={styles.cameraPreview}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={(result: BarcodeScanningResult) => accept(result.data)}
              />
              <View style={styles.scanFrame} pointerEvents="none" />
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              <Text style={styles.settingsHelp}>{t('Camera permission is required to import QR settings.')}</Text>
              {Platform.OS === 'ios' && <ConfigAction icon={Settings} label={t('Open device settings')} onPress={() => { void Linking.openSettings().catch(() => Alert.alert(t('Camera access'), t('Allow camera access in iPhone Settings.'))); }} />}
            </View>
          )}
    </PopupPanel>
  );
}

function DeviceQASheet({
  visible,
  settings,
  sourceLang,
  targetLang,
  currentImageUri,
  onClose,
  onImagePrepared,
}: {
  visible: boolean;
  settings: AISettings;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  currentImageUri: string | null;
  onClose: () => void;
  onImagePrepared: (prepared: PreparedImageData) => void;
}) {
  const { styles } = useAppTheme();
  const [statuses, setStatuses] = useState<Partial<Record<DeviceQACheckId, string>>>({});
  const [records, setRecords] = useState<Partial<Record<DeviceQACheckId, DeviceQACheckRecord>>>({});
  const [runningId, setRunningId] = useState<DeviceQACheckId | null>(null);
  const [reportStatus, setReportStatus] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setStatuses({});
      setRecords({});
      setRunningId(null);
      setReportStatus(null);
    }
  }, [visible]);

  const setCheckStatus = (id: DeviceQACheckId, status: string) => {
    setStatuses((current) => ({ ...current, [id]: status }));
  };

  const runCheck = async (id: DeviceQACheckId, task: () => Promise<string>) => {
    setRunningId(id);
    setCheckStatus(id, 'Running...');
    const startedAt = new Date();
    const startedMs = Date.now();
    try {
      const result = await task();
      const finishedAt = new Date();
      const record: DeviceQACheckRecord = {
        outcome: 'passed',
        result,
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        durationMs: Math.max(0, Date.now() - startedMs),
      };
      setRecords((current) => ({ ...current, [id]: record }));
      setCheckStatus(id, result);
    } catch (error) {
      const result = error instanceof Error ? error.message : 'Check failed.';
      const finishedAt = new Date();
      const record: DeviceQACheckRecord = {
        outcome: 'failed',
        result,
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        durationMs: Math.max(0, Date.now() - startedMs),
      };
      setRecords((current) => ({ ...current, [id]: record }));
      setCheckStatus(id, result);
    } finally {
      setRunningId(null);
    }
  };

  const permissionStatus = (permission: { granted: boolean; status?: string }) => (
    permission.granted ? `Granted${permission.status ? ` (${permission.status})` : ''}` : `Not granted${permission.status ? ` (${permission.status})` : ''}`
  );

  const redactProviderCheckMessage = (message: string) => {
    const secretValues = [
      settings.apiKey,
      settings.endpoint,
      settings.generalAI.apiKey,
      settings.generalAI.endpoint,
      settings.speechRecognition.apiKey,
      settings.speechRecognition.endpoint,
      settings.imageOCR.apiKey,
      settings.imageOCR.endpoint,
      settings.vlm.apiKey,
      settings.vlm.endpoint,
      SMOKE_IMAGE_URI,
      DEVICE_QA_PROVIDER_IMAGE_URI,
      DEVICE_QA_PROVIDER_SPEECH_AUDIO_FILE_NAME,
    ].filter((value): value is string => Boolean(value && value.trim().length > 0));

    const redacted = secretValues.reduce(
      (current, value) => current.split(value).join('[redacted]'),
      message
    );

    return redacted.replace(/file:\/\/[^\s"')]+/g, '[local-file-uri]');
  };

  const runProviderTask = async <T,>(task: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);

    try {
      return await task(controller.signal);
    } finally {
      clearTimeout(timeout);
    }
  };

  const collectStream = async (stream: AsyncIterable<string>) => {
    let text = '';
    for await (const chunk of stream) {
      text += chunk;
    }
    return text.trim();
  };

  const runTextProviderCheck = async () => {
    const hasTranslationProvider = Boolean(
      hasProviderConnection(settings)
    ) || hasGeneralAISettings(settings);
    const hasGeneralProvider = hasGeneralAISettings(settings);

    if (!hasTranslationProvider) {
      throw new Error('Translation provider is not configured.');
    }
    if (!hasGeneralProvider) {
      throw new Error('General AI provider is required for Explanation, Quick Q&A, and furigana.');
    }

    try {
      const translationTarget = targetLang === 'ja' ? 'en' : targetLang;
      const translation = await runProviderTask((signal) => (
        translateText('駅はどこですか', 'ja', translationTarget, settings, signal)
      ));
      const explanation = await runProviderTask((signal) => (
        collectStream(explainTextStream('駅はどこですか', 'ja', targetLang, settings, signal))
      ));
      const qa = await runProviderTask((signal) => (
        collectStream(answerQuestionStream('How do I ask where the station is?', 'en', targetLang, settings, signal))
      ));
      const furigana = await runProviderTask((signal) => (
        annotateJapaneseFurigana('駅はどこですか', settings, signal)
      ));

      const checks = {
        translation: translation.trim().length >= 2,
        explanation: explanation.trim().length >= 8,
        qa: qa.trim().length >= 8,
        furiganaText: furigana.map((token) => token.text).join('') === '駅はどこですか',
        furiganaReadings: hasFuriganaReadings(furigana),
      };
      const failed = Object.entries(checks)
        .filter(([, passed]) => !passed)
        .map(([name]) => name);

      if (failed.length > 0) {
        throw new Error(`Provider text check failed: ${failed.join(', ')}.`);
      }

      return [
        'Provider text passed',
        `translation=${translation.trim().length} chars`,
        `explanation=${explanation.trim().length} chars`,
        `qa=${qa.trim().length} chars`,
        `furigana=${furigana.length} tokens`,
      ].join('; ');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Provider text check failed.';
      throw new Error(redactProviderCheckMessage(message));
    }
  };

  const hasVLMProvider = () => {
    if (settings.vlm.useGeneralAI) {
      return hasGeneralAISettings(settings);
    }
    if (settings.vlm.useCustom) {
      return Boolean(hasProviderConnection(settings.vlm));
    }
    if (settings.imageOCR.useGeneralAI) {
      return hasGeneralAISettings(settings);
    }
    return settings.imageOCR.provider !== 'local-ppocr' && settings.imageOCR.provider !== 'jina'
      && Boolean(hasProviderConnection(settings.imageOCR));
  };

  const hasCloudOCRProvider = () => {
    if (settings.imageOCR.useGeneralAI) {
      return hasGeneralAISettings(settings);
    }
    return settings.imageOCR.provider !== 'local-ppocr'
      && Boolean(hasProviderConnection(settings.imageOCR));
  };

  const runImageProviderCheck = async () => {
    const hasTranslationProvider = Boolean(
      hasProviderConnection(settings)
    ) || hasGeneralAISettings(settings);

    if (!hasVLMProvider()) {
      throw new Error('VLM provider is not configured for image translation.');
    }
    if (!hasCloudOCRProvider()) {
      throw new Error('Cloud OCR provider is not configured. Local Vision/PP-OCR is covered by the Vision OCR check.');
    }
    if (!hasTranslationProvider) {
      throw new Error('Translation provider is required for OCR-line translation.');
    }

    try {
      const imageTargetLang = targetLang === 'en' ? 'ja' : targetLang;
      const vlm = await runProviderTask((signal) => (
        collectStream(streamTranslateImageWithVLM(DEVICE_QA_PROVIDER_IMAGE_URI, 'en', imageTargetLang, settings, signal))
      ));
      const ocrLines = await runProviderTask((signal) => (
        performOCR(DEVICE_QA_PROVIDER_IMAGE_URI, settings, signal)
      ));
      const firstOcrText = ocrLines[0]?.text.trim() || '';
      if (!firstOcrText) {
        throw new Error('Cloud OCR returned no text for the generated CAFE image.');
      }
      const firstTranslation = await runProviderTask((signal) => (
        translateText(firstOcrText, 'en', imageTargetLang, settings, signal)
      ));

      const checks = {
        vlm: vlm.trim().length >= 2,
        ocrLines: ocrLines.length > 0,
        firstOcrText: firstOcrText.length > 0,
        ocrLineTranslation: firstTranslation.trim().length >= 1,
      };
      const failed = Object.entries(checks)
        .filter(([, passed]) => !passed)
        .map(([name]) => name);

      if (failed.length > 0) {
        throw new Error(`Provider image check failed: ${failed.join(', ')}.`);
      }

      return [
        'Provider image passed',
        `vlm=${vlm.trim().length} chars`,
        `ocr=${ocrLines.length} lines`,
        `ocrLineTranslation=${firstTranslation.trim().length} chars`,
      ].join('; ');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Provider image check failed.';
      throw new Error(redactProviderCheckMessage(message));
    }
  };

  const runSpeechProviderCheck = async () => {
    if (settings.speechRecognition.provider === 'local') {
      throw new Error('Cloud speech provider is required. Local Apple Speech is covered by the Apple Speech and On-device ASR checks.');
    }

    const { endpoint, apiKey } = getSpeechConnection(settings);

    if (!apiKey && !isLocalProviderEndpoint(endpoint)) {
      throw new Error('Speech API key is not configured.');
    }
    if (!endpoint) {
      throw new Error('Speech API endpoint is not configured.');
    }

    try {
      const audioFile = new File(Paths.cache, DEVICE_QA_PROVIDER_SPEECH_AUDIO_FILE_NAME);
      audioFile.create({ overwrite: true });
      audioFile.write(createSyntheticSpeechWav());

      const transcript = await runProviderTask((signal) => (
        transcribeAudioFile(audioFile, settings, signal)
      ));

      return [
        'Provider speech upload passed',
        `provider=${settings.speechRecognition.provider}`,
        `transcript=${transcript.trim().length} chars`,
      ].join('; ');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Provider speech check failed.';
      throw new Error(redactProviderCheckMessage(message));
    }
  };

  const runLocalASRModelCheck = async () => {
    if (Platform.OS !== 'ios') {
      throw new Error('Local ASR model inference requires an iOS native build.');
    }
    const modelId = getSelectedLocalASRModelId(settings);
    const installed = await loadInstalledModelPacks();
    const pack = getReadyInstalledModelPackById(installed, modelId);
    if (!pack) {
      throw new Error(`Download ${modelId === 'whisper-base' ? 'Whisper Base' : 'SenseVoice Small'} before running this check.`);
    }

    await validateNativeLocalModelPackAsync(modelId, pack.rootUri);
    const audioFile = new File(Paths.cache, 'tabitomo-device-qa-local-asr.wav');
    audioFile.create({ overwrite: true });
    audioFile.write(createSyntheticSpeechWav());
    const result = await transcribeWithNativeLocalModelAsync(
      audioFile.uri,
      modelId,
      pack.rootUri,
      modelId === 'sensevoice-small'
        ? {
            language: settings.speechRecognition.senseVoiceLanguage || 'auto',
            useInverseTextNormalization: settings.speechRecognition.senseVoiceUseItn ?? true,
          }
        : {
            language: normalizeWhisperLanguage(settings.speechRecognition.whisperLanguage),
            task: settings.speechRecognition.whisperTask || 'transcribe',
          }
    );
    return `${modelId} inference completed with ${result.runtime}; transcript=${result.text.trim().length} chars; native=${result.durationMs} ms.`;
  };

  const runLocalOCRModelCheck = async () => {
    if (Platform.OS !== 'ios') {
      throw new Error('Local PP-OCR inference requires an iOS native build.');
    }
    if (!currentImageUri || currentImageUri.startsWith('data:')) {
      throw new Error('Capture or import a device image before running PP-OCR.');
    }
    const installed = await loadInstalledModelPacks();
    const pack = getReadyInstalledModelPackById(installed, 'ppocr-v6-small');
    if (!pack) {
      throw new Error('Download PP-OCR v6 Small before running this check.');
    }

    await validateNativeLocalModelPackAsync('ppocr-v6-small', pack.rootUri);
    const result = await recognizeTextWithNativePPOCRAsync(currentImageUri, 'ppocr-v6-small', pack.rootUri);
    return `ppocr-v6-small inference completed with ${result.runtime}; lines=${result.items.length}; native=${result.durationMs} ms.`;
  };

  const prepareImageFromPicker = async (source: 'camera' | 'library') => {
    const result = source === 'camera'
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.9,
          base64: false,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 1,
          base64: false,
        });

    if (result.canceled || !result.assets[0]) {
      return 'Cancelled.';
    }

    const prepared = await preparePhoto(result.assets[0]);
    onImagePrepared(prepared);
    return `Image ready: ${prepared.size.width}x${prepared.size.height}.`;
  };

  const runSettingsStorageCheck = async () => {
    const previousSettings = await loadMobileSettings();
    const expected = normalizeSettings({
      ...DEFAULT_SETTINGS,
      generalAI: {
        ...DEFAULT_SETTINGS.generalAI,
        endpoint: 'https://device-qa-general.example.test/v1',
        modelName: 'device-qa-general',
        apiKey: 'device-qa-general-key',
      },
      provider: 'custom',
      endpoint: 'https://device-qa-translation.example.test/v1',
      modelName: 'device-qa-translation',
      apiKey: 'device-qa-translation-key',
      translation: {
        ...DEFAULT_SETTINGS.translation,
        outputMode: 'plain',
      },
      speechRecognition: {
        ...DEFAULT_SETTINGS.speechRecognition,
        provider: 'openai-compatible',
        endpoint: 'https://device-qa-speech.example.test/v1',
        modelName: 'device-qa-speech',
        apiKey: 'device-qa-speech-key',
      },
      imageOCR: {
        ...DEFAULT_SETTINGS.imageOCR,
        provider: 'custom',
        useGeneralAI: false,
        endpoint: 'https://device-qa-ocr.example.test/v1',
        modelName: 'device-qa-ocr',
        apiKey: 'device-qa-ocr-key',
      },
      vlm: {
        ...DEFAULT_SETTINGS.vlm,
        useGeneralAI: false,
        useCustom: true,
        endpoint: 'https://device-qa-vlm.example.test/v1',
        modelName: 'device-qa-vlm',
        apiKey: 'device-qa-vlm-key',
        enableThinking: true,
      },
    });
    let shouldRestore = false;

    try {
      await saveMobileSettings(expected);
      shouldRestore = true;

      const loaded = await loadMobileSettings();
      if (!loaded) {
        throw new Error('SecureStore returned no settings after save.');
      }

      const checks = {
        generalAI: loaded.generalAI.endpoint === expected.generalAI.endpoint
          && loaded.generalAI.modelName === expected.generalAI.modelName
          && loaded.generalAI.apiKey === expected.generalAI.apiKey,
        translation: loaded.provider === expected.provider
          && loaded.endpoint === expected.endpoint
          && loaded.modelName === expected.modelName
          && loaded.apiKey === expected.apiKey
          && loaded.translation.outputMode === expected.translation.outputMode,
        speech: loaded.speechRecognition.provider === expected.speechRecognition.provider
          && loaded.speechRecognition.endpoint === expected.speechRecognition.endpoint
          && loaded.speechRecognition.modelName === expected.speechRecognition.modelName
          && loaded.speechRecognition.apiKey === expected.speechRecognition.apiKey,
        imageOCR: loaded.imageOCR.provider === expected.imageOCR.provider
          && loaded.imageOCR.endpoint === expected.imageOCR.endpoint
          && loaded.imageOCR.modelName === expected.imageOCR.modelName
          && loaded.imageOCR.apiKey === expected.imageOCR.apiKey,
        vlm: loaded.vlm.useCustom === expected.vlm.useCustom
          && loaded.vlm.endpoint === expected.vlm.endpoint
          && loaded.vlm.modelName === expected.vlm.modelName
          && loaded.vlm.apiKey === expected.vlm.apiKey
          && loaded.vlm.enableThinking === expected.vlm.enableThinking,
      };
      const failed = Object.entries(checks)
        .filter(([, passed]) => !passed)
        .map(([name]) => name);

      if (failed.length > 0) {
        throw new Error(`SecureStore round-trip mismatch: ${failed.join(', ')}.`);
      }

      return 'SecureStore settings round-trip passed; previous settings restored.';
    } finally {
      if (shouldRestore) {
        if (previousSettings) {
          await saveMobileSettings(previousSettings);
        } else {
          await deleteMobileSettings();
        }
      }
    }
  };

  const runICloudSettingsCheck = async () => {
    if (Platform.OS !== 'ios') {
      throw new Error('CloudKit settings sync requires a native iOS build.');
    }

    await saveMobileSettings(settings);
    const loaded = await loadMobileSettings();
    const syncStatus = await refreshMobileSettingsSyncStatus();
    if (!loaded) {
      throw new Error('No settings were returned after the iCloud sync round-trip.');
    }
    if (syncStatus.state !== 'synced') {
      throw new Error(syncStatus.detail);
    }
    return 'Private CloudKit settings sync passed; encrypted payload is up to date.';
  };

  const runModelPackStorageCheck = async () => {
    const previousInstalled = await loadInstalledModelPacks();
    const stamp = Date.now();
    const packId = `device-qa-tiny-${stamp}`;
    const fileName = 'device-qa-model.txt';
    const content = `tabitomo device qa model pack\n${stamp}\n`;
    const bytes = Uint8Array.from(Array.from(content).map((character) => character.charCodeAt(0)));
    const manifest: ModelPackManifest = {
      schemaVersion: 1,
      packs: [
        {
          id: packId,
          feature: 'ocr',
          runtime: 'server-fallback',
          version: '2026.07.device-qa',
          minAppVersion: TABITOMO_APP_VERSION,
          bytes: bytes.byteLength,
          license: 'Device QA fixture',
          label: 'Device QA Tiny Pack',
          description: 'Tiny local model-pack fixture used to verify real-device file storage and metadata persistence.',
          files: [
            {
              name: fileName,
              url: 'device-qa://tiny-model.txt',
              sha256: sha256Utf8Hex(content),
              bytes: bytes.byteLength,
            },
          ],
        },
      ],
    };
    let installedPack: InstalledModelPack | null = null;

    try {
      const result = await installModelPackFromBytes({
        manifest,
        existingInstalled: previousInstalled,
        fileBytes: {
          [fileName]: bytes,
        },
        onStatus: (status) => setCheckStatus('model-pack-storage', status),
      });
      installedPack = result.installedPack;
      await saveInstalledModelPacks(result.installed);

      const reloaded = await loadInstalledModelPacks();
      const persisted = reloaded.find((pack) => getModelPackKey(pack) === getModelPackKey(result.installedPack));
      if (!persisted) {
        throw new Error('Installed model-pack metadata was not persisted.');
      }

      const missingFiles = persisted.files
        .filter((file) => !new File(file.uri).exists)
        .map((file) => file.name);
      if (missingFiles.length > 0) {
        throw new Error(`Installed model-pack files are missing: ${missingFiles.join(', ')}.`);
      }

      const leftoverInstallArtifacts = listModelPackInstallArtifactUris(persisted);
      if (leftoverInstallArtifacts.length > 0) {
        throw new Error(`Model-pack install left staging artifacts: ${leftoverInstallArtifacts.length}.`);
      }

      deleteInstalledModelPackFiles(persisted);
      await saveInstalledModelPacks(previousInstalled);

      const deletedFiles = persisted.files
        .filter((file) => new File(file.uri).exists)
        .map((file) => file.name);
      if (deletedFiles.length > 0) {
        throw new Error(`Model-pack delete left files: ${deletedFiles.join(', ')}.`);
      }

      const leftoverDeleteArtifacts = listModelPackInstallArtifactUris(persisted);
      if (leftoverDeleteArtifacts.length > 0) {
        throw new Error(`Model-pack delete left staging artifacts: ${leftoverDeleteArtifacts.length}.`);
      }

      return `Model-pack storage round-trip passed: ${persisted.id}, ${getInstalledModelPackBytes([persisted])} bytes.`;
    } finally {
      if (installedPack) {
        try {
          deleteInstalledModelPackFiles(installedPack);
        } catch {
          // Best-effort cleanup; the report captures the original failure.
        }
      }
      await saveInstalledModelPacks(previousInstalled);
    }
  };

  const checks: Array<{
    id: DeviceQACheckId;
    label: string;
    detail: string;
    icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
    task: () => Promise<string>;
  }> = [
    {
      id: 'secure-settings',
      label: 'Settings storage',
      detail: 'SecureStore round-trip',
      icon: Settings,
      task: runSettingsStorageCheck,
    },
    {
      id: 'icloud-settings',
      label: 'iCloud settings',
      detail: 'Private CloudKit sync',
      icon: Cloud,
      task: runICloudSettingsCheck,
    },
    {
      id: 'provider-text',
      label: 'Provider text',
      detail: 'Translation / tutor / Q&A',
      icon: Languages,
      task: runTextProviderCheck,
    },
    {
      id: 'provider-image',
      label: 'Provider image',
      detail: 'VLM / OCR / line translate',
      icon: ImageIcon,
      task: runImageProviderCheck,
    },
    {
      id: 'provider-speech',
      label: 'Provider speech',
      detail: 'Cloud ASR upload',
      icon: Mic,
      task: runSpeechProviderCheck,
    },
    {
      id: 'tts',
      label: 'TTS',
      detail: 'expo-speech output',
      icon: Volume2,
      task: async () => {
        await Speech.stop();
        Speech.speak('tabitomo device QA', {
          language: speechLocale(sourceLang),
          rate: 0.95,
        });
        return `Started speech synthesis with ${speechLocale(sourceLang)}.`;
      },
    },
    {
      id: 'mic-permission',
      label: 'Mic',
      detail: 'recording permission',
      icon: Mic,
      task: async () => permissionStatus(await requestRecordingPermissionsAsync()),
    },
    {
      id: 'speech-permission',
      label: 'Apple Speech',
      detail: 'permission and locale',
      icon: MessageCircle,
      task: async () => {
        if (Platform.OS !== 'ios') {
          return 'Apple Speech is available only in an iOS native build.';
        }
        const locale = speechLocale(sourceLang);
        const authorization = await requestNativeSpeechAuthorizationAsync();
        const available = await isNativeSpeechAvailableAsync(locale);
        return `${authorization.granted ? 'Authorized' : `Not authorized (${authorization.status})`}; ${available ? 'available' : 'unavailable'} for ${locale}.`;
      },
    },
    {
      id: 'on-device-speech',
      label: 'On-device ASR',
      detail: 'local provider path',
      icon: ScanText,
      task: async () => {
        if (Platform.OS !== 'ios') {
          return 'On-device Speech is available only in an iOS native build.';
        }
        const locale = speechLocale(sourceLang);
        const available = await isNativeOnDeviceSpeechAvailableAsync(locale);
        return `${available ? 'Available' : 'Unavailable'} for ${locale}.`;
      },
    },
    {
      id: 'local-asr-runtime',
      label: 'Local ASR model',
      detail: 'sherpa-onnx inference',
      icon: Mic,
      task: runLocalASRModelCheck,
    },
    {
      id: 'local-ocr-runtime',
      label: 'PP-OCR model',
      detail: 'ONNX Runtime inference',
      icon: ScanText,
      task: runLocalOCRModelCheck,
    },
    {
      id: 'model-pack-storage',
      label: 'Model pack',
      detail: 'tiny install/delete',
      icon: Download,
      task: runModelPackStorageCheck,
    },
    {
      id: 'camera-permission',
      label: 'Camera',
      detail: 'photo capture permission',
      icon: Camera,
      task: async () => permissionStatus(await ImagePicker.requestCameraPermissionsAsync()),
    },
    {
      id: 'qr-camera-permission',
      label: 'QR Camera',
      detail: 'scanner permission',
      icon: QrCode,
      task: async () => permissionStatus(await ExpoCamera.requestCameraPermissionsAsync()),
    },
    {
      id: 'photo-permission',
      label: 'Photos',
      detail: 'library permission',
      icon: ImageIcon,
      task: async () => permissionStatus(await ImagePicker.requestMediaLibraryPermissionsAsync()),
    },
    {
      id: 'capture-image',
      label: 'Capture',
      detail: 'camera image path',
      icon: Camera,
      task: async () => prepareImageFromPicker('camera'),
    },
    {
      id: 'pick-image',
      label: 'Album',
      detail: 'photo import path',
      icon: Upload,
      task: async () => prepareImageFromPicker('library'),
    },
    {
      id: 'vision-ocr',
      label: 'Vision OCR',
      detail: 'local OCR module',
      icon: ScanText,
      task: async () => {
        if (Platform.OS !== 'ios') {
          return 'Vision OCR is available only in an iOS native build.';
        }
        if (!await isNativeVisionAvailableAsync()) {
          return 'Native Vision module is not available in this build.';
        }
        if (!currentImageUri || currentImageUri.startsWith('data:')) {
          return 'Capture or import a device image first.';
        }
        const lines = await recognizeTextInImageAsync(currentImageUri, sourceLang);
        return lines.length
          ? `Detected ${lines.length} line${lines.length === 1 ? '' : 's'}: ${lines.map((line) => line.text).join(' / ').slice(0, 96)}`
          : 'No text detected.';
      },
    },
    {
      id: 'share-file',
      label: 'Share',
      detail: 'native share sheet',
      icon: Share2,
      task: async () => {
        const file = new File(Paths.cache, 'tabitomo-device-qa.txt');
        file.create({ overwrite: true });
        file.write(`tabitomo device QA\n${new Date().toISOString()}\n`);
        if (!await Sharing.isAvailableAsync()) {
          return 'Sharing is unavailable in this runtime.';
        }
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/plain',
          UTI: 'public.plain-text',
          dialogTitle: 'tabitomo device QA',
        });
        return 'Share sheet opened.';
      },
    },
    {
      id: 'import-file',
      label: 'Import',
      detail: 'document picker',
      icon: Import,
      task: async () => {
        const result = await DocumentPicker.getDocumentAsync({
          type: ['text/plain', 'application/octet-stream', '*/*'],
          copyToCacheDirectory: true,
          multiple: false,
          base64: false,
        });
        if (result.canceled || !result.assets[0]) {
          return 'Cancelled.';
        }
        return `Selected ${result.assets[0].name || 'file'}.`;
      },
    },
  ];

  const buildDeviceQAReport = () => {
    const report = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      app: {
        name: 'tabitomo',
        version: TABITOMO_APP_VERSION,
        bundleIdentifier: TABITOMO_BUNDLE_IDENTIFIER,
        buildNumber: TABITOMO_BUILD_NUMBER,
        buildSource: TABITOMO_BUILD_SOURCE,
      },
      runtime: {
        platform: Platform.OS,
        platformVersion: String(Platform.Version ?? 'unknown'),
        isPhysicalDevice: Device.isDevice === true,
        isSimulator: Device.isDevice !== true,
        deviceModel: Device.modelName || 'unknown',
        deviceType: deviceTypeLabel(Device.deviceType),
        osName: Device.osName || 'unknown',
        osVersion: Device.osVersion || String(Platform.Version ?? 'unknown'),
        sourceLanguage: sourceLang,
      },
      imageState: {
        hasPreparedImage: Boolean(currentImageUri),
        imageKind: currentImageUri
          ? currentImageUri.startsWith('data:')
            ? 'data-uri'
            : 'local-file'
          : 'none',
      },
      privacy: {
        redacted: true,
        note: 'Provider credentials, imported config payloads, provider response bodies, and image/file URIs are intentionally omitted.',
      },
      checks: checks.map((check) => {
        const record = records[check.id];
        return {
          id: check.id,
          label: check.label,
          status: record ? 'recorded' : 'pending',
          outcome: record?.outcome || null,
          result: record?.result || 'Pending',
          startedAt: record?.startedAt || null,
          finishedAt: record?.finishedAt || null,
          durationMs: record?.durationMs ?? null,
        };
      }),
    };

    return JSON.stringify(report, null, 2);
  };

  const copyDeviceQAReport = async () => {
    try {
      await Clipboard.setStringAsync(buildDeviceQAReport());
      setReportStatus('Redacted QA report copied.');
    } catch (error) {
      setReportStatus(error instanceof Error ? error.message : 'Could not copy QA report.');
    }
  };

  const shareDeviceQAReport = async () => {
    try {
      const payload = buildDeviceQAReport();
      const file = new File(Paths.cache, DEVICE_QA_REPORT_FILE_NAME);
      file.create({ overwrite: true });
      file.write(payload);

      if (!await Sharing.isAvailableAsync()) {
        await Clipboard.setStringAsync(payload);
        setReportStatus('Sharing is unavailable here. Redacted report was copied instead.');
        return;
      }

      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        UTI: 'public.json',
        dialogTitle: 'tabitomo iOS Device QA report',
      });
      setReportStatus('Redacted QA report is ready to share.');
    } catch (error) {
      setReportStatus(error instanceof Error ? error.message : 'Could not share QA report.');
    }
  };

  return (
    <PopupPanel visible={visible} onClose={onClose} panelStyle={styles.deviceQASheet}>
          <View style={styles.sheetHeader}>
            <View style={styles.sheetHeaderText}>
              <Text maxFontSizeMultiplier={2} style={styles.sheetTitle}>iOS Device QA</Text>
              <Text style={styles.sheetSubtitle}>Run on a real iPhone before release candidate sign-off.</Text>
            </View>
            <IconButton icon={X} label="Close" onPress={onClose} compact />
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.deviceQAContent}>
            {checks.map((check) => (
              <DeviceQACheckButton
                key={check.id}
                icon={check.icon}
                label={check.label}
                detail={check.detail}
                status={statuses[check.id]}
                running={runningId === check.id}
                disabled={runningId !== null && runningId !== check.id}
                onPress={() => runCheck(check.id, check.task)}
              />
            ))}
            <SettingsSection title="QA report">
              <Text style={styles.settingsHelp}>
                Export a redacted JSON report after running real-device checks. Credentials, imported config payloads, and local image/file URIs are omitted.
              </Text>
              <View style={styles.configActionGrid}>
                <ConfigAction
                  icon={Copy}
                  label="Copy report"
                  onPress={copyDeviceQAReport}
                  disabled={runningId !== null}
                />
                <ConfigAction
                  icon={Share2}
                  label="Share report"
                  onPress={shareDeviceQAReport}
                  disabled={runningId !== null}
                />
              </View>
              {reportStatus && <Text style={styles.configStatus}>{reportStatus}</Text>}
            </SettingsSection>
          </ScrollView>
          <View style={styles.settingsFooter}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close device QA"
              style={({ pressed }) => [styles.footerButtonPrimary, pressed && styles.buttonPressed]}
              onPress={onClose}
            >
              <Text style={styles.footerButtonPrimaryText}>Done</Text>
            </Pressable>
          </View>
    </PopupPanel>
  );
}

function DeviceQACheckButton({
  icon: Icon,
  label,
  detail,
  status,
  running,
  disabled,
  onPress,
}: {
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  label: string;
  detail: string;
  status?: string;
  running: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { styles, theme } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Run ${label} device QA`}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.deviceQACheck,
        disabled && styles.disabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      <View style={styles.deviceQACheckIcon}>
        {running
          ? <ActivityIndicator size="small" color={theme.accentStrong} />
          : <Icon size={18} color={theme.accentStrong} strokeWidth={2.5} />}
      </View>
      <View style={styles.deviceQACheckText}>
        <Text style={styles.deviceQACheckTitle}>{label}</Text>
        <Text style={styles.deviceQACheckDetail}>{status || detail}</Text>
      </View>
      <Check size={16} color={status && !running ? theme.secondaryAccent : theme.subtleText} strokeWidth={2.5} />
    </Pressable>
  );
}

function RuntimeCheckButton({
  icon: Icon,
  label,
  detail,
  running,
  disabled,
  onPress,
}: {
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  label: string;
  detail: string;
  running: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { styles, theme } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.runtimeCheck,
        disabled && styles.disabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      <View style={styles.runtimeCheckIcon}>
        {running
          ? <ActivityIndicator size="small" color={theme.accentStrong} />
          : <Icon size={17} color={theme.accentStrong} strokeWidth={2.5} />}
      </View>
      <View style={styles.runtimeCheckText}>
        <Text style={styles.runtimeCheckTitle}>{label}</Text>
        {!!detail && <Text style={styles.runtimeCheckDetail}>{detail}</Text>}
      </View>
    </Pressable>
  );
}

function LocalModelStatusRow({
  icon: Icon,
  label,
  detail,
}: {
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  label: string;
  detail: string;
}) {
  const { styles, theme } = useAppTheme();

  return (
    <View style={styles.runtimeCheck}>
      <View style={styles.runtimeCheckIcon}>
        <Icon size={17} color={theme.accentStrong} strokeWidth={2.5} />
      </View>
      <View style={styles.runtimeCheckText}>
        <Text style={styles.runtimeCheckTitle}>{label}</Text>
        <Text style={styles.runtimeCheckDetail}>{detail}</Text>
      </View>
    </View>
  );
}

const modelPackCompatibilityLabel = (compatibility: ModelPackCompatibility): string => {
  switch (compatibility.status) {
    case 'ready':
      return t('Ready');
    case 'needs-runtime':
      return t('Needs runtime');
    case 'unsupported-ios':
    case 'unsupported-platform':
    case 'unsupported-app-version':
      return t('Unsupported');
    case 'invalid-install':
      return t('Invalid install');
  }
};

const modelPackActivationDetail = (activation: ModelPackActivation): string => {
  if (activation.status === 'installed-pack' && activation.pack) {
    return activation.pack.label || activation.pack.id;
  }
  if (activation.status === 'native-baseline') {
    return activation.reason;
  }
  if (activation.status === 'no-compatible-pack') {
    return activation.reason;
  }
  return activation.reason;
};

function InstalledModelPackRow({
  pack,
  compatibility,
  busy,
  disabled,
  onDelete,
}: {
  pack: InstalledModelPack;
  compatibility: ModelPackCompatibility;
  busy: boolean;
  disabled: boolean;
  onDelete: () => void;
}) {
  const { styles, theme } = useAppTheme();
  const StatusIcon = compatibility.canActivate ? Check : Download;

  return (
    <View style={styles.modelPackRow}>
      <View style={styles.runtimeCheckIcon}>
        <StatusIcon size={17} color={theme.accentStrong} strokeWidth={2.5} />
      </View>
      <View style={styles.runtimeCheckText}>
        <Text style={styles.runtimeCheckTitle}>{pack.label || pack.id}</Text>
        <Text style={styles.runtimeCheckDetail}>
          {modelPackCompatibilityLabel(compatibility)}: {compatibility.reason} · {pack.runtime} · {pack.version} · {formatModelPackBytes(pack.bytes)}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Delete {name}', { name: pack.label || pack.id })}
        onPress={onDelete}
        disabled={disabled}
        style={({ pressed }) => [
          styles.modelPackDelete,
          disabled && styles.disabled,
          pressed && !disabled && styles.buttonPressed,
        ]}
      >
        {busy
          ? <ActivityIndicator size="small" color={theme.accentStrong} />
          : <Eraser size={16} color={theme.accentStrong} strokeWidth={2.5} />}
      </Pressable>
    </View>
  );
}

function OfflineModelRow({
  model,
  installed,
  busy,
  disabled,
  onDownload,
  onImport,
  onDelete,
}: {
  model: OfflineModelDefinition;
  installed?: InstalledModelPack;
  busy: boolean;
  disabled: boolean;
  onDownload: () => void;
  onImport?: () => void;
  onDelete: () => void;
}) {
  const { styles, theme } = useAppTheme();
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.modelPackRow}>
        <View style={styles.runtimeCheckIcon}>
          {installed
            ? <Check size={17} color={theme.accentStrong} strokeWidth={2.5} />
            : <Download size={17} color={theme.accentStrong} strokeWidth={2.5} />}
        </View>
        <View style={styles.runtimeCheckText}>
          <Text style={styles.runtimeCheckTitle}>{model.label}</Text>
          <Text style={styles.runtimeCheckDetail}>
            {installed
              ? [t('Installed'), formatModelPackBytes(installed.bytes)].join(' · ')
              : t(model.description)}
          </Text>
        </View>
        <View style={styles.offlineModelActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={installed ? t('Update {name}', { name: model.label }) : t('Download {name}', { name: model.label })}
            onPress={onDownload}
            disabled={disabled || busy}
            style={({ pressed }) => [
              styles.modelPackDelete,
              disabled && styles.disabled,
              pressed && !disabled && styles.buttonPressed,
            ]}
          >
            {busy
              ? <ActivityIndicator size="small" color={theme.accentStrong} />
              : <Download size={16} color={theme.accentStrong} strokeWidth={2.5} />}
          </Pressable>
          {installed && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Delete {name}', { name: model.label })}
              onPress={onDelete}
              disabled={disabled || busy}
              style={({ pressed }) => [
                styles.modelPackDelete,
                disabled && styles.disabled,
                pressed && !disabled && styles.buttonPressed,
              ]}
            >
              <Eraser size={16} color={theme.accentStrong} strokeWidth={2.5} />
            </Pressable>
          )}
        </View>
      </View>
      {onImport && Platform.OS !== 'web' && <Pressable accessibilityRole="button"
        accessibilityLabel={t('Import {name} from Files', { name: model.label })} disabled={disabled || busy}
        onPress={onImport} style={({ pressed }) => [styles.importModel, pressed && styles.buttonPressed]}>
        <Text style={[styles.fieldLabel, { color: theme.accentStrong }]}>{t('Import from Files')}</Text>
      </Pressable>}
    </View>
  );
}

function TravelCloudControls({ disabled, compact = false }: { disabled: boolean; compact?: boolean }) {
  const { styles, theme } = useAppTheme();
  const status = useSyncExternalStore(mobileTravelSync.subscribe, mobileTravelSync.snapshot);
  useEffect(() => { void mobileTravelSync.initialize(); }, []);
  const removing = status.state === 'deleting';
  const retryDisable = status.state === 'disable-failed';
  const busy = disabled || removing || status.state === 'syncing';
  const remove = () => Alert.alert(t('Delete iCloud travel copy?'),
    t('Remove all synced trips, footprints, pins and notes from this iCloud account? Local copies stay on each device. Travel sync will turn off here and pause on other devices when they reconnect.'),
    [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: () => void mobileTravelSync.deleteCloud() }]);
  const detail = status.state === 'synced' && status.lastSyncedAt
    ? t(status.detail) + ' ' + new Date(status.lastSyncedAt).toLocaleString(localeTag()) : t(status.detail);
  const controls = <>
    <SettingToggle label={t('Sync trips and footprints')} value={status.enabled} disabled={disabled || removing || retryDisable}
      onValueChange={value => void mobileTravelSync.setEnabled(value)} />
    <Text accessibilityLiveRegion="polite" style={styles.settingsHelp}>{detail}</Text>
    {retryDisable && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void mobileTravelSync.setEnabled(false)}
      style={({ pressed }) => [styles.travelCloudAction, (pressed || busy) && styles.disabled]}>
      <Text style={{ color: theme.accentStrong }}>{t('Retry turning off sync')}</Text>
    </Pressable>}
    {compact && !status.enabled && !removing && !retryDisable && <Text style={styles.settingsHelp}>
      {t('Turning this on merges your trips, pins and notes with the current iCloud account.')}
    </Text>}
    {status.enabled && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void mobileTravelSync.sync()}
      style={({ pressed }) => [styles.travelCloudAction, (pressed || busy) && styles.disabled]}>
      <Text style={{ color: theme.accentStrong }}>{t('Sync travel now')}</Text>
    </Pressable>}
  </>;
  if (compact) return <View style={{ gap: 12 }}>{controls}</View>;
  return <SettingsSection title={t('iCloud for travel')}
    help={t('Merges local trips, stops, visit times, footprints, saved pins and notes with your private iCloud database. Changes and deletions sync when the app is open. Saved conversations stay on this device. Turning this off keeps both copies.')}>
    {controls}
    <Pressable accessibilityRole="button" disabled={busy} onPress={remove}
      style={({ pressed }) => [styles.travelCloudAction, (pressed || busy) && styles.disabled]}>
      <Text style={{ color: theme.travelDanger }}>{t('Delete iCloud travel copy')}</Text>
    </Pressable>
  </SettingsSection>;
}

function ConfigAction({
  icon: Icon,
  label,
  onPress,
  disabled = false,
}: {
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { styles, theme } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.configAction,
        disabled && styles.disabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      <Icon size={17} color={theme.accentStrong} strokeWidth={2.4} />
      <Text style={styles.configActionText}>{label}</Text>
    </Pressable>
  );
}

const settingsSymbols: Record<SettingsCategoryId, string> = {
  general: 'cpu', translation: 'character.book.closed', speech: 'waveform',
  image: 'photo', offline: 'arrow.down.circle', config: 'externaldrive',
};

function SettingsToolbar({ active, onChange, busy, onClose, onSave }: {
  active: SettingsCategoryId; onChange(id: SettingsCategoryId): void;
  busy: boolean; onClose(): void; onSave(): void;
}) {
  const { styles } = useAppTheme();
  if (!SystemButton) return null;
  const items = SETTINGS_CATEGORY_ITEMS.map(({ id, label }) =>
    ({ id, title: t(label), symbol: settingsSymbols[id], selected: id === active }));
  return <View style={[styles.sheetHeader, styles.settingsHeader]}>
    <SystemButton style={{ width: 44, height: 44 }} onAction={onClose}
      configuration={JSON.stringify({ title: t('Cancel'), style: 'glass', symbol: 'xmark', disabled: busy })} />
    <SystemButton style={{ flex: 1, height: 44 }}
      configuration={JSON.stringify({ title: t('Settings sections'), caption: t('Settings'), style: 'plain', symbol: 'chevron.down', items, disabled: busy })}
      onAction={({ nativeEvent }) => {
        const item = items.find(({ id }) => id === nativeEvent.id);
        if (!item || item.selected) return;
        Keyboard.dismiss(); selectionFeedback(); onChange(item.id);
      }} />
    <SystemButton style={{ width: 44, height: 44 }} onAction={onSave}
      configuration={JSON.stringify({ title: t('Save settings'), style: 'primary', symbol: 'checkmark', disabled: busy })} />
  </View>;
}

function SettingsCategoryBar({ active, onChange }: {
  active: SettingsCategoryId;
  onChange: (id: SettingsCategoryId) => void;
}) {
  const { styles } = useAppTheme();
  const { reduceMotion } = useNativePreferences();
  const scrollRef = useRef<ScrollView>(null);
  const tabFrames = useRef<Partial<Record<SettingsCategoryId, { x: number; width: number }>>>({});
  const viewportWidth = useRef(0);
  const revealActiveTab = useCallback(() => {
    const frame = tabFrames.current[active];
    if (frame && viewportWidth.current) {
      scrollRef.current?.scrollTo({
        x: Math.max(0, frame.x - (viewportWidth.current - frame.width) / 2),
        animated: !reduceMotion,
      });
    }
  }, [active, reduceMotion]);
  useEffect(revealActiveTab, [revealActiveTab]);

  return <ScrollView
    ref={scrollRef}
    horizontal
    keyboardShouldPersistTaps="handled"
    showsHorizontalScrollIndicator={false}
    style={styles.settingsCategoryScroll}
    contentContainerStyle={{ flexGrow: 1 }}
    onLayout={(event) => { viewportWidth.current = event.nativeEvent.layout.width; revealActiveTab(); }}
    onContentSizeChange={revealActiveTab}
  >
    <View accessibilityRole="tablist" accessibilityLabel={t('Settings sections')} style={styles.settingsCategoryBar}>
      {SETTINGS_CATEGORY_ITEMS.map((item) => {
        const selected = active === item.id;
        return <Pressable
          key={item.id}
          accessibilityRole="tab"
          accessibilityLabel={t('{section} settings', { section: t(item.label) })}
          aria-selected={selected}
          accessibilityState={{ selected }}
          onLayout={(event) => { tabFrames.current[item.id] = event.nativeEvent.layout; if (selected) revealActiveTab(); }}
          onPress={() => { if (!selected) { Keyboard.dismiss(); selectionFeedback(); onChange(item.id); } }}
          style={({ pressed }) => [styles.settingsCategoryTab, selected && styles.settingsCategoryTabActive, pressed && styles.settingsCategoryTabPressed]}
        >
          <Text style={[styles.settingsCategoryTabText, selected && styles.settingsCategoryTabTextActive]}>{t(item.label)}</Text>
        </Pressable>;
      })}
    </View>
  </ScrollView>;
}

function SettingsSection({
  title,
  help,
  children,
}: {
  title: string;
  help?: string;
  children: React.ReactNode;
}) {
  const { styles, theme } = useAppTheme();
  return (
    <View style={styles.settingsSection}>
      <View style={styles.settingsSectionHeader}>
        <Text style={styles.settingsSectionTitle}>{title}</Text>
        {help && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('About {topic}', { topic: title })}
            hitSlop={8}
            onPress={() => Alert.alert(title, help)}
            style={({ pressed }) => [styles.settingsHelpButton, pressed && styles.buttonPressed]}
          >
            <CircleHelp size={17} color={theme.mutedText} strokeWidth={2.3} />
          </Pressable>
        )}
      </View>
      <View style={styles.settingsGroup}>{children}</View>
    </View>
  );
}

function ModelFields({ settings, onChange }: { settings: AISettings; onChange: (settings: AISettings) => void }) {
  const { styles, theme } = useAppTheme();
  const [available, setAvailable] = useState<boolean | null>(null);
  const { inference } = settings;
  const { mode } = inference;
  const local = mode === 'local';
  const value = local ? inference.local : settings.generalAI;
  const update = (changes: Partial<AISettings['generalAI']>) => {
    const profile = { ...value, ...changes };
    if (profile.endpoint.trim() !== value.endpoint.trim()) profile.apiKey = '';
    onChange(local ? { ...settings, inference: { ...inference, local: profile } } : { ...settings, generalAI: profile });
  };
  useEffect(() => {
    let live = true;
    void deviceTextStatus().then(status => { if (live) setAvailable(status === 'ready'); });
    return () => { live = false; };
  }, []);
  const direct = !!searchCredential({ ...settings, inference: { ...inference, searchKey: '' } });
  return <View style={{ gap: 12 }}>
    <ChoiceRow<ModelMode> segmented options={['provider', 'local', 'device']} labels={labels(MODEL_MODES)} value={mode}
      disabledOptions={available ? [] : ['device']} onChange={next => onChange({ ...settings, inference: { ...inference, mode: next } })} />
    {mode === 'device' && available === false && <Text style={styles.settingsHelp}>{t('On-device AI needs Apple Intelligence enabled on a supported iPhone with iOS 26 or later.')}</Text>}
    {mode === 'device' ? <Text style={styles.settingsHelp}>{t('Photos need a separate model.')}</Text> :
      <>
        <AIConnection key={mode} scope={mode} theme={theme} value={value} onChange={update}>
          <Field label={t('Endpoint')} value={value.endpoint} onChangeText={endpoint => update({ endpoint })}
            placeholder={local ? 'http://192.168.1.2:11434/v1' : 'https://api.openai.com/v1'} />
          {local && !isLocalProviderEndpoint(value.endpoint) &&
            <Text accessibilityRole="alert" style={styles.settingsHelp}>{t('Enter a loopback or private network address.')}</Text>}
          <Field label={local ? t('API key (optional)') : t('API key')} value={value.apiKey} onChangeText={apiKey => update({ apiKey })}
            secureTextEntry placeholder={local ? t('Optional') : "sk-..."} />
          <Field label={t('Model')} value={value.modelName} onChangeText={modelName => update({ modelName })} placeholder={t('Model ID')} />
          {local && /(?:^|[-:])cloud$/i.test(value.modelName.trim()) &&
            <Text accessibilityRole="alert" style={styles.settingsHelp}>{t('Choose an installed model, or use Remote.')}</Text>}
          {value.endpoint === DEEPSEEK_ENDPOINT && <ChoiceRow options={['deepseek-flash','deepseek-v4-pro']} value={value.modelName}
            labels={{ 'deepseek-flash': 'Flash', 'deepseek-v4-pro': 'V4 Pro' }} onChange={modelName => update({ modelName })} />}
        </AIConnection>
      </>}
    <Field label={t('DeepSeek Web Search')} value={inference.searchKey} secureTextEntry
      placeholder={direct ? t('Uses your DeepSeek API key') : t('Optional DeepSeek API key')}
      onChangeText={searchKey => onChange({ ...settings, inference: { ...inference, searchKey } })} />
    <Text style={styles.settingsHelp}>{t(SERVICE_DISCLOSURE)}</Text>
  </View>;
}

function TranslationConnectionFields({ settings, onChange }: { settings: AISettings; onChange: (settings: AISettings) => void }) {
  const { styles, theme } = useAppTheme();
  const [advanced, setAdvanced] = useState(false);
  const connection = getTranslationConnection(settings);
  const update = (patch: Partial<typeof connection>) => onChange(updateTranslationConnection(settings, { ...connection, ...patch }));
  return <>
    <AIConnection purpose="translation" theme={theme} value={connection} onChange={(value) => onChange(updateTranslationConnection(settings, value))}>
      <Field label={t('Endpoint')} value={connection.endpoint} onChangeText={(endpoint) => update({ endpoint, apiKey: '' })} placeholder="https://api.example.com/v1" />
      <Field label={t('API key')} value={connection.apiKey} onChangeText={(apiKey) => update({ apiKey })} secureTextEntry placeholder={t('Provider API key')} />
      <Field label={t('Model')} value={connection.modelName} onChangeText={(modelName) => update({ modelName })} placeholder={t('Model ID')} />
    </AIConnection>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: advanced }} onPress={() => setAdvanced(!advanced)} style={styles.ocrSettingsLink}>
      <Text style={styles.ocrSettingsLinkText}>{advanced ? t('Fewer options') : t('More options')}</Text>
    </Pressable>
    {advanced && <>
      <Text style={styles.fieldLabel}>{t('Output')}</Text>
      <ChoiceRow options={['plain', 'structured']} labels={{ plain: t('Plain text'), structured: t('Structured') }}
        value={settings.translation.outputMode}
        onChange={(outputMode) => onChange({ ...settings, translation: { ...settings.translation, outputMode } })} />
    </>}
  </>;
}

function OCRFields({ settings, onChange }: { settings: AISettings; onChange: (settings: AISettings) => void }) {
  const { styles } = useAppTheme();
  const ocr = settings.imageOCR;
  const mode = getOCRMode(ocr);
  const [advanced, setAdvanced] = useState(false);
  const update = (patch: Partial<ImageOCRSettings>) => onChange({ ...settings, imageOCR: { ...ocr, ...patch } });
  return <>
    <ChoiceRow options={OCR_MODE_OPTIONS.map(({ value }) => value)} labels={Object.fromEntries(OCR_MODE_OPTIONS.map(({ value, label }) => [value, t(label)]))} value={mode} onChange={(value) => { setAdvanced(false); onChange({ ...settings, imageOCR: selectOCRMode(settings, value) }); }} />
    {mode === 'jina' && <>
      <Field label={t('Jina API key')} value={ocr.apiKey} onChangeText={(apiKey) => update({ apiKey })} secureTextEntry placeholder="jina_…" />
      <Text style={styles.ocrSettingsLinkText}>{t('Use an existing Jina API key.')}</Text>
    </>}
    {(mode === 'custom' || mode === 'qwen') && <>
      {mode === 'qwen' && <ChoiceRow options={['beijing', 'singapore']} labels={{ beijing: t('Beijing'), singapore: t('Singapore') }} value={ocr.endpoint === DASHSCOPE_OCR_ENDPOINT ? 'beijing' : ocr.endpoint === DASHSCOPE_OCR_INTL_ENDPOINT ? 'singapore' : ''} onChange={(region) => update({ endpoint: region === 'beijing' ? DASHSCOPE_OCR_ENDPOINT : DASHSCOPE_OCR_INTL_ENDPOINT, apiKey: '' })} />}
      <Field label={mode === 'qwen' ? t('Alibaba Model Studio API key') : t('OCR API key')} value={ocr.apiKey} onChangeText={(apiKey) => update({ apiKey })} secureTextEntry placeholder={mode === 'qwen' ? t('DashScope API key') : t('Optional for local servers')} />
      {mode === 'qwen' && <Pressable accessibilityRole="button" accessibilityState={{ expanded: advanced }} onPress={() => setAdvanced(!advanced)} style={styles.ocrSettingsLink}><Text style={styles.ocrSettingsLinkText}>{advanced ? t('Fewer options') : t('More options')}</Text></Pressable>}
      {(mode === 'custom' || advanced) && <>
      <Field label={mode === 'qwen' ? t('Alibaba OCR endpoint') : t('Custom OCR endpoint')} value={ocr.endpoint} onChangeText={(endpoint) => update({ endpoint, apiKey: '' })} placeholder={mode === 'qwen' ? DASHSCOPE_OCR_INTL_ENDPOINT : 'https://api.example.com/v1'} />
      <Field label={t('OCR model')} value={ocr.modelName || ''} onChangeText={(modelName) => update({ modelName })} placeholder={mode === 'qwen' ? 'qwen3.5-ocr' : t('Vision model ID')} />
      </>}
    </>}
  </>;
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  editable = true,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  editable?: boolean;
}) {
  const { styles, theme } = useAppTheme();
  const [secureTextVisible, setSecureTextVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const auditScene = useContext(SafeAreaAuditContext);
  const inputRef = useRef<TextInput>(null);
  useEffect(() => {
    if (!['settings-keyboard', 'setup-keyboard', 'setup-keyboard-dismiss'].includes(auditScene || '') || label !== (auditScene === 'settings-keyboard' ? t('Endpoint') : t('Model'))) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 1000);
    const dismissTimer = auditScene === 'setup-keyboard-dismiss' ? setTimeout(() => Keyboard.dismiss(), 3500) : undefined;
    return () => { clearTimeout(timer); clearTimeout(dismissTimer); };
  }, [auditScene, label]);
  const secureInputMasked = secureTextEntry && !secureTextVisible;
  const SecureIcon = secureTextVisible ? EyeOff : Eye;

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {secureTextEntry ? (
        <View style={styles.secureFieldInputWrap}>
          <TextInput
            accessibilityLabel={label}
            value={value}
            editable={editable}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={theme.placeholder}
            secureTextEntry={secureInputMasked}
            autoCapitalize="none"
            autoCorrect={false}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={[styles.fieldInput, styles.secureFieldInput, focused && styles.fieldFocused]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={secureTextVisible ? t('Hide {label}', { label }) : t('Show {label}', { label })}
            hitSlop={8}
            onPress={() => setSecureTextVisible((visible) => !visible)}
            style={({ pressed }) => [styles.secureFieldReveal, pressed && styles.buttonPressed]}
          >
            <SecureIcon size={18} color={theme.mutedText} strokeWidth={2.4} />
          </Pressable>
        </View>
      ) : (
        <TextInput ref={inputRef}
          accessibilityLabel={label}
          value={value}
          editable={editable}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.placeholder}
          secureTextEntry={false}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.fieldInput, focused && styles.fieldFocused]}
        />
      )}
    </View>
  );
}

function SpeechConnection({ value, patch }: {
  value: AISettings['speechRecognition'];
  patch(change: Partial<AISettings['speechRecognition']>): void;
}) {
  return <>
    <Field label={t('Endpoint')} value={value.endpoint || ''} onChangeText={endpoint => patch({ endpoint, apiKey: '' })} placeholder="https://api.example.com/v1" />
    <Field label={t('Model')} value={value.modelName || ''} onChangeText={modelName => patch({ modelName })} placeholder={t('Transcription model')} />
    <ChoiceRow options={ASR_SERVER_MODELS.map(m => m.id)} value={value.modelName || ''}
      labels={Object.fromEntries(ASR_SERVER_MODELS.map(m => [m.id, m.label]))} onChange={modelName => patch({ modelName })} />
    <Field label={t('API key')} value={value.apiKey || ''} onChangeText={apiKey => patch({ apiKey })} secureTextEntry placeholder={t('Optional for local servers')} />
  </>;
}

function ChoiceRow<T extends string>({
  options,
  value,
  labels,
  disabledOptions = [],
  segmented = false,
  onChange,
}: {
  options: readonly T[];
  value: T;
  labels?: Record<string, string>;
  disabledOptions?: readonly T[];
  segmented?: boolean;
  onChange: (value: T) => void;
}) {
  const { styles } = useAppTheme();
  const { fontScale, width } = useWindowDimensions();
  const disabledSet = new Set(disabledOptions);
  const compact = fontScale <= 1.25 && width >= 360;
  if (segmented && compact && SystemSegments) return <SystemSegments style={{ height: 44 }}
    labels={options.map(option => labels?.[option] || option)} selection={options.indexOf(value)}
    disabled={disabledOptions.map(option => options.indexOf(option))}
    onSelect={({ nativeEvent: { index } }) => {
      const option = options[index];
      if (option && option !== value && !disabledSet.has(option)) { Keyboard.dismiss(); selectionFeedback(); onChange(option); }
    }} />;
  return (
    <View style={[styles.choiceRow, segmented && !compact && { flexDirection: 'column' }]}>
      {options.map((option) => {
        const active = option === value;
        const disabled = disabledSet.has(option);
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels?.[option] || option}
            accessibilityState={{ selected: active, disabled }}
            key={option}
            disabled={disabled}
            onPress={() => onChange(option)}
            style={({ pressed }) => [
              styles.choice,
              active && styles.choiceActive,
              disabled && styles.disabled,
              pressed && !disabled && styles.buttonPressed,
            ]}
          >
            <Text style={[styles.choiceText, active && styles.choiceTextActive]}>
              {labels?.[option] || option}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SettingToggle({
  label,
  value,
  onValueChange,
  disabled = false,
}: {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const { styles, theme } = useAppTheme();
  return (
    <View style={[styles.toggleRow, disabled && styles.disabled]}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <Switch
        style={styles.toggleSwitch}
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: Platform.OS === 'ios' ? undefined : theme.switchTrackOff, true: theme.accent }}
        thumbColor={Platform.OS === 'ios' ? undefined : theme.switchThumbOff}
      />
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const controls = createControlStyles(theme);
  return StyleSheet.create({
  fieldFocused: controls.focused,
  resultProgress: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 12 },
  setupOptionalButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingTop: 4 },
  headerSettingsMaterial: { width: 44, height: 44, borderRadius: 22 },
  nativeModeControl: { height: 44, marginBottom: 8 },
  nativeCategoryControl: { height: 44, marginBottom: 10 },
  tabletModes: { maxWidth: 420, width: '100%', alignSelf: 'center', marginVertical: 12 },
  translationColumns: { flexDirection: 'row', alignItems: 'stretch', gap: 20 },
  translationColumn: {
    flex: 1, minWidth: 0, borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden',
    backgroundColor: theme.panel, borderTopWidth: 0,
  },
  tabletPanel: { padding: 20, flexGrow: 1 },
  tabletInput: { minHeight: 280, maxHeight: 440, fontSize: 24, lineHeight: 34 },
  tabletToolbar: { marginHorizontal: 12, paddingBottom: 10 },
  translationSheet: { borderRadius: 24, borderCurve: 'continuous', backgroundColor: theme.panel, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  inputDock: { marginTop: 14, borderRadius: 24 },
  nativeSheetContent: { flex: 1, minHeight: 0, maxHeight: '100%', borderRadius: 0, paddingTop: 4, paddingHorizontal: 16, backgroundColor: theme.field, paddingBottom: 0 },
  sheetGrabber: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginTop: 9, marginBottom: 15, backgroundColor: theme.choiceBorder },
  settingsGroup: { gap: 14, padding: 14, borderRadius: 20, borderCurve: 'continuous', backgroundColor: theme.panel },
  languageSearch: { minHeight: 44, borderRadius: 12, backgroundColor: theme.choice, paddingHorizontal: 12, fontSize: 17, color: theme.text, marginBottom: 16, outlineWidth: 0 },
  root: {
    flex: 1,
  },
  resultEmpty: { flex: 1, minHeight: 155, alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 12 },
  resultEmptyNarrow: { minHeight: 130 },
  resultEmptyTitle: { color: theme.text, fontSize: 14, fontWeight: '500', textAlign: 'center' },
  resultEmptyMark: { color: theme.subtleText, fontSize: 28, fontWeight: '300' },
  workspaceFooterText: { color: theme.subtleText, fontSize: 11, textAlign: 'center', paddingTop: 6 },
  keyboardAvoiding: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: theme.mutedText,
    fontSize: 15,
    fontWeight: '700',
  },
  appShell: {
    flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center',
  },
  appBody: {
    flex: 1, paddingHorizontal: 20, paddingTop: 6,
  },
  appBodyCompact: {
    paddingHorizontal: 16, paddingTop: 4,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 64, gap: 12, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12,
  },
  brandRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0,
  },
  brandIcon: {
    width: 34, height: 34,
  },
  brand: {
    color: theme.text, fontSize: 24, fontWeight: '700', letterSpacing: -0.8, flexShrink: 1,
  },
  headerSettingsButton: {
    width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22,
  },
  headerSettingsButtonPressed: {
    opacity: 0.65,
  },
  settingsStatusDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 9,
    height: 9,
    borderRadius: 999,
    backgroundColor: theme.secondaryAccent,
    borderWidth: 2,
    borderColor: theme.accent,
  },
  languageBar: {
    flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 2, marginBottom: 10,
  },
  languageBarLargeText: { flexDirection: 'column', alignItems: 'stretch' },
  targetLanguageOnlyLargeText: { flexDirection: 'column', alignItems: 'stretch' },
  targetLanguageButtonRowLargeText: { maxWidth: '100%' },
  panelHeaderLargeText: { flexDirection: 'column', alignItems: 'flex-start' },
  languageBarTargetOnly: {
    justifyContent: 'flex-start',
  },
  targetLanguageOnly: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  targetLanguageButtonRow: {
    flex: 1,
    minWidth: 0,
    maxWidth: 190,
    flexDirection: 'row',
  },
  languageBarLabel: {
    color: theme.mutedText, fontSize: 12, fontWeight: '400', textAlign: 'left', flexShrink: 1, paddingLeft: 12,
  },
  languageButton: {
    flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 14, paddingHorizontal: 6, paddingVertical: 8,
  },
  languageButtonRight: {
    justifyContent: 'flex-end', paddingRight: 12,
  },
  languageName: {
    color: theme.text, fontSize: 15, fontWeight: '600', textAlign: 'center', flexShrink: 1,
  },
  textModeBar: {
    position: 'relative', flexDirection: 'row', alignItems: 'center', borderRadius: 14, backgroundColor: theme.choice, padding: 4, marginBottom: 8,
  },
  textModeIndicator: {
    position: 'absolute', pointerEvents: 'none', left: 4, top: 4, bottom: 4, borderRadius: 12, backgroundColor: theme.name === 'dark' ? theme.activeSurface : theme.panel, shadowColor: theme.shadow, shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 },
  },
  textModeButton: {
    flex: 1,
    minHeight: 44,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 11,
    paddingHorizontal: 4,
    zIndex: 1,
  },
  textModeButtonPressed: {
    opacity: 0.7,
  },
  textModeButtonText: {
    color: theme.mutedText, fontSize: 12, fontWeight: '500',
  },
  textModeButtonTextActive: {
    color: theme.accentStrong, fontWeight: '600',
  },
  workspace: {
    flex: 1, marginTop: -10,
  },
  workspaceContent: {
    paddingBottom: 24, paddingTop: 12,
  },
  panel: {
    borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, backgroundColor: theme.panel,
  },
  panelCompact: {
    paddingHorizontal: 20, paddingTop: 10, paddingBottom: 18,
  },
  resultPanel: {
    borderBottomLeftRadius: 24, borderBottomRightRadius: 24, borderCurve: 'continuous', backgroundColor: theme.resultPanel, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border, padding: 20, minHeight: 212,
  },
  resultPanelNarrow: { minHeight: 190, padding: 18 },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
    minHeight: 44,
  },
  panelTitleRow: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  panelTitle: {
    color: theme.mutedText, fontSize: 13, fontWeight: '500', flexShrink: 1,
  },
  panelMeta: {
    color: theme.accentStrong, fontSize: 13, fontWeight: '500', flexShrink: 1, textAlign: 'right',
  },
  sourceInputFrame: {
    minHeight: 124, paddingTop: 6,
  },
  sourceInputFrameCompact: {
    minHeight: 116,
  },
  sourceInputFrameNarrow: { minHeight: 104 },
  panelFocused: {
    backgroundColor: theme.name === 'dark' ? '#202022' : '#fdfdff',
  },
  sourceInput: {
    minHeight: 116, maxHeight: 260, color: theme.text, fontSize: 22, lineHeight: 32, fontWeight: '400', padding: 0, outlineWidth: 0,
  },
  sourceInputCompact: {
    minHeight: 108, maxHeight: 230, fontSize: 21, lineHeight: 31,
  },
  sourceInputNarrow: { minHeight: 96, fontSize: 20, lineHeight: 30 },
  sourceToolbar: {
    minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingHorizontal: 7, paddingVertical: 6,
  },
  sourceToolbarCompact: {
    gap: 6,
  },
  sourceToolbarGroup: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  sourceToolbarGroupCompact: {
    gap: 3,
  },
  resultText: {
    color: theme.text, fontSize: 22, lineHeight: 33, fontWeight: '400',
  },
  furiganaContainer: {
    gap: 4,
  },
  furiganaLine: {
    minHeight: 34,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
  },
  furiganaToken: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginRight: 3,
    marginBottom: 4,
    minHeight: 34,
  },
  furiganaReading: {
    color: theme.secondaryAccent,
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
  },
  furiganaBase: {
    color: theme.text,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
  },
  furiganaPlain: {
    color: theme.text,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
    marginRight: 2,
    marginBottom: 4,
  },
  furiganaBlankLine: {
    height: 22,
  },
  furiganaStatus: {
    color: theme.subtleText,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
    marginTop: 8,
  },
  markdownContainer: {
    gap: 6,
  },
  markdownGap: {
    height: 4,
  },
  markdownParagraph: {
    color: theme.text,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
  },
  markdownHeading: {
    color: theme.accentDeep,
    fontSize: 17,
    lineHeight: 25,
    fontWeight: '700',
    marginTop: 2,
  },
  markdownHeadingSmall: {
    fontSize: 16,
    lineHeight: 23,
  },
  markdownListRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  markdownBullet: {
    width: 18,
    color: theme.secondaryAccent,
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '700',
    textAlign: 'center',
  },
  markdownNumber: {
    minWidth: 22,
    color: theme.secondaryAccent,
    fontSize: 15,
    lineHeight: 25,
    fontWeight: '700',
    textAlign: 'right',
  },
  markdownListText: {
    flex: 1,
    color: theme.text,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
  },
  markdownStrong: {
    color: theme.text,
    fontWeight: '700',
  },
  markdownInlineCode: {
    color: theme.accentDeep,
    fontWeight: '400',
  },
  markdownCodeBlock: {
    color: theme.accentDeep,
    backgroundColor: theme.field,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.fieldBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  emptyText: {
    color: theme.mutedText, fontSize: 12, lineHeight: 19, fontWeight: '400', textAlign: 'center',
  },
  configGuidanceCard: {
    minHeight: 132, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 4, paddingVertical: 12,
  },
  configGuidanceButton: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: theme.choice,
  },
  configGuidanceButtonText: { color: theme.accentStrong, fontSize: 14, fontWeight: '600' },
  configGuidanceHelp: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  imagePreview: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: 18,
    backgroundColor: theme.imageBackground,
    borderWidth: 1,
    borderColor: theme.border,
  },
  imageToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: '#080c18',
  },
  lightboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 12,
  },
  lightboxTitle: {
    color: theme.inverseText,
    fontSize: 18,
    fontWeight: '700',
  },
  lightboxHeading: {
    flex: 1,
    minWidth: 0,
  },
  lightboxSubtitle: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  lightboxCloseButton: {
    width: 44,
    height: 44,
    flexShrink: 0,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  lightboxBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingBottom: 24,
  },
  lightboxImageFrame: {
    width: '100%',
    maxHeight: '86%',
    overflow: 'hidden',
    borderRadius: 14,
    backgroundColor: theme.imageBackground,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  previewImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  overlayLabel: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 3,
    backgroundColor: theme.overlayBackground,
    borderWidth: 1,
    borderColor: theme.overlayBorder,
  },
  overlayText: {
    color: theme.overlayText,
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  notice: {
    color: theme.mutedText, fontSize: 12, fontWeight: '400', textAlign: 'center', paddingVertical: 6,
  },
  imageModeBar: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: theme.field,
    borderWidth: 1,
    borderColor: theme.fieldBorder,
    borderRadius: 999,
    padding: 4,
  },
  segmentButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    paddingHorizontal: 8,
  },
  segmentButtonActive: {
    backgroundColor: theme.accent,
    shadowColor: theme.shadow,
    shadowOpacity: 0,
  },
  segmentButtonText: {
    color: theme.mutedText,
    fontSize: 13,
    fontWeight: '600',
  },
  segmentButtonTextActive: {
    color: theme.inverseText,
  },
  resultActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 7,
    marginTop: 'auto',
    paddingTop: 14,
  },
  iconButton: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 14,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    shadowColor: theme.shadow,
    shadowOpacity: 0,
  },
  iconButtonCompact: {
    width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: theme.chip,
  },
  iconButtonQuiet: { backgroundColor: 'transparent' },
  clearButton: { minHeight: 44, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: 5 },
  clearButtonText: { color: theme.mutedText, fontSize: 11, fontWeight: '400' },
  translateButton: { ...controls.primary, minWidth: 108, paddingHorizontal: 18, paddingVertical: 12 },
  translateButtonLargeText: { alignSelf: 'stretch' },
  sourceToolbarLargeText: { flexDirection: 'column', gap: 8, padding: 8 },
  textModeScroll: { flexGrow: 0, marginBottom: 16 },
  textModeBarLargeText: { marginBottom: 0 },
  textModeButtonLargeText: { flex: 0, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: 'transparent' },
  settingsCategoryScroll: { flexGrow: 0, flexShrink: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
  settingsHeader: { marginBottom: 4 },
  translateButtonDisabled: { opacity: 0.45, shadowOpacity: 0 },
  translateButtonText: { color: theme.inverseText, fontSize: 14, fontWeight: '600' },
  iconButtonEmphasized: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
    shadowOpacity: theme.name === 'dark' ? 0.42 : 0.1,
  },
  iconButtonLabel: {
    color: theme.accentStrong,
    fontSize: 11,
    fontWeight: '700',
  },
  iconButtonLabelEmphasized: {
    color: theme.inverseText,
  },
  disabled: {
    opacity: 0.45,
  },
  buttonPressed: {
    opacity: 0.65,
  },
  busyOverlay: {
    position: 'absolute', left: 26, right: 26, bottom: 110, minHeight: 46, borderRadius: 23, backgroundColor: theme.busyBackground, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  busyText: {
    color: theme.inverseText,
    fontSize: 14,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: theme.backdrop,
  },
  languageModalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  languageModalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: theme.backdrop,
  },
  sheet: {
    maxHeight: '78%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: theme.field,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 18,
  },
  settingsSheet: {
    height: '92%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: theme.field,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  setupSheetExpanded: { height: '88%' },
  setupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 18 },
  setupNativeTitle: { color: theme.text, fontSize: 17, fontWeight: '600', textAlign: 'center' },
  setupTitle: { color: theme.text, fontSize: 23, fontWeight: '700', letterSpacing: -0.65, flexShrink: 1 },
  setupChoiceScroll: { flexGrow: 0, flexShrink: 1 },
  setupFormScroll: { flex: 1 },
  setupContentGroup: { gap: 12 },
  setupForm: { gap: 16 },
  setupLaterButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  setupChoiceIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  setupChoiceGroup: { borderRadius: 18, backgroundColor: theme.panel, overflow: 'hidden' },
  setupChoiceNext: { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth },
  setupFooter: { paddingTop: 4, paddingHorizontal: 2 },
  setupSyncInfo: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  setupFootnote: { fontSize: 13, color: theme.mutedText },
  setupSheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: theme.field,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18, paddingHorizontal: 4,
  },
  sheetHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  sheetTitle: {
    color: theme.text, fontSize: 23, fontWeight: '700', letterSpacing: -0.5, flexShrink: 1,
  },
  sheetSubtitle: {
    color: theme.mutedText,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '400',
    marginTop: 2,
    flexShrink: 1,
  },
  languageList: {
    flexGrow: 0, maxHeight: 640, borderRadius: 20, backgroundColor: theme.panel,
  },
  languageRow: {
    minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border,
  },
  languageRowActive: {
    backgroundColor: theme.activeSurface,
  },
  languageRowName: {
    color: theme.text, fontSize: 17, fontWeight: '400',
  },
  settingsCategoryBar: { flexDirection: 'row', alignItems: 'stretch', flexGrow: 1 },
  settingsCategoryTab: {
    minWidth: 44, flexGrow: 1, minHeight: 48, paddingHorizontal: 6, paddingVertical: 12,
    alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  settingsCategoryTabActive: { borderBottomColor: theme.accentStrong },
  settingsCategoryTabPressed: { opacity: 0.6 },
  settingsCategoryTabText: { color: theme.mutedText, fontSize: 15, fontWeight: '600' },
  settingsCategoryTabTextActive: { color: theme.accentStrong },
  settingsContent: { gap: 6, paddingTop: 8, paddingBottom: 16 },
  setupContent: {
    gap: 12,
    paddingBottom: 14,
  },
  setupChoice: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.panel,
    marginLeft: 12,
    paddingRight: 14,
    paddingVertical: 9,
  },
  setupChoiceTextWrap: {
    flex: 1,
    gap: 3,
  },
  setupChoiceTitle: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '400',
  },
  wizardStepRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
  },
  wizardStepPill: {
    flex: 1,
    height: 5,
    borderRadius: 999,
    backgroundColor: theme.choice,
  },
  wizardStepPillActive: {
    backgroundColor: theme.accent,
  },
  wizardActions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: theme.footerBorder,
  },
  wizardButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: theme.choice,
  },
  wizardButtonPrimary: { ...controls.primary, flex: 1 },
  wizardButtonText: {
    color: theme.mutedText,
    fontSize: 14,
    fontWeight: '600',
  },
  wizardButtonPrimaryText: {
    color: theme.inverseText,
    fontSize: 14,
    fontWeight: '600',
  },
  quickFillButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: theme.activeSurface,
    borderWidth: 1,
    borderColor: theme.activeBorder,
  },
  quickFillButtonText: {
    color: theme.accentStrong,
    fontSize: 12,
    fontWeight: '600',
  },
  wizardHint: {
    color: theme.mutedText,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '400',
    borderRadius: 14,
    backgroundColor: theme.field,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  settingsSection: {
    gap: 4, paddingTop: 8, paddingBottom: 8,
  },
  settingsSectionTitle: {
    color: theme.mutedText, fontSize: 13, fontWeight: '500', flexShrink: 1,
  },
  settingsSectionHeader: {
    minHeight: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 8,
  },
  settingsHelpButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  ocrSettingsLink: {
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  ocrSettingsLinkText: {
    color: theme.accentStrong,
    fontSize: 12,
    fontWeight: '600',
  },
  settingsHelp: {
    color: theme.mutedText,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '400',
  },
  settingsContentLoading: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkedSettingsPanel: {
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.fieldBorder,
    backgroundColor: theme.field,
    padding: 11,
  },
  linkedSettingsTitle: {
    color: theme.text,
    fontSize: 13,
    fontWeight: '600',
  },
  runtimeCheck: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    backgroundColor: theme.field,
    borderWidth: 1,
    borderColor: theme.fieldBorder,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  runtimeCheckIcon: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: theme.activeSurface,
  },
  runtimeCheckText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  runtimeCheckTitle: {
    color: theme.text,
    fontSize: 13,
    fontWeight: '700',
  },
  runtimeCheckDetail: {
    color: theme.mutedText,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '400',
  },
  modelPackRoot: {
    color: theme.subtleText,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '400',
    borderRadius: 12,
    backgroundColor: theme.field,
    borderWidth: 1,
    borderColor: theme.fieldBorder,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  importModel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, gap: 3 },
  modelPackRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    backgroundColor: theme.field,
    borderWidth: 1,
    borderColor: theme.fieldBorder,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  modelPackDelete: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: theme.activeSurface,
  },
  offlineModelActions: {
    flexDirection: 'row',
    gap: 6,
  },
  field: {
    gap: 5,
  },
  fieldLabel: {
    color: theme.mutedText,
    fontSize: 12,
    fontWeight: '600',
  },
  fieldInput: controls.input,
  secureFieldInputWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  secureFieldInput: {
    paddingRight: 54,
  },
  secureFieldReveal: {
    position: 'absolute',
    right: 6,
    width: 44,
    height: 44,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choice: controls.choice,
  choiceActive: {
    backgroundColor: theme.activeSurface,
    borderColor: theme.activeBorder,
  },
  choiceText: {
    color: theme.mutedText, fontSize: 12, fontWeight: '500',
  },
  choiceTextActive: {
    color: theme.accentStrong,
  },
  toggleRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    backgroundColor: theme.field,
    paddingHorizontal: 12,
  },
  toggleLabel: {
    color: theme.text, fontSize: 14, fontWeight: '400', flex: 1, paddingVertical: 10, paddingRight: 10,
  },
  // iOS Switch supplies alignSelf: 'flex-start', overriding the row's centering.
  // Keep its intrinsic system size and center it even when the label wraps.
  toggleSwitch: { alignSelf: 'center', flexShrink: 0 },
  travelCloudAction: { minHeight: 44, justifyContent: 'center' },
  configActionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  configAction: {
    minHeight: 48,
    minWidth: '47%',
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    backgroundColor: theme.activeSurface,
    borderWidth: 1,
    borderColor: theme.activeBorder,
  },
  configActionText: {
    color: theme.accentStrong,
    fontSize: 12,
    fontWeight: '600',
  },
  payloadInput: {
    minHeight: 92,
    maxHeight: 140,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.fieldBorder,
    backgroundColor: theme.field,
    color: theme.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '400',
  },
  importPayloadButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: theme.accent,

  },
  importPayloadButtonText: {
    color: theme.inverseText,
    fontSize: 13,
    fontWeight: '600',
  },
  qrPreview: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: 8,
    borderRadius: 18,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 12,

  },
  qrCaption: {
    color: theme.mutedText,
    fontSize: 11,
    fontWeight: '600',
  },
  configStatus: {
    color: theme.accentStrong,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  qrScannerSheet: {
    height: '72%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: theme.field,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 18,
  },
  deviceQASheet: {
    height: '82%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: theme.field,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  deviceQAContent: {
    gap: 8,
    paddingBottom: 14,
  },
  deviceQACheck: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    backgroundColor: theme.field,
    borderWidth: 1,
    borderColor: theme.fieldBorder,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  deviceQACheckIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: theme.activeSurface,
  },
  deviceQACheckText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  deviceQACheckTitle: {
    color: theme.text,
    fontSize: 13,
    fontWeight: '700',
  },
  deviceQACheckDetail: {
    color: theme.mutedText,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '400',
  },
  cameraShell: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 20,
    backgroundColor: theme.imageBackground,
  },
  cameraPreview: {
    flex: 1,
  },
  scanFrame: {
    position: 'absolute',
    left: '16%',
    right: '16%',
    top: '24%',
    bottom: '24%',
    borderWidth: 3,
    borderColor: theme.scanFrame,
    borderRadius: 22,
    backgroundColor: 'transparent',
  },
  settingsFooter: {
    flexDirection: 'row', gap: 10, paddingTop: 12, paddingBottom: 2,
  },
  footerButton: { ...controls.primary, flex: 1, backgroundColor: theme.choice },
  footerButtonPrimary: { ...controls.primary, flex: 1 },
  settingsSaveButton: {},
  footerButtonText: {
    color: theme.mutedText,
    fontSize: 15,
    fontWeight: '600',
  },
  footerButtonPrimaryText: {
    color: theme.inverseText,
    fontSize: 15,
    fontWeight: '600',
  },
  });
}
