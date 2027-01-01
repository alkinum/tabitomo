import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Alert, Linking, Platform, Pressable, Text, View, useColorScheme } from 'react-native';
import { darkTheme, errorText, getLocale, lightTheme, sentences, t, type AppTheme, PRIVACY_SECTIONS, PRIVACY_UPDATED, SUPPORT_URL } from '@tabitomo/core';
import { mobileTravel } from './travel/platform';
import { mobileTravelSync } from './travel/cloud';
import { deleteSavedCloudSettings, deleteSavedLocalSettings } from './storage';

// 690 KB of text that almost nobody opens. Do not read it at every launch.
const Licenses = lazy(() => import('./Licenses'));

export function PrivacyControls({ compact = false, leading, theme: appTheme, disabled = false, onSettingsDeleted, onCloudDeleted, onBusyChange }: { compact?: boolean; leading?: ReactNode; theme?: AppTheme; disabled?: boolean; onSettingsDeleted?: () => void; onCloudDeleted?: () => void; onBusyChange?: (busy: boolean) => void }) {
  const dark = useColorScheme() === 'dark';
  const theme = appTheme ?? (dark ? darkTheme : lightTheme);
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState('');
  const [showLicenses, setShowLicenses] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<void>, message: string) => {
    if (busy || disabled) return;
    setBusy(true);
    onBusyChange?.(true);
    try { await task(); setStatus(message); } catch (error) { setStatus(errorText(error, t('Could not complete this action. Please retry.'))); }
    finally { setBusy(false); onBusyChange?.(false); }
  };
  const deleteTrips = () => {
    const question = sentences([t('Delete all trips, footprints and saved conversations on this device?'), Platform.OS === 'ios'
      && t('Travel sync will turn off here. The iCloud travel copy and other devices will be unchanged.')]);
    const perform = () => void run(async () => {
      if (Platform.OS === 'ios' && !await mobileTravelSync.setEnabled(false)) throw new Error(mobileTravelSync.snapshot().detail);
      await mobileTravel.load();
      mobileTravel.clearAll();
      await mobileTravel.flush();
      if (mobileTravel.snapshot().storageError) throw new Error(t('Could not delete travel data. Try again.'));
    }, t('Trips, footprints and saved conversations deleted.'));
    if (Platform.OS === 'web') { if (globalThis.confirm(question)) perform(); }
    else Alert.alert(t('Delete travel data?'), question, [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: perform }]);
  };
  const confirmDelete = (cloud: boolean) => {
    const message = cloud
      ? t('Delete the settings and API keys stored in your private iCloud database? Sync will be turned off. Other devices keep their local settings and pause sync when they reconnect. Turning sync on again can upload the local copy.')
      : t('Delete the saved settings and API keys from this device? iCloud settings sync will be turned off. Use Delete iCloud settings separately to remove the cloud copy.');
    const perform = () => void run(async () => {
      if (cloud) { try { await deleteSavedCloudSettings(); } finally { onCloudDeleted?.(); } }
      else { await deleteSavedLocalSettings(); onSettingsDeleted?.(); }
    }, cloud ? t('iCloud settings deleted. Settings sync is off.') : t('Saved settings deleted.'));
    if (Platform.OS === 'web') { if (globalThis.confirm(message)) perform(); }
    else Alert.alert(t('Delete saved data?'), message, [{ text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: perform }]);
  };
  const button = (label: string, action: () => void) => <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action} style={{ minHeight: 44, justifyContent: 'center', paddingVertical: 10 }}><Text style={{ color: theme.accentStrong, fontSize: 14, fontWeight: '600' }}>{label}</Text></Pressable>;
  return <View style={{ gap: 4, paddingVertical: compact ? 0 : 8 }}>
    {!compact && <Text style={{ color: theme.mutedText, fontSize: 14, fontWeight: '600', marginBottom: 4 }}>{t('Privacy')}</Text>}
    <View style={compact ? { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: leading ? 'space-between' : 'center', columnGap: 12 } : undefined}>
      {leading}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} disabled={busy || disabled} onPress={() => setExpanded(!expanded)} style={{ minHeight: 44, justifyContent: 'center', paddingVertical: 10 }}>
        <Text style={{ color: compact ? theme.mutedText : theme.accentStrong, fontSize: compact ? 13 : 14, fontWeight: compact ? '400' : '600' }}>{expanded ? t('Close privacy policy') : t('Privacy policy')}</Text>
      </Pressable>
    </View>
    {expanded && <View style={{ gap: 12 }}>
      {getLocale() !== 'en' && <Text style={{ color: theme.mutedText }}>{t('This policy is in English.')}</Text>}
      <Text style={{ color: theme.mutedText }}>Updated {PRIVACY_UPDATED}</Text>
      {PRIVACY_SECTIONS.map((section) => <View key={section.title} style={{ gap: 4 }}><Text style={{ color: theme.text, fontWeight: '700' }}>{section.title}</Text><Text style={{ color: theme.text, lineHeight: 21 }}>{section.body}</Text></View>)}
    </View>}
    {!compact && <>
      {button(showLicenses ? t('Close open-source licenses') : t('Open-source licenses'), () => setShowLicenses(!showLicenses))}
      {showLicenses && <Suspense fallback={null}><Licenses color={theme.text} button={button} /></Suspense>}
      {button(t('Support'), () => { void run(() => Linking.openURL(SUPPORT_URL), ''); })}
      {button(t('Delete travel data'), deleteTrips)}
      {button(t('Delete saved settings'), () => confirmDelete(false))}
      {Platform.OS === 'ios' && button(t('Delete iCloud settings'), () => confirmDelete(true))}
    </>}
    {!!status && <Text accessibilityRole="alert" style={{ color: theme.mutedText, lineHeight: 20 }}>{status}</Text>}
  </View>;
}
