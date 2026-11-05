import type { FileItem, FileResult } from './workspace';
import type { Inspection } from './image';
export type DocumentFormat = 'pdf' | 'docx';
export type DocumentDetails = { pages?: number; parts?: number };
export type DocumentItem = FileItem & {
  format: DocumentFormat;
  details: DocumentDetails;
  result?: FileResult;
};
export type DocumentRead = { inspection: Inspection; details: DocumentDetails };
export type DocumentProcessed = DocumentRead & { bytes: Uint8Array };
export const DOCUMENT_MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;
