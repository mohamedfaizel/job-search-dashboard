import type { ApiKey, ApiKeyKind } from '@jobsearch/data';
import {
  KEY_GUIDE,
  KEY_SIGNUP,
  useDeleteApiKey,
  useMyApiKeys,
  useMyPoolKey,
  useSaveApiKey,
} from '@jobsearch/data';
import { Check, ExternalLink, KeyRound, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { GuideButton } from '../ui/Guide';
import { TipButton } from '../ui/TipButton';

/** The keys the phone can save, in the website's order: job sources, AI, then people. */
export const KEY_KINDS: readonly ApiKeyKind[] = [
  'THEJOBSAPI',
  'JOBHUNTER',
  'JSEARCH',
  'ADZUNA',
  'ANTHROPIC',
  'OPENAI',
  'GEMINI',
  'NOVA',
  'HUNTER',
  'BRAVE',
];

/** The AI keys only: the Welcome setup's second step shows these. */
export const AI_KINDS: readonly ApiKeyKind[] = ['ANTHROPIC', 'OPENAI', 'GEMINI', 'NOVA'];

/**
 * One service: its name, whether a key is saved (only the last 4 characters), and Add, Change or
 * Delete. The key box opens only when you press Add or Change.
 */
export function KeyRow({ kind, saved }: { kind: ApiKeyKind; saved: ApiKey | null }) {
  const t = useTranslations('Keys');
  const tg = useTranslations('Guide');
  const errorText = useErrorText();
  const save = useSaveApiKey();
  const remove = useDeleteApiKey();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const name = t(`names.${kind}`);
  const busy = save.isPending || remove.isPending;
  return (
    <View style={{ gap: 6, paddingVertical: 6 }}>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <View style={s.row}>
            <Text style={s.label}>{name}</Text>
            <GuideButton id={KEY_GUIDE[kind]} />
          </View>
          <Text style={s.muted}>{t(`desc.${kind}`)}</Text>
          <Text style={s.muted}>{saved ? t('saved', { last4: saved.last4 }) : t('notSaved')}</Text>
          {/* The Jobs API says what is left of your plan this month. */}
          {kind === 'THEJOBSAPI' && typeof saved?.credits === 'number' && (
            <Text style={s.muted}>
              {t('left', { jobs: saved.credits, requests: saved.requestsLeft ?? 0 })}
            </Text>
          )}
        </View>
        {!open && (
          <TipButton
            label={saved ? t('change') : t('add')}
            tip={t('addTip', { name })}
            lead={KeyRound}
            onPress={() => {
              setOpen(true);
            }}
          />
        )}
        {saved && !open && (
          <TipButton
            label={t('delete', { name })}
            tip={t('delete', { name })}
            icon={Trash2}
            tone="no"
            disabled={busy}
            onPress={() => {
              remove.mutate(kind);
            }}
          />
        )}
      </View>
      {open && (
        <View style={s.row}>
          <TextInput
            accessibilityLabel={t('keyLabel', { name })}
            placeholder={t('keyLabel', { name })}
            value={value}
            onChangeText={setValue}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            style={[s.input, { flex: 1 }]}
          />
          <TipButton
            label={t('save', { name })}
            tip={t('save', { name })}
            icon={Check}
            tone="yes"
            disabled={!value.trim() || busy}
            onPress={() => {
              save.mutate(
                { kind, value: value.trim() },
                {
                  onSuccess: () => {
                    setValue('');
                    setOpen(false);
                  },
                },
              );
            }}
          />
          <TipButton
            label={t('cancel')}
            tip={t('cancel')}
            icon={X}
            onPress={() => {
              setValue('');
              setOpen(false);
            }}
          />
        </View>
      )}
      {/* No key yet, or the box is open: where to get one, in the browser. */}
      {(!saved || open) && (
        <View style={s.row}>
          <TipButton
            label={tg(`get.${kind}`)}
            tip={tg(`get.${kind}`)}
            lead={ExternalLink}
            tone="gold"
            onPress={() => {
              void Linking.openURL(KEY_SIGNUP[kind]);
            }}
          />
        </View>
      )}
      <ErrorLine text={(save.isError || remove.isError) && errorText(save.error ?? remove.error)} />
    </View>
  );
}

/** Rows for these kinds, with the saved keys loaded once. */
export function KeyRows({ kinds }: { kinds: readonly ApiKeyKind[] }) {
  const t = useTranslations('Keys');
  const keys = useMyApiKeys();
  if (!keys.data) return <TabState error={keys.error} loadingLabel={t('loading')} />;
  return (
    <>
      {kinds.map((kind) => (
        <KeyRow key={kind} kind={kind} saved={keys.data.find((k) => k.kind === kind) ?? null} />
      ))}
    </>
  );
}

/** Settings > API keys: every service the phone can save a key for. */
export function KeysCard() {
  const t = useTranslations('Keys');
  const pool = useMyPoolKey();
  return (
    <Card title={t('title')}>
      <Text style={s.muted}>{t('intro')}</Text>
      {pool.data?.state === 'APPROVED' && (
        <Text style={s.text}>{t('poolKey', { limit: pool.data.limit })}</Text>
      )}
      <KeyRows kinds={KEY_KINDS} />
    </Card>
  );
}
