import type { LucideIcon } from 'lucide-react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  GripVertical,
  Link,
  Lock,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { Icon } from '../../../components/Icon';

/** The builder's button icons, from the app's one icon set. Decorative: each button has a label. */
const make = (glyph: LucideIcon) => {
  const BuilderIcon = () => <Icon icon={glyph} />;
  BuilderIcon.displayName = `${glyph.displayName ?? 'Builder'}Icon`;
  return BuilderIcon;
};

export const GripIcon = make(GripVertical);
export const UpIcon = make(ChevronUp);
export const DownIcon = make(ChevronDown);
export const EyeIcon = make(Eye);
export const EyeOffIcon = make(EyeOff);
export const CopyIcon = make(Copy);
export const TrashIcon = make(Trash2);
export const XIcon = make(X);
export const LockIcon = make(Lock);
export const TickIcon = make(Check);
export const RefreshIcon = make(RefreshCw);
export const LinkIcon = make(Link);
export const EraserIcon = make(Eraser);
export const PencilIcon = make(Pencil);
