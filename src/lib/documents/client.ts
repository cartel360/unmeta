import type {
  DocumentFormat,
  DocumentItem,
  DocumentRead,
  DocumentProcessed,
} from '@/types/document';
import { DOCUMENT_MIME } from '@/types/document';
import { sniffDocument, validateDocumentSize, documentName } from './formats';
function unavailable() {
  const e = new Error('Document worker unavailable');
  e.name = 'DocumentWorkerUnavailable';
  return e;
}
async function runJob<T extends DocumentRead>(
  file: Blob,
  format: DocumentFormat,
  clean: boolean,
): Promise<T> {
  if (typeof Worker !== 'undefined') {
    try {
      const worker = new Worker(
        new URL('../../workers/document-processor.worker.ts', import.meta.url),
      );
      return await new Promise<T>((resolve, reject) => {
        const timeout = setTimeout(() => {
          worker.terminate();
          reject(new Error('Document processing timed out. Try a smaller document.'));
        }, 60000);
        const stop = () => {
          clearTimeout(timeout);
          worker.terminate();
        };
        worker.onmessage = (e) => {
          stop();
          if (e.data.ok) resolve(e.data.result);
          else reject(new Error(e.data.message || 'Document processing failed.'));
        };
        worker.onerror = (e) => {
          e.preventDefault();
          stop();
          reject(unavailable());
        };
        try {
          worker.postMessage({ file, format, clean });
        } catch {
          stop();
          reject(unavailable());
        }
      });
    } catch (error) {
      if (
        error instanceof Error &&
        error.name !== 'DocumentWorkerUnavailable' &&
        error.name !== 'SecurityError' &&
        error.name !== 'NotSupportedError'
      )
        throw error;
    }
  }
  await new Promise((r) => setTimeout(r, 0));
  const { documentJob } = await import('./engine');
  return (await documentJob(file, format, clean)) as T;
}
export async function validateDocument(file: File): Promise<DocumentItem> {
  validateDocumentSize(file.size);
  const format = sniffDocument(new Uint8Array(await file.slice(0, 8).arrayBuffer()));
  const read = await runJob<DocumentRead>(file, format, false);
  return {
    id: crypto.randomUUID(),
    file,
    format,
    details: read.details,
    inspection: read.inspection,
    status: 'ready',
  };
}
export async function cleanDocument(item: DocumentItem) {
  const start = performance.now(),
    result = await runJob<DocumentProcessed>(item.file, item.format, true);
  const blob = new Blob([new Uint8Array(result.bytes)], { type: DOCUMENT_MIME[item.format] });
  const after = new Set(result.inspection.fields.map((f) => f.key));
  return {
    blob,
    url: URL.createObjectURL(blob),
    inspection: result.inspection,
    duration: performance.now() - start,
    removed: item.inspection.fields.filter((f) => !after.has(f.key)).length,
    name: documentName(item.file.name, item.format),
  };
}
