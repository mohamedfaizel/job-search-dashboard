import { File } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';
import { shareMyData } from './my-data';

const written: string[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: jest.fn().mockImplementation((dir: string, name: string) => ({
    uri: `${dir}/${name}`,
    create: jest.fn(),
    write: jest.fn((text: string) => {
      written.push(text);
      return Promise.resolve();
    }),
  })),
}));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(() => Promise.resolve()) }));

describe('shareMyData', () => {
  it('writes my-data.json and opens the share sheet with it', async () => {
    await shareMyData('{"id":1}', 'Download my data');

    expect(File).toHaveBeenCalledWith('file:///cache', 'my-data.json');
    expect(written).toEqual(['{"id":1}']);
    expect(shareAsync).toHaveBeenCalledWith('file:///cache/my-data.json', {
      mimeType: 'application/json',
      UTI: 'public.json',
      dialogTitle: 'Download my data',
    });
  });
});
