import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ResumeBuilderPage } from '@/features/resume/ResumeBuilderPage';

export const metadata: Metadata = { title: 'Resume' };

/** A server component page that shows the client-side Resume builder. */
export default function Resume() {
  // It follows ?tab= with useSearchParams, which needs a Suspense boundary to pre-render.
  return (
    <Suspense>
      <ResumeBuilderPage />
    </Suspense>
  );
}
