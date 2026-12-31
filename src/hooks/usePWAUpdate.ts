import { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export function usePWAUpdate() {
  const [showUpdatePrompt, setShowUpdatePrompt] = useState(false);
  const activate = useRef<() => void>(() => {});

  useEffect(() => {
    // Register after commit. Lazy route loading can discard initial renders.
    if (!('serviceWorker' in navigator)) return;
    const workers = navigator.serviceWorker;
    let mounted = true;
    let controller = workers.controller;
    let offered = false;
    let requested = false;
    let updated = false;
    let timer: number | undefined;
    let retry: number | undefined;
    // A tab may have registered before the first worker claimed it. Workbox
    // then lacks its isUpdate flag on later controller changes in that tab.
    const changed = () => {
      const next = workers.controller;
      if (!mounted || !next || controller === next) return;
      const replaced = !!controller || offered;
      controller = next;
      if (!replaced) return;
      window.clearTimeout(retry);
      updated = true;
      if (requested) window.location.reload();
      else setShowUpdatePrompt(true);
    };
    const offerAgain = () => {
      if (!mounted || updated) return;
      requested = false;
      setShowUpdatePrompt(true);
    };
    workers.addEventListener('controllerchange', changed);
    const update = registerSW({
      immediate: true,
      onRegisteredSW(_, registration) {
        if (!registration || !mounted) return;
        timer = window.setInterval(() => {
          if (navigator.onLine && !document.hidden) void registration.update().catch(() => {});
        }, 60 * 60 * 1000);
      },
      onNeedRefresh() {
        offered = true;
        if (mounted) setShowUpdatePrompt(true);
      },
      // Override the plugin's automatic reload to preserve drafts in other tabs.
      onNeedReload: changed,
    });
    activate.current = () => {
      if (updated) return window.location.reload();
      requested = true;
      window.clearTimeout(retry);
      retry = window.setTimeout(offerAgain, 15000);
      void update(true).catch(offerAgain);
    };
    return () => {
      mounted = false;
      workers.removeEventListener('controllerchange', changed);
      window.clearInterval(timer);
      window.clearTimeout(retry);
    };
  }, []);

  return {
    showUpdatePrompt,
    handleUpdate: () => { setShowUpdatePrompt(false); activate.current(); },
    handleDismiss: () => setShowUpdatePrompt(false),
  };
}
