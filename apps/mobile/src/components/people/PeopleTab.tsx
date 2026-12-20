import type { JobContact, JobPeople, SearchedPage } from '@jobsearch/data';
import {
  dueOutreach,
  LINKEDIN_ROLES,
  peopleSearchLinks,
  useFindPeople,
  useFindPeopleOnLinkedIn,
  useJobPeople,
  useOutreachEnabled,
  useSetContactState,
} from '@jobsearch/data';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Minus,
  Pencil,
  RotateCcw,
  Star,
  UserRound,
  X,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { IconText } from '../Icon';
import { GuideButton } from '../ui/Guide';
import { Tip } from '../ui/Tip';
import { Box, peopleStyles as s, TipButton } from '../ui/TipButton';
import { ContactView } from './ContactView';
import { DraftView } from './DraftView';
import { FindButton, LinkedInResults } from './FindOnLinkedIn';
import { FindWithHunter } from './FindWithHunter';
import { MessageView } from './MessageView';
import { ReasonText, ThreadChips } from './OutreachParts';
import { BackLink, PeopleBlocked, PeopleError } from './PeopleError';
import { StartSheet } from './StartSheet';

function isSearching(people: JobPeople): boolean {
  const status = people.search?.status;
  return status === 'QUEUED' || status === 'RUNNING';
}

/** Best (role fits this job), Others, Legal (Impressum) and Not relevant, as on the website. */
function groups(contacts: JobContact[]) {
  const legal = contacts.filter((c) => c.roleKind === 'LEGAL' && c.state !== 'NOT_RELEVANT');
  const hidden = contacts.filter((c) => c.state === 'NOT_RELEVANT');
  const main = contacts.filter((c) => c.roleKind !== 'LEGAL' && c.state !== 'NOT_RELEVANT');
  return {
    best: main.filter((c) => c.roleRelevance === 'HIGH'),
    others: main.filter((c) => c.roleRelevance !== 'HIGH'),
    legal,
    hidden,
  };
}

/** "Where we looked": every page the search read or skipped, and why. */
function PagesList({ pages }: { pages: SearchedPage[] }) {
  const t = useTranslations('People');
  return (
    <View style={{ gap: 4 }}>
      {pages.map((page, i) => (
        <IconText
          key={`${page.source}-${i}`}
          icon={page.skipped ? Minus : Check}
          color={colors.muted}
          style={s.small}
        >
          {t.has(`page.${page.source}`) ? t(`page.${page.source}`) : page.source}
          {' · '}
          {page.skipped
            ? t.has(`skipped.${page.skipped}`)
              ? t(`skipped.${page.skipped}`)
              : page.skipped
            : t('foundOnPage', { count: page.found })}
        </IconText>
      ))}
    </View>
  );
}

/**
 * One person in the list: name, role, why they are suggested, email state, saved messages, and
 * Keep / Not relevant / undo.
 */
function ContactRow({
  jobId,
  contact,
  outreachOn,
  onOpen,
  onDraft,
  onThread,
}: {
  jobId: string;
  contact: JobContact;
  outreachOn: boolean;
  onOpen: () => void;
  onDraft: () => void;
  onThread: (threadId: number) => void;
}) {
  const t = useTranslations('People');
  const setState = useSetContactState(jobId);
  const email = contact.emailChecks[0]?.state;
  const move = (state: JobContact['state']) => {
    setState.mutate({ contactId: contact.id, state });
  };
  return (
    <View style={s.card}>
      <Tip text={t('openTip')}>
        <Pressable accessibilityRole="button" onPress={onOpen} style={{ gap: 2 }}>
          <IconText
            icon={contact.recommended ? Star : UserRound}
            size="sm"
            color={contact.recommended ? colors.orange : colors.muted}
            style={s.name}
          >
            {contact.name}
          </IconText>
          {contact.recommended && (
            <Tip text={t('recommendedTip')}>
              <Text style={[s.small, s.bold]}>{t('recommended')}</Text>
            </Tip>
          )}
          {contact.title && <Text style={s.text}>{contact.title}</Text>}
          {outreachOn && <ReasonText contact={contact} />}
          <Text style={s.small}>
            {contact.email ?? t('noEmail')}
            {contact.email && email ? ` · ${t(`emailShort.${email}`)}` : ''}
            {' · '}
            {t('evidenceCount', { count: contact.evidence.length })}
          </Text>
          {contact.sentAt && !(outreachOn && contact.threads.length) && (
            <IconText icon={Check} color={colors.green} style={[s.small, { color: colors.green }]}>
              {t('sent')}
            </IconText>
          )}
        </Pressable>
      </Tip>
      {outreachOn && <ThreadChips threads={contact.threads} onOpen={onThread} />}
      <View style={s.row}>
        {contact.state === 'NEW' ? (
          <>
            <TipButton
              label={t('keep')}
              tip={t('keepTip')}
              tone="yes"
              icon={Check}
              disabled={setState.isPending}
              onPress={() => {
                move('KEPT');
              }}
            />
            <TipButton
              label={t('notRelevant')}
              tip={t('notRelevantTip')}
              tone="no"
              icon={X}
              disabled={setState.isPending}
              onPress={() => {
                move('NOT_RELEVANT');
              }}
            />
          </>
        ) : (
          <>
            <Text style={s.small}>{contact.state === 'KEPT' ? t('kept') : t('notRelevant')}</Text>
            <TipButton
              label={t('backToNew')}
              tip={t('backToNewTip')}
              icon={RotateCcw}
              disabled={setState.isPending}
              onPress={() => {
                move('NEW');
              }}
            />
          </>
        )}
        <View style={s.grow} />
        {contact.state === 'KEPT' && (
          <TipButton
            label={outreachOn ? t('outreach.write') : t('draftButton')}
            lead={outreachOn ? Pencil : undefined}
            tip={outreachOn ? t('outreach.writeTip') : t('draftTip')}
            tone="dark"
            onPress={onDraft}
          />
        )}
      </View>
      {setState.isError && <PeopleError error={setState.error} />}
    </View>
  );
}

/** A group title, and its people; Legal and Not relevant start folded. */
function Group({
  title,
  hint,
  folded = false,
  contacts,
  row,
}: {
  title: string;
  hint?: string;
  folded?: boolean;
  contacts: JobContact[];
  row: (c: JobContact) => ReactNode;
}) {
  const [open, setOpen] = useState(!folded);
  if (!contacts.length) return null;
  const heading = `${title.toUpperCase()} · ${contacts.length}`;
  return (
    <View style={{ gap: 8 }}>
      {folded ? (
        <Tip text={hint}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            onPress={() => {
              setOpen(!open);
            }}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <IconText
              icon={open ? ChevronDown : ChevronRight}
              color={colors.muted}
              style={s.section}
            >
              {heading}
            </IconText>
            {hint && <Text style={s.small}>{hint}</Text>}
          </Pressable>
        </Tip>
      ) : (
        <Text accessibilityRole="header" style={s.section}>
          {heading}
        </Text>
      )}
      {open && contacts.map(row)}
    </View>
  );
}

type View_ =
  | { kind: 'list' }
  | { kind: 'contact' | 'draft'; id: number }
  | { kind: 'thread'; id: number; threadId: number; existing: boolean };

/**
 * "Not the right people?": LinkedIn and Google searches that open outside the app. The app never
 * reads those sites; the person can be added on the website with the link.
 */
function SearchYourself({
  jobId,
  companyName,
  find,
}: {
  jobId: string;
  companyName: string;
  find: ReturnType<typeof useFindPeopleOnLinkedIn>;
}) {
  const t = useTranslations('People.yourself');
  const links = peopleSearchLinks(companyName);
  return (
    <Box tone="info">
      <Text style={[s.text, s.bold]}>{t('title')}</Text>
      <Text style={s.small}>{t('text', { company: companyName })}</Text>
      <FindButton find={find} />
      {/* LinkedIn's search finds nothing for a long list: one short search per role. */}
      <Text style={[s.small, s.bold]}>{t('linkedinFor')}</Text>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {LINKEDIN_ROLES.map((role) => (
          <TipButton
            key={role}
            label={t(`role.${role}`)}
            tip={t('roleTip', { company: companyName, role: t(`role.${role}`) })}
            onPress={() => {
              void Linking.openURL(links.linkedinByRole[role]);
            }}
          />
        ))}
      </View>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <TipButton
          label={t('google')}
          tip={t('googleTip')}
          onPress={() => {
            void Linking.openURL(links.google);
          }}
        />
      </View>
      <FindWithHunter jobId={jobId} />
      <Text style={s.small}>{t('appNeverReads')}</Text>
    </Box>
  );
}

/**
 * The People tab of a job on the phone, like the website's: who is named in the ad and on the
 * company's own pages, with proof. The phone asks the same server with the same rules.
 */
export function PeopleTab({ jobId }: { jobId: string }) {
  const t = useTranslations('People');
  const query = useJobPeople(jobId);
  const find = useFindPeople(jobId);
  const findOnLinkedIn = useFindPeopleOnLinkedIn(jobId);
  const [view, setView] = useState<View_>({ kind: 'list' });
  const [where, setWhere] = useState(false);
  const outreachOn = useOutreachEnabled().data === true;
  // The person whose "Write a message" sheet is open.
  const [starting, setStarting] = useState<JobContact | null>(null);
  const back = () => {
    setView({ kind: 'list' });
  };

  if (query.isPending) {
    return (
      <View style={s.page}>
        <ActivityIndicator color={colors.black} accessibilityLabel={t('loading')} />
      </View>
    );
  }
  if (query.isError) {
    return (
      <View style={s.page}>
        <PeopleError error={query.error} />
      </View>
    );
  }
  const people = query.data;
  const open = view.kind === 'list' ? undefined : people.contacts.find((c) => c.id === view.id);
  if (view.kind !== 'list' && !open) {
    // Deleted or blocked meanwhile, maybe on the website: not in your list any more.
    return (
      <View style={s.page}>
        <BackLink label={t('back')} onPress={back} />
        <PeopleBlocked code="CONTACT_NOT_FOUND" />
      </View>
    );
  }
  if (view.kind === 'contact' && open) {
    return <ContactView jobId={jobId} contact={open} outreachOn={outreachOn} onBack={back} />;
  }
  if (view.kind === 'thread' && open) {
    return (
      <MessageView threadId={view.threadId} contact={open} existing={view.existing} onBack={back} />
    );
  }
  if (view.kind === 'draft' && open) {
    return <DraftView jobId={jobId} contact={open} onBack={back} />;
  }

  // After 3 minutes the tab stops asking (L10) and shows "Check again" instead.
  const searching = (isSearching(people) && !query.waitedTooLong) || find.isPending;
  const status = people.search?.status;
  const pages = people.search?.pages ?? [];
  const { best, others, legal, hidden } = groups(people.contacts);
  const due = outreachOn ? dueOutreach(people.contacts) : [];
  const openThread = (contact: JobContact, threadId: number, existing = false) => {
    setStarting(null);
    setView({ kind: 'thread', id: contact.id, threadId, existing });
  };
  const row = (contact: JobContact) => (
    <ContactRow
      key={contact.id}
      jobId={jobId}
      contact={contact}
      outreachOn={outreachOn}
      onOpen={() => {
        setView({ kind: 'contact', id: contact.id });
      }}
      onDraft={() => {
        if (outreachOn) setStarting(contact);
        else setView({ kind: 'draft', id: contact.id });
      }}
      onThread={(threadId) => {
        openThread(contact, threadId);
      }}
    />
  );

  return (
    <View style={s.page}>
      <View style={s.row}>
        <Text accessibilityRole="header" style={[s.title, s.grow]}>
          {t('heading')}
        </Text>
        <GuideButton id="peopleWays" />
        <TipButton
          label={people.search ? t('findAgain') : t('find')}
          tip={t('findTip')}
          tone="dark"
          disabled={searching}
          onPress={() => {
            find.mutate();
          }}
        />
      </View>
      <Text style={s.small}>{t('neverSends')}</Text>
      {find.isError && <PeopleError error={find.error} />}
      {due.map(({ contact, thread }) => (
        <Tip text={t('outreach.openTip')} key={thread.id}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              openThread(contact, thread.id);
            }}
            style={{ backgroundColor: colors.gold, borderRadius: 14, padding: 12, minHeight: 44 }}
          >
            <IconText icon={Bell} size="sm" color={colors.black} style={[s.text, s.bold]}>
              {t('outreach.dueBanner', { name: contact.name })}
            </IconText>
          </Pressable>
        </Tip>
      ))}
      {starting && (
        <StartSheet
          jobId={jobId}
          contact={starting}
          open
          onClose={() => {
            setStarting(null);
          }}
          onStarted={(threadId, existing) => {
            openThread(starting, threadId, existing);
          }}
        />
      )}

      {!people.search && people.contacts.length === 0 && (
        <Box tone="info">
          <Text style={[s.text, s.bold]}>{t('neverTitle')}</Text>
          <Text style={s.small}>{t('neverText')}</Text>
          <Text style={s.small}>{t('noKey')}</Text>
        </Box>
      )}
      {searching && (
        <Box tone="info">
          <View style={s.row}>
            <ActivityIndicator color={colors.black} />
            <View style={s.grow}>
              <Text accessibilityRole="text" style={[s.text, s.bold]}>
                {t('searching')}
              </Text>
              <Text style={s.small}>{t('searchingText')}</Text>
            </View>
          </View>
          <PagesList pages={pages} />
        </Box>
      )}
      {query.waitedTooLong && !find.isPending && (
        <Box tone="warn">
          <Text style={[s.warnText, s.bold]}>{t('waitTitle')}</Text>
          <Text style={s.warnText}>{t('waitText')}</Text>
          <TipButton label={t('checkAgain')} tip={t('checkAgainTip')} onPress={query.checkAgain} />
        </Box>
      )}
      {status === 'FAILED' && (
        <Box tone="error">
          <Text accessibilityRole="alert" style={[s.errorText, s.bold]}>
            {t('failedTitle')}
          </Text>
          <Text style={s.errorText}>{t('failedText')}</Text>
          <PagesList pages={pages} />
        </Box>
      )}
      {status === 'PARTIAL' && (
        <Box tone="warn">
          <Text style={[s.warnText, s.bold]}>{t('partialTitle')}</Text>
          <PagesList pages={pages} />
        </Box>
      )}
      {status === 'DONE' && people.contacts.length === 0 && (
        <Box tone="info">
          <Text style={[s.text, s.bold]}>{t('emptyTitle')}</Text>
          <Text style={s.small}>{t('emptyText')}</Text>
        </Box>
      )}

      <Group title={t('best')} contacts={best} row={row} />
      <Group title={t('others')} contacts={others} row={row} />
      <Group title={t('legal')} hint={t('legalHint')} folded contacts={legal} row={row} />
      <Group title={t('hidden')} hint={t('hiddenHint')} folded contacts={hidden} row={row} />

      {!searching && (
        <SearchYourself jobId={jobId} companyName={people.companyName} find={findOnLinkedIn} />
      )}
      {!searching && <LinkedInResults jobId={jobId} find={findOnLinkedIn} />}

      {status === 'DONE' && pages.length > 0 && (
        <View style={{ gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: where }}
            onPress={() => {
              setWhere(!where);
            }}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <IconText icon={where ? ChevronDown : ChevronRight} color={colors.black} style={s.link}>
              {t('whereWeLooked')}
            </IconText>
          </Pressable>
          {where && <PagesList pages={pages} />}
        </View>
      )}
    </View>
  );
}
