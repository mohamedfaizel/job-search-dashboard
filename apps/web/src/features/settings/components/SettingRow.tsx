import type { GuideId } from '@jobsearch/data';
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { useId } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';

/**
 * A checkbox drawn as an on/off switch (black and gold when on). It stays a real checkbox, so
 * keyboards and screen readers use it like one.
 */
export const switchClass =
  "relative h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 transition-colors before:absolute before:top-0.5 before:left-0.5 before:h-4 before:w-4 before:rounded-full before:bg-white before:transition-transform before:content-[''] checked:bg-slate-900 checked:before:translate-x-4 checked:before:bg-brand-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-default disabled:opacity-60";

/**
 * One setting on one line: its name, an ⓘ with the long text, and the switch on the right.
 * `extra` sits between the name and the switch (a "Fit from 75%" box, a time).
 */
export function SwitchRow({
  label,
  tip,
  checked,
  disabled,
  onChange,
  extra,
  guide,
}: {
  label: string;
  tip?: string;
  /** A gold ⓘ with the steps and links that make this switch work. */
  guide?: GuideId;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  extra?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-sm text-slate-800">
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <label htmlFor={id}>{label}</label>
        {tip && <InfoTip label={label} text={tip} />}
        {guide && <GuideTip id={guide} />}
      </span>
      {extra}
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className={switchClass}
      />
    </div>
  );
}

/** A card's title line: the title, its ⓘ, and anything on the right (a button, a status). */
export function CardTitle({
  id,
  title,
  tip,
  guide,
  children,
}: {
  id: string;
  title: string;
  tip?: string;
  /** A gold ⓘ with the steps and links that make this card work. */
  guide?: GuideId;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 id={id} className="text-base font-semibold text-slate-900">
        {title}
      </h2>
      {tip && <InfoTip label={title} text={tip} />}
      {guide && <GuideTip id={guide} prefer="below" />}
      <span className="flex-1" />
      {children}
    </div>
  );
}

/**
 * A key row's parts. On a computer: name, status, the box or extra info, icon buttons, all on
 * one line. In a narrow place (a phone, the Manage panel) the box or extra info drops to its own
 * full-width line, so nothing is squeezed. The width is the row's own (a container query), not
 * the screen's.
 */
export const rowName = 'flex min-w-0 flex-1 items-center gap-1.5';
export const rowMiddle =
  'order-last flex w-full min-w-0 flex-wrap items-center gap-2 @2xl:order-none @2xl:w-auto @2xl:flex-1';
/**
 * The line itself. On a computer it is a grid with three fixed columns (name with its status mark, box or
 * info, icon buttons), so the buttons of every key line up on the right. On a phone it wraps.
 */
export const keyLine =
  'flex flex-wrap items-center gap-x-3 gap-y-2 @2xl:grid @2xl:grid-cols-[14rem_minmax(0,1fr)_9.5rem]';
/** The icon buttons: always the last column, pushed to the right edge. */
export const rowButtons = 'ml-auto flex items-center justify-end gap-1.5 @2xl:ml-0';
/**
 * The status as a small round mark right after the name: a green tick when it is set, a grey
 * dot when not. The words sit in the tooltip (and for screen readers), so the line stays short.
 */
export function StatusMark({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      data-tip={label}
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
        ok ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
      }`}
    >
      {ok ? <Icon icon={Check} size="xs" /> : <span aria-hidden="true">•</span>}
      <span className="sr-only">{label}</span>
    </span>
  );
}
