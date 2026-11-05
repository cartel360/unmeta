'use client';
import { useFileWorkspace } from './use-file-workspace';
import { validateFile } from '@/lib/image/validate';
import { cleanImage } from '@/lib/image/clean';
import type { ImageItem, Options } from '@/types/image';
export { queuedAfterCancel } from './use-file-workspace';
const pipeline = { validate: validateFile, clean: cleanImage, noun: 'images' };
export function useWorkspace() {
  return useFileWorkspace<ImageItem, Options>(pipeline);
}
