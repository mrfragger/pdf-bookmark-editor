import avifModule from './avif_enc.js';

let emscriptenModule = null;

async function loadModule() {
  const res = await fetch(new URL('./avif_enc.wasm.gz', import.meta.url));
  if (!res.ok) throw new Error(`avif_enc.wasm.gz: HTTP ${res.status}`);
  let wasmBinary = await res.arrayBuffer();

  // Decompress only if still gzipped (some servers send .gz with
  // Content-Encoding: gzip, and then the browser has already done it)
  const [a, b] = new Uint8Array(wasmBinary, 0, 2);
  if (a === 0x1f && b === 0x8b) {
    const stream = new Blob([wasmBinary]).stream()
      .pipeThrough(new DecompressionStream('gzip'));
    wasmBinary = await new Response(stream).arrayBuffer();
  }
  return avifModule({ wasmBinary });
}

self.onmessage = async (e) => {
  const { imageData, quality, effort, subsample = 1 } = e.data;

  try {
    if (!emscriptenModule) {
      emscriptenModule = await loadModule();
    }

    const { width, height, data } = imageData;

    const options = {
      quality: quality,
      qualityAlpha: -1,
      denoiseLevel: 0,
      tileColsLog2: 0,
      tileRowsLog2: 0,
      speed: effort,
      subsample,
      chromaDeltaQ: false,
      sharpness: 0,
      tune: 0,
      enableSharpYUV: false,
      bitDepth: 8,
      lossless: false
    };

    const result = emscriptenModule.encode(
      new Uint8Array(data.buffer),
      width,
      height,
      options
    );

    if (!result || result.byteLength === 0) {
      throw new Error('AVIF encoding failed');
    }

    const blob = new Blob([result], { type: 'image/avif' });
    self.postMessage({ blob });

  } catch (error) {
    console.error('AVIF encoding error:', error);
    self.postMessage({ error: `Encoding failed: ${error.message}` });
  }
};
