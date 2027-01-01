import { t } from './i18n';
import { isLocalProviderEndpoint } from './settings';

export type SharedDataKind = 'text' | 'image' | 'audio' | 'credentials' | 'travel' | 'search';
type RequestPolicy = (request: { recipient: string; kind: SharedDataKind }) => Promise<boolean>;
let policy: RequestPolicy | undefined;
let transport: typeof fetch | undefined;

/** Optional restriction for a non-interactive provider test harness. No permission UI in the app. */
export function setProviderPolicy(next?: RequestPolicy): void { policy = next; }
/** Native Expo fetch enforces redirect:error; React Native's XHR fetch does not. */
export function setProviderTransport(next: typeof fetch): void { transport = next; }

export function providerOrigin(endpoint: string) {
  const url = new URL(endpoint);
  if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)
    || (url.protocol === 'http:' && !isLocalProviderEndpoint(endpoint))) {
    throw new Error(t('Use HTTPS for cloud providers. HTTP is allowed only for local network models.'));
  }
  return url.origin;
}

/** Choosing a provider authorizes its use. Never follow redirects or attach ambient credentials. */
export async function privateProviderFetch(kind: SharedDataKind, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const endpoint = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const signal = init?.signal || (typeof input === 'object' && 'signal' in input ? input.signal : undefined);
  const recipient = providerOrigin(endpoint);
  if (policy && !await policy({ recipient, kind })) throw new Error(t('Data sharing was declined by provider policy.'));
  if (signal?.aborted) throw Object.assign(new Error(t('Request cancelled')), { name: 'AbortError' });
  return (transport || fetch)(input, { ...init, redirect: 'error', credentials: 'omit' });
}

// One child signal covers the request, any protocol fallback and the body.
// Reset only the timer when a stream makes progress. A transport that ignores
// abort must not keep the UI waiting. Never cancel the caller's signal.
function providerRequest(parent: AbortSignal | undefined, ms: number, message: string) {
  const controller = new AbortController();
  const signal = controller.signal;
  const cancel = () => controller.abort();
  const error = () => parent?.aborted
    ? Object.assign(new Error(t('Request cancelled')), { name: 'AbortError' })
    : new Error(message);
  if (parent?.aborted) cancel();
  else parent?.addEventListener('abort', cancel, { once: true });

  async function waitFor<T>(request: () => Promise<T>) {
    if (signal.aborted) throw error();
    let onAbort = () => {};
    const stopped = new Promise<never>((_, reject) => { onAbort = () => reject(error()); });
    signal.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(cancel, ms);
    try {
      return await Promise.race([stopped, request()]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    }
  }

  const close = () => parent?.removeEventListener('abort', cancel);
  return { signal, cancel, waitFor, close };
}

export function withProviderTimeout<T>(
  parent: AbortSignal | undefined, ms: number, message: string, request: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const operation = providerRequest(parent, ms, message);
  return operation.waitFor(() => request(operation.signal)).finally(operation.close);
}

export async function* withProviderStreamTimeout<T>(
  parent: AbortSignal | undefined, ms: number, message: string, request: (signal: AbortSignal) => AsyncGenerator<T, void>,
): AsyncGenerator<T, void> {
  const operation = providerRequest(parent, ms, message);
  const stream = request(operation.signal);
  let finished = false;
  try {
    while (true) {
      const next = await operation.waitFor(() => stream.next());
      if (next.done) { finished = true; return; }
      yield next.value;
    }
  } finally {
    operation.close();
    if (!finished) {
      operation.cancel();
      // Calling return() on a generator stuck in next() can itself hang.
      void stream.return().catch(() => {});
    }
  }
}
