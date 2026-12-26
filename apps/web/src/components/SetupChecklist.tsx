'use client';

import type { PersonalField, SetupStep, SetupStepId } from '@jobsearch/data';
import {
  ACHIEVEMENTS_NEEDED,
  autopilotOn,
  STEP_GUIDE,
  useSavedSearches,
  useSetAutopilot,
} from '@jobsearch/data';
import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Bot,
  Check,
  Database,
  FileUser,
  Link2,
  MessageSquareText,
  Palette,
  Rocket,
  Trophy,
  UserRound,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { GuideTip } from './GuideTip';
import { Icon } from './Icon';
import { Tip } from './Tip';

/** Where each step's "Do it" goes. */
export const STEP_LINKS: Record<SetupStepId, string> = {
  resume: '/resume?tab=files',
  design: '/resume',
  achievements: '/profile?tab=achievements',
  stories: '/profile?tab=stories',
  templates: '/profile?tab=templates',
  personal: '/profile?tab=personal',
  ai: '/settings?tab=keys',
  sources: '/jobs',
  autopilot: '/jobs/add?setup=autopilot',
  people: '/settings?tab=keys',
  google: '/settings?tab=gmail',
};

/**
 * Phone, address and work permit sit on My profile's "Application answers" tab, not on
 * "Personal": filling Personal alone never finished this step. "Do it" opens the tab of the
 * first empty field and puts the cursor in it.
 */
const FIELD_TAB: Record<PersonalField, 'personal' | 'applications'> = {
  firstName: 'personal',
  lastName: 'personal',
  languages: 'personal',
  phone: 'applications',
  address: 'applications',
  workPermit: 'applications',
};

/** Where a step's "Do it" goes: for personal details, straight to the first empty field. */
export function stepLink(step: SetupStep): string {
  const field = step.id === 'personal' ? step.missing?.[0] : undefined;
  return field ? `/profile?tab=${FIELD_TAB[field]}&field=${field}` : STEP_LINKS[step.id];
}

export const STEP_ICONS: Record<SetupStepId, LucideIcon> = {
  resume: FileUser,
  design: Palette,
  achievements: Trophy,
  stories: BookOpen,
  templates: MessageSquareText,
  personal: UserRound,
  ai: Bot,
  sources: Database,
  autopilot: Rocket,
  people: UsersRound,
  google: Link2,
};

const DO_IT =
  'ml-auto inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-500 bg-brand-400 px-2 py-0.5 text-xs font-semibold text-slate-900 hover:bg-brand-300';

/**
 * Autopilot's "Do it": with saved searches, a button per search switches Autopilot on right here;
 * with none, it opens Job Market, which fills a search from your profile and saves it with
 * Autopilot on.
 */
function AutopilotDoIt({ onDone }: { onDone?: (() => void) | undefined }) {
  const t = useTranslations('Common.setup');
  const searches = useSavedSearches().data ?? [];
  const setAutopilot = useSetAutopilot();
  if (!searches.length) {
    return (
      <Link href={STEP_LINKS.autopilot} onClick={() => onDone?.()} className={DO_IT}>
        <Icon icon={Rocket} size="xs" />
        {t('doIt')}
      </Link>
    );
  }
  return (
    <span className="ml-auto flex flex-wrap justify-end gap-1">
      {searches.slice(0, 3).map((search) => (
        <Tip text={t('autopilotOnTip', { name: search.name })} key={search.id}>
          <button
            type="button"
            disabled={setAutopilot.isPending}
            onClick={() => {
              setAutopilot.mutate(autopilotOn(search));
            }}
            className={DO_IT}
          >
            <Icon icon={Rocket} size="xs" />
            {search.name}
          </button>
        </Tip>
      ))}
    </span>
  );
}

/**
 * The set-up steps, each with its icon: a green "Done" pill when done, else a "Do it" button. The
 * next open step is gold, so you always know what to do next. The header ring, the set-up page and
 * My Jobs' gold bar all use it, so they always agree.
 */
export function SetupChecklist({
  steps,
  onNavigate,
}: {
  steps: SetupStep[];
  /** Called when a "Do it" link is followed (the ring closes its pop-up). */
  onNavigate?: () => void;
}) {
  const t = useTranslations('Common.setup');
  const next = steps.find((step) => !step.done)?.id;
  return (
    <ul className="divide-y divide-dashed divide-slate-200">
      {steps.map((step) => (
        <li
          key={step.id}
          aria-current={step.id === next ? 'step' : undefined}
          className={`flex items-center gap-2 py-1.5 text-sm ${
            step.id === next ? '-mx-1.5 rounded-md bg-brand-50 px-1.5 ring-1 ring-brand-400' : ''
          }`}
        >
          <Icon
            icon={STEP_ICONS[step.id]}
            className={
              step.done
                ? 'text-emerald-700'
                : step.id === next
                  ? 'text-amber-700'
                  : 'text-slate-500'
            }
          />
          <span className="min-w-0">
            <span className="font-medium text-slate-900">{t(`steps.${step.id}`)}</span>
            {step.id === next && (
              <span className="ml-1.5 rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-brand-400">
                {t('nextStep')}
              </span>
            )}
            {!step.done && step.id === 'achievements' && (
              <span className="text-slate-500">
                {' '}
                {t('factsOf', { count: step.count ?? 0, needed: ACHIEVEMENTS_NEEDED })}
              </span>
            )}
            {!step.done && step.id === 'personal' && step.of !== undefined && (
              <span className="text-slate-500">
                {' '}
                {t('factsOf', { count: step.filled ?? 0, needed: step.of })}
              </span>
            )}
            {!step.done && (
              <span className="block text-xs text-slate-500">
                {step.id === 'personal' && step.missing?.length
                  ? t('missing', {
                      fields: step.missing.map((field) => t(`fields.${field}`)).join(', '),
                    })
                  : t(`hints.${step.id}`)}
              </span>
            )}
          </span>
          {step.done ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
              <Icon icon={Check} size="xs" />
              {t('done')}
            </span>
          ) : (
            <>
              <GuideTip id={STEP_GUIDE[step.id]} />
              {step.id === 'autopilot' ? (
                <AutopilotDoIt onDone={onNavigate} />
              ) : (
                <Tip text={t(`hints.${step.id}`)}>
                  <Link href={stepLink(step)} onClick={() => onNavigate?.()} className={DO_IT}>
                    <Icon icon={STEP_ICONS[step.id]} size="xs" />
                    {t('doIt')}
                  </Link>
                </Tip>
              )}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
