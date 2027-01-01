import { t } from './i18n';

/** The native and browser runtimes register their own implementation at startup.
 * Device requests never pass through a URL transport or fall back to a server. */
export interface DeviceTextRuntime {
  status(): Promise<'ready' | 'download' | 'unavailable'>;
  prepare?(): Promise<void>;
  generate(system: string, prompt: string, signal?: AbortSignal): Promise<string>;
}

let runtime: DeviceTextRuntime | undefined;
export function setDeviceTextRuntime(next?: DeviceTextRuntime) { runtime = next; }
export async function deviceTextStatus() {
  try { return await runtime?.status() ?? 'unavailable'; } catch { return 'unavailable' as const; }
}
export async function prepareDeviceText() {
  await runtime?.prepare?.();
  return deviceTextStatus();
}
export async function deviceText(messages: Array<{ role: string; content: unknown }>, signal?: AbortSignal) {
  if (!runtime || await deviceTextStatus() !== 'ready')
    throw new Error(t('On-device AI is unavailable. Check your device model in Settings → AI or choose a server.'));
  if (messages.some(m => typeof m.content !== 'string')) throw new Error(t('On-device text mode cannot read images. Choose local OCR or a separate vision model.'));
  const current = () => {
    if (signal?.aborted) throw Object.assign(new Error(t('Request cancelled.')), { name: 'AbortError' });
  };
  current();
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
  const prompt = messages.filter(m => m.role !== 'system').map(m => m.content).join('\n');
  try {
    const text = await runtime.generate(system, prompt, signal);
    current();
    if (text.trim()) return text;
  } catch { current(); }
  throw new Error(t('The device model could not answer. Try a shorter request or another supported language.'));
}
