'use client';

import type { BuilderDoc, JobResumeBuild, ResumeBuild } from '@jobsearch/data';
import {
  jobResumeBuildPdfUrl,
  resumeBuildPdfUrl,
  useCopySectionToMaster,
  useJobCoverLetter,
  useJobResumeBuild,
  useMyProfile,
  useResetJobResumeBuild,
  useResumeBuild,
  useSaveJobResumeBuild,
  useSaveResumeBuild,
  useStartJobResumeBuild,
} from '@jobsearch/data';
import { ChevronDown, ChevronUp, Download, Settings } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { SidePanel } from '../../components/SidePanel';
import { Tip } from '../../components/Tip';
import { useErrorText } from '../../i18n/useErrorText';
import { useUrlTab } from '../../lib/use-url-tab';
import { useIsPhone } from '../jobs/useIsPhone';
import { CheckPanel } from './components/CheckPanel';
import { DownloadCard } from './components/DownloadCard';
import { FormatBar } from './components/FormatBar';
import { HeaderCard } from './components/HeaderCard';
import { JobMatchPanel } from './components/JobMatchPanel';
import { LetterPanel } from './components/LetterPanel';
import { LookPanel } from './components/LookPanel';
import { PdfPreview } from './components/PdfPreview';
import { PickDesign } from './components/PickDesign';
import { ReadAgain, SortWithAi } from './components/ReadAgain';
import { ResumeConfig } from './components/ResumeConfig';
import { ResumeFiles } from './components/ResumeFiles';
import { ResumeSwitcher } from './components/ResumeSwitcher';
import { SectionCard } from './components/SectionCard';
import { SetupSummary } from './components/SetupSummary';
import type { Step } from './components/Steps';
import { StepBar, StepNav } from './components/Steps';
import { SMALL_BUTTON } from './components/ui';
import { useDragSort } from './components/useDragSort';
import type { SectionPreset } from './docOps';
import {
  addBullet,
  addSkill,
  copySection,
  historyReducer,
  insertAt,
  move,
  newSection,
  presetTitle,
  removeAt,
  SECTION_PRESETS,
  sectionChanged,
  startHistory,
  updateSection,
} from './docOps';
import { LetterTemplatePage } from './LetterTemplatePage';

/** Wait this long after the last keystroke before saving (and making a new preview). */
const AUTOSAVE_MS = 1000;

export type BuilderTab = 'edit' | 'look' | 'files' | 'match' | 'letter' | 'check';
/**
 * Your resume has one screen with one tool row (bold, italic, links and the look) and Setup
 * (your file, page limit, other languages) in a panel on the right. A job's copy has steps, in
 * order: what the job asks for first, the fact check and the download last.
 */
const tabsFor = (job: boolean): BuilderTab[] =>
  job ? ['match', 'edit', 'look', 'letter', 'check'] : ['edit', 'files'];

/** The tab a link asks for (?tab=...), or the first one. Download is the button at the top. */
function firstTab(job: boolean): BuilderTab {
  const asked = param('tab');
  return tabsFor(job).find((id) => id === asked) ?? (job ? 'match' : 'edit');
}

/** The master resume's tab a link asks for (?tab=files), for links while the page is open. */
const masterTabFrom = (params: URLSearchParams): BuilderTab | null =>
  tabsFor(false).find((id) => id === params.get('tab')) ?? null;

const param = (name: string) =>
  typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(name);

/** The page address for a language (or job) and tab, so a reload or a shared link opens the same. */
function builderUrl(language: string | null, tab: BuilderTab, jobId: string | null = null): string {
  const params = new URLSearchParams();
  if (jobId) params.set('job', jobId);
  else if (language) params.set('language', language);
  // The first step needs no ?tab=.
  if (tab !== tabsFor(!!jobId)[0]) params.set('tab', tab);
  const query = params.toString();
  return query ? `/resume?${query}` : '/resume';
}

/**
 * The Resume builder: your master resume section by section on the left, the real PDF on the
 * right. Changes save on their own; Undo goes back step by step. ?language=de opens your German
 * resume, ?tab=look the Look tab (template, colour, size and spacing), ?job=ID the copy of your
 * resume for one job, with its Job match tab, and ?letter=en your English cover letter template.
 */
export function ResumeBuilderPage() {
  const [jobId] = useState(() => param('job'));
  const [letter] = useState(() => param('letter'));
  if (jobId) return <JobBuilderPage jobId={jobId} />;
  return letter ? <LetterTemplatePage language={letter} /> : <MasterBuilderPage />;
}

function MasterBuilderPage() {
  const t = useTranslations('Resume');
  const errorText = useErrorText();
  const router = useRouter();
  const [language, setLanguage] = useState<string | null>(() => param('language'));
  const [tab, setTab] = useState<BuilderTab>(() => firstTab(false));
  useUrlTab(masterTabFrom, setTab);
  const build = useResumeBuild(language);

  // Achievements moved to My profile: an old link goes there.
  useEffect(() => {
    if (param('tab') === 'achievements') window.location.replace('/profile?tab=achievements');
  }, []);

  if (build.isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  if (build.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(build.error)}
      </p>
    );
  }
  return (
    <Builder
      // Another language is another resume: start its editor fresh.
      key={build.data.language}
      build={build.data}
      tab={tab}
      onTab={(next) => {
        setTab(next);
        router.replace(builderUrl(language, next));
      }}
      onLanguage={(next) => {
        setLanguage(next);
        router.replace(builderUrl(next, tab));
      }}
    />
  );
}

/** One job's copy of your resume. Without a copy yet, it offers to start one from your master. */
function JobBuilderPage({ jobId }: { jobId: string }) {
  const t = useTranslations('Resume');
  const errorText = useErrorText();
  const router = useRouter();
  const [tab, setTab] = useState<BuilderTab>(() => firstTab(true));
  const job = useJobResumeBuild(jobId);
  const start = useStartJobResumeBuild();

  if (job.isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  if (job.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(job.error)}
      </p>
    );
  }
  const data = job.data;
  if (!data.hasCopy) {
    return (
      <section
        aria-labelledby="job-start"
        className="mx-auto max-w-xl space-y-3 rounded-lg border border-slate-200 bg-white p-5"
      >
        <h1 id="job-start" className="text-lg font-semibold text-slate-900">
          {t('job.forJob', { title: data.title, company: data.company })}
        </h1>
        <p className="text-sm text-slate-600">{t('job.noCopy')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={start.isPending}
            className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
            onClick={() => {
              start.mutate(jobId);
            }}
          >
            {start.isPending ? t('job.starting') : t('job.start')}
          </button>
          <Link href="/resume" className="text-sm text-brand-700 hover:underline">
            {t('job.openMaster')}
          </Link>
        </div>
        {start.isError && (
          <p role="alert" className="text-sm text-red-700">
            {errorText(start.error)}
          </p>
        )}
      </section>
    );
  }
  const build: ResumeBuild = {
    language: data.language,
    doc: data.doc,
    outOfDate: false,
    languages: [data.language],
    profileLanguages: data.profileLanguages,
    maxPages: data.maxPages,
    savedAt: data.savedAt,
  };
  return (
    <Builder
      key={`job-${jobId}`}
      build={build}
      job={data}
      tab={tab}
      onTab={(next) => {
        setTab(next);
        router.replace(builderUrl(null, next, jobId));
      }}
      onLanguage={() => undefined}
    />
  );
}

type View = 'edit' | 'preview';

function Builder({
  build,
  job,
  tab,
  onTab,
  onLanguage,
}: {
  build: ResumeBuild;
  /** Set when this edits one job's copy instead of your master resume. */
  job?: JobResumeBuild;
  tab: BuilderTab;
  onTab: (tab: BuilderTab) => void;
  onLanguage: (language: string) => void;
}) {
  const t = useTranslations('Resume');
  const steps: Step<BuilderTab>[] = tabsFor(!!job).map((id) => ({
    id,
    label: t(`tabs.${id}`),
  }));
  const errorText = useErrorText();
  const masterSave = useSaveResumeBuild();
  const jobSave = useSaveJobResumeBuild();
  const save = job ? jobSave : masterSave;
  const reset = useResetJobResumeBuild();
  const copyToMaster = useCopySectionToMaster();
  const [confirmReset, setConfirmReset] = useState(false);
  const masterDoc = useMemo(() => (job ? (JSON.parse(job.masterDoc) as BuilderDoc) : null), [job]);
  const [history, dispatch] = useReducer(historyReducer, build.doc, (json: string) =>
    startHistory(JSON.parse(json) as BuilderDoc),
  );
  // The doc as the server has it, to tell whether there is anything to save.
  const [savedJson, setSavedJson] = useState(build.doc);
  const [version, setVersion] = useState(build.savedAt ?? 'first');
  // The letter's PDF has its own versions: it changes when the letter or the look does.
  const [letterVersion, setLetterVersion] = useState('first');
  const [outOfDate, setOutOfDate] = useState(build.outOfDate);
  const profile = useMyProfile().data;
  const [view, setView] = useState<View>('edit');
  // On a phone the text and design tools start folded, so your resume is the first thing you see.
  const isPhone = useIsPhone();
  const [toolsOpen, setToolsOpen] = useState(false);
  const editRef = useRef<HTMLDivElement>(null);
  const doc = history.present;
  const json = JSON.stringify(doc);
  const unsaved = json !== savedJson;
  const { language } = build;
  const letterText = useJobCoverLetter(job?.jobId ?? '', !!job).data?.text ?? '';

  const change = useCallback((next: BuilderDoc, field: string | null) => {
    dispatch({ type: 'change', doc: next, field, at: Date.now() });
  }, []);

  const jobId = job?.jobId ?? null;
  const saveNow = useCallback(
    (text: string) => {
      const done = (saved: { savedAt: string | null }) => {
        setSavedJson(text);
        setOutOfDate(false);
        setVersion(saved.savedAt ?? String(Date.now()));
      };
      if (jobId) jobSave.mutate({ jobId, doc: text }, { onSuccess: done });
      else masterSave.mutate({ language, doc: text }, { onSuccess: done });
    },
    // `mutate` is stable; the whole mutation object changes on every state change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [language, jobId, jobSave.mutate, masterSave.mutate],
  );

  // Autosave: a second after the last change.
  useEffect(() => {
    if (!unsaved) return;
    const timer = setTimeout(() => {
      saveNow(json);
    }, AUTOSAVE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [json, unsaved, saveNow]);

  // Leaving with changes not saved yet asks first.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [unsaved]);

  // Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y) undo and redo the builder's changes, also inside a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        dispatch({ type: 'undo' });
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        dispatch({ type: 'redo' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // A new look makes a new PDF: the preview asks again.
  const lookSaved = useCallback(() => {
    setVersion(`look-${String(Date.now())}`);
    setLetterVersion(`look-${String(Date.now())}`);
  }, []);
  const letterSaved = useCallback(() => {
    setLetterVersion(`letter-${String(Date.now())}`);
  }, []);

  // A resume read again (the new upload, your AI chat's reply or My profile): Undo goes back.
  const readAgain = useCallback((read: ResumeBuild) => {
    dispatch({ type: 'reset', doc: JSON.parse(read.doc) as BuilderDoc });
    setSavedJson(read.doc);
    setOutOfDate(false);
    setVersion(read.savedAt ?? String(Date.now()));
  }, []);

  // Setup is a panel on the right of your own resume (?tab=files opens it).
  const openSetup = useCallback(() => {
    onTab('files');
  }, [onTab]);
  const closeSetup = useCallback(() => {
    onTab('edit');
  }, [onTab]);

  const sectionDrag = useDragSort('sections', (from, to) => {
    change({ ...doc, sections: move(doc.sections, from, to) }, null);
  });

  const status = save.isPending
    ? t('status.saving')
    : save.isError && unsaved
      ? t('status.failed')
      : unsaved
        ? t('status.unsaved')
        : t('status.saved');

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* Left: which resume and its setup. Right: saved, AI sort, undo, redo and the PDF. */}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="mr-auto min-w-0 space-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="sr-only">{t('title')}</h1>
            <ResumeSwitcher
              languages={job ? [language] : build.languages}
              language={language}
              {...(job ? { job } : {})}
              onLanguage={onLanguage}
              onOpen={(href) => {
                window.location.assign(href);
              }}
              {...(job ? {} : { onAdd: openSetup })}
            />
            {!job && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={tab === 'files'}
                onClick={openSetup}
                className={SMALL_BUTTON}
              >
                <Icon icon={Settings} size="xs" inline />
                {t('ribbon.setup')}
              </button>
            )}
            {job && (
              <Link href="/resume" className="text-sm text-brand-700 hover:underline">
                {t('job.openMaster')}
              </Link>
            )}
          </div>
          {!job && (
            <p className="hidden min-w-0 flex-wrap items-center gap-x-3 text-xs text-slate-600 sm:flex">
              <SetupSummary />
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            role="status"
            className={`text-sm font-medium ${
              save.isError && unsaved
                ? 'text-red-700'
                : unsaved || save.isPending
                  ? 'text-slate-600'
                  : 'text-emerald-700'
            }`}
          >
            {status}
          </span>
          {save.isError && unsaved && (
            <button
              type="button"
              className={SMALL_BUTTON}
              onClick={() => {
                saveNow(json);
              }}
            >
              {t('retry')}
            </button>
          )}
          {!job && (
            <SortWithAi
              language={language}
              onRead={readAgain}
              onUndo={() => {
                dispatch({ type: 'undo' });
              }}
            />
          )}
          <button
            type="button"
            className={SMALL_BUTTON}
            disabled={!history.past.length}
            aria-keyshortcuts="Control+Z"
            onClick={() => {
              dispatch({ type: 'undo' });
            }}
          >
            ↶ {t('undo')}
          </button>
          <button
            type="button"
            className={SMALL_BUTTON}
            disabled={!history.future.length}
            aria-keyshortcuts="Control+Shift+Z"
            onClick={() => {
              dispatch({ type: 'redo' });
            }}
          >
            ↷ {t('redo')}
          </button>
          {unsaved || save.isPending ? (
            <Tip text={t('downloadWait')}>
              <span
                aria-disabled
                className="cursor-not-allowed rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white opacity-50"
              >
                <Icon icon={Download} size="xs" inline />
                {t('download')}
              </span>
            </Tip>
          ) : (
            <a
              href={jobId ? jobResumeBuildPdfUrl(jobId, true) : resumeBuildPdfUrl(language, true)}
              className="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
            >
              <Icon icon={Download} size="xs" inline />
              {t('download')}
            </a>
          )}
        </div>
      </div>
      {save.isError && unsaved && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(save.error)}
        </p>
      )}

      {job ? (
        <StepBar steps={steps} current={tab} onSelect={onTab} />
      ) : (
        <>
          <PickDesign />
          {isPhone && (
            <button
              type="button"
              aria-expanded={toolsOpen}
              aria-controls="resume-tools"
              onClick={() => {
                setToolsOpen((was) => !was);
              }}
              className="flex h-11 w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
            >
              {t('ribbon.toggle')}
              <span aria-hidden className="text-slate-600">
                <Icon icon={toolsOpen ? ChevronUp : ChevronDown} size="xs" />
              </span>
            </button>
          )}
          {/* One row for the text and the look, on screen while you scroll. */}
          {(!isPhone || toolsOpen) && (
            <div
              id="resume-tools"
              role="group"
              aria-label={t('ribbon.label')}
              className="z-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 shadow-sm md:sticky md:top-2"
            >
              <FormatBar scope={editRef} bare />
              <span aria-hidden className="hidden h-6 w-px bg-slate-200 sm:block" />
              <div className="min-w-0 flex-1">
                <LookPanel onSaved={lookSaved} wide />
              </div>
            </div>
          )}
          {tab === 'files' && (
            <SidePanel
              title={t('ribbon.setupTitle')}
              note={t('ribbon.savesItself')}
              actions={<ResumeConfig />}
              closeLabel={t('ribbon.close')}
              onClose={closeSetup}
            >
              <ResumeFiles />
            </SidePanel>
          )}
        </>
      )}

      {job ? (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
          {confirmReset ? (
            <div
              role="alertdialog"
              aria-label={t('job.reset')}
              className="flex flex-wrap items-center gap-2"
            >
              <span className="flex-1 text-red-900">{t('job.resetConfirm')}</span>
              <button
                type="button"
                disabled={reset.isPending}
                className="rounded-md bg-red-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-60"
                onClick={() => {
                  reset.mutate(job.jobId, {
                    onSuccess: (fresh) => {
                      dispatch({ type: 'reset', doc: JSON.parse(fresh.doc) as BuilderDoc });
                      setSavedJson(fresh.doc);
                      setVersion(fresh.savedAt ?? String(Date.now()));
                      setConfirmReset(false);
                    },
                  });
                }}
              >
                {t('job.resetYes')}
              </button>
              <button
                type="button"
                className={SMALL_BUTTON}
                onClick={() => {
                  setConfirmReset(false);
                }}
              >
                {t('cancel')}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 text-slate-600">{t('job.copyNote')}</span>
              <button
                type="button"
                className={SMALL_BUTTON}
                onClick={() => {
                  setConfirmReset(true);
                }}
              >
                {t('job.reset')}
              </button>
            </div>
          )}
          {(reset.isError || copyToMaster.isError) && (
            <p role="alert" className="mt-1 text-sm text-red-700">
              {errorText(reset.error ?? copyToMaster.error)}
            </p>
          )}
        </div>
      ) : (
        <ReadAgain
          language={language}
          outOfDate={outOfDate}
          fileName={profile?.resumeLanguage === language ? profile.resumeFileName : null}
          onRead={readAgain}
          onKeep={() => {
            saveNow(json);
          }}
        />
      )}

      {/* Phones show one side at a time. */}
      {
        <div
          role="group"
          aria-label={t('view')}
          className="flex gap-1 rounded-lg bg-slate-100 p-1 lg:hidden"
        >
          {(['edit', 'preview'] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => {
                setView(id);
              }}
              className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium ${
                view === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(`views.${id}`)}
            </button>
          ))}
        </div>
      }

      <div className="grid gap-6 lg:grid-cols-2">
        <div
          id="builder-panel"
          className={`min-w-0 space-y-4 ${view === 'edit' ? '' : 'hidden lg:block'}`}
        >
          {/* Both tabs stay mounted, so a change waiting to be saved survives switching. */}
          {job && (
            <div hidden={tab !== 'look'}>
              <LookPanel onSaved={lookSaved} />
            </div>
          )}
          {job && tab === 'match' && (
            <JobMatchPanel
              jobId={job.jobId}
              doc={doc}
              onAddSkill={(term) => {
                change(addSkill(doc, term, presetTitle('skills', language)), null);
              }}
              onAddBullet={(text) => {
                change(addBullet(doc, text), null);
              }}
            />
          )}
          {job && tab === 'check' && (
            <>
              <CheckPanel jobId={job.jobId} version={version} />
              <DownloadCard
                href={jobResumeBuildPdfUrl(job.jobId, true)}
                waiting={unsaved || save.isPending}
              />
            </>
          )}
          {/* Stays mounted, so a letter change waiting to be saved survives switching tabs. */}
          {job && (
            <div hidden={tab !== 'letter'}>
              <LetterPanel jobId={job.jobId} onSaved={letterSaved} />
            </div>
          )}
          {/* Job match drops keywords into the sections, so it shows them too. */}
          {/* Your resume's content is always there, next to its toolbar. */}
          <div
            ref={editRef}
            hidden={!!job && tab !== 'edit' && tab !== 'match'}
            className="space-y-3"
          >
            <p className="text-xs text-slate-600">{t('intro')}</p>
            {job && <FormatBar scope={editRef} />}
            <HeaderCard doc={doc} onChange={change} />
            {doc.sections.map((section, index) => (
              <SectionCard
                key={section.id}
                section={section}
                index={index}
                count={doc.sections.length}
                profileLanguages={build.profileLanguages}
                gripProps={sectionDrag.grip(index)}
                rowProps={sectionDrag.row(index)}
                dropHere={sectionDrag.over === index}
                improve={{ jobId, language }}
                onChange={(next, field) => {
                  change(
                    updateSection(doc, section.id, () => next),
                    field,
                  );
                }}
                onMove={(to) => {
                  change({ ...doc, sections: move(doc.sections, index, to) }, null);
                }}
                onDuplicate={() => {
                  const copy = copySection(section, t('copyOf', { title: section.title }));
                  change({ ...doc, sections: insertAt(doc.sections, index + 1, copy) }, null);
                }}
                onDelete={() => {
                  change({ ...doc, sections: removeAt(doc.sections, index) }, null);
                }}
                {...(job && masterDoc
                  ? {
                      master: {
                        changed: sectionChanged(section, masterDoc),
                        busy: copyToMaster.isPending || unsaved,
                        onCopy: () => {
                          copyToMaster.mutate({ jobId: job.jobId, sectionId: section.id });
                        },
                      },
                    }
                  : {})}
              />
            ))}
            <AddSection
              language={language}
              onAdd={(preset) => {
                change(
                  {
                    ...doc,
                    sections: [...doc.sections, newSection(preset, presetTitle(preset, language))],
                  },
                  null,
                );
              }}
            />
          </div>
          {job && <StepNav steps={steps} current={tab} onSelect={onTab} />}
        </div>
        {
          <div className={`min-w-0 ${view === 'preview' ? '' : 'hidden lg:block'}`}>
            <div className="lg:sticky lg:top-4">
              <PdfPreview
                language={language}
                {...(jobId ? { jobId } : {})}
                version={tab === 'letter' ? letterVersion : version}
                maxPages={tab === 'letter' ? 1 : build.maxPages}
                letter={tab === 'letter'}
                enabled={letterText.trim() !== ''}
              />
            </div>
          </div>
        }
      </div>
    </div>
  );
}

/** "+ Add section": the usual sections, titled in the resume's language, or your own. */
function AddSection({
  language,
  onAdd,
}: {
  language: string;
  onAdd: (preset: SectionPreset) => void;
}) {
  const t = useTranslations('Resume');
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border-2 border-dashed border-slate-300 p-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
        }}
        className="w-full text-center text-sm font-semibold text-slate-600 hover:text-slate-900"
      >
        + {t('addSection')}
      </button>
      {open && (
        <ul className="mt-3 flex flex-wrap justify-center gap-1.5">
          {SECTION_PRESETS.map((preset) => (
            <li key={preset}>
              <button
                type="button"
                className={SMALL_BUTTON}
                onClick={() => {
                  onAdd(preset);
                  setOpen(false);
                }}
              >
                {preset === 'custom' ? t('preset.custom') : presetTitle(preset, language)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
