import { documentJob } from '../lib/documents/engine';
import type { DocumentFormat, DocumentProcessed } from '../types/document';
self.onmessage = async (
  event: MessageEvent<{ file: Blob; format: DocumentFormat; clean: boolean }>,
) => {
  try {
    const result = await documentJob(event.data.file, event.data.format, event.data.clean);
    const bytes = (result as Partial<DocumentProcessed>).bytes;
    self.postMessage(
      { ok: true, result },
      { transfer: bytes ? [bytes.buffer as ArrayBuffer] : [] },
    );
  } catch (error) {
    self.postMessage({
      ok: false,
      message: error instanceof Error ? error.message : 'Unable to process this document.',
    });
  }
};
