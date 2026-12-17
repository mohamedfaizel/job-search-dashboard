import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { shareAsync } from 'expo-sharing';
import { fakeApi } from '../test/fakeApi';
import { fakeFiles } from '../test/fakeFileSystem';
import { renderApp } from '../test/render';
import { ExportButton } from './ExportButton';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(() => Promise.resolve()) }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(shareAsync).mockClear();
  jest.mocked(Clipboard.setStringAsync).mockClear();
});

const toBase64 = (text: string) => btoa(text);

function api(answer: Parameters<typeof fakeApi>[0][string]) {
  return fakeApi({ ExportJobs: answer });
}

async function openSheet() {
  await fireEvent.press(await screen.findByRole('button', { name: 'Share this table' }));
}

describe('ExportButton', () => {
  it('shares the jobs you see as an Excel file, with your filters and language', async () => {
    const calls = api(() => ({
      data: {
        exportJobs: {
          fileName: 'my-jobs-2026-12-16.xlsx',
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          base64: toBase64('PK'),
          rows: 3,
          capped: false,
        },
      },
    }));
    await renderApp(
      <ExportButton filter={{ search: 'Data' }} sort={{ field: 'POSTED_AT', direction: 'DESC' }} />,
    );
    await openSheet();
    await fireEvent.press(screen.getByRole('button', { name: 'Excel (.xlsx)' }));
    expect(await screen.findByText('3 jobs in the file.')).toBeOnTheScreen();
    expect(calls).toContainEqual({
      operation: 'ExportJobs',
      variables: {
        filter: { search: 'Data' },
        sort: { field: 'POSTED_AT', direction: 'DESC' },
        columns: ['scores', 'location', 'postedAt', 'workplace', 'status'],
        format: 'XLSX',
        kind: 'MY_JOBS',
        language: 'en',
      },
    });
    expect(shareAsync).toHaveBeenCalledWith(
      'file:///cache/exports/my-jobs-2026-12-16.xlsx',
      expect.objectContaining({ dialogTitle: 'Share this table' }),
    );
    expect(fakeFiles.get('file:///cache/exports/my-jobs-2026-12-16.xlsx')).toEqual(
      new Uint8Array([80, 75]),
    );
  });

  it('copies the Tracker as a table and says when the list was cut', async () => {
    const calls = api(() => ({
      data: {
        exportJobs: {
          fileName: 'tracker.tsv',
          mimeType: 'text/tab-separated-values',
          base64: toBase64('Title\tCompany'),
          rows: 2000,
          capped: true,
        },
      },
    }));
    await renderApp(<ExportButton kind="TRACKER" columns={['status']} />);
    await openSheet();
    await fireEvent.press(screen.getByRole('button', { name: 'Copy as table' }));
    expect(
      await screen.findByText(/2,000 jobs copied\. Paste it anywhere\. Only the first 2,000/),
    ).toBeOnTheScreen();
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Title\tCompany');
    expect(calls[calls.length - 1]?.variables).toEqual({
      columns: ['status'],
      format: 'TSV',
      kind: 'TRACKER',
      language: 'en',
    });
  });

  it('shows a refused export', async () => {
    api(() => ({ errors: [{ message: 'Too many exports.' }] }));
    await renderApp(<ExportButton />);
    await openSheet();
    await fireEvent.press(screen.getByRole('button', { name: 'CSV' }));
    expect(await screen.findByRole('alert')).toBeOnTheScreen();
    await waitFor(() => {
      expect(shareAsync).not.toHaveBeenCalled();
    });
  });
});
