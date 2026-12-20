import { applyQueueZipUrl, jobResumeUrl } from '@jobsearch/data';
import { useState } from 'react';

const KEY = 'jobsearch.alsoDownloadPdfs';

/** The resume and cover letter links of one Apply kit. */
export const kitPdfUrls = (jobId: string) => ({
  resume: `${jobResumeUrl(jobId)}/resume.pdf`,
  cover: `${jobResumeUrl(jobId)}/cover-letter.pdf`,
});

/** The name the API gave a file ("filename*=UTF-8''Resume%20Acme.pdf"), else the link's end. */
export function fileNameOf(header: string | null, url: string): string {
  const coded = /filename\*=UTF-8''([^;]+)/i.exec(header ?? '')?.[1];
  if (coded) return decodeURIComponent(coded);
  const plain = /filename="([^"]+)"/i.exec(header ?? '')?.[1];
  return plain ?? url.split('/').pop() ?? 'download';
}

/**
 * Saves several files one after another. Each is fully loaded first, then saved from memory.
 * Plain links started close together cancel each other: the resume PDF takes a few seconds to
 * make, so the cover letter's link used to cancel it. Returns how many files were saved.
 */
export async function saveFiles(urls: string[]): Promise<number> {
  let saved = 0;
  for (const url of urls) {
    try {
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) continue;
      const href = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = href;
      link.download = fileNameOf(res.headers.get('Content-Disposition'), url);
      link.style.display = 'none';
      document.body.append(link);
      link.click();
      link.remove();
      // The browser has started saving; the memory copy can go a little later.
      setTimeout(() => {
        URL.revokeObjectURL(href);
      }, 10_000);
      saved += 1;
    } catch {
      // One file that fails (offline, no cover letter) doesn't stop the others.
    }
  }
  return saved;
}

/** The resume and cover letter PDFs of one Apply kit, both of them. */
export function downloadKitPdfs(jobId: string): Promise<number> {
  const { resume, cover } = kitPdfUrls(jobId);
  return saveFiles([resume, cover]);
}

/**
 * Every queued job's resume and cover letter as one ZIP file (a folder per job). Loaded first,
 * so the page can say "Making the ZIP…" while the PDFs are made. Resolves true when it saved.
 */
export async function downloadQueueZip(): Promise<boolean> {
  return (await saveFiles([applyQueueZipUrl()])) === 1;
}

function readChoice(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

/**
 * "Also download resume + cover letter (PDF)": ticked at first, then your last choice on this
 * device (nothing is saved on the server).
 */
export function useAlsoDownload(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readChoice);
  const set = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(KEY, next ? 'on' : 'off');
    } catch {
      // Private mode: the choice lasts until the page closes.
    }
  };
  return [on, set];
}
