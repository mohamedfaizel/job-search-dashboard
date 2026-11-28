import { BadRequestException } from '@nestjs/common';
import { extractRawText } from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { apiError } from '../common/api-error';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Tidies extracted text: no trailing spaces, at most one blank line in a row. */
export function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Longer than any real resume, short enough to keep junk out. */
const MAX_RESUME_CHARS = 50_000;

/** Tidied resume text, or a "the resume is empty / too long" error. */
export function cleanResume(text: string): string {
  const clean = tidy(text);
  if (!clean) throw apiError(BadRequestException, 'RESUME_EMPTY', 'The resume is empty');
  if (clean.length > MAX_RESUME_CHARS) {
    throw apiError(
      BadRequestException,
      'RESUME_TOO_LONG',
      `A resume is at most ${String(MAX_RESUME_CHARS)} characters`,
      { max: MAX_RESUME_CHARS },
    );
  }
  return clean;
}

/** The parts of a multer upload we use. */
export interface UploadedResume {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

/** The file types we keep and send back; anything else is sent as a plain download. */
const FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: DOCX,
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};
const KNOWN_TYPES = new Set(Object.values(FILE_TYPES));

/**
 * The type to store for an upload, from its file name. The browser's own label (`mimetype`) is
 * whatever the sender typed, e.g. "text/html" on a .pdf, so it is never trusted.
 */
export function uploadType(file: Pick<UploadedResume, 'originalname'>): string {
  const extension = /\.([a-z0-9]+)$/i.exec(file.originalname)?.[1]?.toLowerCase() ?? '';
  return FILE_TYPES[extension] ?? 'application/octet-stream';
}

/** A stored type that is safe to send back as Content-Type; others become a plain download. */
export function safeType(type: string | null | undefined): string {
  return type && KNOWN_TYPES.has(type) ? type : 'application/octet-stream';
}

/** Plain text from an uploaded PDF or Word (.docx) resume. */
export async function extractResumeText(file: UploadedResume): Promise<string> {
  const name = file.originalname.toLowerCase();
  let text: string;
  if (file.mimetype === 'application/pdf' || name.endsWith('.pdf')) {
    const pdf = await getDocumentProxy(new Uint8Array(file.buffer));
    text = (await extractText(pdf, { mergePages: true })).text;
  } else if (file.mimetype === DOCX || name.endsWith('.docx')) {
    text = (await extractRawText({ buffer: file.buffer })).value;
  } else {
    throw apiError(BadRequestException, 'RESUME_FILE_TYPE', 'Upload a PDF or Word (.docx) file');
  }
  const tidied = tidy(text);
  if (!tidied) {
    throw apiError(
      BadRequestException,
      'RESUME_NO_TEXT',
      "Couldn't find any text in this file. Is it a scanned image? Paste the text instead.",
    );
  }
  return tidied;
}
