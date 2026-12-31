import { useEffect, useLayoutEffect } from 'react';
import { AppState, Platform } from 'react-native';
import * as Device from 'expo-device';
import { TravelSync } from '@tabitomo/core';
import { travelSyncPorts } from '../storage';
import { mobileTravel } from './platform';

export const mobileTravelSync = new TravelSync(mobileTravel, travelSyncPorts(Device.isDevice));

/** Sync only on native iOS, never in fixture sessions or the Expo browser.
 * Local edits are immediately saved. Coalesce a burst of changes into one
 * transfer, and wait for any open form before applying remote changes. */
export function useTravelCloud(active: boolean, editing: boolean) {
  const enabled = active && Platform.OS === 'ios';
  useLayoutEffect(() => {
    if (!enabled) return;
    mobileTravelSync.setEditing(editing);
    if (!editing && mobileTravelSync.snapshot().state === 'ready') void mobileTravelSync.sync();
    return () => mobileTravelSync.setEditing(true);
  }, [enabled, editing]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      if (!disposed && AppState.currentState === 'active') void mobileTravelSync.sync();
    };
    const schedule = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(run, ms);
    };
    let previous = mobileTravel.snapshot().journal.sync;
    const stop = mobileTravel.subscribe(() => {
      const next = mobileTravel.snapshot().journal.sync;
      if (previous === next) return;
      previous = next;
      const status = mobileTravelSync.snapshot();
      // An in-flight merge checks the current revision again before committing.
      if (status.enabled && status.state !== 'syncing') schedule(1200);
    });
    const retry = mobileTravelSync.subscribe(() => {
      const status = mobileTravelSync.snapshot();
      // A stationary iPad can receive phone edits without reopening the app.
      // Unchanged journals need a metadata request only. Never poll in the background.
      if (status.state === 'synced') schedule(120000);
      if (status.state === 'local-only') schedule(60000);
      if (!status.enabled) clearTimeout(timer);
    });
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') run();
      else clearTimeout(timer);
    });
    void mobileTravelSync.initialize().then(run);
    return () => {
      disposed = true;
      clearTimeout(timer);
      stop();
      retry();
      subscription.remove();
    };
  }, [enabled]);
}
