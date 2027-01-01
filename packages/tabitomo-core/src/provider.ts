import { msg, sentences, t } from './i18n';
import { privateProviderFetch, withProviderStreamTimeout, withProviderTimeout } from './privacy';
import { connectionHeaders } from './connections';
import { deviceText } from './device';
import { DEVICE_ENDPOINT, isLocalProviderEndpoint } from './settings';
import type { APIFormat } from './settings';

export interface ProviderConfig {
  dataKind?: 'travel';
  apiFormat: APIFormat;
  apiKey: string;
  endpoint: string;
  modelName: string;
}

export type ProviderContentPart =
  | { type: 'text'; text: string; source_lang_code?: string; target_lang_code?: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ProviderContentPart[];
}

const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '');

const joinEndpoint = (endpoint: string, path: string): string => `${trimTrailingSlash(endpoint)}/${path.replace(/^\/+/, '')}`;

type OpenAIProtocol = 'openai-chat' | 'openai-responses';
// Capabilities can differ by model. Keep only short-lived, non-secret hints in memory.
const protocolHints = new Map<string, { protocol: OpenAIProtocol; expires: number }>();

const toResponsesInput = (messages: ProviderMessage[]): unknown[] => messages.map((message) => ({
  role: message.role,
  content: typeof message.content === 'string' ? message.content : message.content.map((part) => (
    part.type === 'text'
      ? { type: message.role === 'assistant' ? 'output_text' : 'input_text', text: part.text }
      : { type: 'input_image', image_url: part.image_url.url, detail: 'auto' }
  )),
}));

function isUnsupportedProtocol(status: number, body: string): boolean {
  if (![400, 404, 405, 422, 501].includes(status)) return false;
  if (/model_not_found|invalid_api_key|insufficient_quota|no endpoints found/i.test(body)) return false;
  // A missing model, invalid key or exhausted balance is not a missing endpoint.
  if (/model_not_found|invalid_api_key|insufficient_quota|\b(model|key|quota|credit|balance|billing|permission|access)\b/i.test(body)
    && !/(only|must|does not|not supported|unsupported).{0,100}(responses|chat.?completions)|(responses|chat.?completions).{0,100}(not supported|unsupported)/i.test(body)) return false;
  if ([404, 405, 501].includes(status)) return true;
  return /(?:unsupported|not supported|unknown|unrecognized|not found|only supports?|must use|use instead).{0,100}(?:endpoint|route|responses|chat.?completions)|(?:endpoint|route|responses|chat.?completions).{0,100}(?:unsupported|not supported|not found|not available)/i.test(body);
}

function providerRequestError(status: number): Error {
  const action = status === 401 || status === 403 ? t('Check your API key and model access.')
    : status === 402 ? t('Check your provider balance.')
    : status === 429 ? t('Rate limit or quota reached. Try again later.')
    : status === 404 ? t('Check your endpoint and model ID.')
    : t('Check your provider settings or try again later.');
  // Provider error bodies may contain credentials or submitted content.
  return new Error(sentences([t('AI request failed ({status}).', { status }), action]));
}

function requestKind(config: ProviderConfig, messages: ProviderMessage[]) {
  return config.dataKind || (messages.some(message => Array.isArray(message.content)
    && message.content.some(part => part.type === 'image_url')) ? 'image' : 'text');
}

async function requestOpenAI(
  config: ProviderConfig, messages: ProviderMessage[], stream: boolean, signal?: AbortSignal,
): Promise<Response> {
  const endpoint = trimTrailingSlash(config.endpoint.trim());
  const hintKey = JSON.stringify([endpoint, config.modelName]);
  const hint = protocolHints.get(hintKey);
  const preferred: OpenAIProtocol = config.apiFormat === 'openai-responses' ? 'openai-responses' : 'openai-chat';
  const first = hint && hint.expires > Date.now() ? hint.protocol : preferred;
  const protocols: OpenAIProtocol[] = [first, first === 'openai-chat' ? 'openai-responses' : 'openai-chat'];

  for (const [index, protocol] of protocols.entries()) {
    if (signal?.aborted) throw Object.assign(new Error(t('Request cancelled')), { name: 'AbortError' });
    const response = await privateProviderFetch(requestKind(config, messages), joinEndpoint(endpoint, protocol === 'openai-chat' ? 'chat/completions' : 'responses'), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...connectionHeaders(config),
      },
      body: JSON.stringify({
        model: config.modelName,
        // Local OpenAI-compatible servers such as MLX can default to just
        // 512 output tokens, which cuts off bilingual JSON mid-dialogue.
        ...(config.dataKind === 'travel' && protocol === 'openai-chat' && isLocalProviderEndpoint(endpoint)
          ? { max_tokens: 2048 } : {}),
        ...(/^https:\/\/api\.deepseek\.com(?:\/v1)?$/.test(endpoint) && protocol === 'openai-chat'
          ? { thinking: { type: 'disabled' } } : {}),
        ...(stream ? { stream: true } : {}),
        ...(protocol === 'openai-chat' ? { messages } : { input: toResponsesInput(messages), store: false }),
      }),
      signal,
    });
    if (response.ok) {
      if (protocolHints.size >= 100) protocolHints.clear();
      protocolHints.set(hintKey, { protocol, expires: Date.now() + 10 * 60_000 });
      return response;
    }
    const body = await response.text();
    if (index === 0 && !signal?.aborted && isUnsupportedProtocol(response.status, body)) continue;
    throw providerRequestError(response.status);
  }
  throw new Error(t('This provider does not support a compatible AI endpoint.'));
}

function checkCompletion(payload: unknown) {
  if (!payload || typeof payload !== 'object') throw new Error(t('The provider returned an invalid response.'));
  const result = payload as {
    error?: unknown; status?: string; type?: string;
    choices?: Array<{ finish_reason?: string }>;
    stop_reason?: string;
    delta?: { stop_reason?: string };
  };
  const reason = result.choices?.[0]?.finish_reason ?? result.stop_reason ?? result.delta?.stop_reason;
  if (reason === 'length' || reason === 'max_tokens' || reason === 'model_context_window_exceeded')
    throw new Error(t('The answer was cut short. Try a shorter request or increase the model output limit.'));
  if (result.error || result.status === 'failed' || result.status === 'incomplete' || result.status === 'cancelled'
    || reason === 'content_filter' || reason === 'refusal'
    || ['error', 'response.failed', 'response.incomplete', 'response.cancelled'].includes(result.type || '')) {
    throw new Error(t('The provider could not complete the response. Try again.'));
  }
}

interface OutputItem {
  type?: string;
  role?: string;
  content?: Array<{ type?: string; text?: string }>;
}

// Some compatible servers leave out the type/role. Never fold explicit
// tool results, private reasoning or a user echo into the answer.
function assistantOutput(items?: OutputItem[]) {
  if (!Array.isArray(items)) return '';
  return items
    .filter(item => item && (!item.type || item.type === 'message') && (!item.role || item.role === 'assistant'))
    .flatMap(item => Array.isArray(item.content) ? item.content : [])
    .filter(part => part && (!part.type || part.type === 'output_text' || part.type === 'text'))
    .map(part => typeof part.text === 'string' ? part.text : '')
    .join('');
}

const parseOpenAIText = (payload: unknown): string => {
  checkCompletion(payload);
  const data = payload as {
    choices?: Array<{ message?: { content?: string | null }; text?: string | null }>;
    output_text?: string;
    output?: OutputItem[];
  };

  if (typeof data.output_text === 'string') {
    return data.output_text;
  }

  const choice = data.choices?.[0];
  if (typeof choice?.message?.content === 'string') {
    return choice.message.content;
  }
  if (typeof choice?.text === 'string') {
    return choice.text;
  }

  return assistantOutput(data.output);
};

const parseAnthropicText = (payload: unknown): string => {
  checkCompletion(payload);
  const data = payload as { content?: Array<{ type?: string; text?: string }> };
  return (data.content || [])
    .filter(part => !part.type || part.type === 'text')
    .map((item) => item.text)
    .filter((text): text is string => typeof text === 'string')
    .join('');
};

const toAnthropicContent = (content: ProviderMessage['content']): unknown => {
  if (typeof content === 'string') {
    return content;
  }

  return content.map((part) => {
    if (part.type === 'text') {
      return { type: 'text', text: part.text };
    }

    const dataUrlMatch = part.image_url.url.match(/^data:([^;]+);base64,(.*)$/);
    if (!dataUrlMatch) {
      throw new Error(t('Anthropic image input requires a base64 data URL on mobile.'));
    }

    return {
      type: 'image',
      source: {
        type: 'base64',
        media_type: dataUrlMatch[1],
        data: dataUrlMatch[2],
      },
    };
  });
};

interface ServerSentEvent {
  event?: string;
  data: string;
}

const parseServerSentEvent = (rawEvent: string): ServerSentEvent | null => {
  const data: string[] = [];
  let event: string | undefined;

  for (const line of rawEvent.split('\n')) {
    if (!line || line.startsWith(':')) {
      continue;
    }

    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
      continue;
    }

    if (line.startsWith('data:')) {
      data.push(line.slice(5).trimStart());
    }
  }

  if (!data.length) {
    return null;
  }

  return {
    event,
    data: data.join('\n'),
  };
};

async function* readServerSentEvents(response: Response, signal: AbortSignal): AsyncGenerator<ServerSentEvent, void, unknown> {
  if (!response.body) {
    return;
  }

  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  if (signal.aborted) cancel();
  else signal.addEventListener('abort', cancel, { once: true });
  const decoder = new TextDecoder();
  let buffer = '';
  let previousCR = false;
  let ended = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      ended = done;
      let chunk = done ? decoder.decode() : decoder.decode(value, { stream: true });
      // SSE permits CR, LF and CRLF. The transport can split CRLF (or a
      // multibyte character) across reads, even between adjacent events.
      if (chunk) {
        if (previousCR && chunk.startsWith('\n')) chunk = chunk.slice(1);
        previousCR = chunk.endsWith('\r');
        buffer += chunk.replace(/\r\n?/g, '\n');
      }
      let end: number;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const event = parseServerSentEvent(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (event) yield event;
      }
      if (done) break;
    }
    const event = parseServerSentEvent(buffer.trim());
    if (event) yield event;
  } finally {
    // DONE, an error event or a consumer leaving early must release the stream.
    signal.removeEventListener('abort', cancel);
    if (!ended && !signal.aborted) cancel();
    reader.releaseLock();
  }
}

const parseJsonPayload = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const extractOpenAIStreamText = (payload: unknown): string => {
  const data = payload as {
    type?: string;
    delta?: string;
    text?: string;
    output_text?: string;
    choices?: Array<{
      delta?: { content?: string | null; text?: string | null };
      message?: { content?: string | null };
      text?: string | null;
    }>;
    output?: OutputItem[];
  };

  if (typeof data.delta === 'string' && (!data.type || data.type === 'response.output_text.delta')) {
    return data.delta;
  }

  if (data.type?.startsWith('response.')) return '';

  const choiceText = data.choices
    ?.map((choice) => choice.delta?.content ?? choice.delta?.text ?? choice.text ?? choice.message?.content ?? '')
    .join('');

  if (choiceText) {
    return choiceText;
  }

  if (typeof data.text === 'string' && data.type?.includes('.delta')) {
    return data.text;
  }

  if (typeof data.output_text === 'string' && !data.type) {
    return data.output_text;
  }

  return assistantOutput(data.output);
};

const extractAnthropicStreamText = (payload: unknown): string => {
  const data = payload as {
    type?: string;
    delta?: { text?: string };
    content_block?: { text?: string };
  };

  if (data.type === 'content_block_delta' && typeof data.delta?.text === 'string') {
    return data.delta.text;
  }

  if (data.type === 'content_block_start' && typeof data.content_block?.text === 'string') {
    return data.content_block.text;
  }

  return '';
};

async function* streamProviderResponseText(
  response: Response,
  parseText: (payload: unknown) => string,
  parseFullText: (payload: unknown) => string,
  signal: AbortSignal,
): AsyncGenerator<string, void, unknown> {
  const contentType = response.headers.get('content-type')?.toLowerCase() || '';

  if (!contentType.includes('text/event-stream')) {
    const payload = parseJsonPayload(await response.text());
    const text = parseFullText(payload);
    if (text) {
      yield text;
    }
    return;
  }

  for await (const event of readServerSentEvents(response, signal)) {
    if (event.data === '[DONE]') {
      break;
    }

    // Never replay a stream. Some output may already have been billed.
    if (event.event === 'error') throw new Error(t('The provider could not complete the response. Try again.'));
    const payload = parseJsonPayload(event.data);
    if (!payload && event.event === 'ping') continue;
    checkCompletion(payload);
    const text = parseText(payload);
    if (text) {
      yield text;
    }
  }
}

const thinkingTags = ['think', 'thinking', 'reasoning', 'thought'];
const markers = [
  ...thinkingTags.flatMap(name => ['<' + name + '>', '</' + name + '>']),
  '<|begin_of_box|>', '<|end_of_box|>',
];

/** Retain only a possible marker suffix across chunks. Consuming a partial
 * closing tag used to hide the rest of a perfectly valid answer. */
function textFormatter(showThinking: boolean) {
  let pending = '';
  let depth = 0;
  let hasAnswer = false;
  return (chunk: string, flush = false) => {
    let text = pending + chunk;
    pending = '';
    let result = '';
    while (text) {
      const start = text.indexOf('<');
      if (start !== 0) {
        const part = start < 0 ? text : text.slice(0, start);
        if (!depth && part.trim()) hasAnswer = true;
        if (!depth || showThinking) result += part;
        if (start < 0) break;
        text = text.slice(start);
      }
      const head = text.slice(0, 20).toLowerCase();
      const marker = markers.find(m => head.startsWith(m));
      if (!marker) {
        if (!flush && markers.some(m => m.startsWith(head))) { pending = text; break; }
        if (!depth) hasAnswer = true;
        if (!depth || showThinking) result += '<';
        text = text.slice(1);
        continue;
      }
      text = text.slice(marker.length);
      if (marker.startsWith('<|')) continue;
      if (marker.startsWith('</')) {
        if (depth && --depth === 0 && showThinking) result += '\n\n';
      } else if (++depth === 1 && showThinking) result += t('Thinking:') + '\n';
    }
    if (flush && !hasAnswer) throw new Error(t('No answer received. Try a shorter request or another model.'));
    return result;
  };
}

export function formatProviderText(text: string, showThinking = false): string {
  return textFormatter(showThinking)(text, true).trim();
}

export async function* formatProviderTextStream(
  chunks: AsyncIterable<string> | Iterable<string>,
  showThinking: boolean
): AsyncGenerator<string, void, unknown> {
  const format = textFormatter(showThinking);
  for await (const chunk of chunks) {
    const output = format(chunk);
    if (output) yield output;
  }
  const tail = format('', true);
  if (tail) yield tail;
}

const PROVIDER_TIMEOUT_MS = 120_000;
const PROVIDER_TIMEOUT = msg('The model timed out. Check the connection or try a shorter request.');

async function requestProvider(
  config: ProviderConfig, messages: ProviderMessage[], stream: boolean, signal: AbortSignal,
) {
  if (!config.apiKey.trim() && !isLocalProviderEndpoint(config.endpoint)) throw new Error(t('API key is not configured'));
  if (!config.endpoint.trim()) throw new Error(t('API endpoint is not configured'));
  if (!config.modelName.trim()) throw new Error(t('Model name is not configured'));

  if (config.apiFormat !== 'anthropic') return requestOpenAI(config, messages, stream, signal);

  const system = messages.find(message => message.role === 'system')?.content;
  const response = await privateProviderFetch(requestKind(config, messages), joinEndpoint(config.endpoint, 'messages'), {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...connectionHeaders(config) },
    body: JSON.stringify({
      model: config.modelName,
      max_tokens: 4096,
      ...(stream ? { stream: true } : {}),
      ...(system ? { system: typeof system === 'string' ? system : toAnthropicContent(system) } : {}),
      messages: messages.filter(message => message.role !== 'system').map(message => ({
        role: message.role,
        content: toAnthropicContent(message.content),
      })),
    }),
    signal,
  });
  if (!response.ok) throw providerRequestError(response.status);
  return response;
}

export function generateProviderText(
  config: ProviderConfig,
  messages: ProviderMessage[],
  abortSignal?: AbortSignal
): Promise<string> {
  return withProviderTimeout(abortSignal, PROVIDER_TIMEOUT_MS, t(PROVIDER_TIMEOUT), async signal => {
    if (config.endpoint === DEVICE_ENDPOINT) return deviceText(messages, signal);
    const response = await requestProvider(config, messages, false, signal);
    const payload = parseJsonPayload(await response.text());
    return config.apiFormat === 'anthropic' ? parseAnthropicText(payload) : parseOpenAIText(payload);
  });
}

export function generateProviderTextStream(
  config: ProviderConfig,
  messages: ProviderMessage[],
  abortSignal?: AbortSignal
): AsyncGenerator<string, void, unknown> {
  return withProviderStreamTimeout(abortSignal, PROVIDER_TIMEOUT_MS, t(PROVIDER_TIMEOUT), async function* (signal) {
    if (config.endpoint === DEVICE_ENDPOINT) { yield await deviceText(messages, signal); return; }
    const response = await requestProvider(config, messages, true, signal);
    if (config.apiFormat === 'anthropic') {
      yield* streamProviderResponseText(response, extractAnthropicStreamText, parseAnthropicText, signal);
    } else {
      yield* streamProviderResponseText(response, extractOpenAIStreamText, parseOpenAIText, signal);
    }
  });
}
