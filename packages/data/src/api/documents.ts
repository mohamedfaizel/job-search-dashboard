import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorFrom, apiRoot, graphqlClient } from './client';
import {
  DELETE_MY_DESIGN,
  DOCUMENT_STYLE,
  DOCUMENT_TEMPLATES,
  READ_RESUME_LOOK,
  SAVE_MY_DESIGN,
  UPDATE_DOCUMENT_STYLE,
} from './operations';
import type { DocumentStyle, DocumentStyleInput, DocumentTemplates } from './types';

export const documentStyleKey = ['documentStyle'] as const;
export const documentTemplatesKey = ['documentTemplates'] as const;

/** Your resume photo (GET shows it, POST uploads one, DELETE removes it). */
export const PHOTO_URL = `${apiRoot()}/documents/photo`;

/**
 * A sample resume or cover letter in a template, to open in a new tab and compare.
 * Options: template, accent (hex), font, layout (cover letters).
 */
export function documentPreviewUrl(
  kind: 'resume' | 'cover-letter',
  options: Record<string, string>,
): string {
  const query = new URLSearchParams(options).toString();
  return `${apiRoot()}/documents/preview/${kind}.pdf${query ? `?${query}` : ''}`;
}

/** How your resume and cover letter PDFs look. */
export function useDocumentStyle() {
  return useQuery({
    queryKey: documentStyleKey,
    queryFn: async () =>
      (await graphqlClient.request<{ documentStyle: DocumentStyle }>(DOCUMENT_STYLE)).documentStyle,
  });
}

/** The templates to choose from, and whether the PDF renderer is running. */
export function useDocumentTemplates() {
  return useQuery({
    queryKey: documentTemplatesKey,
    queryFn: async () =>
      (await graphqlClient.request<{ documentTemplates: DocumentTemplates }>(DOCUMENT_TEMPLATES))
        .documentTemplates,
  });
}

export function useUpdateDocumentStyle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: DocumentStyleInput) =>
      (
        await graphqlClient.request<{ updateDocumentStyle: DocumentStyle }>(UPDATE_DOCUMENT_STYLE, {
          input,
        })
      ).updateDocumentStyle,
    onSuccess: (style) => {
      queryClient.setQueryData(documentStyleKey, style);
    },
  });
}

/** Saves Claude's reply to the design prompt as My design (and your default template). */
export function useSaveMyDesign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (reply: string) =>
      (await graphqlClient.request<{ saveMyDesign: DocumentStyle }>(SAVE_MY_DESIGN, { reply }))
        .saveMyDesign,
    onSuccess: (style) => {
      queryClient.setQueryData(documentStyleKey, style);
      // My design joins the template list.
      void queryClient.invalidateQueries({ queryKey: documentTemplatesKey });
    },
  });
}

/** Reads the look of your PDF master resume again, for "My resume". */
export function useReadResumeLook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<{ readResumeLook: DocumentStyle }>(READ_RESUME_LOOK))
        .readResumeLook,
    onSuccess: (style) => {
      queryClient.setQueryData(documentStyleKey, style);
      void queryClient.invalidateQueries({ queryKey: documentTemplatesKey });
    },
  });
}

export function useDeleteMyDesign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<{ deleteMyDesign: DocumentStyle }>(DELETE_MY_DESIGN))
        .deleteMyDesign,
    onSuccess: (style) => {
      queryClient.setQueryData(documentStyleKey, style);
      void queryClient.invalidateQueries({ queryKey: documentTemplatesKey });
    },
  });
}

async function photoRequest(method: 'POST' | 'DELETE', file?: File): Promise<DocumentStyle> {
  const init: RequestInit = { method, credentials: 'include' };
  if (file) {
    const body = new FormData();
    body.append('file', file);
    init.body = body;
  }
  const res = await fetch(PHOTO_URL, init);
  const json = (await res.json().catch(() => null)) as DocumentStyle | null;
  if (!res.ok) throw apiErrorFrom(json, `Failed (${String(res.status)})`);
  return json as DocumentStyle;
}

/** Uploads a JPEG or PNG photo (at most 2 MB) for your resume. */
export function useUploadPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => photoRequest('POST', file),
    onSuccess: (style) => {
      queryClient.setQueryData(documentStyleKey, style);
    },
  });
}

export function useDeletePhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => photoRequest('DELETE'),
    onSuccess: (style) => {
      queryClient.setQueryData(documentStyleKey, style);
    },
  });
}

/** Colours that print well and look calm on a resume (website and phone). */
export const RESUME_SWATCHES = [
  { hex: '1F4E79', name: 'navy' },
  { hex: '0E7C66', name: 'teal' },
  { hex: '374151', name: 'graphite' },
  { hex: '7C2D12', name: 'burgundy' },
  { hex: '4338CA', name: 'indigo' },
  { hex: '9A6B00', name: 'ochre' },
] as const;

/** "My resume": the look of the master resume you uploaded, the default template. */
export const MY_RESUME_ID = 'resume';

/** Your saved look as what updateDocumentStyle takes, to change one setting and send it back. */
export const styleInputOf = (style: DocumentStyle): DocumentStyleInput => ({
  resumeTemplate: style.resumeTemplate,
  coverLetterLayout: style.coverLetterLayout,
  accentColor: style.accentColor,
  font: style.font,
  showPhoto: style.showPhoto,
  fontSize: style.fontSize,
  margin: style.margin,
  lineSpacing: style.lineSpacing,
  compact: style.compact,
  skillsStyle: style.skillsStyle,
  skillsBold: style.skillsBold,
  headingStyle: style.headingStyle,
  datesSide: style.datesSide,
  bulletStyle: style.bulletStyle,
  designAccent: style.myDesign?.accent ?? null,
});

/**
 * The resume fonts, in the order the font list shows them. `family` is the font's own name,
 * so each name can be shown in its own type. auto (the template's own), sans and serif have no
 * family: the app names them in your language. Same ids as FONTS in the API's templates.ts.
 */
export const RESUME_FONTS: { id: string; family: string | null; serif: boolean }[] = [
  { id: 'auto', family: null, serif: false },
  { id: 'roboto', family: 'Roboto', serif: false },
  { id: 'inter', family: 'Inter', serif: false },
  { id: 'opensans', family: 'Open Sans', serif: false },
  { id: 'lato', family: 'Lato', serif: false },
  { id: 'sourcesans', family: 'Source Sans 3', serif: false },
  { id: 'plex', family: 'IBM Plex Sans', serif: false },
  { id: 'montserrat', family: 'Montserrat', serif: false },
  { id: 'noto', family: 'Noto Sans', serif: false },
  { id: 'merriweather', family: 'Merriweather', serif: true },
  { id: 'sourceserif', family: 'Source Serif 4', serif: true },
  { id: 'garamond', family: 'EB Garamond', serif: true },
  { id: 'sans', family: null, serif: false },
  { id: 'serif', family: null, serif: true },
];
