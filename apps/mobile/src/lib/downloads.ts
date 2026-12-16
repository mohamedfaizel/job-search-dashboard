import { Directory, File, Paths } from 'expo-file-system';
import { useState } from 'react';

/** Your download choices on this phone (nothing goes to the server). */
interface Prefs {
  /** The folder you picked once (Android asks for Downloads through its folder picker). */
  folder?: string;
  /** "Also download resume + cover letter (PDF)": ticked unless you unticked it. */
  also?: boolean;
}

const prefsFile = () => new File(Paths.document, 'downloads.json');

function readPrefs(): Prefs {
  try {
    const file = prefsFile();
    return file.exists ? (JSON.parse(file.textSync()) as Prefs) : {};
  } catch {
    return {};
  }
}

function writePrefs(prefs: Prefs): void {
  const file = prefsFile();
  file.create({ overwrite: true });
  void file.write(JSON.stringify(prefs));
}

/** The name the API gave the file ("Mohamed-Faizel-Resume-Acme.pdf"), else `fallback`. */
export function fileNameOf(disposition: string | null, fallback: string): string {
  const utf = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? '')?.[1];
  if (utf) return decodeURIComponent(utf);
  return /filename="([^"]+)"/i.exec(disposition ?? '')?.[1] ?? fallback;
}

/** The folder you picked before, or the picker the first time. Null when you closed it. */
async function folder(): Promise<Directory | null> {
  const saved = readPrefs().folder;
  if (saved) return new Directory(saved);
  try {
    const picked = await Directory.pickDirectoryAsync();
    writePrefs({ ...readPrefs(), folder: picked.uri });
    return picked;
  } catch {
    return null;
  }
}

function forgetFolder(): void {
  const prefs = readPrefs();
  delete prefs.folder;
  writePrefs(prefs);
}

/**
 * Downloads PDFs from the API (with your login) into the folder you picked once, such as
 * Downloads. Returns false when you closed the folder picker. A folder that can't be written
 * any more (you removed the app's access) is forgotten and the picker asks again.
 */
export async function downloadPdfs(files: { url: string; name: string }[]): Promise<boolean> {
  const got = await Promise.all(
    files.map(async ({ url, name }) => {
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error(`PDF failed (${String(res.status)})`);
      return {
        name: fileNameOf(res.headers.get('content-disposition'), name),
        bytes: new Uint8Array(await res.arrayBuffer()),
      };
    }),
  );
  const writeAll = (dir: Directory) => {
    for (const file of got) void dir.createFile(file.name, 'application/pdf').write(file.bytes);
  };
  let dir = await folder();
  if (!dir) return false;
  try {
    writeAll(dir);
  } catch {
    forgetFolder();
    dir = await folder();
    if (!dir) return false;
    writeAll(dir);
  }
  return true;
}

/** The tick box's state, kept on this phone. */
export function useAlsoDownload(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => readPrefs().also !== false);
  return [
    on,
    (next) => {
      setOn(next);
      writePrefs({ ...readPrefs(), also: next });
    },
  ];
}
