import { LoaderCircle } from 'lucide-react';
import { Icon } from '../../../../components/Icon';

/** The black and gold button at the bottom of a card. */
export const ACTION =
  'mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50';
/** A small white button. */
export const QUIET =
  'inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
export const SPINNER = <Icon icon={LoaderCircle} className="animate-spin" />;
