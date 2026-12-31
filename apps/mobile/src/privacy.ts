import { Alert, Platform } from 'react-native';
import { setProviderTransport, setSharingConsentHandler } from '@tabitomo/core';
import { fetch as expoFetch } from 'expo/fetch';

export function installMobileSharingConsent(): void {
  setProviderTransport(expoFetch as typeof globalThis.fetch);
  setSharingConsentHandler((request) => {
    if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm(request.message));
    return new Promise((resolve) => Alert.alert('Allow data sharing?', request.message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Allow for this session', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }));
  });
}
