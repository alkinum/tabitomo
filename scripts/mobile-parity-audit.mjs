import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');

const checks = [];
const textCache = new Map();
const jsonCache = new Map();

const pass = (message) => checks.push({ ok: true, message });
const fail = (message) => checks.push({ ok: false, message });
const assert = (condition, message) => (condition ? pass(message) : fail(message));

const readText = async (relativePath) => {
  if (!textCache.has(relativePath)) {
    textCache.set(relativePath, await readFile(path.join(rootDir, relativePath), 'utf8'));
  }
  return textCache.get(relativePath);
};

const readJson = async (relativePath) => {
  if (!jsonCache.has(relativePath)) {
    jsonCache.set(relativePath, JSON.parse(await readText(relativePath)));
  }
  return jsonCache.get(relativePath);
};

const fileExists = async (relativePath) => {
  try {
    await access(path.join(rootDir, relativePath));
    pass(`${relativePath} exists`);
    return true;
  } catch {
    fail(`${relativePath} is missing`);
    return false;
  }
};

// Interface text is wrapped for translation. Anchors name the English source,
// so they keep matching whether or not a string goes through t().
const withoutTranslation = (text) => text
  .replace(/=\{t\('((?:[^'\\]|\\.)*)'\)\}/g, '="$1"')
  .replace(/\{t\('((?:[^'\\]|\\.)*)'\)\}/g, '$1')
  .replace(/\b(?:t|msg)\(('(?:[^'\\]|\\.)*')\)/g, '$1');

const includesAll = async (relativePath, section, needles) => {
  const source = await readText(relativePath);
  const text = `${source}\n${withoutTranslation(source)}`;
  for (const [label, needle] of needles) {
    assert(text.includes(needle), `${section}: ${relativePath} contains ${label}`);
  }
};

const excludesAll = async (relativePath, section, needles) => {
  const text = await readText(relativePath);
  for (const [label, needle] of needles) {
    assert(!text.includes(needle), `${section}: ${relativePath} excludes ${label}`);
  }
};

const dependencyDeclared = (packageJson, dependencyName) => (
  Boolean(packageJson.dependencies?.[dependencyName] || packageJson.devDependencies?.[dependencyName])
);

for (const relativePath of [
  'src/components/TranslationTool.tsx',
  'src/components/SettingsPanel.tsx',
  'src/components/WelcomeWizard.tsx',
  'src/components/ImportExportDialog.tsx',
  'apps/mobile/App.tsx',
  'apps/mobile/app.json',
  'apps/mobile/package.json',
  'apps/mobile/assets/icon.png',
  'public/icon.png',
  'apps/mobile/src/storage.ts',
  'apps/mobile/src/modelPacks.ts',
  'packages/tabitomo-native-cloudkit/expo-module.config.json',
  'packages/tabitomo-native-cloudkit/src/index.ts',
  'packages/tabitomo-native-cloudkit/ios/TabitomoNativeCloudKitModule.swift',
  'packages/tabitomo-core/src/index.ts',
  'packages/tabitomo-core/src/image.ts',
  'packages/tabitomo-native-speech/ios/TabitomoNativeSpeechModule.swift',
  'packages/tabitomo-native-vision/ios/TabitomoNativeVisionModule.swift',
  'packages/tabitomo-native-local-models/expo-module.config.json',
  'packages/tabitomo-native-local-models/src/index.ts',
  'packages/tabitomo-native-local-models/ios/TabitomoNativeLocalModelsModule.swift',
  'packages/tabitomo-native-local-models/ios/TabitomoLocalModelsBridge.mm',
  'scripts/prepare-mobile-native-runtimes.mjs',
  'scripts/mobile-model-assets-check.mjs',
  'scripts/expo-web-smoke.mjs',
  'scripts/ios-simulator-smoke.mjs',
  'scripts/provider-smoke.ts',
  'scripts/ios-device-qa-report-check.mjs',
  'scripts/ios-model-benchmark.mjs',
  'scripts/mobile-release-readiness.mjs',
  'scripts/mobile-release-evidence.mjs',
  'scripts/sync-mobile-app-icon.mjs',
  '.agents/skills/tabitomo-platform-parity/SKILL.md',
  '.agents/cloud-ocr-provider-research.zh-CN.md',
]) {
  await fileExists(relativePath);
}

const rootPackage = await readJson('package.json');
const mobilePackage = await readJson('apps/mobile/package.json');
const appConfig = await readJson('apps/mobile/app.json');
const mobileApp = await readText('apps/mobile/App.tsx');
const iosSmoke = await readText('scripts/ios-simulator-smoke.mjs');

assert(rootPackage.scripts?.['test:mobile:parity-audit'] === 'node scripts/mobile-parity-audit.mjs', 'Root script test:mobile:parity-audit is declared');
assert(rootPackage.scripts?.['test:mobile:icon-parity'] === 'node scripts/sync-mobile-app-icon.mjs --check', 'Root script test:mobile:icon-parity is declared');
assert(rootPackage.scripts?.['icons:sync-mobile'] === 'node scripts/sync-mobile-app-icon.mjs', 'Root script icons:sync-mobile is declared');
assert(dependencyDeclared(mobilePackage, 'expo'), 'Expo dependency is declared');
assert(dependencyDeclared(mobilePackage, 'react-native'), 'React Native dependency is declared');
assert(dependencyDeclared(mobilePackage, '@tabitomo/native-cloudkit'), 'Native CloudKit dependency is declared');
assert(dependencyDeclared(mobilePackage, '@tabitomo/native-local-models'), 'Native local-model dependency is declared');
assert(!dependencyDeclared(mobilePackage, 'react-native-webview'), 'Mobile app does not depend on react-native-webview');
assert(appConfig.expo?.scheme === 'tabitomo', 'Expo URL scheme is tabitomo');
assert(appConfig.expo?.icon === './assets/icon.png', 'Expo uses the PWA-derived mobile app icon');
await includesAll('scripts/sync-mobile-app-icon.mjs', 'Web/mobile app icon parity', [
  ['PWA icon source', "'public/icon.png'"],
  ['mobile icon destination', "'apps/mobile/assets/icon.png'"],
  ['native Xcode icon destination', 'App-Icon-1024x1024@1x.png'],
  ['alpha removal', '.removeAlpha()'],
]);
assert(
  appConfig.expo?.ios?.entitlements?.['com.apple.developer.icloud-services']?.includes('CloudKit'),
  'Expo iOS entitlements enable CloudKit',
);
assert(
  appConfig.expo?.ios?.entitlements?.['com.apple.developer.icloud-container-identifiers']?.includes('iCloud.com.backrunner.tabitomo'),
  'Expo iOS entitlements declare the tabitomo iCloud container',
);

await includesAll('apps/mobile/App.tsx', 'Native shell', [
  ['React Native imports', "from 'react-native'"],
  ['Safe Area layout', 'SafeAreaLayout'],
  ['Pressable interactions', 'Pressable'],
  ['native modal surfaces', 'Modal'],
  ['neutral content background', 'backgroundColor: theme.field'],
  ['system color scheme', 'useColorScheme'],
  ['native press feedback', 'buttonPressed'],
  ['shadow styling', 'shadowOffset'],
  ['shared design tokens', "from '@tabitomo/core'"],
  ['horizontal language swap', 'icon={ArrowLeftRight}'],
  ['visible primary action', 'styles.translateButtonText'],
  ['quiet input tools', 'styles.iconButtonQuiet'],
  ['system segmented control', '<SegmentedControl'],
  ['native sheet presentation', "Platform.isPad ? 'formSheet' : 'pageSheet'"],
  ['tablet translation columns', 'splitTranslation ? styles.translationColumns'],
  ['interactive sheet dismissal', 'allowSwipeDismissal'],
  ['native material controls', '<NativeMaterial'],
  ['language search', 'accessibilityLabel="Search languages"'],
  ['large-text toolbar layout', 'styles.sourceToolbarLargeText'],
  ['large-text mode layout', 'styles.textModeBarLargeText'],
  ['scrollable large-text settings categories', 'styles.settingsCategoryScroll'],
  ['reveal selected settings tab', 'revealActiveTab'],
]);
await includesAll('apps/mobile/src/NativeChrome.tsx', 'iOS material availability', [
  ['Liquid Glass API availability', 'isGlassEffectAPIAvailable()'],
  ['Liquid Glass design availability', 'isLiquidGlassAvailable()'],
  ['older iOS material fallback', '<BlurView'],
  ['reduced transparency preference', 'isReduceTransparencyEnabled()'],
  ['reduced motion preference', 'isReduceMotionEnabled()'],
  ['iOS contrast preference', 'isDarkerSystemColorsEnabled()'], ['live contrast changes', 'darkerSystemColorsChanged'],
  ['selection haptic', 'Haptics.selectionAsync()'],
]);
await includesAll('packages/tabitomo-core/src/designTokens.ts', 'Shared design tokens', [
  ['increased contrast', 'function displayTheme('],
  ['accessible indigo action color', "accent: '#5856d6'"],
  ['neutral light background', "field: '#f5f5f7'"],
  ['neutral dark background', "field: '#111113'"],
]);
await excludesAll('apps/mobile/App.tsx', 'Native shell', [
  ['WebView wrapper', 'WebView'],
  ['decorative action arrow', '<ArrowRight'],
  ['decorative sparkle', '<Sparkles'],
]);

await includesAll('packages/tabitomo-core/src/index.ts', 'Shared core exports', [
  ['languages', "export * from './languages';"],
  ['settings', "export * from './settings';"],
  ['provider presets', "export * from './providerPresets';"],
  ['translation', "export * from './translation';"],
  ['assistant', "export * from './assistant';"],
  ['image', "export * from './image';"],
  ['speech', "export * from './speech';"],
  ['config export', "export * from './configExport';"],
  ['Japanese helpers', "export * from './japanese';"],
  ['model packs', "export * from './modelPacks';"],
  ['settings sync merge', "export * from './settingsSync';"],
]);

await includesAll('apps/mobile/App.tsx', 'Shared core integration', [
  ['core import', "from '@tabitomo/core'"],
  ['translateText', 'translateText'],
  ['explainTextStream', 'explainTextStream'],
  ['answerQuestionStream', 'answerQuestionStream'],
  ['performOCR', 'performOCR'],
  ['streamTranslateImageWithVLM', 'streamTranslateImageWithVLM'],
  ['transcribeAudioFile', 'transcribeAudioFile'],
  ['importConfigPayload', 'importConfigPayload'],
  ['exportConfigPayload', 'exportConfigPayload'],
  ['selectModelPackActivation', 'selectModelPackActivation'],
]);

await includesAll('src/components/TranslationTool.tsx', 'Web first-screen language defaults', [
  ['Chinese source default', "useState<LanguageCode>('zh')"],
  ['Japanese target default', "useState<LanguageCode>('ja')"],
]);

await includesAll('packages/tabitomo-core/src/languages.ts', 'Shared language defaults match web', [
  ['Chinese source default', "DEFAULT_SOURCE_LANGUAGE: LanguageCode = 'zh'"],
  ['Japanese target default', "DEFAULT_TARGET_LANGUAGE: LanguageCode = 'ja'"],
]);

await includesAll('apps/mobile/App.tsx', 'Mobile first-screen language defaults', [
  ['shared source default', 'useState<LanguageCode>(DEFAULT_SOURCE_LANGUAGE)'],
  ['shared target default', 'useState<LanguageCode>(DEFAULT_TARGET_LANGUAGE)'],
]);

await includesAll('src/components/TranslationTool.tsx', 'Web text/image source features', [
  ['text input mode', "type InputMethod = 'text' | 'image' | 'qa';"],
  ['translation flow', 'handleTranslate'],
  ['explanation flow', 'handleWordExplanation'],
  ['Q&A flow', 'handleQA'],
  ['prepare a question in Guide', 'stageGuideQuestion(sourceText)'],
  ['assistant target-only language bar', 'For explanation and Q/A: Only show target language'],
  ['VLM flow', 'streamTranslateImageWithVLM'],
  ['OCR flow', 'performOCR'],
  ['text to image language auto-swap', "previousMethod === 'text' && method === 'image'"],
  ['image to text language auto-swap', "previousMethod === 'image' && method === 'text'"],
  ['copy result', 'copyToClipboard'],
  ['copy success state', 'const [copied, setCopied]'],
  ['copy success timeout', 'setTimeout(() => setCopied(false), 2000)'],
  ['cancel language changes', "changeLanguage('target', value as LanguageCode)"],
  ['invalidate provider cache', 'translationCacheRef.current.clear()'],
  ['speech session isolation', 'recordingSessionRef'],
  ['release microphone tracks', 'recorder.stream.getTracks().forEach(track => track.stop())'],
  ['stop audio action', "isSpeaking ? 'Stop audio' : 'Play audio'"],
  ['image selection isolation', 'selection !== imageSelectionRef.current'],
]);

await includesAll('src/components/WelcomeWizard.tsx', 'Web setup recovery', [
  ['QR camera container', 'id="qr-reader-wizard"'],
  ['scanner lifecycle', 'scannerGeneration'],
  ['save failure feedback', 'saveError && <p role="alert"'],
]);

await includesAll('src/utils/language/japanese.ts', 'Web annotation safety', [
  ['escape source markup', 'escapedText'],
  ['escape fallback', 'return escapedText'],
]);

await includesAll('apps/mobile/App.tsx', 'Mobile text/image parity features', [
  ['text modes', "type TextMode = 'translation' | 'explanation' | 'qa';"],
  ['image modes', "type ImageMode = 'ocr' | 'vlm';"],
  ['text mode switcher', 'TextModeSwitcher'],
  ['assistant target-only language state', 'usesTargetOnlyLanguageBar'],
  ['assistant target-only language style', 'languageBarTargetOnly'],
  ['assistant target-only language label', 'Target Language'],
  ['image mode segmented control', 'SegmentButton label="Vision translation"'],
  ['OCR overlay segmented control', "supportsOCROverlay(settings.imageOCR) ? 'OCR overlay' : 'OCR text'"],
  ['copy action', 'handleCopy'],
  ['copy success state', 'const [resultCopied, setResultCopied]'],
  ['copy success reset timer', 'resultCopyResetTimerRef'],
  ['copy success label', "label={resultCopied ? 'Copied' : 'Copy'}"],
  ['TTS action', 'Speech.speak'],
  ['cancel work on input changes', 'onChangeText={handleEditSource}'],
  ['cancel image requests', 'imageActionAbortRef.current?.abort()'],
  ['large-text scrollable navigation', '{usesLargeText && workspaceNavigation}'],
  ['large-text language labels', 'numberOfLines={fontScale > 1.3 ? undefined : 1}'],
  ['stop result audio', "label={isSpeaking ? 'Stop audio' : 'Listen'}"],
  ['settings save feedback', 'Could not save settings. Try again.'],
  ['open the question in Guide', '<GuideQuestionLink'],
  ['same-language assistant requests', "mode === 'translation' && sourceLang === targetLang"],
  ['markdown renderer', 'function MarkdownText'],
  ['furigana renderer', 'function FuriganaText'],
  ['image lightbox', 'function ImageLightbox'],
  ['inline config guidance card', 'ConfigGuidanceCard'],
  ['targeted settings jump from guidance', 'settingsInitialJumpId'],
]);

await includesAll('apps/mobile/src/useVoiceInput.ts', 'Voice capture lifecycle', [
  ['abortable transcription', 'transcribeAudioFile(file, settings, session.abort.signal)'],
  ['cancel native recording', 'cancelNativeSpeechRecognitionAsync'],
  ['remove temporary audio', 'removeRecording(uri)'],
  ['background cancellation', "state === 'background'"],
  ['Expo audio recording', "from 'expo-audio'"],
  ['cloud ASR upload', 'transcribeAudioFile'],
  ['native speech module', "from '@tabitomo/native-speech'"],
  ['standard iOS Speech', 'startNativeSpeechRecognitionAsync(locale)'],
  ['on-device iOS Speech', 'startNativeSpeechRecognitionAsync(locale, true)'],
]);

await includesAll('apps/mobile/App.tsx', 'Audio parity features', [
  ['voice input', 'useVoiceInput({'],
  ['profile change cancels old requests', 'stopProfileWork'],
  ['microphone permission QA', "'mic-permission'"],
  ['speech provider QA', "'provider-speech'"],
]);

await includesAll('apps/mobile/App.tsx', 'Image parity features', [
  ['camera/photo picker', "from 'expo-image-picker'"],
  ['image manipulation', "from 'expo-image-manipulator'"],
  ['native Vision module', "from '@tabitomo/native-vision'"],
  ['OCR overlay process', 'setOverlayItems(translatedItems)'],
  ['camera entry', "handlePickImage('camera')"],
  ['library entry', "handlePickImage('library')"],
  ['enter image language context', 'enterImageLanguageContext'],
  ['leave image language context', 'leaveImageLanguageContext'],
  ['OCR config guidance', 'OCR setup needed'],
  ['VLM config guidance', 'Vision translation setup needed'],
  ['Vision OCR QA', "'vision-ocr'"],
  ['image provider QA', "'provider-image'"],
]);

await includesAll('src/components/SettingsPanel.tsx', 'Web settings surface', [
  ['Whisper language hint', 'whisperLanguageHint('],
  ['shared section order', 'SETTINGS_SECTIONS'],
  ['Data tab', 'value="config"'],
  ['embedded config transfer', 'ImportExportDialog embedded'],
  ['General tab', 'value="general"'],
  ['Translation tab', 'value="translation"'],
  ['Speech tab', 'value="speech"'],
  ['Image tab', 'value="image"'],
  ['shared translation form', '<TranslationConnection'],
  ['speech provider', 'settings.speechRecognition.provider'],
  ['local ASR engine', 'localEngine'],
  ['shared OCR form', '<OCRSettings'],
  ['VLM settings', 'settings.vlm'],
  ['AI connection', '<ModelControls'],
  ['editable speech endpoint', '<SpeechConnection'],
]);
await includesAll('src/components/SpeechConnection.tsx', 'Speech server', [
  ['editable speech endpoint', 'id="speechEndpoint"'], ['Qwen ASR presets', 'ASR_SERVER_MODELS'],
  ['endpoint resets the speech key', "endpoint: e.target.value, apiKey: ''"],
]);

await includesAll('src/components/ui/Tabs.tsx', 'Accessible settings navigation', [
  ['tablist role', 'role="tablist"'], ['selected tab', 'aria-selected={selected}'],
  ['panel association', 'aria-labelledby={`${id}-tab-${value}`}'],
  ['keyboard navigation', "'Home', 'End'"], ['roving focus', 'tabIndex={selected ? 0 : -1}'],
]);

for (const file of ['src/components/SettingsPanel.tsx', 'src/components/WelcomeWizard.tsx']) {
  await includesAll(file, 'Shared setup and settings forms', [
    ['AI connection', '<ModelControls'], ['OCR configuration', '<OCRSettings'], ['translation configuration', '<TranslationConnection'],
  ]);
}
await includesAll('src/components/OCRSettings.tsx', 'Provider-independent OCR form', [
  ['mode contract', 'selectOCRMode'], ['shared provider choices', 'OCR_MODE_OPTIONS'], ['custom model', 'custom'], ['editable model ID', 'ocr.modelName'],
]);
await includesAll('src/utils/translation/translation.ts', 'Shared Web text requests', [['core translator', 'tabitomo-core/src/translation']]);
await includesAll('src/utils/translation/explanation.ts', 'Shared Web assistant requests', [['core assistant', 'tabitomo-core/src/assistant']]);
await includesAll('src/utils/image/imageOcr.ts', 'Shared Web image requests', [['core image', 'tabitomo-core/src/image']]);
await includesAll('src/designTheme.ts', 'Web shared palette', [['system colors', 'prefers-color-scheme: dark'], ['contrast', 'prefers-contrast: more'], ['shared theme', 'displayTheme(media.matches, contrast.matches)']]);
for (const file of ['src/components/AIConnection.tsx', 'apps/mobile/src/AIConnection.tsx']) {
  await includesAll(file, 'Provider connection parity', [
    ['provider presets', 'GENERAL_AI_PRESETS'], ['direct connection fields', '{children}'],
    ['model discovery', 'fetchAvailableModels'], ['request cleanup', 'request.current?.abort()'],
  ]);
}

await includesAll('apps/mobile/App.tsx', 'Mobile settings parity surface', [
  ['General AI section', 'title="General AI"'],
  ['General AI secure key', 'value={value.apiKey} onChangeText={apiKey => update({ apiKey })}'],
  ['Translation model section', 'title="Translation model"'],
  ['Speech section', 'title="Speech"'],
  ['Image OCR section', 'title="Image OCR"'],
  ['VLM section', 'title="VLM image translation"'],
  ['Import/export section', 'title="Import / Export"'],
  ['Shared popup panel', 'function PopupPanel'],
  ['Settings category bar', 'SettingsCategoryBar'],
  ['Native settings section menu', '<SettingsToolbar'],
  ['Settings category items', 'SETTINGS_CATEGORY_ITEMS'],
  ['Initial Settings jump target', 'initialJumpId'],
  ['Settings jump category mapping', 'getSettingsCategoryForJump'],
  ['AI category view', "activeSettingsCategory === 'general'"],
  ['Translation category view', "activeSettingsCategory === 'translation'"],
  ['shared section order', 'SETTINGS_SECTIONS'],
  ['Speech category view', "activeSettingsCategory === 'speech'"],
  ['Image category view', "activeSettingsCategory === 'image'"],
  ['Offline category view', "activeSettingsCategory === 'offline'"],
  ['Config category view', "activeSettingsCategory === 'config'"],
  ['native runtime section', 'title="Offline checks"'],
  ['local models section', 'title="Local models"'],
  ['iCloud settings section', 'title="iCloud for settings"'],
  ['Independent travel sync section', 'title="iCloud for travel"'],
  ['Explicit travel switch', 'Sync trips and footprints'],
  ['Travel sync retry', 'Sync travel now'],
  ['Separate travel cloud erasure', 'Delete iCloud travel copy'],
  ['truthful iCloud status', 'cloudSyncStatus.detail'],
  ['iCloud opt-out toggle', 'Sync settings with iCloud'],
  ['iCloud conflict help', 'newer edit wins'],
  ['center native settings switches', 'style={styles.toggleSwitch}'],
  ['settings help entry', 'function SettingsSection'],
  ['settings help popup', 'Alert.alert(title, help)'],
  ['native keyboard handling', 'KeyboardAvoidingView'],
  ['shared OCR provider choices', 'OCR_MODE_OPTIONS'],
  ['Jina key-only setup', 'label="Jina API key"'],
  ['collapsed OCR advanced options', 'More options'],
  ['shared OCR mode contract', 'selectOCRMode'],
]);

await includesAll('packages/tabitomo-core/src/image.ts', 'Shared native Qwen OCR adapter', [
  ['advanced recognition task', "task: 'advanced_recognition'"],
  ['native response geometry path', 'ocr_result?.words_info'],
  ['default Qwen 3.5 OCR model', "'qwen3.5-ocr'"],
  ['legacy endpoint normalization', "endsWith('/compatible-mode/v1')"],
  ['custom OCR extraction', "imageOCR.provider === 'custom'"],
]);

await includesAll('packages/tabitomo-core/src/inputOptions.ts', 'Shared OCR choices', [
  ['Jina provider', "label: 'Jina OCR'"], ['Qwen provider', "label: 'Alibaba Qwen-OCR'"],
]);
await includesAll('src/components/OCRSettings.tsx', 'Compact Web OCR setup', [
  ['shared provider choices', 'OCR_MODE_OPTIONS'], ['Jina key-only setup', 'Jina API key'], ['advanced options', 'More options'],
]);
await includesAll('packages/tabitomo-core/src/image.ts', 'Shared Jina adapter', [
  ['fixed endpoint', 'JINA_OCR_ENDPOINT'], ['fixed model', 'JINA_OCR_MODEL'], ['cancellation', "removeEventListener('abort'"],
]);

await includesAll('apps/mobile/plugins/withSceneLifecycle.js', 'iOS scene lifecycle', [
  ['window scene initialization', 'UIWindow(windowScene: windowScene)'],
  ['cold launch URL delivery', 'launchOptions[.url] = url'],
  ['warm URL delivery', 'openURLContexts'],
  ['scene manifest', 'UIApplicationSceneManifest'],
]);
await includesAll('apps/mobile/ios/tabitomo/Info.plist', 'Local provider native access', [
  ['release permission description', 'AI models running on a computer on your local network'],
  ['local ATS support', 'NSAllowsLocalNetworking'],
  ['scene delegate', 'TabitomoSceneDelegate'],
]);

await includesAll('apps/mobile/src/storage.ts', 'iOS CloudKit settings sync', [
  ['native module import', "from '@tabitomo/native-cloudkit'"],
  ['iOS-only sync boundary', "cloud: Platform.OS === 'ios'"],
  ['local sync opt-out key', 'SETTINGS_SYNC_ENABLED_KEY'],
  ['local sync opt-out behavior', 'settingsStore.setEnabled'],
  ['CloudKit load', 'loadCloudKitSettingsAsync'],
  ['CloudKit save', 'saveCloudKitSettingsAsync'],
  ['private travel opt-in', 'TRAVEL_SYNC_KEY'],
  ['travel load', 'loadCloudKitJournalAsync'], ['travel save', 'saveCloudKitJournalAsync'],
  ['CloudKit deletion coordinator', 'settingsStore.deleteCloud'],
  ['shared sync coordinator', 'createSettingsSyncStore'],
  ['account change protection', 'getCloudKitAccountIdentityAsync'],
  ['durable deletion receipt', 'SETTINGS_SYNC_DELETION_KEY'],
  ['local sync preference setter', 'setMobileSettingsSyncEnabled'],
  ['local Keychain cache', 'SecureStore.setItemAsync'],
]);

await includesAll('packages/tabitomo-core/src/settingsSyncStore.ts', 'Settings sync coordinator', [
  ['group conflict merge', 'mergeSettingsSyncSnapshots'],
  ['conditional save', 'remote?.changeTag ?? null'],
  ['future payload guard', "remoteDocument?.kind === 'unsupported'"],
  ['deletion marker', 'deleted: true'],
  ['account pinned across requests', 'requireSameAccount(identity)'],
  ['account-specific enable consent', 'authorizedAccount !== account.identity'],
  ['deletion-specific recreation consent', 'remote!.changeTag !== recreation?.changeTag'],
  ['recreation bound to the account', 'identity !== recreation.account'],
  ['offline local fallback', "setStatus('local-only'"],
]);

await includesAll('packages/tabitomo-native-cloudkit/ios/TabitomoNativeCloudKitModule.swift', 'Native private CloudKit module', [
  ['private database', 'privateCloudDatabase'],
  ['encrypted settings payload', 'record.encryptedValues["payload"]'],
  ['explicit timestamp', 'record["updatedAt"]'],
  ['change tag conflict guard', 'existing?.recordChangeTag == expectedChangeTag'],
  ['atomic conditional save', '.ifServerRecordUnchanged'],
  ['native account fence', 'withConfirmedAccount(expectedAccount'],
  ['isolated sync protocol', 'recordName: "settings-v2"'],
  ['isolated travel protocol', 'recordName: "journeys-v1"'],
  ['asset for large journals', 'record["contents"] = CKAsset'], ['protected upload', '.completeFileProtection'],
]);

await includesAll('.agents/skills/tabitomo-platform-parity/SKILL.md', 'Project platform parity skill', [
  ['Web and mobile parity workflow', 'Update both product surfaces in the same change'],
  ['Expo phone-first rule', 'signed iPhone builds and phone viewports first'],
  ['Expo Web boundary', 'Expo Web as a development and smoke-test surface'],
  ['default CloudKit sync', 'Enable private CloudKit settings sync by default'],
]);

await includesAll('src/components/WelcomeWizard.tsx', 'Web setup/import surface', [
  ['manual setup choice', 'Connect AI'],
  ['import settings choice', 'Import config'],
  ['file import', 'handleImportFile'],
  ['QR scanner', 'startQRScanner'],
  ['translation provider form', '<TranslationConnection'],
  ['password reveal toggle', 'showPassword'],
]);

await includesAll('apps/mobile/App.tsx', 'Mobile setup/import parity surface', [
  ['setup choice scene', "'setup-choice'"],
  ['setup manual scene', "'setup-manual'"],
  ['setup import scene', "'setup-import'"],
  ['manual setup', 'Connect AI'],
  ['encrypted config import', 'Import encrypted config'],
  ['sheet header text wraps beside close button', 'sheetHeaderText'],
  ['secure field reveal toggle', 'secureFieldReveal'],
  ['file import', 'handleImportConfigFile'],
  ['QR scanner sheet', 'QRScannerSheet'],
  ['direct setup connection', '<AIConnection'],
]);

await includesAll('src/components/ConfigScanner.tsx', 'Web QR camera lifetime', [
  ['capture at native resolution', 'video.videoWidth'],
  ['end camera capture', 'track.stop()'],
  ['release on page hide', 'pagehide'],
  ['cancel in-flight decrypt', 'if (!disposed) complete(settings)'],
]);
await includesAll('src/components/ImportExportDialog.tsx', 'Web config portability', [
  ['settings file export', 'handleExportFile'],
  ['QR export', 'handleExportQR'],
  ['file import', 'handleImportFile'],
  ['QR import', 'startQRScanner'],
  ['password reveal toggle', 'showPassword'],
]);

await includesAll('apps/mobile/App.tsx', 'Mobile config portability', [
  ['SecureStore persistence', 'saveMobileSettings'],
  ['encrypted export', 'exportConfigPayload'],
  ['encrypted import', 'importConfigPayload'],
  ['document picker', 'DocumentPicker.getDocumentAsync'],
  ['release browser picker file', 'URL.revokeObjectURL(asset.uri)'],
  ['one QR per presentation', 'accepting.current = false'],
  ['Whisper language hint', 'whisperLanguageHint('],
  ['discard outdated export', 'qrPayload === configPayload'],
  ['share sheet', 'Sharing.shareAsync'],
  ['secure input show action', "'Show {label}'"],
  ['secure input hide action', "'Hide {label}'"],
  ['QR generation', 'QRCodePreview'],
  ['QR scan', 'CameraView'],
  ['settings QR import smoke', "'settings-qr-import'"],
  ['settings config round-trip smoke', "'settings-config-roundtrip'"],
]);

await includesAll('apps/mobile/App.tsx', 'Local model parity track', [
  ['native local runtime status', 'title="Offline checks"'],
  ['model pack install', 'installModelPackFromManifestUrl'],
  ['model pack bytes install', 'installModelPackFromBytes'],
  ['installed pack activation', 'selectModelPackActivation'],
  ['ASR activation row', 'label="Active ASR"'],
  ['OCR activation row', 'label="Active OCR"'],
  ['model-pack Device QA', "'model-pack-storage'"],
  ['fixed offline model download', 'installOfflineModel'],
  ['Whisper download', "'whisper-base'"],
  ['SenseVoice download', "'sensevoice-small'"],
  ['PP-OCR v6 Small download', "'ppocr-v6-small'"],
  ['OCR settings shown for VLM reuse', 'OCR settings used by VLM'],
  ['image settings smoke selects OCR reuse', 'const SMOKE_IMAGE_SETTINGS'],
  ['native local-model module', "from '@tabitomo/native-local-models'"],
  ['native ASR inference', 'transcribeWithNativeLocalModelAsync'],
  ['native PP-OCR inference', 'recognizeTextWithNativePPOCRAsync'],
  ['native model validation', 'validateNativeLocalModelPackAsync'],
  ['unload before model delete', 'unloadNativeLocalModelAsync'],
  ['selected ASR model binding', 'getSelectedLocalASRModelId'],
]);

await includesAll('apps/mobile/src/modelPacks.ts', 'Fixed tabitomo model assets', [
  ['pinned upstream', 'https://huggingface.co'],
  ['bundled manifest', 'offlineModels.json'],
  ['manual file import', 'sourceUris'],
  ['Whisper fixed asset', "id: 'whisper-base'"],
  ['SenseVoice fixed asset', "id: 'sensevoice-small'"],
  ['PP-OCR v6 Small fixed asset', "id: 'ppocr-v6-small'"],
  ['verified fixed-model installer', 'installOfflineModel'],
  ['manifest file origin enforcement', 'allowedAssetOrigin'],
]);

await includesAll('src/utils/audio/sherpaOnnxRuntime.ts', 'Web local speech assets', [
  ['pinned speech library', 'speech-asr/dist/lib/sherpa-onnx-wasm-main-asr.wasm'],
  ['isolated speech worker', "new URL('./sherpaWorker.ts'"],
  ['shared speech language choice', 'localSpeechLanguage('],
  ['shared speech engine choice', 'localSpeechEngine('],
  ['cancelable assets', 'signal, credentials: \'omit\''],
]);
await excludesAll('src/utils/audio/sherpaOnnxRuntime.ts', 'Model host only supplies data', [
  ['runtime location from user data', 'localAssetBaseUrl'], ['dynamic code', 'new Function('],
  ['injected script', "createElement('script')"],
]);
await includesAll('packages/tabitomo-native-speech/ios/TabitomoNativeSpeechModule.swift', 'Speech completion', [
  ['wait for the final callback', 'pendingStops.append(promise)'],
  ['cancel stale permission decisions', 'self.recognitionGeneration == generation'],
  ['unavailable microphone', 'format.channelCount > 0'],
]);
for (const entry of ['src/utils/config/export.ts', 'packages/tabitomo-core/src/configExport.ts']) {
  await includesAll(entry, 'Validated portable settings', [['shared document parser', 'parseConfigDocument']]);
}
await includesAll('src/utils/image/localPpocrWorker.ts', 'Web local OCR model parity', [
  ['verified worker assets', "crypto.subtle.digest('SHA-256'"],
  ['PP-OCR v6 Small detector', "textDetectionModelName: 'PP-OCRv6_small_det'"],
  ['PP-OCR v6 Small recognizer', "textRecognitionModelName: 'PP-OCRv6_small_rec'"],
]);

await includesAll('packages/tabitomo-core/src/settings.ts', 'Shared local OCR settings contract', [
  ['PP-OCR v6 Small default model', "localModel: 'ppocr-v6-small'"],
]);

await includesAll('packages/tabitomo-native-local-models/ios/TabitomoLocalModelsBridge.mm', 'Native local inference adapters', [
  ['sherpa-onnx C API', 'SherpaOnnxCreateOfflineRecognizer'],
  ['Whisper model files', 'base-encoder.int8.onnx'],
  ['SenseVoice model file', 'model.int8.onnx'],
  ['whole Whisper characters', 'WriteWideTokens'],
  ['models released with the app in the background', 'unloadAllModels'],
  ['shared OCR pipeline', 'tabitomo::PpOcr'],
  ['PP-OCR detector', 'det.onnx'],
  ['PP-OCR recognizer', 'rec.onnx'],
  ['PP-OCR dictionary', 'dict.txt'],
  ['PP-OCR v6 Small model identity', 'ppocr-v6-small'],
]);
await includesAll('packages/tabitomo-native-local-models/ios/PpOcr.h', 'Measured OCR settings', [
  ['detector threshold', 'detectorThreshold = 0.2f'],
  ['detector box threshold', 'detectorBoxThreshold = 0.45f'],
  ['dynamic recognition width', 'recognizerMaxWidth'],
]);
await includesAll('packages/tabitomo-native-local-models/ios/PpOcr.cpp', 'Native OCR inference', [
  ['ONNX Runtime session', 'Ort::Session'],
  ['bounded inference memory', 'DisableCpuMemArena'],
  ['tilted text', 'MinimumBox'],
]);
await includesAll('apps/mobile/src/deviceOcr.ts', 'Mobile OCR reader for each language', [
  ['shared choice', 'deviceOCREngines('], ['PP-OCR', 'recognizeTextWithNativePPOCRAsync('], ['Apple Vision', 'recognizeTextInImageAsync('],
]);
await includesAll('apps/mobile/src/useVoiceInput.ts', 'Mobile local speech language', [['shared choice', 'localSpeechLanguage(']]);
await includesAll('src/utils/image/imageOcr.ts', 'Web OCR language support', [['shared choice', 'ppocrReads(']]);
await includesAll('src/utils/audio/sherpaWorker.ts', 'Web Whisper output', [['whole characters', 'wideTokens(']]);

await includesAll('scripts/mobile-model-assets-check.mjs', 'Published local-model runtime assets', [
  ['fixed asset origin', 'https://huggingface.co'],
  ['Whisper runtime files', "'base-encoder.int8.onnx', 'base-decoder.int8.onnx', 'base-tokens.txt'"],
  ['SenseVoice runtime files', "'model.int8.onnx', 'tokens.txt'"],
  ['PP-OCR runtime files', "'det.onnx', 'rec.onnx', 'dict.txt'"],
]);

await excludesAll('apps/mobile/App.tsx', 'Mobile local model product surface', [
  ['local model path field', '<Field label="Local model path"'],
  ['runtime asset URL field', '<Field label="Runtime assets URL"'],
  ['manifest URL field', '<Field\n                label="Manifest URL"'],
]);

for (const scene of [
  'main',
  'config-guidance',
  'markdown',
  'longtext',
  'image',
  'image-lightbox',
  'furigana',
  'language-picker',
  'qr-scanner',
  'device-qa',
  'settings',
  'settings-image',
  'settings-config',
  'settings-qr',
  'settings-qr-import',
  'settings-config-roundtrip',
  'text-provider-smoke',
  'image-provider-smoke',
  'speech-provider-smoke',
  'local-model-runtime-smoke',
  'settings-local',
  'settings-model-packs',
  'settings-model-pack-install',
  'setup-choice',
  'setup-manual',
  'setup-import',
]) {
  assert(mobileApp.includes(`'${scene}'`), `Mobile smoke scene ${scene} exists in app`);
  assert(iosSmoke.includes(scene), `iOS simulator smoke drives scene ${scene}`);
}

for (const checkId of [
  'secure-settings',
  'icloud-settings',
  'provider-text',
  'provider-image',
  'provider-speech',
  'tts',
  'mic-permission',
  'speech-permission',
  'on-device-speech',
  'local-asr-runtime',
  'local-ocr-runtime',
  'model-pack-storage',
  'camera-permission',
  'qr-camera-permission',
  'photo-permission',
  'capture-image',
  'pick-image',
  'vision-ocr',
  'share-file',
  'import-file',
]) {
  assert(mobileApp.includes(`'${checkId}'`), `Device QA check ${checkId} is exposed in mobile app`);
}

await includesAll('apps/mobile/App.tsx', 'Device QA report evidence metadata', [
  ['bundle identifier constant', "const TABITOMO_BUNDLE_IDENTIFIER = 'com.alkinum.tabitomo'"],
  ['build number constant', "const TABITOMO_BUILD_NUMBER = '1'"],
  ['build source constant', 'const TABITOMO_BUILD_SOURCE'],
  ['report bundle identifier field', 'bundleIdentifier: TABITOMO_BUNDLE_IDENTIFIER'],
  ['report build number field', 'buildNumber: TABITOMO_BUILD_NUMBER'],
  ['report build source field', 'buildSource: TABITOMO_BUILD_SOURCE'],
  ['physical device field', 'isPhysicalDevice: Device.isDevice === true'],
  ['simulator field', 'isSimulator: Device.isDevice !== true'],
  ['device model field', 'deviceModel: Device.modelName'],
]);

await includesAll('scripts/ios-device-qa-report-check.mjs', 'Device QA report validator evidence metadata', [
  ['app object requirement', 'Report app metadata must be an object.'],
  ['bundle identifier requirement', "report.app?.bundleIdentifier === 'com.alkinum.tabitomo'"],
  ['build number requirement', 'report.app?.buildNumber'],
  ['build source requirement', 'report.app?.buildSource'],
  ['physical device requirement', 'Release Device QA report must be exported from a physical iPhone'],
  ['simulator rejection requirement', 'Release Device QA report must not be exported from a simulator'],
  ['all checks required by default', "const requiredMode = process.env.TABITOMO_DEVICE_QA_REQUIRED || 'all'"],
]);

await includesAll('scripts/mobile-release-evidence.mjs', 'Release evidence real-device guard', [
  ['sample fixture path', 'sampleDeviceReportPath'],
  ['same-file sample detection', 'sameFilePath'],
  ['sample fixture manifest field', 'sampleFixture'],
  ['strict sample rejection', 'Device QA report is the checked-in sample fixture'],
  ['signed iPhone next action', 'export a signed iPhone report'],
]);

await includesAll('scripts/expo-web-smoke.mjs', 'Expo web smoke parity coverage', [
  ['first-run setup', 'Set up tabitomo'],
  ['settings import/export', 'Settings import'],
  ['mock text provider', 'mockProviderEndpoint'],
  ['VLM image flow', 'VLM'],
  ['OCR overlay flow', 'OCR'],
]);

await includesAll('scripts/provider-smoke.ts', 'Real provider smoke parity coverage', [
  ['translation', "'translation'"],
  ['explanation', "'explanation'"],
  ['Q&A', "'qa'"],
  ['furigana', "'furigana'"],
  ['VLM', "'vlm'"],
  ['OCR', "'ocr'"],
  ['ASR', "'asr'"],
]);


for (const file of ['src/components/AIConnection.tsx', 'apps/mobile/src/AIConnection.tsx', 'packages/tabitomo-core/src/connections.ts']) {
  await excludesAll(file, 'Direct API key connection', [['no authorization session', 'createOpenRouterSession'], ['no code exchange', 'exchangeOpenRouterCode']]);
}
for (const file of ['src/components/SettingsPanel.tsx', 'src/components/WelcomeWizard.tsx', 'apps/mobile/App.tsx']) {
  await excludesAll(file, 'Automatic API compatibility', [['no protocol picker', 'API_FORMAT_OPTIONS']]);
}
for (const file of ['src/components/TranslationTool.tsx', 'apps/mobile/App.tsx']) {
  await includesAll(file, 'Shared image behavior', [
    ['resolve active vision source', 'imageSetupIssue('], ['bounded OCR translations', 'translateOCRLines('],
  ]);
}
await excludesAll('src/components/TranslationTool.tsx', 'No photo or translation logs', [['console log', 'console.log(']]);
await includesAll('packages/tabitomo-core/src/provider.ts', 'Shared API compatibility', [
  ['provider authentication', 'connectionHeaders(config)'],
  ['automatic transport', 'requestOpenAI'], ['bounded protocol fallback', 'isUnsupportedProtocol'], ['Responses image input', "type: 'input_image'"],
]);


await includesAll('packages/tabitomo-core/src/translationModels.ts', 'Translation model families', [
  ['MT2 capability', "'hy-mt2'"],
]);
for (const file of ['src/components/TranslationConnection.tsx', 'apps/mobile/App.tsx']) {
  await includesAll(file, 'Translation model configuration parity', [
    ['shared connection updates', 'updateTranslationConnection'], ['translation catalog', 'purpose="translation"'],
    ['advanced output', 'More options'],
  ]);
}

for (const file of ['packages/tabitomo-core/src/providerPresets.ts', 'apps/mobile/App.tsx', 'src/components/TranslationConnection.tsx', 'packages/tabitomo-core/src/translation.ts']) {
  await excludesAll(file, 'Removed legacy provider integration', [
    ['no SiliconFlow integration', 'siliconflow'], ['no old Hunyuan handler', 'Hunyuan-MT-7B'],
    ['no forced output restriction', 'requiresPlainTranslationOutput'], ['no trailing translation deletion', 'filterTrailingBrackets'],
  ]);
}
await includesAll('packages/tabitomo-core/src/settings.ts', 'Generic transcription migration', [
  ['generic provider type', "'openai-compatible'"], ['import boundary migration', 'normalizeSpeechRecognitionProvider'],
]);

await includesAll('apps/mobile/src/SafeAreaLayout.tsx', 'Measured native Safe Area', [
  ['system insets', 'useSafeAreaInsets'], ['top padding', 'paddingTop: insets.top'],
  ['bottom padding', 'paddingBottom: bottomInset'], ['screen geometry', 'getScreenFrameAsync'],
  ['sheet keyboard intersection', 'frame.y + frame.height - keyboard.screenY'],
  ['native geometry required in simulator', 'nativeScreenCoordinates: Boolean(nativeLayout)'],
  ['root insets match UIKit', 'insets.bottom - (outer.safeBottom'],
]);
await includesAll('apps/mobile/modules/tabitomo-layout/ios/TabitomoLayoutModule.swift', 'UIKit coordinate conversion', [
  ['view lookup', 'findView(withTag: tag'], ['screen conversion', 'window.screen.coordinateSpace'], ['measured root insets', 'window.safeAreaInsets'],
  ['main thread', '.runOnQueue(.main)'],
]);
await includesAll('apps/mobile/App.tsx', 'Safe Area host boundaries', [
  ['root initial metrics', 'initialMetrics={initialWindowMetrics}'],
  ['workspace layout', 'name="workspace"'], ['native sheet layout', 'name="sheet"'],
  ['full-screen preview layout', 'name="lightbox"'], ['dismissal regression', "'safe-area-return'"],
]);

await includesAll('packages/tabitomo-core/src/privacy.ts', 'Data sharing boundary', [
  ['validate every recipient', 'providerOrigin(endpoint)'], ['abort before send', 'signal?.aborted'],
  ['no silent redirects', "redirect: 'error'"], ['no ambient cookies', "credentials: 'omit'"],
]);
for (const file of ['provider.ts', 'image.ts', 'speech.ts', 'connections.ts']) await includesAll(`packages/tabitomo-core/src/${file}`, 'Hosted requests use the common transport', [['provider transport', 'privateProviderFetch']]);
for (const file of ['src/components/PrivacyControls.tsx', 'apps/mobile/src/PrivacyControls.tsx']) await includesAll(file, 'Privacy controls parity', [['policy', 'PRIVACY_SECTIONS'], ['delete settings', 'Delete saved settings'], ['travel deletion', 'Delete travel data']]);
await includesAll('apps/mobile/src/privacy.ts', 'Native privacy transport', [['Expo redirect enforcement', "from 'expo/fetch'"], ['configured services', 'setProviderTransport']]);
await includesAll('src/AppRouter.tsx', 'Web-only marketing entry', [['app route', 'path="/app/*"'], ['return visit', 'HomeRoute'], ['explicit landing', 'path="/welcome"']]);

await includesAll('apps/mobile/App.tsx', 'Setup layout and keyboard contract', [
  ['content sized choice sheet', "compactHeight={step === 'choice'"],
  ['native form scroll owns keyboard', "automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}"],
  ['header back action', 'icon={ChevronLeft} label="Back"'],
  ['keyboard dismissal scene', 'setup-keyboard-dismiss'],
]);
await excludesAll('apps/mobile/App.tsx', 'Stable workspace chrome', [
  ['no keyboard-driven brand resizing', 'styles.brandEditing'],
  ['no disappearing mode selector', '!keyboardVisible &&'],
]);
await includesAll('apps/mobile/modules/tabitomo-layout/ios/TabitomoLayoutModule.swift', 'Native setup height', [
  ['content detent', 'tabitomoCompact'], ['animate existing presentation', 'sheet.animateChanges(update)'],
]);

await includesAll('src/components/ui/ModalSurface.tsx', 'Browser popup interaction', [
  ['shared focus and Escape primitive', '@radix-ui/react-dialog'],
  ['keyboard-neutral initial focus', 'preventScroll: true'],
  ['restore focus', 'onCloseAutoFocus'],
]);
await includesAll('apps/mobile/App.tsx', 'Accessible image preview', [
  ['bounded preview heading', 'style={styles.lightboxHeading}'],
  ['image-relative overlay text', 'allowFontScaling={false}'],
]);
await includesAll('scripts/ios-simulator-smoke.mjs', 'Whole UI review matrix', [
  ['dark variants', 'IOS_SMOKE_ALL_THEMES'],
  ['speech settings', 'settings-speech'],
  ['optional speech setup', 'setup-speech'],
  ['optional image setup', 'setup-image'],
]);

for (const dir of ['src/travel', 'apps/mobile/src/travel']) {
  await includesAll(dir + '/Plan.tsx', 'Manual planner', [
    ['add stop', 'blankStop'], ['reorder', 'moveStop'], ['reservation time', 'visitDetail'],
    ['history entry point', 'Travel history'], ['completed trip', 'trip.completed'], ['trip notes', 'trip.memory'],
    ['manual routes', 'legDetail'], ['route query', 'routeDay'], ['geo ordering', 'nearby: true'], ['stop navigation', "case 'directions'"],
    ['record visits', 'markStop('], ['move to next', 'makeNext('], ['undo skip', 'Restore '],
    ['visit time', 'visitLabel('], ['skip inactive route legs', 'currentRoute('], ['today', 'tripDayIndex('], ['calendar changes', 'watchLocalDay'],
    ['common stop menu', 'stopActions('], ['access to all stops', 'More for '], ['date strip only for multiple days', 'trip.days.length > 1'],
  ]);
  await includesAll(dir + '/History.tsx', 'Travel history and footprints', [
    ['shared history', 'historyList('], ['date filters', 'historyMonths()'], ['search', 'Search history'],
    ['manual trip', "kind: 'trip'"], ['manual footprints', 'saveFootprint('], ['check-in review', 'recordVisit('],
    ['remove log entry', 'removeFootprint('], ['one-time location', 'footprintLocation('],
    ['map picker', 'pickOnMap('], ['footprint map', 'places={pins}'], ['itinerary return', 'Open trip day'],
  ]);
  await includesAll(dir + '/Progress.tsx', 'In-trip guidance', [
    ['shared time and location logic', 'PlanMonitor'], ['foreground only', 'monitor.setVisible('],
    ['start and stop explicitly', 'monitor.setTracking('], ['location permission fallback', 'view.issue'],
    ['quick navigation', 'navigationURL('], ['travel time from here', 'monitor.checkEta('],
    ['time-based nearby places', 'monitor.findNearby('], ['review insertion', 'nearbyEditor('],
  ]);
  await includesAll(dir + '/Editors.tsx', 'Day and transport controls', [
    ['actual departure preview', 'departurePreview('], ['apply departure', 'adjustDeparture('],
    ['choose a departure date', 'departureDates('], ['read date and time together', 'departureNow('],
    ['move existing stop', 'stopPosition('], ['first slot', 'START_OF_DAY'],
    ['choose insertion point', 'placementOptions('], ['manual time override', 'enteredTime'],
    ['manual editor', 'saveStop'], ['date span', 'saveTrip'], ['compare modes', 'travel.compare('],
    ['directions', 'MapsLink'], ['current location handoff', 'directionsFromHere'], ['map pin picker', 'pickOnMap'], ['map search', 'findPlaces'], ['draft preview', 'applyPlan'],
    ['existing route order', 'applyOrder'], ['pin draft stop', 'pinSuggestion'],
    ['compare arrival times', 'connectionTiming'], ['fastest returned route', 'fastestMode'],
    ['local order preview', 'preview.distanceChange'], ['cancel order', 'Keep current order'],
  ]);
  await includesAll(dir + '/Companion.tsx', 'Guide and phrasebook', [
    ['session drafts', 'state.drafts'],
    ['guide', "generate('ask'"], ['phrases', "generate('phrases'"], ['save offline', 'saveDialogue'],
    ['map result attribution', 'guideLookupLabel'], ['walking estimates', 'walkLabel'], ['detour insertion', 'suggestedPosition('],
    ['grounding links', '<Sources'], ['starter conversations', 'starterDialogues'],
  ]);
  const web = dir === 'src/travel';
  await includesAll(dir + (web ? '/TripMap.tsx' : '/platform.tsx'), 'Interactive map', [['map view', 'TripMap']]);
  await includesAll(dir + (web ? '/platform.ts' : '/platform.tsx'), 'Platform travel adapters', [
    ['journeys', 'TravelSession'], ['text model', 'setDeviceTextRuntime'],
    ['platform maps', 'renderer:'], ['Apple guide search', 'withAppleGuide'],
  ]);
}
await includesAll('apps/mobile/src/travel/cloud.ts', 'iOS travel sync lifecycle', [
  ['native only', "Platform.OS === 'ios'"], ['foreground resume', 'AppState.addEventListener'], ['edit protection', 'setEditing('],
]);
await includesAll('packages/tabitomo-core/src/travel/sync.ts', 'Travel CloudKit coordinator', [
  ['conditional deletion marker', 'deleted: true'], ['account fence', 'this.confirm('],
  ['conflict merge', 'mergeReplicas('], ['local revision fence', 'acceptSyncedJournal('],
]);
await includesAll('apps/mobile/src/travel/TravelRoot.tsx', 'Mobile workspace', [
  ['native travel sync entry', 'Travel sync settings'], ['system tabs', '<SystemTabs'], ['accessible tab fallback', 'TRAVEL_PAGES'], ['task-specific model status', 'translationControl'],
]);
await includesAll('apps/mobile/modules/tabitomo-layout/ios/TravelControls.swift', 'Native interaction', [
  ['model segments', 'UISegmentedControl()'], ['per-source availability', 'forSegmentAt:'],
  ['native tab bar', 'UITabBar()'], ['stop actions', 'UIMenu('], ['system symbols', 'UIImage(systemName:'], ['toolbar controls', 'UIButton.Configuration'],
]);
await includesAll('src/components/ModelControls.tsx', 'Web general models', [
  ['General AI key', 'profile.apiKey'], ['catalog', '<AIConnection'], ['on-device', 'deviceTextStatus'],
  ['network model', 'inference.local'], ['web search', 'inference.searchKey'],
]);
await includesAll('apps/mobile/App.tsx', 'Mobile general models', [
  ['shared forms', '<ModelFields'], ['device', 'deviceTextStatus'], ['local', 'inference.local'], ['search', 'inference.searchKey'],
]);
await includesAll('apps/mobile/modules/tabitomo-travel/ios/TabitomoTravelModule.swift', 'Apple adapters', [
  ['place search', 'MKLocalSearch'], ['route query', 'MKDirections'], ['transit ETA', 'calculateETA'],
  ['device model', 'LanguageModelSession'], ['location', 'requestLocation()'], ['foreground progress', 'progressLocation'], ['reported accuracy', 'location.horizontalAccuracy'],
]);
await includesAll('src/travel/browserJournal.ts', 'Cross-tab storage', [
  ['version check', 'JournalConflict'], ['reload before leaving', 'pagehide'], ['sync tabs', 'storage'],
]);
await includesAll('src/travel/openMap.ts', 'Web keyless map', [
  ['map renderer', 'maplibre-gl'], ['tile styles', 'tiles.openfreemap.org'], ['persistent attribution', 'compact: false'],
  ['only provider geometry', 'leg.parts'], ['manual map placement', 'pickedPin'],
]);
await includesAll('packages/tabitomo-core/src/travel/progress.ts', 'Trip progress', [
  ['calendar day', 'progressForDay('], ['precision and age', 'reliableFix('], ['timed map requests', 'optionalMapLookup('],
]);
await includesAll('packages/tabitomo-core/src/travel/journal.ts', 'Local visit persistence', [
  ['visit mark', 'visitedAt'], ['skipped stop', 'skipped'], ['bypass provenance', 'transferFrom'],
]);
await includesAll('packages/tabitomo-core/src/travel/nearby.ts', 'Guide place context', [
  ['bounded map context', 'optionalMapLookup'], ['walking caps applied before inference', 'withinWalkingLimits'],
  ['Apple estimates', 'walkingEstimate'], ['onward destination', 'next?.coordinate'],
]);
await includesAll('server/geoapify.ts', 'Server map tools', [
  ['bounded schema', 'z.strictObject'], ['Geoapify POI', 'search_places'], ['walking matrix', 'calculate_route_matrix'],
  ['REST geocoding', '/v1/geocode/search'], ['transit estimates', 'approximated_transit'],
]);
await excludesAll('src/travel/geo.ts', 'Browser has no provider keys', [
  ['Geoapify key', 'GEOAPIFY_API_KEY'], ['raw MCP access', '/v1/mcp'],
]);
await includesAll('packages/tabitomo-core/src/travel/guide.ts', 'Search and prompt contract', [
  ['DeepSeek Web Search', '/v1/tools/search'], ['coarse context', 'toFixed(2)'], ['provider boundary', 'privateProviderFetch'],
]);
await includesAll('packages/tabitomo-core/src/i18n/index.ts', 'Interface languages', [
  ['shared language list', 'UI_LANGUAGES'], ['system language matching', 'matchLocale('], ['plural forms', 'export function plural('],
]);
for (const [file, label] of [['src/locale.ts', 'Web'], ['apps/mobile/src/locale.ts', 'Mobile']]) {
  await includesAll(file, `${label} interface language`, [
    ['device preference', 'LOCALE_KEY'], ['saved choice', 'chooseLocale('], ['live updates', 'useSyncExternalStore(subscribeLocale'],
    ...['zh', 'zh-Hant', 'ja', 'ko', 'fr', 'es'].map(locale => [`${locale} catalog`, `messages/${locale}.json`]),
  ]);
}
await includesAll('src/components/LanguagePicker.tsx', 'Web language picker', [['label', 'App language'], ['system option', 'System language']]);
await includesAll('apps/mobile/src/AppLanguage.tsx', 'Mobile language picker', [['label', 'App language'], ['system option', 'System language']]);
await includesAll('apps/mobile/App.tsx', 'Mobile language entry points', [['setup and Settings', '<AppLanguage theme={theme} />'], ['live updates', 'useLocale()']]);
await includesAll('src/components/SettingsPanel.tsx', 'Web language entry point', [['Settings', '<LanguagePicker']]);
await includesAll('src/components/WelcomeWizard.tsx', 'Web language entry point', [['setup', '<LanguagePicker']]);

const failures = checks.filter((check) => !check.ok);
for (const check of checks) {
  console.log(`${check.ok ? 'ok' : 'not ok'} - ${check.message}`);
}

if (failures.length > 0) {
  console.error(`Mobile parity audit failed: ${failures.length}/${checks.length} checks failed.`);
  process.exit(1);
}

console.log(`Mobile parity audit passed: ${checks.length} checks.`);
