import { isLocalProviderEndpoint } from './settings';

export type SharedDataKind = 'text' | 'image' | 'audio' | 'credentials';
export interface SharingRequest { recipient: string; kind: SharedDataKind; message: string }
type ConsentHandler = (request: SharingRequest) => Promise<boolean>;
let handler: ConsentHandler | undefined;
let transport: typeof fetch | undefined;
let revision = 0;
let queue: Promise<unknown> = Promise.resolve();
const decisions = new Map<string, boolean>();

/** Session-only, device-local decisions; never imported, exported or synced. */
export function setSharingConsentHandler(next: ConsentHandler): void { handler = next; }
/** Native Expo fetch enforces redirect:error; React Native's XHR fetch does not. */
export function setProviderTransport(next: typeof fetch): void { transport = next; }
export function revokeSharingConsent(): void { revision++; decisions.clear(); }

export function sharingRequest(endpoint: string, kind: SharedDataKind): SharingRequest {
  const service = endpoint === 'apple-speech' ? 'Apple Speech' : endpoint === 'browser-speech' ? 'your browser’s speech recognition service' : null;
  let recipient = service || '';
  if (!service) {
    const url = new URL(endpoint);
    if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)
      || (url.protocol === 'http:' && !isLocalProviderEndpoint(endpoint))) {
      throw new Error('Use HTTPS for cloud providers. HTTP is allowed only for local network models.');
    }
    recipient = url.origin;
  }
  const data = { text: 'the text you enter, recognized text and language instructions', image: 'the selected image and language instructions', audio: 'your recorded audio', credentials: 'your API key and a model-list request' }[kind];
  const routing = recipient === 'https://openrouter.ai' ? ' OpenRouter also routes requests to the model provider selected in your OpenRouter account; that provider receives the content.' : '';
  return { recipient, kind, message: `Send ${data} to ${recipient}?${service ? '' : ' Your configured API key is also sent for authentication.'}${routing} The recipient processes this data to provide the feature and may retain it under its own privacy policy. Only continue if you trust this service. Allow applies to this data type and recipient for this session. You can revoke it in Settings → Data → Privacy. Cancel keeps this data on your device.` };
}

export async function requestSharingConsent(endpoint: string, kind: SharedDataKind, signal?: AbortSignal): Promise<void> {
  const request = sharingRequest(endpoint, kind);
  const key = `${request.recipient}|${kind}`;
  const started = revision;
  const cancelled = () => {
    if (signal?.aborted || started !== revision) throw Object.assign(new Error('Request cancelled'), { name: 'AbortError' });
  };
  const task = queue.then(async () => {
    cancelled();
    if (!decisions.has(key)) {
      if (!handler) throw new Error('Data sharing consent is not available. No data was sent.');
      const allowed = await handler(request);
      cancelled();
      decisions.set(key, allowed);
    }
    if (!decisions.get(key)) throw new Error('Data sharing was declined. To ask again, reset sharing permissions in Settings → Data → Privacy.');
    cancelled();
  });
  queue = task.catch(() => undefined);
  await task;
}

/** A single boundary for all hosted AI, OCR, ASR and model-catalog requests. */
export async function privateProviderFetch(kind: SharedDataKind, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const endpoint = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const signal = init?.signal || (typeof input === 'object' && 'signal' in input ? input.signal : undefined);
  await requestSharingConsent(endpoint, kind, signal || undefined);
  // Block redirects from silently changing the recipient approved by the user.
  return (transport || fetch)(input, { ...init, redirect: 'error', credentials: 'omit' });
}
