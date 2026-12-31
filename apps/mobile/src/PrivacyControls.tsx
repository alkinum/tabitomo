import { useState, type ReactNode } from 'react';
import licenses from './licenses.json';
import { Alert, Linking, Platform, Pressable, Text, View, useColorScheme } from 'react-native';
import { darkTheme, lightTheme, PRIVACY_SECTIONS, PRIVACY_UPDATED, PRIVACY_POLICY_URL, SUPPORT_URL, revokeSharingConsent } from '@tabitomo/core';
import { deleteSavedCloudSettings, deleteSavedLocalSettings } from './storage';

export function PrivacyControls({ compact = false, leading, disabled = false, onSettingsDeleted, onCloudDeleted, onBusyChange }: { compact?: boolean; leading?: ReactNode; disabled?: boolean; onSettingsDeleted?: () => void; onCloudDeleted?: () => void; onBusyChange?: (busy: boolean) => void }) {
  const theme = useColorScheme() === 'dark' ? darkTheme : lightTheme;
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState('');
  const [showLicenses, setShowLicenses] = useState(false);
  const [selectedLicense, setSelectedLicense] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<void>, message: string) => {
    if (busy || disabled) return;
    setBusy(true);
    onBusyChange?.(true);
    try { await task(); setStatus(message); } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not complete this action. Please retry.'); }
    finally { setBusy(false); onBusyChange?.(false); }
  };
  const confirmDelete = (cloud: boolean) => {
    const message = cloud ? 'Delete the settings and API keys stored in your private iCloud database? Sync will be turned off. Other devices keep their local settings and pause sync when they reconnect. Turning sync on again can upload the local copy.' : 'Delete the saved settings and API keys from this device? iCloud sync will be turned off. Use Delete iCloud copy separately to remove the cloud copy.';
    const perform = () => void run(async () => {
      revokeSharingConsent();
      if (cloud) { try { await deleteSavedCloudSettings(); } finally { onCloudDeleted?.(); } }
      else { await deleteSavedLocalSettings(); onSettingsDeleted?.(); }
    }, cloud ? 'iCloud copy deleted. Sync is off.' : 'Saved settings deleted.');
    if (Platform.OS === 'web') { if (globalThis.confirm(message)) perform(); }
    else Alert.alert('Delete saved data?', message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: perform }]);
  };
  const button = (label: string, action: () => void) => <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action} style={{ minHeight: 44, justifyContent: 'center', paddingVertical: 10 }}><Text style={{ color: theme.accentStrong, fontSize: 14, fontWeight: '600' }}>{label}</Text></Pressable>;
  return <View style={{ gap: 4, paddingVertical: compact ? 0 : 8 }}>
    {!compact && <Text style={{ color: theme.mutedText, fontSize: 14, fontWeight: '600', marginBottom: 4 }}>Privacy</Text>}
    <View style={compact ? { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: leading ? 'space-between' : 'center', columnGap: 12 } : undefined}>
      {leading}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} disabled={busy || disabled} onPress={() => setExpanded(!expanded)} style={{ minHeight: 44, justifyContent: 'center', paddingVertical: 10 }}>
        <Text style={{ color: compact ? theme.mutedText : theme.accentStrong, fontSize: compact ? 13 : 14, fontWeight: compact ? '400' : '600' }}>{expanded ? 'Close privacy policy' : 'Privacy policy'}</Text>
      </Pressable>
    </View>
    {expanded && <View style={{ gap: 12 }}>
      <Text style={{ color: theme.mutedText }}>Updated {PRIVACY_UPDATED}</Text>
      {PRIVACY_SECTIONS.map((section) => <View key={section.title} style={{ gap: 4 }}><Text style={{ color: theme.text, fontWeight: '700' }}>{section.title}</Text><Text style={{ color: theme.text, lineHeight: 21 }}>{section.body}</Text></View>)}
      {button('Privacy policy website', () => { void run(() => Linking.openURL(PRIVACY_POLICY_URL), ''); })}
    </View>}
    {!compact && <>
      {button(showLicenses ? 'Close open-source licenses' : 'Open-source licenses', () => setShowLicenses(!showLicenses))}
      {showLicenses && licenses.map((license, index) => <View key={index}>{button(license.title, () => setSelectedLicense(selectedLicense === index ? null : index))}{selectedLicense === index && <Text selectable style={{ color: theme.text, lineHeight: 20 }}>{license.text}</Text>}</View>)}
      {button('Support', () => { void run(() => Linking.openURL(SUPPORT_URL), ''); })}
      {button('Reset sharing permissions', () => { revokeSharingConsent(); setStatus('Sharing permission revoked. The next request will ask again.'); })}
      {button('Delete saved settings', () => confirmDelete(false))}
      {Platform.OS === 'ios' && button('Delete iCloud copy', () => confirmDelete(true))}
    </>}
    {!!status && <Text accessibilityRole="alert" style={{ color: theme.mutedText, lineHeight: 20 }}>{status}</Text>}
  </View>;
}
