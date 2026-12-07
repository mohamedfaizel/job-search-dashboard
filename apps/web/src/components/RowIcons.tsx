/**
 * Small line icons for the compact one-line rows in Settings and Admin. They take the text
 * colour, so a red button gets a red icon. Each one sits inside a button or link that has its
 * own name and tooltip, so the icon itself is hidden from screen readers.
 */
function Icon({ d, fill = false }: { d: string; fill?: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="15"
      height="15"
      aria-hidden="true"
      fill={fill ? 'currentColor' : 'none'}
      stroke={fill ? 'none' : 'currentColor'}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

/** ▶ Test. */
export const PlayIcon = () => <Icon d="M6 4l10 6-10 6z" />;
/** ✎ Replace or change. */
export const PencilIcon = () => <Icon d="M4 16l1-4 8-8 3 3-8 8z" />;
/** Bin: delete. */
export const BinIcon = () => <Icon d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10" />;
/** ↗ Opens another site in a new tab. */
export const OutIcon = () => <Icon d="M8 4H4v12h12v-4M11 3h6v6M17 3l-8 8" />;
/** ↻ Again. */
export const AgainIcon = () => <Icon d="M16 10a6 6 0 1 1-2-4.5M16 3v4h-4" />;
/** ⬇ Download. */
export const DownloadIcon = () => <Icon d="M10 3v10M6 9l4 4 4-4M4 17h12" />;
/** ⋯ More. */
export const MoreIcon = () => (
  <Icon
    fill
    d="M3.4 10a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0M8.4 10a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0M13.4 10a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0"
  />
);
