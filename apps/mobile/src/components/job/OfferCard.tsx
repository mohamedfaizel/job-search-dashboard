import type { Job } from '@jobsearch/data';
import {
  money,
  parseAmount,
  useOfferNote,
  useRewriteOfferNotes,
  useSetOfferAmount,
} from '@jobsearch/data';
import { Check, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { ErrorLine } from '../me/form';
import { TipButton } from '../ui/TipButton';
import { Card, CopyShare, tabStyles as s } from './parts';

/**
 * Offer helper on the Salary tab while the job is at Offer, the same as the website: the notes
 * written when it moved there, the amount they offered and where it sits in the market.
 */
export function OfferCard({ job, currency }: { job: Job; currency: string }) {
  const t = useTranslations('JobTabs.offer');
  const errorText = useErrorText();
  const note = useOfferNote(job.id);
  const setAmount = useSetOfferAmount(job.id);
  const rewrite = useRewriteOfferNotes(job.id);
  const [text, setText] = useState<string | null>(null);
  if (!note.data) {
    return (
      <Card title={t('title')}>
        {note.error ? (
          <ErrorLine text={errorText(note.error)} />
        ) : (
          <Text style={s.muted}>{t('writing')}</Text>
        )}
      </Card>
    );
  }
  const data = note.data;
  const language = job.language === 'de' ? 'de' : 'en';
  const typed = text ?? (data.offerAmount === null ? '' : String(data.offerAmount));
  const amount = parseAmount(typed);
  const error = setAmount.error ?? rewrite.error;
  return (
    <Card title={t('title')}>
      <Text style={s.muted}>{data.aiWritten ? t('byAi') : t('free')}</Text>
      <Text style={s.label}>{t('amountLabel', { currency })}</Text>
      <View style={s.row}>
        <TextInput
          accessibilityLabel={t('amountLabel', { currency })}
          keyboardType="numeric"
          value={typed}
          onChangeText={setText}
          style={[s.input, { flex: 1 }]}
        />
        <TipButton
          label={t('save')}
          tip={t('saveTip')}
          icon={Check}
          tone="yes"
          disabled={setAmount.isPending || (typed.trim() !== '' && amount === null)}
          onPress={() => {
            setAmount.mutate(typed.trim() === '' ? null : amount);
          }}
        />
        <TipButton
          label={t('rewrite')}
          tip={t('rewrite')}
          icon={RefreshCw}
          disabled={rewrite.isPending}
          onPress={() => {
            rewrite.mutate();
          }}
        />
      </View>
      {data.place && data.offerAmount !== null && (
        <Text style={s.label}>
          {t(`place.${data.place}`, { amount: money(data.offerAmount, currency, language) })}
        </Text>
      )}
      <Text selectable style={s.text}>
        {data.notes}
      </Text>
      <CopyShare text={data.notes} title={t('title')} />
      <ErrorLine text={error && errorText(error)} />
    </Card>
  );
}
