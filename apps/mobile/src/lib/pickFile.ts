import type { UploadFile } from '@jobsearch/data';
import { getDocumentAsync } from 'expo-document-picker';
import { uploadable } from './files';

/** The resume files the API reads: PDF and Word. */
export const RESUME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
];

/**
 * Lets you pick a PDF or Word file on the phone. Returns it ready to upload, or null when you
 * closed the picker.
 */
export async function pickResumeFile(): Promise<UploadFile | null> {
  const result = await getDocumentAsync({ type: RESUME_TYPES, copyToCacheDirectory: true });
  const file = result.canceled ? null : result.assets[0];
  if (!file) return null;
  return uploadable(file.uri, file.name);
}
