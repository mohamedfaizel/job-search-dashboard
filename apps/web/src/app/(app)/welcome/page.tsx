import { redirect } from 'next/navigation';

/** The old Welcome page: links and bookmarks to it open the set-up instead. */
export default function Welcome() {
  redirect('/setup');
}
