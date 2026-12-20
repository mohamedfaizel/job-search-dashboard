import type { TermCheck } from '@jobsearch/data';
import { useJobInsights, useSetHaveTerm } from '@jobsearch/data';
import { Check, X } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Icon } from '../Icon';
import { FitPill } from '../JobRow';
import { TipButton } from '../ui/TipButton';
import { Card, TabState, tabStyles as s } from './parts';

/** "Skills 60%" or "Skills –" before there is a resume. */
function Part({ label, value }: { label: string; value: number | null }) {
  return (
    <Text style={s.text}>
      {label}: {value === null ? '–' : `${String(Math.round(value))}%`}
    </Text>
  );
}

/** One skill: a green tick when your resume or skills list has it, else a red X and "I have this". */
function Term({ term, onHave, busy }: { term: TermCheck; onHave: () => void; busy: boolean }) {
  const t = useTranslations('JobTabs');
  const have = term.inResume || term.youHave;
  return (
    <View style={s.row} accessibilityLabel={`${term.term}: ${have ? t('have') : t('missing')}`}>
      <Icon icon={have ? Check : X} size="sm" color={have ? colors.green : colors.redText} />
      <Text style={[s.text, { flex: 1 }]}>{term.term}</Text>
      {!have && (
        <TipButton
          label={t('iHaveThis')}
          tip={t('iHaveThisTip', { term: term.term })}
          disabled={busy}
          onPress={onHave}
        />
      )}
    </View>
  );
}

/**
 * The Fit tab: our own score (no AI), how it is made up, and each skill of the ad checked
 * against your resume. "I have this" adds a skill to My skills, like on the website.
 */
export function FitTab({ jobId }: { jobId: string }) {
  const t = useTranslations('JobTabs');
  const tParts = useTranslations('JobTabs.parts');
  const errorText = useErrorText();
  const insights = useJobInsights(jobId);
  const have = useSetHaveTerm();
  if (!insights.data) return <TabState error={insights.error} loadingLabel={t('loading')} />;
  const data = insights.data;
  return (
    <>
      <Card title={t('fitTitle')}>
        <FitPill score={data.score === null ? null : Math.round(data.score)} />
        {data.hasResume ? (
          <>
            <Part label={tParts('skills')} value={data.skillsCoverage} />
            <Part label={tParts('keywords')} value={data.keywordsCoverage} />
            <Part label={tParts('title')} value={data.titleMatch} />
          </>
        ) : (
          <Text style={s.muted}>{t('noResume')}</Text>
        )}
        {data.germanRequired && (
          <Text style={s.muted}>
            {data.germanLevel ? t('germanLevel', { level: data.germanLevel }) : t('german')}
          </Text>
        )}
      </Card>
      <Card title={t('skillsTitle')}>
        {data.skills.length === 0 && <Text style={s.muted}>{t('noSkills')}</Text>}
        {data.skills.map((term) => (
          <Term
            key={term.term}
            term={term}
            busy={have.isPending}
            onHave={() => {
              have.mutate({ jobId, term: term.term, have: true });
            }}
          />
        ))}
        {have.isError && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(have.error)}
          </Text>
        )}
      </Card>
    </>
  );
}
