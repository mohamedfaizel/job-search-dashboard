import type { Profile, StoryDraft, StoryInput } from '@jobsearch/data';
import {
  addLines,
  bankLines,
  lineKey,
  numbersIn,
  pastedLines,
  setLine,
  toldByStory,
  useDeleteStory,
  useSaveStory,
  useSetAchievements,
  useStories,
  useStoryDrafts,
} from '@jobsearch/data';
import { BookOpen, Check, Pencil, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Icon } from '../Icon';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { TipButton } from '../ui/TipButton';
import { ErrorLine, Field, splitList } from './form';

const PARTS = ['situation', 'task', 'action', 'result', 'reflection'] as const;

/** Lines you hid (✕) while the app is open. The website keeps its own list. */
const hidden = new Set<string>();

/**
 * Me > Profile > Achievements: one true fact per row, with the number found (or "add a
 * number"). Each change saves at once. "Make story" opens a Story bank draft below.
 */
export function AchievementsCard({
  profile,
  onMakeStory,
}: {
  profile: Profile;
  onMakeStory: (line: string) => void;
}) {
  const t = useTranslations('Profile.achievementList');
  const errorText = useErrorText();
  const save = useSetAchievements();
  const stories = useStories();
  const [bank, setBank] = useState(profile.achievements);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ index: number; text: string } | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const change = (next: string, before: string | null = null) => {
    setBank(next);
    setUndo(before);
    save.mutate({ profile, achievements: next });
  };
  const lines = bankLines(bank);
  const withNumber = lines.filter((line) => numbersIn(line).length).length;
  const told = lines.filter((line) => toldByStory(line, stories.data ?? [])).length;

  return (
    <Card title={t('title')}>
      <Text style={s.muted}>
        {t('counts', { count: lines.length, numbers: withNumber, stories: told })}
      </Text>
      <View style={s.row}>
        <View style={s.grow}>
          <Field
            label={t('add')}
            placeholder={t('placeholder')}
            value={draft}
            onChangeText={setDraft}
            multiline
            maxLength={2000}
          />
        </View>
        <TipButton
          label={t('addButton')}
          tip={t('addTip')}
          icon={Check}
          tone="yes"
          disabled={!draft.trim()}
          onPress={() => {
            change(addLines(bank, pastedLines(draft)));
            setDraft('');
          }}
        />
      </View>
      {lines.length === 0 && <Text style={s.muted}>{t('empty')}</Text>}
      {lines.map((line, index) => {
        const numbers = numbersIn(line);
        const story = toldByStory(line, stories.data ?? []);
        if (editing?.index === index) {
          return (
            <View key={`${String(index)}-edit`} style={[st.row, st.editing]}>
              <View style={s.grow}>
                <Field
                  label={t('editText')}
                  value={editing.text}
                  onChangeText={(text) => {
                    setEditing({ index, text });
                  }}
                  multiline
                  maxLength={2000}
                />
              </View>
              <TipButton
                label={t('saveEdit')}
                tip={t('saveTip')}
                icon={Check}
                tone="yes"
                onPress={() => {
                  change(setLine(bank, index, editing.text));
                  setEditing(null);
                }}
              />
              <TipButton
                label={t('cancel')}
                tip={t('cancel')}
                icon={X}
                tone="no"
                onPress={() => {
                  setEditing(null);
                }}
              />
            </View>
          );
        }
        return (
          <View key={`${String(index)}-${line}`} style={st.row}>
            <Text style={[s.text, s.grow]}>{line}</Text>
            <View style={s.row}>
              {numbers.length ? (
                <Text style={st.number}>{numbers.join(' · ')}</Text>
              ) : (
                <Text style={st.missing}>{t('noNumber')}</Text>
              )}
              {story ? (
                <View style={s.row}>
                  <Icon icon={Check} size="sm" color={colors.muted} />
                  <Text style={s.muted}>{t('isStory')}</Text>
                </View>
              ) : (
                <TipButton
                  label={t('makeStory')}
                  tip={t('makeStoryTip')}
                  tone="gold"
                  lead={BookOpen}
                  onPress={() => {
                    onMakeStory(line);
                  }}
                />
              )}
              <TipButton
                label={t('editFor', { line })}
                tip={t('edit')}
                icon={Pencil}
                tone="outline"
                onPress={() => {
                  setEditing({ index, text: line });
                }}
              />
              <TipButton
                label={t('deleteFor', { line })}
                tip={t('delete')}
                icon={Trash2}
                tone="no"
                onPress={() => {
                  change(setLine(bank, index, ''), bank);
                }}
              />
            </View>
          </View>
        );
      })}
      {undo !== null && (
        <View style={s.row}>
          <Text style={s.muted}>{t('removed')}</Text>
          <TipButton
            label={t('undo')}
            tip={t('undo')}
            onPress={() => {
              change(undo);
            }}
          />
        </View>
      )}
      <ErrorLine text={save.isError && t('saveFailed', { error: errorText(save.error) })} />
    </Card>
  );
}

const fromDraft = (d: StoryDraft): StoryInput => ({
  title: d.title,
  situation: d.situation,
  task: d.task,
  action: d.action,
  result: d.result,
  reflection: d.reflection,
  tags: d.tags,
});

/**
 * Me > Profile > Story bank: suggested stories (✓ opens a draft, ✕ hides it), the draft form
 * with the parts still to fill in red, and your saved stories.
 */
export function StoryBankCard({
  opened,
  writing,
  error,
  onOpen,
  onClose,
}: {
  /** The draft open in the form, if any. */
  opened: StoryDraft | null;
  /** True while a draft is being written. */
  writing: boolean;
  error: unknown;
  onOpen: (line: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('Profile.stories');
  const errorText = useErrorText();
  const stories = useStories();
  const remove = useDeleteStory();
  const [dismissed, setDismissed] = useState(() => [...hidden]);
  const ideas = useStoryDrafts(dismissed);
  const list = ideas.data ?? [];

  return (
    <Card title={t('title')}>
      <Text style={s.muted}>{t('intro')}</Text>
      {writing && <Text style={s.muted}>{t('suggest.writing')}</Text>}
      <ErrorLine text={error ? errorText(error) : null} />
      {opened ? (
        <StoryForm key={opened.line} draft={opened} onDone={onClose} />
      ) : (
        list.length > 0 && (
          <View style={st.ideas}>
            <Text style={s.label}>
              {t('suggest.title', { count: list.length })} · {t('suggest.from')}
            </Text>
            {list.map((idea) => (
              <View key={idea.line} style={st.row}>
                <View style={s.grow}>
                  <Text style={s.text}>{idea.title}</Text>
                  {idea.missing.length > 0 && (
                    <Text style={st.missing}>
                      {idea.missing
                        .map((p) => t('suggest.add', { part: t(`parts.${p}`) }))
                        .join(' · ')}
                    </Text>
                  )}
                </View>
                <TipButton
                  label={t('suggest.use', { title: idea.title })}
                  tip={t('suggest.useTip')}
                  icon={Check}
                  tone="yes"
                  disabled={writing}
                  onPress={() => {
                    onOpen(idea.line);
                  }}
                />
                <TipButton
                  label={t('suggest.hide', { title: idea.title })}
                  tip={t('suggest.hideTip')}
                  icon={X}
                  tone="no"
                  onPress={() => {
                    hidden.add(lineKey(idea.line));
                    setDismissed([...hidden]);
                  }}
                />
              </View>
            ))}
          </View>
        )
      )}
      {stories.data ? (
        stories.data.length === 0 ? (
          <Text style={s.muted}>{t('empty')}</Text>
        ) : (
          stories.data.map((story) => (
            <View key={story.id} style={st.row}>
              <View style={s.grow}>
                <Text style={[s.text, { fontWeight: '600' }]}>{story.title}</Text>
                {story.result.trim() !== '' && <Text style={s.muted}>{story.result}</Text>}
              </View>
              <TipButton
                label={t('deleteFor', { title: story.title })}
                tip={t('delete')}
                icon={Trash2}
                tone="no"
                disabled={remove.isPending}
                onPress={() => {
                  remove.mutate(story.id);
                }}
              />
            </View>
          ))
        )
      ) : (
        <TabState error={stories.error} loadingLabel={t('loading')} />
      )}
    </Card>
  );
}

/** The draft as a form: title, the STAR parts (red until filled when missing) and skills. */
function StoryForm({ draft, onDone }: { draft: StoryDraft; onDone: () => void }) {
  const t = useTranslations('Profile.stories');
  const errorText = useErrorText();
  const save = useSaveStory();
  const [story, setStory] = useState<StoryInput>(() => fromDraft(draft));
  const [tags, setTags] = useState(draft.tags.join(', '));
  const ask = (part: (typeof PARTS)[number]) =>
    part !== 'reflection' && draft.missing.includes(part) && !story[part].trim();
  return (
    <View style={st.form}>
      <Text style={s.muted}>{draft.ai ? t('suggest.aiNote') : t('suggest.freeNote')}</Text>
      <Field
        label={t('storyTitle')}
        value={story.title}
        maxLength={120}
        onChangeText={(title) => {
          setStory({ ...story, title });
        }}
      />
      {PARTS.map((part) => (
        <View key={part} style={{ gap: 2 }}>
          {ask(part) && <Text style={st.missing}>{t('suggest.pleaseAdd')}</Text>}
          <Field
            label={t(`parts.${part}`)}
            hint={t(`hints.${part}`)}
            value={story[part]}
            multiline
            maxLength={2000}
            onChangeText={(text) => {
              setStory({ ...story, [part]: text });
            }}
          />
        </View>
      ))}
      <Field label={t('tags')} value={tags} onChangeText={setTags} />
      <View style={s.row}>
        <TipButton
          label={save.isPending ? t('saving') : t('save')}
          tip={t('save')}
          tone="dark"
          lead={Check}
          disabled={save.isPending || !story.title.trim()}
          onPress={() => {
            save.mutate({ ...story, tags: splitList(tags) }, { onSuccess: onDone });
          }}
        />
        <TipButton label={t('cancel')} tip={t('cancel')} tone="no" icon={X} onPress={onDone} />
      </View>
      <ErrorLine text={save.isError && errorText(save.error)} />
    </View>
  );
}

const st = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 8,
  },
  editing: { backgroundColor: colors.orangeBg },
  number: {
    backgroundColor: colors.black,
    color: colors.gold,
    fontSize: 12,
    fontWeight: '700',
    borderRadius: 10,
    paddingHorizontal: 8,
    overflow: 'hidden',
  },
  missing: { color: colors.redText, fontSize: 12 },
  ideas: { backgroundColor: colors.orangeBg, borderRadius: 10, padding: 10, gap: 6 },
  form: { gap: 8, borderWidth: 1, borderColor: colors.gold, borderRadius: 10, padding: 10 },
});
