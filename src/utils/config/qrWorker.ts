import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

// Keep camera pixels and the decoder on-device, including in an installed offline PWA.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

self.onmessage = async ({ data }: MessageEvent<ImageData>) => {
  try {
    const [result] = await readBarcodes(data, { formats: ['QRCode'], maxNumberOfSymbols: 1, tryHarder: true });
    self.postMessage({ text: result?.text });
  } catch {
    self.postMessage({ failed: true });
  }
};
