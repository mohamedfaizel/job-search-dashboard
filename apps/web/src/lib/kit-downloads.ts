import { jobResumeUrl } from '@jobsearch/data';
import { useState } from 'react';

const KEY = 'jobsearch.alsoDownloadPdfs';
/** Browsers drop downloads started in the same instant, so they go one after another. */
const GAP_MS = 400;

/** Starts one file download (the API sends it as an attachment, so the page stays). */
export function downloadFile(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = '';
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
}

/** The resume and cover letter PDFs of one or more Apply kits, one file after another. */
export function downloadKitPdfs(jobIds: string[]): void {
  const urls = jobIds.flatMap((id) => [
    `${jobResumeUrl(id)}/resume.pdf`,
    `${jobResumeUrl(id)}/cover-letter.pdf`,
  ]);
  urls.forEach((url, i) => {
    if (i === 0) downloadFile(url);
    else setTimeout(downloadFile, i * GAP_MS, url);
  });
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
