import { getShareExtensionKey } from 'expo-share-intent';

/**
 * Another app shared a link with us: the phone opens a special address, which goes to the
 * Share screen instead of "page not found".
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return path.includes(`dataUrl=${getShareExtensionKey()}`) ? '/share' : path;
  } catch {
    return '/';
  }
}
