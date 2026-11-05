import type { DocumentFormat, DocumentRead, DocumentProcessed } from '@/types/document';
import { sniffDocument, validateDocumentSize } from './formats';
export async function documentJob(
  file: Blob,
  format: DocumentFormat,
  clean: boolean,
): Promise<DocumentRead | DocumentProcessed> {
  validateDocumentSize(file.size);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (sniffDocument(bytes) !== format)
    throw new Error('The document contents do not match the selected format.');
  if (format === 'pdf') {
    const pdf = await import('./pdf');
    return clean ? pdf.cleanPDF(bytes) : pdf.readPDF(bytes);
  }
  const word = await import('./docx');
  return clean ? word.cleanDocx(bytes) : word.readDocx(bytes);
}
