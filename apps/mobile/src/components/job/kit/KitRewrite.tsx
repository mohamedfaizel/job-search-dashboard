import type { FormAnswer, Job, JobInsights, RewriteChange } from '@jobsearch/data';
import {
  useAnswerFormQuestion,
  useChooseRewrite,
  useEditRewriteLine,
  useJobRewrite,
  useMyApiKeys,
  useRewritePrompt,
  useRewriteResume,
  useSaveCoverLetter,
  useSaveRewriteReply,
  useWriteCoverLetter,
} from '@jobsearch/data';
import * as Clipboard from 'expo-clipboard';
import { Check, ClipboardPaste, Pencil, Sparkles, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../../lib/theme';
import { useErrorText } from '../../../lib/useErrorText';
import { Icon } from '../../Icon';
import { Tip } from '../../ui/Tip';
import { TipButton } from '../../ui/TipButton';
import { Card, CopyShare, tabStyles as s } from '../parts';
import type { KitSection } from './KitCards';
import { KitCards } from './KitCards';

/** Keys that can rewrite: your own AI (Gemini's free tier counts). */
const AI_KINDS = new Set(['ANTHROPIC', 'OPENAI', 'GEMINI', 'NOVA']);

/**
 * Step 1 on the phone, as on the website's Apply tab: four cards, and the section of the one you
 * tap under them. CV is "Rewrite my resume" (your master resume with only some lines changed, each
 * kept with ✓, undone with ✕ or written by you with the pencil; the fact check blocks new numbers,
 * levels and skills), then the cover letter and "Answer a question" from the real form.
 */
export function KitRewrite({ job, insights }: { job: Job; insights: JobInsights }) {
  const [open, setOpen] = useState<KitSection | null>('cv');
  return (
    <>
      <KitCards
        job={job}
        insights={insights}
        open={open}
        onToggle={(section) => {
          setOpen((was) => (was === section ? null : section));
        }}
      />
      {open === 'cv' && <RewriteCard insights={insights} />}
      {open === 'cover' && <CoverCard insights={insights} />}
      {open === 'answer' && <AnswerCard jobId={insights.jobId} />}
    </>
  );
}

function RewriteCard({ insights }: { insights: JobInsights }) {
  const t = useTranslations('Kit.rewrite');
  const errorText = useErrorText();
  const jobId = insights.jobId;
  const rewrite = useJobRewrite(jobId);
  const keys = useMyApiKeys();
  const run = useRewriteResume(jobId);
  const choose = useChooseRewrite(jobId);
  const hasKey = (keys.data ?? []).some((key) => AI_KINDS.has(key.kind));
  const data = rewrite.data;
  const error = run.error ?? choose.error;
  return (
    <Card title={t('title')}>
      {data ? (
        <>
          <Text accessibilityLabel={t('scoreLabel', { score: data.scoreAfter })} style={s.big}>
            {data.scoreAfter}%
          </Text>
          <Text style={s.muted}>
            {t('from', { before: data.scoreBefore, count: data.unchanged })}
          </Text>
          {data.changes.map((change) => (
            <ChangeRow
              key={change.line}
              jobId={jobId}
              change={change}
              busy={choose.isPending}
              onChoose={(keep) => {
                choose.mutate({ line: change.line, keep });
              }}
            />
          ))}
          <View style={s.row}>
            <TipButton
              label={t('keepAll')}
              tip={t('keepAllTip')}
              lead={Check}
              tone="dark"
              disabled={choose.isPending}
              onPress={() => {
                choose.mutate({ line: null, keep: true });
              }}
            />
            <TipButton
              label={t('undoAll')}
              tip={t('undoAllTip')}
              lead={X}
              disabled={choose.isPending}
              onPress={() => {
                choose.mutate({ line: null, keep: false });
              }}
            />
          </View>
        </>
      ) : (
        <Text style={s.muted}>{t('intro', { score: Math.round(insights.score ?? 0) })}</Text>
      )}
      {hasKey ? (
        <TipButton
          label={run.isPending ? t('writing') : data ? t('again') : t('run')}
          tip={t('runTip')}
          lead={Sparkles}
          tone={data ? 'outline' : 'dark'}
          disabled={run.isPending}
          onPress={() => {
            run.mutate();
          }}
        />
      ) : (
        keys.isSuccess && <NoKey jobId={jobId} />
      )}
      {error && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(error)}
        </Text>
      )}
    </Card>
  );
}

/** One changed line: old and new, ✓ keep and ✕ undo, or why the fact check blocked it. */
function ChangeRow({
  jobId,
  change,
  busy,
  onChoose,
}: {
  jobId: string;
  change: RewriteChange;
  busy: boolean;
  onChoose: (keep: boolean) => void;
}) {
  const t = useTranslations('Kit.rewrite');
  const errorText = useErrorText();
  const edit = useEditRewriteLine(jobId);
  const [draft, setDraft] = useState<string | null>(null);
  const next =
    change.action === 'CUT'
      ? t('cut')
      : change.action === 'MOVE'
        ? t('move', { line: change.before ?? 0 })
        : change.text;
  if (draft !== null) {
    return (
      <View style={[st.change, st.editing]}>
        <TextInput
          accessibilityLabel={t('editLabel', { line: change.line })}
          multiline
          value={draft}
          onChangeText={setDraft}
          style={[s.input, s.grow]}
        />
        <TipButton
          label={t('editKeep')}
          tip={t('editKeep')}
          icon={Check}
          tone="dark"
          disabled={draft.trim() === '' || edit.isPending}
          onPress={() => {
            edit.mutate(
              { line: change.line, text: draft.trim() },
              {
                onSuccess: () => {
                  setDraft(null);
                },
              },
            );
          }}
        />
        <TipButton
          label={t('editCancel')}
          tip={t('editCancel')}
          icon={X}
          onPress={() => {
            setDraft(null);
          }}
        />
        {edit.error && (
          <Text accessibilityRole="alert" style={s.error}>
            {errorText(edit.error)}
          </Text>
        )}
      </View>
    );
  }
  return (
    <View style={st.change}>
      <View style={s.grow}>
        <Text style={st.old}>{change.old}</Text>
        <Text style={s.text}>{next}</Text>
        {change.mine && <Text style={st.mine}>{t('mine')}</Text>}
        {change.blocked && <Text style={s.error}>{t('blocked', { why: change.blocked })}</Text>}
      </View>
      <TipButton
        label={t('editLabel', { line: change.line })}
        tip={t('editTip')}
        icon={Pencil}
        onPress={() => {
          setDraft(change.action === 'REWORD' ? change.text : change.old);
        }}
      />
      {!change.blocked &&
        ([true, false] as const).map((keep) => (
          <Tip
            key={String(keep)}
            text={keep ? t('keepTip', { line: change.line }) : t('undoTip', { line: change.line })}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                keep ? t('keepTip', { line: change.line }) : t('undoTip', { line: change.line })
              }
              accessibilityState={{ selected: change.keep === keep, disabled: busy }}
              disabled={busy}
              onPress={() => {
                onChoose(keep);
              }}
              style={[st.mark, change.keep === keep && (keep ? st.keepOn : st.undoOn)]}
            >
              <Icon
                icon={keep ? Check : X}
                size="sm"
                color={change.keep === keep ? colors.white : colors.muted}
              />
            </Pressable>
          </Tip>
        ))}
    </View>
  );
}

/** No AI key: copy the prompt for your own AI chat, then paste its reply here. */
function NoKey({ jobId }: { jobId: string }) {
  const t = useTranslations('Kit.rewrite');
  const errorText = useErrorText();
  const prompt = useRewritePrompt(jobId, true);
  const save = useSaveRewriteReply(jobId);
  const [reply, setReply] = useState('');
  return (
    <>
      {prompt.data && <CopyShare text={prompt.data} title={t('title')} />}
      <TipButton
        label={t('paste')}
        tip={t('pasteTip')}
        lead={ClipboardPaste}
        onPress={() => {
          void Clipboard.getStringAsync().then(setReply);
        }}
      />
      <TextInput
        accessibilityLabel={t('reply')}
        placeholder={t('reply')}
        multiline
        value={reply}
        onChangeText={setReply}
        style={[s.input, { minHeight: 96, textAlignVertical: 'top' }]}
      />
      <TipButton
        label={t('read')}
        tip={t('readTip')}
        lead={Check}
        tone="dark"
        disabled={reply.trim() === '' || save.isPending}
        onPress={() => {
          save.mutate(reply);
        }}
      />
      {save.error && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(save.error)}
        </Text>
      )}
    </>
  );
}

/**
 * The cover letter: read it, copy or share it, change it (saved for the PDF too), or write it
 * with your AI key when there is none yet.
 */
function CoverCard({ insights }: { insights: JobInsights }) {
  const t = useTranslations('Kit.cards');
  const errorText = useErrorText();
  const keys = useMyApiKeys();
  const write = useWriteCoverLetter();
  const save = useSaveCoverLetter();
  const [draft, setDraft] = useState<string | null>(null);
  const hasKey = (keys.data ?? []).some((key) => AI_KINDS.has(key.kind));
  const letter = insights.jobResume?.coverLetter.trim() ?? '';
  const error = write.error ?? save.error;
  const writeButton = (
    <TipButton
      label={write.isPending ? t('writing') : letter ? t('coverAgain') : t('coverWrite')}
      tip={t('coverWriteTip')}
      lead={Sparkles}
      tone={letter ? 'outline' : 'dark'}
      disabled={write.isPending}
      onPress={() => {
        write.mutate(insights.jobId);
      }}
    />
  );
  return (
    <Card title={t('cover')}>
      {!letter && <Text style={s.muted}>{t('coverNotYet')}</Text>}
      {!letter && !hasKey && keys.isSuccess && <Text style={s.muted}>{t('coverNoKey')}</Text>}
      {Boolean(letter) && draft === null && (
        <>
          <Text style={s.text}>{letter}</Text>
          <CopyShare text={letter} title={t('cover')} />
          <TipButton
            label={t('coverEdit')}
            tip={t('coverEditTip')}
            lead={Pencil}
            onPress={() => {
              setDraft(letter);
            }}
          />
        </>
      )}
      {draft !== null && (
        <>
          <TextInput
            accessibilityLabel={t('coverText')}
            multiline
            value={draft}
            onChangeText={setDraft}
            style={[s.input, { minHeight: 160, textAlignVertical: 'top' }]}
          />
          <View style={s.row}>
            <TipButton
              label={t('coverSave')}
              tip={t('coverSaveTip')}
              lead={Check}
              tone="dark"
              disabled={draft.trim() === '' || save.isPending}
              onPress={() => {
                save.mutate(
                  { jobId: insights.jobId, coverLetter: draft },
                  {
                    onSuccess: () => {
                      setDraft(null);
                    },
                  },
                );
              }}
            />
            <TipButton
              label={t('cancel')}
              tip={t('cancel')}
              lead={X}
              onPress={() => {
                setDraft(null);
              }}
            />
          </View>
        </>
      )}
      {hasKey && draft === null && writeButton}
      {error && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(error)}
        </Text>
      )}
    </Card>
  );
}

/** A question from the real form: your saved answers and profile first, then one AI answer. */
function AnswerCard({ jobId }: { jobId: string }) {
  const t = useTranslations('Kit.rewrite');
  const errorText = useErrorText();
  const answer = useAnswerFormQuestion(jobId);
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<FormAnswer[]>([]);
  return (
    <Card title={t('answerTitle')}>
      <TextInput
        accessibilityLabel={t('question')}
        placeholder={t('question')}
        multiline
        value={question}
        onChangeText={setQuestion}
        style={s.input}
      />
      <TipButton
        label={answer.isPending ? t('answering') : t('answer')}
        tip={t('answerTip')}
        tone="dark"
        disabled={question.trim() === '' || answer.isPending}
        onPress={() => {
          answer.mutate(question, {
            onSuccess: (result) => {
              setAnswers((was) => [result, ...was]);
              setQuestion('');
              void Clipboard.setStringAsync(result.answer);
            },
          });
        }}
      />
      {answer.error && (
        <Text accessibilityRole="alert" style={s.error}>
          {errorText(answer.error)}
        </Text>
      )}
      {answers.map((item, i) => (
        <View key={`${String(i)}-${item.question}`} style={st.answer}>
          <Text style={s.muted}>
            {item.question} · {t(`source.${item.source}`)}
          </Text>
          <CopyShare text={item.answer} title={item.question} />
          <Text style={s.text}>{item.answer}</Text>
        </View>
      ))}
    </Card>
  );
}

const st = StyleSheet.create({
  change: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 8,
  },
  old: { fontSize: 13, color: colors.muted, textDecorationLine: 'line-through' },
  mark: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keepOn: { backgroundColor: '#059669', borderColor: '#059669' },
  undoOn: { backgroundColor: colors.redText, borderColor: colors.redText },
  answer: { gap: 4, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 },
  editing: { flexWrap: 'wrap' },
  mine: { fontSize: 12, color: colors.orange, fontWeight: '600' },
});
