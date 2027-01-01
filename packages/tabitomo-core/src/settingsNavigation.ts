import { msg } from './i18n';

/** Shared section order and names; native model management has its own section. */
export const SETTINGS_SECTIONS = [
  { id: 'general', label: msg('AI') },
  { id: 'translation', label: msg('Translate') },
  { id: 'speech', label: msg('Speech') },
  { id: 'image', label: msg('Image') },
  { id: 'offline', label: msg('Offline') },
  { id: 'config', label: msg('Data') },
] as const;

export type SettingsSectionId = typeof SETTINGS_SECTIONS[number]['id'];
