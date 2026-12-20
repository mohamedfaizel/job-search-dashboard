import { useAdminConversation, useAdminConversations, useReplyMessage } from '@jobsearch/data';
import { ChevronLeft, Send } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { TipButton } from '../ui/TipButton';

/** One user's messages, oldest first, and the answer box. Opening it marks it read. */
function Conversation({
  userId,
  name,
  onBack,
}: {
  userId: number;
  name: string;
  onBack: () => void;
}) {
  const t = useTranslations('AdminPanels.messages');
  const format = useFormatter();
  const errorText = useErrorText();
  const messages = useAdminConversation(userId);
  const reply = useReplyMessage();
  const [body, setBody] = useState('');
  return (
    <Card title={t('conversation', { name })}>
      <TipButton label={t('back')} tip={t('back')} lead={ChevronLeft} onPress={onBack} />
      {!messages.data && <TabState error={messages.error} loadingLabel={t('loading')} />}
      {messages.data?.map((message) => (
        <View
          key={message.id}
          style={{
            alignSelf: message.fromAdmin ? 'flex-end' : 'flex-start',
            maxWidth: '85%',
            backgroundColor: message.fromAdmin ? colors.black : colors.page,
            borderRadius: 10,
            padding: 8,
          }}
        >
          <Text style={[s.text, message.fromAdmin && { color: colors.white }]}>{message.body}</Text>
          <Text style={s.muted}>
            {message.fromAdmin ? `${message.authorName || t('you')} · ` : ''}
            {format.dateTime(new Date(message.createdAt), {
              dateStyle: 'short',
              timeStyle: 'short',
            })}
          </Text>
        </View>
      ))}
      <TextInput
        accessibilityLabel={t('replyLabel', { name })}
        placeholder={t('replyPlaceholder')}
        multiline
        value={body}
        onChangeText={setBody}
        style={[s.input, { minHeight: 80, textAlignVertical: 'top', paddingTop: 10 }]}
      />
      <TipButton
        label={reply.isPending ? t('sending') : t('send')}
        tip={t('bellNote')}
        lead={Send}
        tone="dark"
        disabled={body.trim() === '' || reply.isPending}
        onPress={() => {
          reply.mutate(
            { userId, body: body.trim() },
            {
              onSuccess: () => {
                setBody('');
              },
            },
          );
        }}
      />
      <ErrorLine text={reply.isError && errorText(reply.error)} />
    </Card>
  );
}

/** Admin › Messages: every conversation, unanswered first; tap one to read and answer. */
export function MessagesPanel() {
  const t = useTranslations('AdminPanels.messages');
  const list = useAdminConversations();
  const [open, setOpen] = useState<{ userId: number; name: string } | null>(null);
  if (open) {
    return (
      <Conversation
        userId={open.userId}
        name={open.name}
        onBack={() => {
          setOpen(null);
        }}
      />
    );
  }
  if (!list.data) return <TabState error={list.error} loadingLabel={t('loading')} />;
  return (
    <Card title={t('list')}>
      {list.data.length === 0 && <Text style={s.muted}>{t('empty')}</Text>}
      {list.data.map((c) => (
        <Pressable
          key={c.userId}
          accessibilityRole="button"
          accessibilityLabel={t('conversation', { name: c.name })}
          onPress={() => {
            setOpen({ userId: c.userId, name: c.name });
          }}
          style={({ pressed }) => [{ paddingVertical: 6 }, pressed && { opacity: 0.7 }]}
        >
          <View style={s.row}>
            <Text style={[s.text, { flex: 1, fontWeight: c.unread > 0 ? '700' : '400' }]}>
              {c.name}
            </Text>
            {c.unread > 0 && <Text style={s.label}>{t('new', { count: c.unread })}</Text>}
          </View>
          <Text style={s.muted} numberOfLines={1}>
            {c.lastFromAdmin ? `${t('you')}: ` : ''}
            {c.lastBody}
          </Text>
        </Pressable>
      ))}
    </Card>
  );
}
