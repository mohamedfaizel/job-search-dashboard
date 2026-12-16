import type { UploadFile } from '@jobsearch/data';
import { Directory, File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

/** The folder in the app's cache where files wait to be sent or shown. */
function cacheFolder(name: string): Directory {
  const folder = new Directory(Paths.cache, name);
  if (!folder.exists) folder.create();
  return folder;
}

/**
 * Makes a picked file ready to upload. Expo 58 sends requests with its own `fetch`, which can only
 * read a file it knows: Expo's `File` (the old `{ uri, name, type }` object gave "Unsupported
 * FormDataPart implementation"). The copy keeps the file's real name, so the API saves it.
 */
export function uploadable(uri: string, name: string): UploadFile {
  const target = new File(cacheFolder('uploads'), name);
  if (target.exists) target.delete();
  new File(uri).copySync(target);
  return target;
}

/**
 * Downloads a PDF from the API with your login (the same `fetch` as every other request), saves
 * it in the cache under `name` and returns its address, for the PDF viewer or the share sheet.
 * Each `version` gets its own folder, so the viewer sees a new address and shows the new PDF.
 */
export async function savePdf(url: string, name: string, version = ''): Promise<string> {
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw new Error(`PDF failed (${String(res.status)})`);
  const folder = `pdf-${version.replace(/[^\w-]/g, '_')}`;
  const file = new File(cacheFolder(folder), name);
  file.create({ overwrite: true });
  await file.write(new Uint8Array(await res.arrayBuffer()));
  return file.uri;
}

/** Opens the phone's share sheet for a saved PDF: save to Files or Drive, mail, WhatsApp… */
export async function sharePdf(uri: string, title: string): Promise<void> {
  await shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title });
}

/**
 * Saves a file the API sent as base64 (like the jobs table) in the cache and opens the share
 * sheet for it: save to Files or Drive, mail, WhatsApp…
 */
export async function shareBase64(
  base64: string,
  name: string,
  mimeType: string,
  title: string,
): Promise<void> {
  const file = new File(cacheFolder('exports'), name);
  file.create({ overwrite: true });
  await file.write(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
  await shareAsync(file.uri, { mimeType, dialogTitle: title });
}
