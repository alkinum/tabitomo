import { setProviderTransport } from '@tabitomo/core';
import { fetch as expoFetch } from 'expo/fetch';

export function installMobileTransport(): void {
  setProviderTransport(expoFetch as typeof globalThis.fetch);
}
