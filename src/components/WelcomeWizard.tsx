import { errorText, t } from '../../packages/tabitomo-core/src/i18n';
import { getSherpaModelInfo } from '../utils/audio/sherpaOnnxRuntime';
import { SpeechConnection } from './SpeechConnection';
import { PrivacyControls } from './PrivacyControls';
import { ModalSurface } from './ui/ModalSurface';
import { TranslationConnection } from './TranslationConnection';
import { clearTranslationOverride } from '../../packages/tabitomo-core/src/providerPresets';
import { OCRSettings, VisionSource } from './OCRSettings';
import { hasGeneralAISettings, hasProviderConnection } from '../utils/config/settings';
import { LanguagePicker } from './LanguagePicker';
import { ModelControls } from './ModelControls';
import React, { useState, useRef, useEffect } from 'react';
import { Plug, X, Upload, Scan, Eye, EyeOff, Mic, Image as ImageIcon, CheckCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import { AISettings, DEFAULT_SETTINGS, normalizeSettings, type LocalAsrEngine, type LocalVadMode } from '../utils/config/settings';
import { importConfigFromFile } from '../utils/config/export';
import { ConfigScanner } from './ConfigScanner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Switch } from './ui/switch';
import { useBackdropClose } from '../hooks/useBackdropClose';

interface WelcomeWizardProps {
  isOpen: boolean;
  onComplete: (settings: AISettings) => void;
  onSkip: () => void;
}

type ConfigMode = 'general' | 'translation';
type Mode = 'import-file' | 'import-qr';
type Step = 'choice' | 'translation' | 'speech' | 'image';

export const WelcomeWizard: React.FC<WelcomeWizardProps> = ({ isOpen, onComplete, onSkip }) => {
  const [setupMode, setSetupMode] = useState<'manual' | 'import'>('manual');
  const [currentStep, setCurrentStep] = useState<Step>('choice');
  const [configMode, setConfigMode] = useState<ConfigMode>('general');
  const [settings, setSettings] = useState<AISettings>(DEFAULT_SETTINGS);

  // Import state
  const [importMode, setImportMode] = useState<Mode | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const scannerGeneration = useRef(0);
  useEffect(() => {
    setIsScanning(false);
    setIsProcessing(false);
    return () => { scannerGeneration.current += 1; };
  }, [isOpen, setupMode, importMode]);

  const backdropCloseHandlers = useBackdropClose<HTMLDivElement>({ onClose: onSkip });

  if (!isOpen) return null;

  const handleTranslationNext = () => {
    // Validate based on config mode
    if (configMode === 'general') {
      const hasGeneralAI = hasGeneralAISettings(settings);
      if (!hasGeneralAI) return;
    } else {
      const hasTranslation = hasProviderConnection(settings);
      if (!hasTranslation) return;
    }

    setCurrentStep('speech');
  };

  const handleSpeechNext = () => {
    setCurrentStep('image');
  };

  const handleImageComplete = () => {
    const finalSettings = normalizeSettings(configMode === 'general' ? clearTranslationOverride(settings) : settings);
    setSaveError(null);
    try { onComplete(finalSettings); }
    catch (error) { setSaveError(errorText(error, 'Could not save settings. Try again.')); }
  };

  const handleSetLater = () => {
    if (currentStep === 'speech') {
      setCurrentStep('image');
    } else if (currentStep === 'image') {
      handleImageComplete();
    }
  };

  // Import handlers
  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !password) {
      setImportError(t('Please select a file and enter the password'));
      return;
    }

    const generation = scannerGeneration.current;
    setIsProcessing(true);
    setImportError(null);
    try {
      const imported = await importConfigFromFile(file, password);
      if (generation !== scannerGeneration.current) return;
      onComplete(imported);
    } catch (err) {
      if (generation !== scannerGeneration.current) return;
      setImportError(t('Import failed: {error}', { error: errorText(err, 'Invalid password or corrupted file') }));
    } finally {
      if (generation === scannerGeneration.current) {
        setIsProcessing(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    }
  };

  const startQRScanner = () => {
    setImportError(null);
    setIsScanning(true);
  };
  const stopQRScanner = () => {
    scannerGeneration.current += 1;
    setIsProcessing(false);
    setIsScanning(false);
  };

  const resetImport = () => {
    stopQRScanner();
    setImportMode(null);
    setPassword('');
    setShowPassword(false);
    setImportError(null);
  };

  const handleBackToChoice = () => {
    resetImport();
    setCurrentStep('choice');
    setSetupMode('manual');
  };

  const isChoice = currentStep === 'choice' && setupMode === 'manual';
  const title = isChoice ? t('Set up tabitomo') : setupMode === 'import' ? t('Import config') : currentStep === 'translation' ? t('Connect a model') : currentStep === 'speech' ? t('Speech input') : t('Image translation');
  const goBack = () => {
    if (setupMode === 'import' && importMode) resetImport();
    else if (setupMode === 'import' || currentStep === 'translation') handleBackToChoice();
    else setCurrentStep(currentStep === 'image' ? 'speech' : 'translation');
  };

  return (
    <ModalSurface title={title} onClose={onSkip}>
    <div
      className="safe-modal fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
      {...backdropCloseHandlers}
    >
      <div data-step={isChoice ? 'choice' : 'form'} className="setup-dialog relative w-full max-w-md rounded-3xl shadow-2xl">
        <div className="setup-header">
          {!isChoice && <button type="button" aria-label={t('Back')} onClick={goBack}><ChevronLeft size={21} /></button>}
          <h2 id="setup-title">{title}</h2>
          <button type="button" onClick={onSkip} aria-label={t('Skip for now')}><X size={21} /></button>
        </div>

        {saveError && <p role="alert" className="px-6 pt-3 text-sm text-red-600 dark:text-red-400">{saveError}</p>}
        {/* Content */}
        <div className="setup-content custom-scrollbar">
          {isChoice && <div className="setup-choices">
            <LanguagePicker />
            <div className="setup-choice-group">
              <button type="button" className="setup-choice" aria-label={t('Connect AI')} onClick={() => { setSetupMode('manual'); setCurrentStep('translation'); }}>
                <span className="setup-choice-icon"><Plug size={22} /></span>
                <span><strong>{t('Connect AI')}</strong></span>
                <ChevronRight size={18} />
              </button>
              <button type="button" className="setup-choice" aria-label={t('Import config')} onClick={() => setSetupMode('import')}>
                <span className="setup-choice-icon"><Upload size={21} /></span>
                <span><strong>{t('Import config')}</strong></span>
                <ChevronRight size={18} />
              </button>
            </div>
            <PrivacyControls compact />
          </div>}

          {currentStep === 'translation' && setupMode === 'manual' && (
            <div className="space-y-4">

              <div className="setup-mode" role="group" aria-label={t('Connection type')}>
                <button type="button" aria-pressed={configMode === 'general'} onClick={() => setConfigMode('general')}>{t('General AI')}</button>
                <button type="button" aria-pressed={configMode === 'translation'} onClick={() => setConfigMode('translation')}>{t('Translation')}</button>
              </div>

              {configMode === 'general' ? (
                <div className="space-y-3">
                  <ModelControls setup settings={settings} onChange={setSettings} />
                </div>
              ) : (
                <div className="space-y-3">
                  <TranslationConnection settings={settings} onChange={setSettings} />
                </div>
              )}

              <button onClick={handleImageComplete} disabled={configMode === 'general' ? !hasGeneralAISettings(settings) : !hasProviderConnection(settings)} className="workspace-primary w-full justify-center">{t('Finish setup')}</button>
              <button onClick={handleTranslationNext} disabled={configMode === 'general' ? !(hasGeneralAISettings(settings)) : !(hasProviderConnection(settings))} className="setup-later w-full disabled:opacity-50">
                {t('Speech & image options')}
              </button>
            </div>
          )}

          {currentStep === 'speech' && (
            <div className="space-y-4">

              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-800 dark:text-white flex items-center gap-2">
                  <Mic className="w-4 h-4" />
                  {t('Speech Recognition')}
                </h3>
                <span className="text-xs text-gray-500 dark:text-gray-400">{t('Step 2 of 3')}</span>
              </div>

              <div className="space-y-3">
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('Provider')}</label>
                  <Select
                    value={settings.speechRecognition.provider}
                    onValueChange={(value: 'web-speech' | 'openai-compatible' | 'local') =>
                      setSettings({
                        ...settings,
                        speechRecognition: {
                          ...settings.speechRecognition,
                          provider: value,
                          localEngine: settings.speechRecognition.localEngine || 'whisper',
                          vadMode: settings.speechRecognition.vadMode || 'silero',
                        },
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="web-speech">{t('Web Speech API (Browser)')}</SelectItem>
                      <SelectItem value="openai-compatible">{t('Compatible transcription API')}</SelectItem>
                      <SelectItem value="local">{t('Local Model (sherpa-onnx)')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {settings.speechRecognition.provider === 'openai-compatible' && (
                  <SpeechConnection settings={settings} onChange={setSettings} setup />
                )}

                {settings.speechRecognition.provider === 'local' && (
                  <>
                    <div className="space-y-2">
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('Local Engine')}</label>
                      <Select
                        value={settings.speechRecognition.localEngine || 'whisper'}
                        onValueChange={(value: LocalAsrEngine) =>
                          setSettings({
                            ...settings,
                            speechRecognition: {
                              ...settings.speechRecognition,
                              localEngine: value,
                            },
                          })
                        }
                      >
                        <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                          <SelectItem value="whisper">Whisper</SelectItem>
                          <SelectItem value="sensevoice">SenseVoice</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('Model Directory URL')}</label>
                      <input
                        type="text"
                        value={settings.speechRecognition.localModelPath || ''}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            speechRecognition: { ...settings.speechRecognition, localModelPath: e.target.value },
                          })
                        }
                        placeholder="https://example.com/models/sherpa-whisper-base"
                        className="w-full px-3 py-2 text-sm rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:border-indigo-500 focus:outline-none transition-colors"
                      />
                      <p className="text-xs text-gray-500 dark:text-gray-400">{getSherpaModelInfo(settings).description}</p>

                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('VAD Mode')}</label>
                      <Select
                        value={settings.speechRecognition.vadMode || 'silero'}
                        onValueChange={(value: LocalVadMode) =>
                          setSettings({
                            ...settings,
                            speechRecognition: { ...settings.speechRecognition, vadMode: value },
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="silero">Silero VAD</SelectItem>
                          <SelectItem value="energy">{t('Energy fallback')}</SelectItem>
                          <SelectItem value="off">{t('Off')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </>
                )}

                {(settings.speechRecognition.provider === 'openai-compatible' || settings.speechRecognition.provider === 'local') && (
                  <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-900/50 rounded-xl">
                    <label htmlFor="realtimeTranscription" className="text-sm text-gray-700 dark:text-gray-300">{t('Realtime Transcription')}</label>
                    <Switch
                      id="realtimeTranscription"
                      checked={settings.speechRecognition.enableRealtimeTranscription !== false}
                      onCheckedChange={(checked) =>
                        setSettings({
                          ...settings,
                          speechRecognition: {
                            ...settings.speechRecognition,
                            enableRealtimeTranscription: checked,
                          },
                        })
                      }
                    />
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <button onClick={handleSetLater} className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-xl transition-all duration-200 btn-pop">
                  {t('Set it later')}
                </button>
                <button onClick={handleSpeechNext} className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-indigo-500 text-white font-semibold rounded-xl cute-shadow hover:bg-indigo-400 transition-all duration-200 btn-pop">
                  <ImageIcon className="w-5 h-5" />
                  {t('Next: Image Recognition')}
                </button>
              </div>
            </div>
          )}

          {currentStep === 'image' && (
            <div className="space-y-4">

              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-800 dark:text-white flex items-center gap-2">
                  <ImageIcon className="w-4 h-4" />
                  {t('OCR Recognition')}
                </h3>
                <span className="text-xs text-gray-500 dark:text-gray-400">{t('Step 3 of 3')}</span>
              </div>

              <div className="space-y-4">
                <OCRSettings settings={settings} onChange={setSettings} />

                {/* VLM Section */}
                <div className="space-y-3 pt-5 border-t-2 border-gray-200 dark:border-gray-700">
                  <h3 className="text-sm font-bold text-gray-800 dark:text-white flex items-center gap-2">
                    <ImageIcon className="w-4 h-4" />
                    {t('VLM Direct Translation')}
                  </h3>
                  <VisionSource settings={settings} onChange={setSettings} />

                  {!settings.vlm.useGeneralAI && !settings.vlm.useCustom && (
                    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-800 dark:bg-indigo-900/20">
                      <div className="text-sm font-semibold text-gray-800 dark:text-white">{t('OCR settings used by VLM')}</div>
                      {['local-ppocr', 'jina'].includes(settings.imageOCR.provider) && <p className="text-xs text-gray-500 dark:text-gray-400">
                        {t('Choose General AI or Custom for direct image translation.')}
                      </p>}
                    </div>
                  )}

                  {!settings.vlm.useGeneralAI && settings.vlm.useCustom && (
                    <>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('VLM API Endpoint')}</label>
                        <input
                          type="text"
                          value={settings.vlm.endpoint || ''}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              vlm: { ...settings.vlm, endpoint: e.target.value, apiKey: '' },
                            })
                          }
                          placeholder="https://api.example.com/v1"
                          className="w-full px-3 py-2 text-sm rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:border-indigo-500 focus:outline-none transition-colors"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('VLM Model Name')}</label>
                        <input
                          type="text"
                          value={settings.vlm.modelName || ''}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              vlm: { ...settings.vlm, modelName: e.target.value },
                            })
                          }
                          placeholder="gpt-4o"
                          className="w-full px-3 py-2 text-sm rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:border-indigo-500 focus:outline-none transition-colors"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('VLM API Key')}</label>
                        <input
                          type="password"
                          value={settings.vlm.apiKey || ''}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              vlm: { ...settings.vlm, apiKey: e.target.value },
                            })
                          }
                          placeholder="sk-..."
                          className="w-full px-3 py-2 text-sm rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:border-indigo-500 focus:outline-none transition-colors"
                        />
                      </div>
                    </>
                  )}

                  {/* Thinking Mode Toggle */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <label htmlFor="thinkingMode" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                          {t('Enable Thinking Mode')}
                        </label>

                      </div>
                      <Switch
                        id="thinkingMode"
                        checked={settings.vlm?.enableThinking || false}
                        onCheckedChange={(checked) =>
                          setSettings({
                            ...settings,
                            vlm: { ...settings.vlm, enableThinking: checked },
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button onClick={handleSetLater} className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-xl transition-all duration-200 btn-pop">
                  {t('Set it later')}
                </button>
                <button onClick={handleImageComplete} className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-indigo-500 text-white font-semibold rounded-xl cute-shadow hover:bg-indigo-400 transition-all duration-200 btn-pop">
                  <CheckCircle className="w-5 h-5" />
                  {t('Complete Setup')}
                </button>
              </div>
            </div>
          )}

          {setupMode === 'import' && (
            <div className="space-y-4">

              {!importMode ? (
                <div className="space-y-4">

                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => setImportMode('import-file')} className="p-4 rounded-xl border-2 border-gray-200 dark:border-gray-700 hover:border-indigo-200 dark:hover:border-indigo-800 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-all duration-200 min-h-[100px] flex flex-col items-center justify-center btn-pop">
                      <Upload className="w-6 h-6 mb-2 text-indigo-500" />
                      <div className="text-sm font-bold text-gray-800 dark:text-white">{t('File')}</div>

                    </button>
                    <button onClick={() => setImportMode('import-qr')} className="p-4 rounded-xl border-2 border-gray-200 dark:border-gray-700 hover:border-indigo-200 dark:hover:border-indigo-800 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-all duration-200 min-h-[100px] flex flex-col items-center justify-center btn-pop">
                      <Scan className="w-6 h-6 mb-2 text-indigo-500" />
                      <div className="text-sm font-bold text-gray-800 dark:text-white">{t('Scan QR')}</div>

                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Password Input */}
                  <div className="space-y-1.5">
                    <label htmlFor="password" className="block text-sm font-semibold text-gray-700 dark:text-gray-300">
                      {t('Password')}
                    </label>
                    <div className="relative">
                      <input id="password" type={showPassword ? 'text' : 'password'} value={password} disabled={isScanning || isProcessing} onChange={(e) => { setPassword(e.target.value); setImportError(null); }} placeholder={t('Enter decryption password')} className="w-full px-3 py-2 pr-10 text-sm rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:border-indigo-500 focus:outline-none transition-colors" />
                      <button type="button" aria-label={showPassword ? t('Hide password') : t('Show password')} onClick={() => setShowPassword(!showPassword)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Import File */}
                  {importMode === 'import-file' && (
                    <>
                      <input ref={fileInputRef} type="file" accept=".ttconfig" onChange={handleImportFile} className="hidden" />
                      <button onClick={() => fileInputRef.current?.click()} disabled={isProcessing || !password} className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-indigo-500 text-white font-semibold rounded-xl cute-shadow hover:bg-indigo-400 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 btn-pop">
                        <Upload className="w-4 h-4" />
                        {isProcessing ? t('Importing...') : t('Select File')}
                      </button>
                    </>
                  )}

                  {/* Import QR */}
                  {importMode === 'import-qr' && (
                    <>
                      {!isScanning ? (
                        <button onClick={startQRScanner} disabled={isProcessing || !password} className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-indigo-500 text-white font-semibold rounded-xl cute-shadow hover:bg-indigo-400 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 btn-pop">
                          <Scan className="w-4 h-4" />
                          {t('Start Scanning')}
                        </button>
                      ) : (
                        <div className="space-y-3">
                          <ConfigScanner id="qr-reader-wizard" password={password} onImport={onComplete}
                            onStop={message => { setIsScanning(false); setImportError(message ?? null); }} />
                          <button onClick={stopQRScanner} className="w-full px-4 py-2 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-xl transition-all duration-200 btn-pop">
                            {t('Stop Scanning')}
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {/* Error Message */}
                  {importError && (
                    <div className="p-3 bg-red-50 dark:bg-red-900/30 rounded-xl border border-red-200 dark:border-red-800">
                      <p role="alert" className="text-sm text-red-800 dark:text-red-200">{importError}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
    </ModalSurface>
  );
};
