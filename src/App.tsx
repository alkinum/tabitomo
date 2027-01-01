import { t } from '../packages/tabitomo-core/src/i18n';
import { useEffect, useState, lazy, Suspense } from 'react';
import { TravelApp } from './travel/TravelApp';
import { UpdateNotification } from './components/UpdateNotification';
import { Toaster } from './components/ui/toaster';
import { loadSettings, saveSettings, AISettings, DEFAULT_SETTINGS, SETTINGS_KEY } from './utils/config/settings';
import { usePWAUpdate } from './hooks/usePWAUpdate';

const TranslationTool = lazy(() => import('./components/TranslationTool').then(m => ({ default: m.TranslationTool })));
const SettingsPanel = lazy(() => import('./components/SettingsPanel').then(module => ({ default: module.SettingsPanel })));
// Setup opens only when the user asks to connect a model.
const WelcomeWizard = lazy(() => import('./components/WelcomeWizard').then(module => ({ default: module.WelcomeWizard })));

export function App() {
  const [panel, setPanel] = useState<'settings' | 'setup'>();
  const [task, setTask] = useState<'general' | 'translation' | 'image'>('translation');
  const [settingsInitialTab, setSettingsInitialTab] = useState<'general' | 'translation' | 'speech' | 'image'>('general');
  const [currentSettings, setCurrentSettings] = useState<AISettings>(() => loadSettings() ?? DEFAULT_SETTINGS);

  // A key deleted or a model changed in another tab must stop being used
  // here too. Changing props cancels work without resending any draft.
  useEffect(() => {
    const sync = (event: StorageEvent | PageTransitionEvent) => {
      if ('key' in event ? (event.key !== null && event.key !== SETTINGS_KEY) || event.storageArea !== localStorage
        : !event.persisted) return;
      setPanel(undefined);
      setCurrentSettings(loadSettings() ?? DEFAULT_SETTINGS);
    };
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, []);

  // PWA update management
  const { showUpdatePrompt, handleUpdate, handleDismiss } = usePWAUpdate();

  const handleSettingsSave = (settings: AISettings) => {
    setCurrentSettings(settings);
    setPanel(undefined);
  };

  const handleWelcomeComplete = (settings: AISettings) => {
    setCurrentSettings(saveSettings(settings));
    setPanel(undefined);
  };

  const handleWelcomeSkip = () => {
    setPanel(undefined);
  };

  const handleSettingsClose = () => {
    setPanel(undefined);
  };

  const handleOpenSettings = (initialTab?: 'general' | 'translation' | 'speech' | 'image') => {
    setSettingsInitialTab(initialTab || 'general');
    setPanel('settings');
  };

  return (
    <div className="app-canvas">
      <TravelApp
        covered={!!panel}
        settings={currentSettings}
        task={task} onSettings={handleOpenSettings}
        onConnect={() => loadSettings() ? handleOpenSettings() : setPanel('setup')}
      >
        <Suspense fallback={<p role="status">{t('Opening translator…')}</p>}>
          <TranslationTool taskChanged={setTask} settings={currentSettings} onOpenSettings={handleOpenSettings} />
        </Suspense>
      </TravelApp>

      {/* Welcome Wizard - Lazy Loaded */}
      <Suspense fallback={null}>
        {panel === 'setup' && <WelcomeWizard
          isOpen
          onComplete={handleWelcomeComplete}
          onSkip={handleWelcomeSkip}
        />}
      </Suspense>

      {/* Settings Panel - Lazy Loaded */}
      <Suspense fallback={null}>
        {panel === 'settings' && <SettingsPanel
          isOpen
          onClose={handleSettingsClose}
          onSave={handleSettingsSave}
          initialTab={settingsInitialTab}
        />}
      </Suspense>

      {/* Toast Notifications */}
      <Toaster />

      {/* PWA Update Notification */}
      {showUpdatePrompt && (
        <UpdateNotification onUpdate={handleUpdate} onDismiss={handleDismiss} />
      )}
    </div>
  );
}