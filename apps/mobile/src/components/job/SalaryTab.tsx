import type { Job, ScriptId } from '@jobsearch/data';
import { money, parseAmount, salaryScripts, useSalaryResearch } from '@jobsearch/data';
import { useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useTranslations } from 'use-intl';
import { OfferCard } from './OfferCard';
import { Card, CopyShare, TabState, tabStyles as s } from './parts';

const SCRIPTS: ScriptId[] = ['expectation', 'counter', 'extras'];

/**
 * The Salary tab: what similar jobs pay (from the jobs we have, no AI), your ask, and scripts
 * to copy or share, in the ad's language. Same numbers and scripts as the website.
 */
export function SalaryTab({ job }: { job: Job }) {
  const t = useTranslations('JobTabs');
  const research = useSalaryResearch(job.id);
  const [askText, setAskText] = useState<string | null>(null);
  const [offerText, setOfferText] = useState('');
  if (!research.data) return <TabState error={research.error} loadingLabel={t('loading')} />;
  const data = research.data;
  const language = job.language === 'de' ? 'de' : 'en';
  const m = (n: number) => money(n, data.currency, language);
  const askValue = askText ?? (data.ask === null ? '' : String(data.ask));
  const ask = parseAmount(askValue);
  const scripts =
    ask === null
      ? null
      : salaryScripts({
          language,
          currency: data.currency,
          title: job.title,
          company: job.company.name,
          ask,
          offer: parseAmount(offerText),
        });
  return (
    <>
      {job.applicationStatus === 'OFFER' && <OfferCard job={job} currency={data.currency} />}
      <Card title={t('salaryTitle')}>
        {data.basis === 'NONE' ||
        data.low === null ||
        data.median === null ||
        data.high === null ? (
          <Text style={s.muted}>{t('salaryNone')}</Text>
        ) : (
          <>
            <Text style={s.muted}>{t('salaryBasis', { count: data.sampleSize })}</Text>
            <Text style={s.text}>
              {t('salaryRange', { low: m(data.low), median: m(data.median), high: m(data.high) })}
            </Text>
          </>
        )}
      </Card>
      <Card title={t('scriptsTitle')}>
        <Text style={s.label}>{t('askLabel', { currency: data.currency })}</Text>
        <TextInput
          accessibilityLabel={t('askLabel', { currency: data.currency })}
          keyboardType="numeric"
          value={askValue}
          onChangeText={setAskText}
          style={s.input}
        />
        <Text style={s.label}>{t('offerLabel')}</Text>
        <TextInput
          accessibilityLabel={t('offerLabel')}
          keyboardType="numeric"
          value={offerText}
          onChangeText={setOfferText}
          style={s.input}
        />
        <Text style={s.muted}>{t('askHint')}</Text>
        {scripts === null && <Text style={s.muted}>{t('needAsk')}</Text>}
      </Card>
      {scripts &&
        SCRIPTS.map((id) => (
          <Card key={id} title={t(`scripts.${id}`)}>
            <Text selectable style={s.text}>
              {scripts[id]}
            </Text>
            <CopyShare text={scripts[id]} title={t(`scripts.${id}`)} />
          </Card>
        ))}
    </>
  );
}
