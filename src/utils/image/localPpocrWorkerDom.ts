import { msg } from '../../../packages/tabitomo-core/src/i18n';
const workerGlobal = globalThis as Record<string, unknown>;

if (typeof workerGlobal.document === 'undefined') {
  if (typeof OffscreenCanvas === 'undefined') {
    throw new Error(msg('Local PP-OCR requires OffscreenCanvas support in Web Workers.'));
  }

  workerGlobal.document = {
    currentScript: null,
    title: '',
    createElement: (tagName: string) => {
      if (tagName.toLowerCase() === 'canvas') {
        return new OffscreenCanvas(1, 1);
      }

      return {};
    },
    getElementById: () => null,
    // The development module loader checks for CSP meta tags and preload links.
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
}

workerGlobal.HTMLCanvasElement ??= OffscreenCanvas;
workerGlobal.HTMLImageElement ??= class HTMLImageElement {};
workerGlobal.HTMLVideoElement ??= class HTMLVideoElement {};
