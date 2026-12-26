'use client';

import { useRewritePrompt, useSaveRewriteReply } from '@jobsearch/data';
import { ClipboardList, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon, OpensElsewhere } from '../../../../components/Icon';
import { useErrorText } from '../../../../i18n/useErrorText';
import { usePromptCopy } from '../../../../lib/use-prompt-copy';
import { QUIET, SPINNER } from './styles';

/** No AI key: the rewrite prompt for your own chat, and a box for its reply. */
export function NoKeyRewrite({ jobId }: { jobId: string }) {
  const t = useTranslations('Jobs.applyCards');
  const errorText = useErrorText();
  const prompt = useRewritePrompt(jobId, true);
  const save = useSaveRewriteReply(jobId);
  const copier = usePromptCopy(prompt.data);
  const [reply, setReply] = useState('');
  return (
    <div className="max-w-2xl space-y-2">
      <button
        type="button"
        className={QUIET}
        disabled={!prompt.data}
        onClick={() => {
          void copier.copyNext().then((copied) => {
            if (copied.first) window.open(copier.chat.url, '_blank', 'noopener');
          });
        }}
      >
        <Icon icon={Copy} size="xs" />
        {copier.total > 1
          ? t('copyPart', { part: copier.part, total: copier.total, ai: copier.chat.name })
          : t('copyFor', { ai: copier.chat.name })}
        {copier.part === 1 && <OpensElsewhere />}
      </button>
      {prompt.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(prompt.error)}
        </p>
      )}
      <form
        className="space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(reply);
        }}
      >
        <textarea
          aria-label={t('pasteLabel')}
          placeholder={t('pastePlaceholder')}
          rows={3}
          value={reply}
          onChange={(e) => {
            setReply(e.target.value);
          }}
          className="w-full rounded-lg border border-slate-300 p-2 text-xs"
        />
        <button type="submit" className={QUIET} disabled={!reply.trim() || save.isPending}>
          {save.isPending ? SPINNER : <Icon icon={ClipboardList} size="xs" />}
          {t('pasteSave')}
        </button>
      </form>
      {save.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(save.error)}
        </p>
      )}
      <p className="text-xs text-slate-600">{t('noKeyHint')}</p>
    </div>
  );
}
