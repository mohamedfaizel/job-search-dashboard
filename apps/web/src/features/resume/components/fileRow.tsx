/** A section title in the Resume setup panel: "1 · MASTER RESUME". */
export const SECTION = 'text-xs font-semibold tracking-wide text-slate-900 uppercase';

/** One resume file: badge, name and language, then its buttons. */
export const FILE_ROW =
  'flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5';

/** "PDF" or "DOCX", from the file name, in a small black and gold badge. */
export function FileBadge({ name }: { name: string | null | undefined }) {
  const ext = name?.includes('.') ? name.split('.').pop()?.toUpperCase() : undefined;
  return (
    <span
      aria-hidden
      className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-black text-[0.6rem] font-bold text-brand-400"
    >
      {ext && ext.length <= 4 ? ext : 'CV'}
    </span>
  );
}
