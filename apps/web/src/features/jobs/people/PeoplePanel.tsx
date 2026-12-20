import type { JobContact, JobPeople, SearchedPage } from '@jobsearch/data';
import {
  dueOutreach,
  LINKEDIN_ROLES,
  peopleSearchLinks,
  useFindPeople,
  useFindPeopleOnLinkedIn,
  useJobPeople,
  useKeepContactsSeparate,
  useOutreachEnabled,
  useRejectFoundWebsite,
  useSetCompanyWebsite,
} from '@jobsearch/data';
import { Bell, Check, ExternalLink, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode, SubmitEvent } from 'react';
import { useState } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Hint } from '../../../components/Hint';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { AddContactForm } from './AddContactForm';
import { ContactCard } from './ContactCard';
import { DraftPanel } from './DraftPanel';
import { FindButton, LinkedInResults, NoKeyNote, useHasBraveKey } from './FindOnLinkedIn';
import { FindWithHunter } from './FindWithHunter';
import { IndicatorLegend } from './Indicators';
import { PersonView } from './PersonView';
import { ThreadPanel } from './ThreadPanel';

const BUTTON =
  'inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const PRIMARY =
  'inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50';

function isSearching(people: JobPeople): boolean {
  const status = people.search?.status;
  return status === 'QUEUED' || status === 'RUNNING';
}

/** Best (role fits this job), Others, Not relevant, and Legal (Impressum) folded away. */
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
  const t = useTranslations('Jobs.people');
  if (!pages.length) return null;
  return (
    <ul className="space-y-1 text-xs">
      {pages.map((page, i) => (
        <li key={`${page.source}-${i}`} className="flex flex-wrap items-center gap-x-2">
          <span aria-hidden className={page.skipped ? 'text-amber-600' : 'text-emerald-700'}>
            {page.skipped ? '–' : <Icon icon={Check} size="xs" />}
          </span>
          <span className="font-medium text-slate-800">
            {t.has(`page.${page.source}`) ? t(`page.${page.source}`) : page.source}
          </span>
          <span className="text-slate-500">
            ·{' '}
            {page.skipped
              ? t.has(`skipped.${page.skipped}`)
                ? t(`skipped.${page.skipped}`)
                : page.skipped
              : t('foundOnPage', { count: page.found })}
          </span>
          {page.url && <span className="max-w-full truncate text-slate-400">{page.url}</span>}
        </li>
      ))}
    </ul>
  );
}

/** The company website the search reads. You can type one; it is saved for you only. */
function WebsiteRow({ people }: { people: JobPeople }) {
  const t = useTranslations('Jobs.people.website');
  const errorText = useErrorText();
  const save = useSetCompanyWebsite(people.jobId);
  const reject = useRejectFoundWebsite(people.jobId);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(people.website ?? '');
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    save.mutate(value.trim(), {
      onSuccess: () => {
        setEditing(false);
      },
    });
  };
  if (editing) {
    return (
      <form onSubmit={submit} className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex min-w-0 flex-1 items-center gap-2">
          <span className="text-slate-600">{t('label')}</span>
          <input
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
            }}
            placeholder="example.com"
            maxLength={200}
            className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-sm"
          />
        </label>
        <button type="submit" className={BUTTON} disabled={save.isPending}>
          {t('save')}
        </button>
        <button
          type="button"
          className={BUTTON}
          onClick={() => {
            setEditing(false);
          }}
        >
          {t('cancel')}
        </button>
        <span className="w-full text-slate-500">{t('yoursOnly')}</span>
        {save.error && (
          <span role="alert" className="w-full text-red-700">
            {errorText(save.error)}
          </span>
        )}
      </form>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
      <span>{t('label')}</span>
      <span className="font-medium text-slate-900">{people.website ?? t('none')}</span>
      {people.websiteIsYours && <span className="text-slate-500">({t('typedByYou')})</span>}
      {people.websiteFound && people.website && (
        <>
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">{t('found')}</span>
          <TipButton
            tip={t('rightTip')}
            tone="yes"
            disabled={save.isPending || reject.isPending}
            onClick={() => {
              save.mutate(people.website ?? '');
            }}
          >
            <Icon icon={Check} />
          </TipButton>
          <TipButton
            tip={t('wrongTip')}
            tone="no"
            disabled={save.isPending || reject.isPending}
            onClick={() => {
              reject.mutate(null);
            }}
          >
            <Icon icon={X} />
          </TipButton>
        </>
      )}
      <Hint tip={t('editTip')}>
        <button
          type="button"
          className="underline hover:text-slate-900"
          onClick={() => {
            setValue(people.website ?? '');
            setEditing(true);
          }}
        >
          {people.website ? t('change') : t('add')}
        </button>
      </Hint>
      {(save.error ?? reject.error) && (
        <span role="alert" className="w-full text-red-700">
          {errorText(save.error ?? reject.error)}
        </span>
      )}
    </div>
  );
}

/**
 * "Not the right people?": ready LinkedIn and Google searches that open in your own browser.
 * The app never reads those sites; you find the person and add them with the link.
 */
function SearchYourself({
  jobId,
  companyName,
  onAdd,
  find,
}: {
  jobId: string;
  companyName: string;
  onAdd: () => void;
  find: ReturnType<typeof useFindPeopleOnLinkedIn>;
}) {
  const t = useTranslations('Jobs.people.yourself');
  const links = peopleSearchLinks(companyName);
  const hasKey = useHasBraveKey();
  const link = (href: string, label: string, tip: string, gold: boolean, key?: string) => (
    <Hint key={key} tip={tip}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${label}: ${tip}`}
        className={
          gold
            ? 'inline-flex h-8 items-center rounded-md bg-amber-400 px-2.5 text-xs font-semibold text-slate-900 hover:bg-amber-300'
            : BUTTON
        }
      >
        {label}
        <Icon icon={ExternalLink} size="xs" className="ml-1" />
      </a>
    </Hint>
  );
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm">
      <p className="font-semibold text-slate-900">{t('title')}</p>
      <p className="text-xs text-slate-600">{t('text', { company: companyName })}</p>
      <div className="flex flex-wrap items-center gap-2">
        <FindButton find={find} hasKey={hasKey} />
        {/* Gold goes to the main way: Find automatically once you have a Brave key. */}
        {link(links.google, t('google'), t('googleTip'), false)}
        <Tip text={t('addTip')}>
          <button type="button" className={BUTTON} onClick={onAdd}>
            + {t('add')}
          </button>
        </Tip>
      </div>
      {!hasKey && <NoKeyNote />}
      {/* LinkedIn's own search box finds nothing for a long list: one short search per role. */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-slate-700">{t('linkedinFor')}</span>
        <GuideTip id="linkedinSearch" />
        {LINKEDIN_ROLES.map((role) =>
          link(
            links.linkedinByRole[role],
            t(`role.${role}`),
            t('roleTip', { company: companyName, role: t(`role.${role}`) }),
            !hasKey && role === 'recruiter',
            role,
          ),
        )}
      </div>
      <FindWithHunter jobId={jobId} />
      <p className="text-xs text-slate-500">{t('appNeverReads')}</p>
    </section>
  );
}

function Box({ tone, children }: { tone: 'info' | 'warn' | 'error'; children: ReactNode }) {
  const tones = {
    info: 'border-slate-200 bg-slate-50 text-slate-700',
    warn: 'border-amber-300 bg-amber-50 text-amber-900',
    error: 'border-red-200 bg-red-50 text-red-900',
  };
  return <div className={`space-y-2 rounded-xl border p-3 text-sm ${tones[tone]}`}>{children}</div>;
}

function Section({
  title,
  contacts,
  card,
}: {
  title: string;
  contacts: JobContact[];
  card: (c: JobContact) => ReactNode;
}) {
  if (!contacts.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
        {title} · {contacts.length}
      </h3>
      {contacts.map(card)}
    </section>
  );
}

/** A folded group (Legal, Not relevant) with a short hint next to its title. */
function Fold({
  title,
  hint,
  contacts,
  card,
}: {
  title: string;
  hint: string;
  contacts: JobContact[];
  card: (c: JobContact) => ReactNode;
}) {
  if (!contacts.length) return null;
  return (
    <details className="rounded-xl border border-slate-200 p-3">
      <summary className="cursor-pointer text-sm text-slate-700">
        <strong>
          {title} · {contacts.length}
        </strong>{' '}
        <span className="text-xs text-slate-500">{hint}</span>
      </summary>
      <div className="mt-2 space-y-2">{contacts.map(card)}</div>
    </details>
  );
}

/**
 * The People tab of a job: who is named in the ad and on the company's own pages, with proof.
 * Nothing is sent from here; you decide who to keep.
 */
export function PeoplePanel({
  jobId,
  active,
  openThread,
}: {
  jobId: string;
  active: boolean;
  /** A message to open at once (from a bell note); `n` changes on every new request. */
  openThread?: { threadId: number; n: number } | null;
}) {
  const t = useTranslations('Jobs.people');
  const tm = useTranslations('Jobs.people.outreach');
  const outreachOn = useOutreachEnabled(active).data === true;
  const errorText = useErrorText();
  // Loaded the first time you open the tab, then kept.
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);
  const query = useJobPeople(jobId, opened);
  const find = useFindPeople(jobId);
  // Kept here so the Brave results stay while "Add person" is open.
  const findOnLinkedIn = useFindPeopleOnLinkedIn(jobId);
  const [adding, setAdding] = useState(false);
  const [legend, setLegend] = useState(false);
  const [separate, setSeparate] = useState<ReadonlySet<number>>(new Set());
  const keepApart = useKeepContactsSeparate();
  const [drafting, setDrafting] = useState<{ contactId: number; threadId: number | null } | null>(
    null,
  );
  // The person opened across all your jobs (W2).
  const [person, setPerson] = useState<number | null>(null);
  // A bell note asks for one message: open it once per request.
  const [handled, setHandled] = useState(0);
  if (openThread && openThread.n !== handled && query.data) {
    setHandled(openThread.n);
    const owner = query.data.contacts.find((c) =>
      c.threads.some((thread) => thread.id === openThread.threadId),
    );
    if (owner) setDrafting({ contactId: owner.id, threadId: openThread.threadId });
  }

  if (query.isPending) {
    return <p className="text-sm text-slate-500">{t('loading')}</p>;
  }
  if (query.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(query.error)}
      </p>
    );
  }
  const people = query.data;
  // After 3 minutes the tab stops asking (L10) and shows a "check again" button instead.
  const searching = (isSearching(people) && !query.waitedTooLong) || find.isPending;
  const status = people.search?.status;
  const { best, others, legal, hidden } = groups(people.contacts);
  // Hidden at once, and saved on the server so it stays after a reload or a new search.
  const keepSeparate = (contact: JobContact) => {
    const before = separate;
    setSeparate(new Set([...separate, contact.id, ...contact.sameNameIds]));
    keepApart.mutate(contact.id, {
      onError: () => {
        setSeparate(before);
      },
    });
  };
  const card = (contact: JobContact) => (
    <ContactCard
      key={contact.id}
      contact={contact}
      jobId={jobId}
      separate={separate}
      onKeepSeparate={keepSeparate}
      outreachOn={outreachOn}
      onDraft={(c, threadId) => {
        setDrafting({ contactId: c.id, threadId });
      }}
      onAllJobs={(c) => {
        setPerson(c.id);
      }}
    />
  );
  if (person !== null) {
    return (
      <PersonView
        contactId={person}
        jobId={jobId}
        onBack={() => {
          setPerson(null);
        }}
      />
    );
  }
  const draftFor = people.contacts.find((c) => c.id === drafting?.contactId);
  if (draftFor && drafting) {
    const back = () => {
      setDrafting(null);
    };
    return outreachOn ? (
      <ThreadPanel
        key={drafting.threadId ?? 'new'}
        jobId={jobId}
        contact={draftFor}
        threadId={drafting.threadId}
        onBack={back}
      />
    ) : (
      <DraftPanel jobId={jobId} contact={draftFor} onBack={back} />
    );
  }
  const due = outreachOn ? dueOutreach(people.contacts) : [];
  const findButton = (
    <Hint tip={t('findTip')}>
      <button
        type="button"
        className={PRIMARY}
        disabled={searching}
        onClick={() => {
          find.mutate();
        }}
      >
        {people.search ? t('findAgain') : t('find')}
      </button>
    </Hint>
  );
  const addButton = (
    <Tip text={t('addTip')}>
      <button
        type="button"
        className={BUTTON}
        onClick={() => {
          setAdding(true);
        }}
      >
        + {t('addPerson')}
      </button>
    </Tip>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-slate-900">{t('heading')}</h3>
        <GuideTip id="peopleWays" prefer="below" />
        <span className="flex-1" />
        {people.search && findButton}
        {!adding && addButton}
      </div>
      {due.map(({ contact, thread }) => (
        <div
          key={thread.id}
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <span className="flex-1">
            <Icon icon={Bell} size="xs" inline />
            {tm('dueBanner', { name: contact.name })}
          </span>
          <Tip text={tm('openTip')}>
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                setDrafting({ contactId: contact.id, threadId: thread.id });
              }}
            >
              {tm('open')}
            </button>
          </Tip>
        </div>
      ))}
      <WebsiteRow key={people.website ?? ''} people={people} />
      {adding && (
        <AddContactForm
          jobId={jobId}
          onDone={() => {
            setAdding(false);
          }}
        />
      )}
      {keepApart.error && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(keepApart.error)}
        </p>
      )}
      {find.error && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(find.error)}
        </p>
      )}

      {!people.search && people.contacts.length === 0 && (
        <Box tone="info">
          <p className="font-semibold text-slate-900">{t('neverTitle')}</p>
          <p>{t('neverText')}</p>
          <div className="flex flex-wrap items-center gap-3">
            {findButton}
            <span className="text-xs text-slate-500">{t('noKey')}</span>
          </div>
        </Box>
      )}
      {searching && (
        <Box tone="info">
          <p role="status" className="flex items-center gap-2 font-semibold text-slate-900">
            <span
              aria-hidden
              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900"
            />
            {t('searching')}
          </p>
          <PagesList pages={people.search?.pages ?? []} />
        </Box>
      )}
      {query.waitedTooLong && !find.isPending && (
        <Box tone="warn">
          <p role="status" className="font-semibold">
            {t('waitTitle')}
          </p>
          <p>{t('waitText')}</p>
          <div>
            <Tip text={t('checkAgainTip')}>
              <button
                type="button"
                onClick={query.checkAgain}
                className="rounded-md border border-slate-900 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 hover:bg-slate-100"
              >
                {t('checkAgain')}
              </button>
            </Tip>
          </div>
        </Box>
      )}
      {status === 'FAILED' && (
        <Box tone="error">
          <p className="font-semibold">{t('failedTitle')}</p>
          <p>{t('failedText')}</p>
          <PagesList pages={people.search?.pages ?? []} />
        </Box>
      )}
      {status === 'PARTIAL' && (
        <Box tone="warn">
          <p className="font-semibold">{t('partialTitle')}</p>
          <PagesList pages={people.search?.pages ?? []} />
        </Box>
      )}
      {status === 'DONE' && people.contacts.length === 0 && (
        <Box tone="info">
          <p className="font-semibold text-slate-900">{t('emptyTitle')}</p>
          <p>{t('emptyText')}</p>
        </Box>
      )}

      <Section title={t('best')} contacts={best} card={card} />
      <Section title={t('others')} contacts={others} card={card} />
      <Fold title={t('legal')} hint={t('legalHint')} contacts={legal} card={card} />
      <Fold title={t('hidden')} hint={t('hiddenHint')} contacts={hidden} card={card} />

      {!searching && !adding && (
        <SearchYourself
          jobId={jobId}
          companyName={people.companyName}
          find={findOnLinkedIn}
          onAdd={() => {
            setAdding(true);
          }}
        />
      )}
      {!searching && <LinkedInResults jobId={jobId} find={findOnLinkedIn} />}

      {status === 'DONE' && people.search && people.search.pages.length > 0 && (
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer">{t('whereWeLooked')}</summary>
          <div className="mt-2">
            <PagesList pages={people.search.pages} />
          </div>
        </details>
      )}

      <div>
        <button
          type="button"
          className="text-xs text-slate-600 underline hover:text-slate-900"
          aria-expanded={legend}
          onClick={() => {
            setLegend(!legend);
          }}
        >
          {t('legendToggle')}
        </button>
        {legend && (
          <div className="mt-2">
            <IndicatorLegend />
          </div>
        )}
      </div>
      <p className="text-xs text-slate-500">{t('neverSends')}</p>
    </div>
  );
}
