import { useMutation } from '@tanstack/react-query';
import { graphqlClient } from './client';
import type { JobFilterInput, JobSortInput } from './types';

/** Excel, CSV, or tab-separated text for "Copy as table". */
export type ExportFormat = 'XLSX' | 'CSV' | 'TSV';
/** Which page the table comes from: My Jobs, or the Tracker (only jobs with a status). */
export type ExportKind = 'MY_JOBS' | 'TRACKER';

export interface TableExportArgs {
  filter?: JobFilterInput;
  sort?: JobSortInput;
  /** The visible columns, by their table id. */
  columns: string[];
  format: ExportFormat;
  kind?: ExportKind;
  /** The header language: en or de. */
  language: string;
}

export interface TableExport {
  fileName: string;
  mimeType: string;
  /** The file, base64 encoded. */
  base64: string;
  rows: number;
  /** True when the list had more jobs than one file holds. */
  capped: boolean;
}

export const EXPORT_JOBS = /* GraphQL */ `
  query ExportJobs(
    $filter: JobFilterInput
    $sort: JobSortInput
    $columns: [String!]!
    $format: ExportFormat!
    $kind: ExportKind
    $language: String
  ) {
    exportJobs(
      filter: $filter
      sort: $sort
      columns: $columns
      format: $format
      kind: $kind
      language: $language
    ) {
      fileName
      mimeType
      base64
      rows
      capped
    }
  }
`;

/**
 * Asks the API for the table as a file. It's a mutation hook (not a cached query): each click
 * makes a fresh file of what you see right now. The web saves it; the phone shares it.
 */
export function useExportJobs() {
  return useMutation({
    mutationFn: async (args: TableExportArgs) =>
      (await graphqlClient.request<{ exportJobs: TableExport }>(EXPORT_JOBS, { ...args }))
        .exportJobs,
  });
}

/** The text inside a base64 file (UTF-8), for "Copy as table". */
export function base64Text(base64: string): string {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
