// Portable settings, defaults and migrations are owned by shared core.
export * from '../../../packages/tabitomo-core/src/settings';
import { normalizeSettings, type AISettings } from '../../../packages/tabitomo-core/src/settings';

export const SETTINGS_KEY = 'tabitomo_ai_settings';
export const saveSettings = (settings: AISettings): AISettings => {
  const normalized = normalizeSettings(settings);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
  return normalized;
};
export const loadSettings = (): AISettings | null => {
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    return stored ? normalizeSettings(JSON.parse(stored)) : null;
  }
  catch { return null; }
};
export const hasSettings = (): boolean => loadSettings() !== null;
export const clearSettings = (): void => localStorage.removeItem(SETTINGS_KEY);
