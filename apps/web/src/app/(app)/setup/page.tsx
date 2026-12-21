import type { Metadata } from 'next';
import { SetupPage } from '@/features/setup/SetupPage';

export const metadata: Metadata = { title: 'Set-up' };

/** A new account's three must-do steps: resume, details, AI key. */
export default function Setup() {
  return <SetupPage />;
}
