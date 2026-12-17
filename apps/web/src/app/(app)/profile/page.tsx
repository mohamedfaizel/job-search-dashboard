import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ProfilePage } from '@/features/profile/ProfilePage';

export const metadata: Metadata = { title: 'My profile' };

/** A server component page that shows the client-side profile screen. */
export default function Profile() {
  // It follows ?tab= with useSearchParams, which needs a Suspense boundary to pre-render.
  return (
    <Suspense>
      <ProfilePage />
    </Suspense>
  );
}
