import type { Metadata } from 'next';
import { AddFromPage } from '@/features/add-jobs/AddFromPage';

export const metadata: Metadata = { title: '+ Job Hunter' };

/** Opened by the "+ Job Hunter" bookmark. Needs a login like the app's other pages. */
export default function AddFromPagePage() {
  return <AddFromPage />;
}
