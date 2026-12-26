import type { Job } from '@jobsearch/data';
import { useJobInsights } from '@jobsearch/data';
import { ClipboardPaste, ListChecks, Send, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { MenuPicker } from '../ui/MenuPicker';
import { KitPrepare } from './kit/KitPrepare';
import { KitReply } from './kit/KitReply';
import { KitRewrite } from './kit/KitRewrite';
import { KitSend } from './kit/KitSend';
import { TabState } from './parts';

export const KIT_STEPS = ['rewrite', 'prepare', 'reply', 'send'] as const;
export type KitStep = (typeof KIT_STEPS)[number];

/**
 * The Apply kit tab: 1 "Rewrite my resume" and "Answer a question" (the website's Apply cards),
 * then the older way to write a whole new kit: pick keywords and write (prompt or your key),
 * paste and check the reply, and last the PDFs, form answers and "I applied". It opens on the
 * last step once a kit is saved, which waits for a kit.
 */
export function ApplyKitTab({ job }: { job: Job }) {
  const t = useTranslations('Kit');
  const insights = useJobInsights(job.id);
  const [picked, setPicked] = useState<KitStep | null>(null);
  if (!insights.data) return <TabState error={insights.error} loadingLabel={t('loading')} />;
  const kit = insights.data.jobResume;
  const step: KitStep = picked ?? (kit ? 'send' : 'rewrite');
  const steps = KIT_STEPS.filter((key) => key !== 'send' || kit);
  const icons = {
    rewrite: Sparkles,
    prepare: ListChecks,
    reply: ClipboardPaste,
    send: Send,
  } as const;
  return (
    <>
      <MenuPicker
        title={t('steps')}
        tip={t('stepsTip')}
        value={step}
        options={steps.map((key, i) => ({
          key,
          label: t(`step.${key}`, { n: i + 1 }),
          icon: icons[key],
        }))}
        onChange={setPicked}
      />
      {step === 'rewrite' && <KitRewrite job={job} insights={insights.data} />}
      {step === 'prepare' && <KitPrepare insights={insights.data} />}
      {step === 'reply' && <KitReply insights={insights.data} />}
      {step === 'send' && kit && <KitSend job={job} kit={kit} />}
    </>
  );
}
