import type { UploadFile } from '@jobsearch/data';
import { getDocumentAsync } from 'expo-document-picker';

/** The resume files the API reads: PDF and Word. */
export const RESUME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
];

/**
 * Lets you pick a PDF or Word file on the phone. Returns it in the shape the upload sends
 * (address, name, type), or null when you closed the picker.
 */
export async function pickResumeFile(): Promise<UploadFile | null> {
  const result = await getDocumentAsync({ type: RESUME_TYPES, copyToCacheDirectory: true });
  const file = result.canceled ? null : result.assets[0];
  if (!file) return null;
  return { uri: file.uri, name: file.name, type: file.mimeType ?? 'application/pdf' };
}
