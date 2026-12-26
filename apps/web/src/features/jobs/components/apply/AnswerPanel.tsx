'use client';

import type { FormAnswer, Job } from '@jobsearch/data';
import { useAnswerFormQuestion } from '@jobsearch/data';
import { Copy, Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../../components/Icon';
import { Tip } from '../../../../components/Tip';
import { useErrorText } from '../../../../i18n/useErrorText';
import { copyText } from './copy';
import { QUIET, SPINNER } from './styles';

/**
 * "Answer a question", opened under its card: paste a question from the real form. Your profile
 * and saved answers come first (free); any other question gets one short AI answer, copied at once.
 */
export function AnswerPanel({ job }: { job: Job }) {
  const t = useTranslations('Jobs.applyCards');
  const errorText = useErrorText();
  const ask = useAnswerFormQuestion(job.id);
  const box = useRef<HTMLTextAreaElement>(null);
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<FormAnswer[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  // Opened to ask: the box is ready to paste into.
  useEffect(() => {
    box.current?.focus();
  }, []);
  const copyOne = (text: string, key: string) => {
    void copyText(text).then((ok) => {
      setCopied(ok ? key : null);
    });
  };
  return (
    <div className="space-y-2">
      <h3 className="font-semibold text-slate-900">
        {t('answerPanelTitle')}{' '}
        <span className="font-normal text-slate-600">· {t('answerPanelNote')}</span>
      </h3>
      <form
        className="space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          ask.mutate(question, {
            onSuccess: (answer) => {
              setAnswers((list) => [answer, ...list.filter((a) => a.question !== answer.question)]);
              setQuestion('');
              copyOne(answer.answer, answer.question);
            },
          });
        }}
      >
        <textarea
          ref={box}
          aria-label={t('answerQuestion')}
          placeholder={t('answerPlaceholder')}
          rows={3}
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
          }}
          className="w-full rounded-lg border border-slate-300 p-2 text-sm"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50"
            disabled={!question.trim() || ask.isPending}
          >
            {ask.isPending ? SPINNER : <Icon icon={Sparkles} />}
            {t('answerButton')}
          </button>
          <span className="text-xs text-slate-600">{t('answerHint')}</span>
        </div>
      </form>
      {ask.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(ask.error)}
        </p>
      )}
      {answers.length > 0 && (
        <ul className="space-y-1.5" aria-label={t('answersLabel')}>
          {answers.map((a) => (
            <li key={a.question} className="rounded-lg bg-slate-50 p-2.5 text-sm">
              <p className="font-medium text-slate-900">{a.question}</p>
              <p className="whitespace-pre-wrap text-slate-700">{a.answer}</p>
              <div className="mt-1 flex items-center gap-2">
                <Tip text={t('copyHint')}>
                  <button
                    type="button"
                    className={QUIET}
                    onClick={() => {
                      copyOne(a.answer, a.question);
                    }}
                  >
                    <Icon icon={Copy} size="xs" />
                    {copied === a.question ? t('copied') : t('copy')}
                  </button>
                </Tip>
                <span className="rounded-full border border-slate-300 px-2 text-xs text-slate-600">
                  {t(`source.${a.source}`)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
