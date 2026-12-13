import type { SortDirection } from '@jobsearch/data';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Icon } from '../../../components/Icon';

interface Props {
  direction: SortDirection | null;
  onClick: () => void;
  children: ReactNode;
}

/** Column header label that sorts when clicked. The arrow shows the current direction. */
export function SortButton({ direction, onClick, children }: Props) {
  const arrow = direction === 'ASC' ? ArrowUp : direction === 'DESC' ? ArrowDown : ArrowUpDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 rounded font-medium whitespace-nowrap hover:text-slate-900"
    >
      {children}
      <Icon icon={arrow} size="xs" className={direction ? 'text-brand-600' : 'text-slate-300'} />
    </button>
  );
}
