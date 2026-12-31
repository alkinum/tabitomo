import { Readable } from 'node:stream';
import { loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import { handleGeo } from './geoapify';

/** Share the Pages handler with Vite dev and preview. No secret is read during the build. */
export function geoPlugin(): Plugin {
  function mount(server: ViteDevServer | PreviewServer) {
    const { GEOAPIFY_API_KEY } = loadEnv(server.config.mode, server.config.envDir, 'GEOAPIFY_');
    server.middlewares.use('/api/geo', async (input, output) => {
      const { method, headers } = input;
      const abort = new AbortController();
      output.once('close', () => abort.abort());
      const protocol = 'encrypted' in input.socket && input.socket.encrypted ? 'https:' : 'http:';
      try {
        const request = new Request(protocol + '//' + headers.host + '/api/geo', {
          method, headers: headers as HeadersInit, signal: abort.signal,
          ...(method === 'POST' ? { body: Readable.toWeb(input) as ReadableStream<Uint8Array>, duplex: 'half' } : {}),
        });
        const response = await handleGeo(request, GEOAPIFY_API_KEY);
        output.writeHead(response.status, Object.fromEntries(response.headers));
        output.end(Buffer.from(await response.arrayBuffer()));
      } catch {
        if (!output.headersSent) output.writeHead(400);
        output.end();
      }
    });
  }
  return { name: 'tabitomo-geo', configureServer: mount, configurePreviewServer: mount };
}
