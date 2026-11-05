import type { Inspection } from './image';
export type FileResult = {
  blob: Blob;
  url: string;
  inspection: Inspection;
  duration: number;
  removed: number;
  name: string;
};
export type FileItem = {
  id: string;
  file: File;
  url?: string;
  inspection: Inspection;
  status: 'ready' | 'queued' | 'processing' | 'done' | 'error';
  error?: string;
  result?: FileResult;
};
export type FilePipeline<T extends FileItem, O> = {
  validate: (file: File) => Promise<T>;
  clean: (item: T, options: O) => Promise<NonNullable<T['result']>>;
  noun: string;
};
