import { Bookmark, ExternalLink, Eye, EyeOff, Trash2 } from 'lucide-react';
import { Icon } from '../../../components/Icon';

// The row action icons, drawn with the app's one icon set (Lucide). They take the text colour.

interface IconProps {
  className?: string | undefined;
}

export function BookmarkIcon({ className, filled = false }: IconProps & { filled?: boolean }) {
  return <Icon icon={Bookmark} filled={filled} className={className} />;
}

export function EyeSlashIcon({ className }: IconProps) {
  return <Icon icon={EyeOff} className={className} />;
}

export function EyeIcon({ className }: IconProps) {
  return <Icon icon={Eye} className={className} />;
}

export function ExternalLinkIcon({ className }: IconProps) {
  return <Icon icon={ExternalLink} className={className} />;
}

export function TrashIcon({ className }: IconProps) {
  return <Icon icon={Trash2} className={className} />;
}
