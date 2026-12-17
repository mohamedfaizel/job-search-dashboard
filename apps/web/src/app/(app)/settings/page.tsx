import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SettingsPage } from '@/features/settings/SettingsPage';

export const metadata: Metadata = { title: 'Settings' };

/** A server component page that shows the client-side Settings screen. */
export default function Settings() {
  // It follows ?tab= with useSearchParams, which needs a Suspense boundary to pre-render.
  return (
    <Suspense>
      <SettingsPage />
    </Suspense>
  );
}
