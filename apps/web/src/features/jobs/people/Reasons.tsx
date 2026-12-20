import type { ContactRoleKind, JobContact } from '@jobsearch/data';
import { splitReasons, useSetContactRole } from '@jobsearch/data';
import { Check, ChevronDown, TriangleAlert, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { useDismiss } from '../../../lib/use-dismiss';
import type { BadgeTone } from '../components/Badge';
import { Badge } from '../components/Badge';

const TEAM_TONE: Record<JobContact['teamMatch'], BadgeTone> = {
  SAME: 'green',
  RELATED: 'blue',
  OTHER: 'orange',
  UNKNOWN: 'gray',
};

/** The roles you can give someone for one job. LEGAL is only ever read from an Impressum. */
const ROLES: ContactRoleKind[] = ['HIRING_LEAD', 'RECRUITER', 'HR', 'OTHER'];

/**
 * Why a person is suggested: the main reason in plain words, with a link to the exact proof it
 * rests on, and a warning (old or unchecked proof) when there is one. The words are made here
 * from the reason codes, so nothing on the card is invented.
 */
export function ReasonLine({
  contact,
  onSeeProof,
}: {
  contact: JobContact;
  onSeeProof: (evidenceId: number) => void;
}) {
  const t = useTranslations('Jobs.people');
  const { main, warning } = splitReasons(contact.reasons);
  if (!main && !warning) return null;
  return (
    <div className="space-y-1 text-xs">
      {main && (
        <p className="text-slate-700">
          {t(`reason.${main.code}`, { days: main.days ?? 0 })}{' '}
          {main.evidenceId !== null && (
            <button
              type="button"
              className="font-medium text-slate-900 underline hover:text-amber-700"
              onClick={() => {
                if (main.evidenceId !== null) onSeeProof(main.evidenceId);
              }}
            >
              {t('seeProof')}
            </button>
          )}
        </p>
      )}
      {warning && (
        <p className="text-amber-800">
          <Icon icon={TriangleAlert} size="xs" inline />
          {t(`reason.${warning.code}`, { days: warning.days ?? 0 })}
        </p>
      )}
    </div>
  );
}

/** Same team, related, other or unknown. Unknown never counts against the person. */
export function TeamChip({ team }: { team: JobContact['teamMatch'] }) {
  const t = useTranslations('Jobs.people');
  return (
    <Badge tone={TEAM_TONE[team]} title={t('teamTip')}>
      {t(`team.${team}`)}
    </Badge>
  );
}

/** "Role ▾": your correction of their role for this job only, or back to the proof. */
export function RoleMenu({ contact, jobId }: { contact: JobContact; jobId: string }) {
  const t = useTranslations('Jobs.people.role');
  const errorText = useErrorText();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  // A click outside (or Esc) closes the menu.
  useDismiss(open, box, close);
  const setRole = useSetContactRole(jobId);
  const current = contact.roleKindByUser ?? contact.roleKind;
  const choose = (roleKind: ContactRoleKind | null) => {
    setRole.mutate(
      { contactId: contact.id, roleKind },
      {
        onSuccess: () => {
          setOpen(false);
        },
      },
    );
  };
  return (
    <div ref={box} className="relative">
      <Tip text={t('tip')}>
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => {
            setOpen(!open);
          }}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50"
        >
          {t('button')}
          <Icon icon={ChevronDown} size="xs" className="ml-1" />
        </button>
      </Tip>
      {open && (
        <div
          role="menu"
          aria-label={t('title')}
          className="absolute left-0 z-20 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-1 text-sm shadow-lg"
        >
          <p className="px-2 py-1 text-xs text-slate-500">{t('title')}</p>
          {ROLES.map((role) => (
            <button
              key={role}
              type="button"
              role="menuitemradio"
              aria-checked={current === role}
              disabled={setRole.isPending}
              onClick={() => {
                choose(role);
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-slate-50"
            >
              <span aria-hidden className="w-3 text-emerald-700">
                {current === role && <Icon icon={Check} size="xs" />}
              </span>
              {t(role)}
            </button>
          ))}
          {contact.roleKindByUser && (
            <button
              type="button"
              role="menuitem"
              disabled={setRole.isPending}
              onClick={() => {
                choose(null);
              }}
              className="mt-1 w-full rounded border-t border-slate-100 px-2 py-1.5 text-left text-xs text-slate-600 hover:bg-slate-50"
            >
              <Icon icon={Undo2} size="xs" inline />
              {t('reset')}
            </button>
          )}
          {setRole.error && (
            <p role="alert" className="px-2 py-1 text-xs text-red-700">
              {errorText(setRole.error)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
