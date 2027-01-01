import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, ChevronDown, ChevronUp, Globe } from 'lucide-react-native';
import { LOCALES, UI_LANGUAGES, t, type AppTheme, type LocalePreference } from '@tabitomo/core';
import { selectionFeedback } from './NativeChrome';
import { chooseLocale, localePreference, useLocale } from './locale';

/** Applies immediately. Each language keeps its own name so anyone can find theirs.
 * Expands in place because Settings and setup are already modal. */
export function AppLanguage({ theme }: { theme: AppTheme }) {
  useLocale();
  const [expanded, setExpanded] = useState(false);
  const preference = localePreference();
  const name = (value: LocalePreference) => value === 'system' ? t('System language') : UI_LANGUAGES[value];
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return <View style={[styles.group, { borderColor: theme.border, backgroundColor: theme.field }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('App language')} accessibilityValue={{ text: name(preference) }}
      aria-expanded={expanded} accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.activeSurface }]}>
      <Globe size={18} color={theme.accentStrong} strokeWidth={1.8} />
      <Text style={[styles.label, { color: theme.text }]}>{t('App language')}</Text>
      <Text style={[styles.value, { color: theme.mutedText }]}>{name(preference)}</Text>
      <Chevron size={17} color={theme.mutedText} />
    </Pressable>
    {expanded && (['system', ...LOCALES] as const).map(value => <Pressable key={value}
      accessibilityRole="button" accessibilityLabel={name(value)} accessibilityLanguage={value === 'system' ? undefined : value}
      aria-selected={value === preference} accessibilityState={{ selected: value === preference }}
      onPress={() => { selectionFeedback(); chooseLocale(value); setExpanded(false); }}
      style={({ pressed }) => [styles.row, styles.option, { borderTopColor: theme.border },
        (pressed || value === preference) && { backgroundColor: theme.activeSurface }]}>
      <Text style={[styles.label, { color: theme.text }]}>{name(value)}</Text>
      {value === preference && <Check size={17} color={theme.accentStrong} />}
    </Pressable>)}
  </View>;
}

const styles = StyleSheet.create({
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, overflow: 'hidden' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  option: { minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth },
  label: { flexGrow: 1, flexShrink: 1, fontSize: 15, fontWeight: '500' },
  value: { flexShrink: 1, fontSize: 14, textAlign: 'right' },
});
