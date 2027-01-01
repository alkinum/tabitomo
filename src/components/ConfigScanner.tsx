import { errorText, t } from '../../packages/tabitomo-core/src/i18n';
import { useEffect, useEffectEvent, useRef } from 'react';
import { importConfigFromQRCode } from '../utils/config/export';
import type { AISettings } from '../utils/config/settings';

type Props = {
  id: string;
  password: string;
  onImport: (settings: AISettings) => void;
  onStop: (message?: string) => void;
};

function cameraError(error: unknown) {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') return t('Camera permission denied. Allow access in browser settings and try again.');
  if (name === 'NotFoundError') return t('No camera found on this device.');
  if (name === 'NotReadableError') return t('Camera is busy. Close other camera apps and try again.');
  return t('Camera unavailable. Try a secure connection or import the settings file.');
}

export function ConfigScanner({ id, password, onImport, onStop }: Props) {
  const preview = useRef<HTMLVideoElement>(null);
  const complete = useEffectEvent(onImport);
  const stop = useEffectEvent(onStop);

  useEffect(() => {
    const video = preview.current!;
    let camera: MediaStream | undefined;
    let reader: Worker | undefined;
    let startup: number | undefined;
    let timer: number | undefined;
    let disposed = false;
    function release() {
      window.clearTimeout(startup);
      window.clearTimeout(timer);
      reader?.terminate();
      reader = undefined;
      camera?.getTracks().forEach(track => track.stop());
      camera = undefined;
      video.srcObject = null;
    }
    function close(message?: string) {
      if (disposed) return;
      disposed = true;
      release();
      stop(message);
    }
    const background = () => close();
    const visibility = () => { if (document.hidden) background(); };
    const decoderError = () => close(t('QR reader unavailable. Try again or import the settings file.'));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    // Decode the source frame, never the CSS-sized preview. A full settings
    // code may contain 177 modules per side even on a narrow screen.
    function capture() {
      if (disposed || !reader) return;
      if (!ctx) return decoderError();
      if (!video.videoWidth || !video.videoHeight || video.readyState < 2) {
        timer = window.setTimeout(capture, 150);
        return;
      }
      window.clearTimeout(startup);
      const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
      const width = Math.round(video.videoWidth * scale);
      const height = Math.round(video.videoHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      try {
        ctx.drawImage(video, 0, 0, width, height);
        const frame = ctx.getImageData(0, 0, width, height);
        reader.postMessage(frame, [frame.data.buffer]);
      } catch {
        decoderError();
      }
    }
    async function start() {
      try {
        camera = await navigator.mediaDevices.getUserMedia({ video: {
          facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 },
        } });
        if (disposed) return release();
        // Permission prompts and keyboards can move the preview offscreen.
        // Mobile WebKit may withhold the first frame until it is visible.
        video.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        video.srcObject = camera;
        camera.getVideoTracks()[0]?.addEventListener('ended', background, { once: true });
        startup = window.setTimeout(() => close(t('Camera preview did not start. Try again or import the settings file.')), 12000);
        await video.play();
      } catch (error) {
        return close(cameraError(error));
      }
      if (disposed) return;
      try {
        reader = new Worker(new URL('../utils/config/qrWorker.ts', import.meta.url), { type: 'module' });
        reader.onerror = decoderError;
        reader.onmessage = async ({ data }: MessageEvent<{ text?: string; failed?: boolean }>) => {
          if (disposed || !reader) return;
          if (data.failed) return decoderError();
          if (!data.text) {
            timer = window.setTimeout(capture, 170);
            return;
          }
          // One request at a time. Stop the camera before decrypting the first match.
          release();
          try {
            const settings = await importConfigFromQRCode(data.text, password);
            if (!disposed) complete(settings);
            close();
          } catch (error) {
            close(t('Import failed: {error}', { error: errorText(error, 'Invalid password or QR code') }));
          }
        };
        capture();
      } catch {
        decoderError();
      }
    }
    window.addEventListener('pagehide', background);
    document.addEventListener('visibilitychange', visibility);
    void start();
    return () => {
      disposed = true;
      window.removeEventListener('pagehide', background);
      document.removeEventListener('visibilitychange', visibility);
      release();
    };
  }, [password]);

  return <div id={id} className="overflow-hidden rounded-xl">
    <video ref={preview} playsInline muted className="block w-full" style={{ maxHeight: '45dvh', aspectRatio: '1', objectFit: 'contain' }} />
  </div>;
}
