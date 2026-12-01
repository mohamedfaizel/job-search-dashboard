import { MY_DATA_FILE } from '@jobsearch/data';
import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

/**
 * Puts my-data.json in the app's cache folder and opens the phone's share sheet, where you can
 * save it to Files or Drive, or send it by email. Written as a file, so a big download fits.
 */
export async function shareMyData(text: string, title: string): Promise<void> {
  const file = new File(Paths.cache, MY_DATA_FILE);
  file.create({ overwrite: true });
  await file.write(text);
  await shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: title,
  });
}
