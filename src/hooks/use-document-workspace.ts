'use client';
import { useFileWorkspace } from './use-file-workspace';
import { validateDocument, cleanDocument } from '@/lib/documents/client';
import type { DocumentItem } from '@/types/document';
const pipeline = { validate: validateDocument, clean: cleanDocument, noun: 'documents' };
export function useDocumentWorkspace() {
  return useFileWorkspace<DocumentItem, void>(pipeline);
}
