'use client';

import type { ClipboardEvent, KeyboardEvent } from 'react';
import { useRef } from 'react';

const LENGTH = 6;

/**
 * Six big boxes for a 6-digit code. Typing a digit jumps to the next box, Backspace goes back,
 * and pasting the whole code (or a phone filling it from the SMS/mail bar) fills all six.
 */
export function CodeBoxes({
  value,
  onChange,
  label,
  disabled = false,
  invalid = false,
}: {
  value: string;
  onChange: (code: string) => void;
  /** Read out for the whole group, like "6-digit code". */
  label: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: LENGTH }, (_, i) => value[i] ?? '');

  const focus = (index: number) => {
    boxes.current[Math.max(0, Math.min(LENGTH - 1, index))]?.focus();
  };

  const put = (index: number, typed: string) => {
    const clean = typed.replace(/\D/g, '');
    if (!clean) return;
    const next = [...digits];
    for (let i = 0; i < clean.length && index + i < LENGTH; i += 1)
      next[index + i] = clean[i] ?? '';
    onChange(next.join(''));
    focus(index + clean.length);
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && !digits[index]) {
      event.preventDefault();
      const next = [...digits];
      next[index - 1] = '';
      onChange(next.join(''));
      focus(index - 1);
    } else if (event.key === 'ArrowLeft') focus(index - 1);
    else if (event.key === 'ArrowRight') focus(index + 1);
  };

  const onPaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    put(index, event.clipboardData.getData('text'));
  };

  return (
    <div role="group" aria-label={label} className="flex justify-center gap-2">
      {digits.map((digit, index) => (
        <input
          // The boxes never move, so their place is their name.
          key={index}
          ref={(node) => {
            boxes.current[index] = node;
          }}
          value={digit}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={LENGTH}
          aria-label={`${label} ${String(index + 1)}`}
          aria-invalid={invalid || undefined}
          onChange={(event) => {
            if (event.target.value === '') {
              const next = [...digits];
              next[index] = '';
              onChange(next.join(''));
            } else put(index, event.target.value.slice(digit ? 1 : 0));
          }}
          onKeyDown={(event) => {
            onKeyDown(index, event);
          }}
          onPaste={(event) => {
            onPaste(index, event);
          }}
          onFocus={(event) => {
            event.target.select();
          }}
          className={`h-12 w-10 rounded-md border text-center text-xl font-semibold text-slate-900 focus:border-brand-500 focus:ring-brand-500 sm:w-11 ${
            invalid ? 'border-red-500' : 'border-slate-300'
          }`}
        />
      ))}
    </div>
  );
}
