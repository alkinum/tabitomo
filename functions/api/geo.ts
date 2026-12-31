import { handleGeo } from '../../server/geoapify';

// Cloudflare Pages secret binding. Never expose this value through import.meta.env.
export function onRequest({ request, env }: {
  request: Request; env: { GEOAPIFY_API_KEY?: string };
}) {
  return handleGeo(request, env.GEOAPIFY_API_KEY);
}
