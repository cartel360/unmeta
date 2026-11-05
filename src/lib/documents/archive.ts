import type { JSZipObject, JSZipStreamHelper } from 'jszip';
import { MAX_PART_BYTES } from './formats';
/** Bound actual decompression as well as the central directory's advertised sizes. */
export function readPart(entry: JSZipObject, limit = MAX_PART_BYTES): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0,
      settled = false;
    // JSZip 3.10 exposes this method but omits it from JSZipObject's declarations.
    const stream = (
      entry as JSZipObject & { internalStream(type: 'uint8array'): JSZipStreamHelper<Uint8Array> }
    ).internalStream('uint8array');
    stream.on('data', (chunk: Uint8Array) => {
      if (settled) return;
      total += chunk.length;
      if (total > limit) {
        settled = true;
        stream.pause();
        chunks.length = 0;
        reject(new Error('A document part exceeds the safe expanded-size limit.'));
        return;
      }
      chunks.push(chunk);
    });
    stream.on('error', () => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      reject(new Error('A document part is damaged or has inconsistent compressed sizes.'));
    });
    stream.on('end', () => {
      if (settled) return;
      settled = true;
      const bytes = new Uint8Array(total);
      let p = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, p);
        p += chunk.length;
      }
      resolve(bytes);
    });
    stream.resume();
  });
}
