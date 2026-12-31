// Run only on the synthetic settings-qr screenshot from the disposable simulator.
// Decode the actual pixels and use the Web importer. Never print the payload.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { importConfigFromQRCode } from '../src/utils/config/export';

const requireFile = createRequire(import.meta.url);
const wasmBinary = await readFile(requireFile.resolve('zxing-wasm/reader/zxing_reader.wasm'));
prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasmBinary) } });
const [code] = await readBarcodes(new Uint8Array(await readFile(process.argv[2])), {
  formats: ['QRCode'], maxNumberOfSymbols: 1, tryHarder: true,
});
if (!code?.text || code.text.length < 1800) throw new Error('Full encrypted configuration missing from the iOS QR preview.');
const settings = await importConfigFromQRCode(code.text, 'tabitomo-qr-import-smoke-password');
if (settings.generalAI.modelName !== 'tabitomo-qr-import-general' ||
    settings.generalAI.apiFormat !== 'openai-responses' ||
    settings.modelName !== 'tabitomo-qr-import-translation' ||
    settings.speechRecognition.modelName !== 'tabitomo-qr-import-speech' ||
    settings.imageOCR.modelName !== 'tabitomo-qr-import-ocr' ||
    settings.vlm.modelName !== 'tabitomo-qr-import-vlm') throw new Error('iOS QR configuration did not reach the Web importer intact.');
console.log('iOS QR screenshot decoded and imported on Web.');
