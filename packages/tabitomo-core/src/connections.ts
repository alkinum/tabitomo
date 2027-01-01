import { t } from './i18n';
import { privateProviderFetch, withProviderTimeout } from './privacy';
import type { GeneralAISettings } from './settings';

export const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1';

/** Use the same authentication for discovery, streaming and single replies. */
export function connectionHeaders(config: Pick<GeneralAISettings, 'apiFormat' | 'apiKey' | 'endpoint'>): Record<string, string> {
  const key = config.apiKey.trim();
  if (config.apiFormat === 'anthropic') {
    const headers: Record<string, string> = { 'anthropic-version': '2023-06-01' };
    if (key) headers['x-api-key'] = key;
    if (new URL(config.endpoint).origin === 'https://api.anthropic.com')
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
    return headers;
  }
  return key ? { Authorization: 'Bearer ' + key } : {};
}

export interface AvailableModel { id: string; label: string; vision: boolean | undefined }
/** Discovery is explicit; keys are sent only to the endpoint the user selected. */
export async function fetchAvailableModels(config: GeneralAISettings, signal?: AbortSignal): Promise<AvailableModel[]> {
  const url = new URL(config.endpoint.trim());
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error(t('Enter a valid HTTP or HTTPS provider endpoint.'));
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/models`;
  url.search = ''; url.hash = '';
  const headers = connectionHeaders(config);
  return withProviderTimeout(signal, 20_000, t('Loading models timed out. Enter a model ID or try again.'), async signal => {
    const response = await privateProviderFetch('credentials', url.toString(), { headers, signal });
    if (!response.ok) throw new Error(t('Could not load models ({status}). You can enter a model ID manually.', { status: response.status }));
    const payload = await response.json() as { data?: Array<{ id?: unknown; name?: string; display_name?: string; architecture?: { input_modalities?: string[] } }> };
    if (!Array.isArray(payload.data)) throw new Error(t('This provider does not list models. Enter a model ID manually.'));
    return payload.data.filter((m) => m && typeof m.id === 'string' && m.id.trim()).map((m) => ({
      id: m.id as string,
      label: typeof m.name === 'string' && m.name.trim() ? m.name : typeof m.display_name === 'string' && m.display_name.trim() ? m.display_name : m.id as string,
      vision: Array.isArray(m.architecture?.input_modalities) ? m.architecture.input_modalities.includes('image') : undefined,
    })).sort((a, b) => a.label.localeCompare(b.label));
  });
}
