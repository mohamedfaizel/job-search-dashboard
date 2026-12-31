import type {
  AiProvider,
  MyPoolKey,
  ApiKey,
  MyDesign,
  GmailAccount,
  LanguageResume,
  MatcherResume,
  Profile,
  ResumeMatcherStatus,
  SavedAnswer,
  Story,
  StoryDraft,
  WordTemplate,
} from '@jobsearch/data';
import { API_URL, RESUME_UPLOAD_URL } from '@jobsearch/data';
import { http, HttpResponse } from 'msw';
import { graphql } from 'msw/graphql';
import { setupServer } from 'msw/node';

export const api = graphql.link(API_URL);

/** The test user's saved answers to Claude's questions. Tests start with none. */
export const savedAnswers: SavedAnswer[] = [];

/** The test user's story bank. Tests start with none. */
export const stories: Story[] = [];

/** Story ideas the app suggests. Tests start with none. */
export const storyDrafts: StoryDraft[] = [];

/** The free draft for a line: the line is the result. */
export const freeStoryDraft = (line: string): StoryDraft => ({
  line,
  title: line,
  situation: '',
  task: '',
  action: '',
  result: line,
  reflection: '',
  tags: [],
  missing: ['situation', 'task', 'action'],
  ai: false,
});

/** Requests made in the current test, so tests can check what was sent. */
export const requests: { operation: string; variables: Record<string, unknown> }[] = [];

export const STYLE = {
  resumeTemplate: 'classic',
  coverLetterLayout: 'auto',
  accentColor: '1F4E79',
  font: 'auto',
  showPhoto: false,
  hasPhoto: false,
  picked: true,
  myDesign: null as MyDesign | null,
  fontSize: null as number | null,
  margin: null as number | null,
  lineSpacing: 1,
  skillsStyle: 'index',
  skillsBold: true,
  headingStyle: 'auto',
  datesSide: 'auto',
  bulletStyle: 'dot',
  compact: false,
};

/** My design as the server has it; null until a test saves one. */
export const myDesign: { current: MyDesign | null } = { current: null };

export const SAVED_DESIGN: MyDesign = {
  font: 'serif',
  accent: '1E3A5F',
  nameSize: 'huge',
  nameStyle: 'caps',
  nameColour: 'accent',
  align: 'centre',
  headingStyle: 'bar',
  headingCase: 'upper',
  headingColour: 'black',
  dates: 'right',
  companyFirst: true,
  density: 'normal',
  skillsFirst: false,
  photo: false,
  twoColumns: true,
  fontName: 'Times',
  fontId: null,
};

export const PROFILE: Profile = {
  firstName: '',
  lastName: '',
  gender: '',
  dateOfBirth: '',
  nationality: '',
  employmentType: '',
  workplacePreference: '',
  drivingLicence: '',
  customFields: [],
  headline: 'Frontend engineer',
  targetRoles: ['Frontend Engineer', 'React Developer'],
  locations: ['Berlin', 'Remote'],
  skills: ['React', 'TypeScript'],
  keywords: ['accessibility'],
  languages: ['German A2', 'English C1'],
  yearsExperience: 4,
  linkedinUrl: 'https://www.linkedin.com/in/ada',
  githubUrl: null,
  websiteUrl: null,
  resumeText: 'Ada Lovelace\nFrontend engineer',
  resumeFileName: 'ada.pdf',
  resumeLanguage: 'en',
  otherResumes: [],
  phone: '+49 151 0000000',
  address: 'Berlin, Germany',
  workPermit: 'EU Blue Card',
  noticePeriod: '1 month',
  salaryExpectation: '',
  relocation: '',
  applicationNotes: '',
  achievements: '',
  resumeMaxPages: 2,
  keepMySections: false,
  notifyNewMatches: true,
  fillSavedAnswers: true,
  showStretches: true,
  matchFitMin: 60,
  briefingOn: true,
  briefingAt: '07:30',
  weeklyReport: true,
  mailAutoStatus: true,
  autoNoReply: true,
  resumeSuggestions: [],
  resumeReviewPrompt: '',
  updatedAt: '2026-10-27T08:00:00.000Z',
};

/** Resumes in other languages saved in the current test. */
export const otherResumes: LanguageResume[] = [];

/** Your Word master resume as a template; null until a test sets one. */
export const wordTemplate: { current: WordTemplate | null } = { current: null };
const withOthers = (): Profile => ({ ...PROFILE, otherResumes: [...otherResumes] });

/** What the API answers for a file it can't read. */
export const rejectUpload = http.post(RESUME_UPLOAD_URL, () => {
  requests.push({ operation: 'UploadResume', variables: { sent: true } });
  return HttpResponse.json(
    {
      statusCode: 400,
      message: 'Upload a PDF or Word (.docx) file',
      code: 'RESUME_FILE_TYPE',
      params: {},
    },
    { status: 400 },
  );
});

/** Resume-Matcher is running; the AI check (checkAi: true) reports a working key. */
export const RM_RUNNING: ResumeMatcherStatus = {
  configured: true,
  reachable: true,
  aiConfigured: null,
  aiHealthy: null,
  aiProvider: 'Claude',
  aiModel: 'claude-sonnet-5-5',
  message: 'Resume-Matcher is running.',
  error: null,
};

export const MATCHER_RESUME: MatcherResume = {
  state: 'NOT_SENT',
  fileName: null,
  syncedAt: null,
  message: "ada.pdf hasn't been sent to Resume-Matcher yet.",
  error: null,
};

/** The Gmail accounts connected in the current test, and whether the server has Google set up. */
export const gmail: {
  configured: boolean;
  accounts: GmailAccount[];
  found: number;
  /** The connected Google Calendar account, or null. */
  calendar: string | null;
  /** An admin turned Gmail sending on for this account. */
  sending: boolean;
} = {
  configured: true,
  accounts: [],
  found: 0,
  calendar: null,
  sending: false,
};

/** Settings › Gmail › job alert emails, in the current test. */
export const alertJobs = {
  on: false,
  skipped: 0,
  checkedAt: null as string | null,
  off: [] as string[],
};

const ALERT_SENDERS = [
  { board: 'stepstone', name: 'StepStone', jobs: 9 },
  { board: 'linkedin', name: 'LinkedIn', jobs: 6 },
];

/** Keys saved in Settings during the current test. */
export const apiKeys: ApiKey[] = [];

/** Where the fake user's Key pool request stands. */
export const poolKey: MyPoolKey = {
  state: 'NONE',
  requestedAt: null,
  note: null,
  askAgainAt: null,
  limit: 500,
  used: 0,
  poolEmpty: false,
  readyAt: null,
};

/** The AI the fake user picked in Settings. */
export const me: { aiProvider: AiProvider; aiBackup: AiProvider | null } = {
  aiProvider: 'ANTHROPIC',
  aiBackup: null,
};

/** Sends to Resume-Matcher made in the current test. */
export const syncs: number[] = [];

export const ME = {
  id: 'u1',
  email: 'ada@example.com',
  name: 'Ada King Lovelace',
  role: 'USER',
  locale: 'en',
};

/** Profile › Jobs I never want, as the test user saved it. */
export const skipRules: { words: string[]; skipGerman: boolean } = { words: [], skipGerman: true };

/** Your saved message templates; tests fill it. */
export const messageTemplates: { kind: string; language: string; body: string }[] = [];

export const server = setupServer(
  api.query('MessageTemplates', () =>
    HttpResponse.json({ data: { messageTemplates: [...messageTemplates] } }),
  ),
  api.mutation('SaveMessageTemplate', ({ variables }) => {
    requests.push({ operation: 'SaveMessageTemplate', variables });
    const input = variables['input'] as { kind: string; language: string; body: string };
    const at = messageTemplates.findIndex(
      (t) => t.kind === input.kind && t.language === input.language,
    );
    if (at >= 0) messageTemplates.splice(at, 1);
    if (input.body.trim()) messageTemplates.push({ ...input, body: input.body.trim() });
    return HttpResponse.json({ data: { saveMessageTemplate: [...messageTemplates] } });
  }),
  api.query('SkipRules', () => HttpResponse.json({ data: { skipRules: { ...skipRules } } })),
  api.mutation('SetSkipRules', ({ variables }) => {
    requests.push({ operation: 'SetSkipRules', variables });
    Object.assign(skipRules, variables['input']);
    return HttpResponse.json({ data: { setSkipRules: { ...skipRules } } });
  }),
  api.query('MyPoolKey', () => HttpResponse.json({ data: { myPoolKey: { ...poolKey } } })),
  api.mutation('RequestPoolKey', () => {
    requests.push({ operation: 'RequestPoolKey', variables: {} });
    // Like the server's auto-approve: a first request gets a key at once.
    Object.assign(poolKey, { state: 'APPROVED', used: 0 });
    return HttpResponse.json({ data: { requestPoolKey: { ...poolKey } } });
  }),
  api.mutation('CancelPoolKeyRequest', () => {
    requests.push({ operation: 'CancelPoolKeyRequest', variables: {} });
    Object.assign(poolKey, { state: 'NONE', requestedAt: null });
    return HttpResponse.json({ data: { cancelPoolKeyRequest: { ...poolKey } } });
  }),
  api.mutation('GivePoolKeyBack', () => {
    requests.push({ operation: 'GivePoolKeyBack', variables: {} });
    Object.assign(poolKey, { state: 'NONE' });
    return HttpResponse.json({ data: { givePoolKeyBack: { ...poolKey } } });
  }),
  api.query('MyApiKeys', () => HttpResponse.json({ data: { myApiKeys: [...apiKeys] } })),
  api.mutation('SaveApiKey', ({ variables }) => {
    requests.push({ operation: 'SaveApiKey', variables });
    const input = variables['input'] as { kind: ApiKey['kind']; value: string; model?: string };
    const saved: ApiKey = {
      kind: input.kind,
      last4: input.value.trim().slice(-4),
      model: input.model ?? null,
      credits: null,
      updatedAt: '2026-11-08T12:00:00.000Z',
    };
    apiKeys.splice(0, apiKeys.length, ...apiKeys.filter((k) => k.kind !== input.kind), saved);
    return HttpResponse.json({ data: { saveApiKey: saved } });
  }),
  api.mutation('DeleteApiKey', ({ variables }) => {
    requests.push({ operation: 'DeleteApiKey', variables });
    apiKeys.splice(0, apiKeys.length, ...apiKeys.filter((k) => k.kind !== variables['kind']));
    return HttpResponse.json({ data: { deleteApiKey: true } });
  }),
  api.mutation('TestApiKey', ({ variables }) => {
    requests.push({ operation: 'TestApiKey', variables });
    if (variables['kind'] !== 'JOBHUNTER') {
      return HttpResponse.json({ data: { testApiKey: { ok: true, credits: null, error: null } } });
    }
    for (const key of apiKeys) key.credits = 412;
    return HttpResponse.json({ data: { testApiKey: { ok: true, credits: 412, error: null } } });
  }),
  api.mutation('SetApiKeyLimit', ({ variables }) => {
    requests.push({ operation: 'SetApiKeyLimit', variables });
    const input = variables['input'] as { kind: string; limit: number | null };
    const key = apiKeys.find((k) => k.kind === input.kind);
    if (key) Object.assign(key, { monthlyLimit: input.limit ?? 200, limitReached: false });
    return HttpResponse.json({ data: { setApiKeyLimit: key } });
  }),
  api.mutation('SetApiKeyModel', ({ variables }) => {
    requests.push({ operation: 'SetApiKeyModel', variables });
    const key = apiKeys.find((k) => k.kind === variables['kind']);
    if (key) key.model = (variables['model'] as string | null) ?? null;
    return HttpResponse.json({ data: { setApiKeyModel: key } });
  }),
  api.mutation('SetAiProvider', ({ variables }) => {
    requests.push({ operation: 'SetAiProvider', variables });
    me.aiProvider = variables['provider'] as typeof me.aiProvider;
    return HttpResponse.json({ data: { setAiProvider: { ...ME, ...me } } });
  }),
  api.mutation('SetAiBackup', ({ variables }) => {
    requests.push({ operation: 'SetAiBackup', variables });
    me.aiBackup = (variables['provider'] as AiProvider | null) ?? null;
    return HttpResponse.json({ data: { setAiBackup: { ...ME, ...me } } });
  }),
  api.mutation('UpdateNotificationSettings', ({ variables }) => {
    requests.push({ operation: 'UpdateNotificationSettings', variables });
    const input = variables['input'] as Partial<Profile>;
    return HttpResponse.json({ data: { updateNotificationSettings: { ...PROFILE, ...input } } });
  }),
  api.mutation('SetMailAutoStatus', ({ variables }) => {
    requests.push({ operation: 'SetMailAutoStatus', variables });
    return HttpResponse.json({ data: { setMailAutoStatus: variables['on'] } });
  }),
  api.mutation('SetBriefing', ({ variables }) => {
    requests.push({ operation: 'SetBriefing', variables });
    return HttpResponse.json({ data: { setBriefing: true } });
  }),
  api.mutation('SetAutoNoReply', ({ variables }) => {
    requests.push({ operation: 'SetAutoNoReply', variables });
    return HttpResponse.json({ data: { setAutoNoReply: variables['on'] } });
  }),
  api.mutation('StopGmailDrafts', ({ variables }) => {
    requests.push({ operation: 'StopGmailDrafts', variables });
    for (const account of gmail.accounts) {
      if (account.id === variables['id']) account.draftGrantedAt = null;
    }
    return HttpResponse.json({ data: { stopGmailDrafts: true } });
  }),
  api.mutation('SetWeeklyReport', ({ variables }) => {
    requests.push({ operation: 'SetWeeklyReport', variables });
    return HttpResponse.json({ data: { setWeeklyReport: true } });
  }),
  api.query('GoogleCalendar', () =>
    HttpResponse.json({
      data: {
        googleCalendar: {
          configured: gmail.configured,
          email: gmail.calendar,
          lastError: null,
        },
      },
    }),
  ),
  api.mutation('DisconnectGoogleCalendar', () => {
    requests.push({ operation: 'DisconnectGoogleCalendar', variables: {} });
    gmail.calendar = null;
    return HttpResponse.json({ data: { disconnectGoogleCalendar: true } });
  }),
  api.query('AlertJobs', () =>
    HttpResponse.json({
      data: {
        alertJobs: {
          on: alertJobs.on,
          chromeReminder: true,
          skipped: alertJobs.skipped,
          checkedAt: alertJobs.checkedAt,
          senders: ALERT_SENDERS.map((sender) => ({
            ...sender,
            on: !alertJobs.off.includes(sender.board),
          })),
        },
      },
    }),
  ),
  api.mutation('SetAlertJobs', ({ variables }) => {
    requests.push({ operation: 'SetAlertJobs', variables });
    alertJobs.on = variables['on'] as boolean;
    return HttpResponse.json({ data: { setAlertJobs: alertJobs.on } });
  }),
  api.mutation('SetAlertChromeReminder', ({ variables }) => {
    requests.push({ operation: 'SetAlertChromeReminder', variables });
    return HttpResponse.json({ data: { setAlertChromeReminder: variables['on'] } });
  }),
  api.mutation('SetAlertSender', ({ variables }) => {
    requests.push({ operation: 'SetAlertSender', variables });
    const board = variables['board'] as string;
    alertJobs.off = alertJobs.off.filter((name) => name !== board);
    if (!variables['on']) alertJobs.off.push(board);
    return HttpResponse.json({ data: { setAlertSender: variables['on'] } });
  }),
  api.mutation('CheckAlertEmails', () => {
    alertJobs.checkedAt = '2026-11-03T12:00:00.000Z';
    return HttpResponse.json({
      data: {
        checkAlertEmails: { mails: 3, added: 5, completed: 4, skipped: 1, warnings: [] },
      },
    });
  }),
  api.query('GmailStatus', () =>
    HttpResponse.json({
      data: { gmailStatus: { configured: gmail.configured, accounts: gmail.accounts } },
    }),
  ),
  api.mutation('SyncGmail', () => {
    for (const account of gmail.accounts) account.lastSyncAt = '2026-11-03T12:00:00.000Z';
    return HttpResponse.json({
      data: {
        syncGmail: {
          accounts: gmail.accounts.length,
          suggestions: gmail.found,
          moved: 0,
          warnings: [],
        },
      },
    });
  }),
  api.query('GmailSending', () =>
    HttpResponse.json({
      data: { gmailSending: { enabled: gmail.sending, leftToday: 17, dailyLimit: 20 } },
    }),
  ),
  api.mutation('StopGmailSending', ({ variables }) => {
    requests.push({ operation: 'StopGmailSending', variables });
    for (const account of gmail.accounts) {
      if (account.id === variables['id']) account.sendGrantedAt = null;
    }
    return HttpResponse.json({ data: { stopGmailSending: true } });
  }),
  api.mutation('DisconnectGmail', ({ variables }) => {
    requests.push({ operation: 'DisconnectGmail', variables });
    gmail.accounts = gmail.accounts.filter((account) => account.id !== variables['id']);
    return HttpResponse.json({ data: { disconnectGmail: true } });
  }),
  api.mutation('FinishOnboarding', () => {
    requests.push({ operation: 'FinishOnboarding', variables: {} });
    return HttpResponse.json({
      data: { finishOnboarding: { ...ME, ...me, onboarded: true } },
    });
  }),
  // People Intelligence is off unless a test turns it on.
  api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: false } })),
  api.query('Me', () =>
    HttpResponse.json({
      data: {
        me: { ...ME, ...me },
      },
    }),
  ),
  api.query('MyMatcherResume', () =>
    HttpResponse.json({ data: { myMatcherResume: MATCHER_RESUME } }),
  ),
  api.mutation('SyncResumeToMatcher', () => {
    syncs.push(Date.now());
    return HttpResponse.json({
      data: {
        syncResumeToMatcher: {
          state: 'READY',
          fileName: 'ada.pdf',
          syncedAt: '2026-10-27T20:00:00.000Z',
          message: 'Resume-Matcher has read ada.pdf. Jobs will be matched against it.',
        },
      },
    });
  }),
  api.query('ResumeMatcherStatus', ({ variables }) => {
    const status = variables['checkAi']
      ? {
          ...RM_RUNNING,
          aiConfigured: true,
          aiHealthy: true,
          message: 'Resume-Matcher is running and Claude answered.',
        }
      : RM_RUNNING;
    return HttpResponse.json({ data: { resumeMatcherStatus: status } });
  }),
  api.query('DocumentStyle', () =>
    HttpResponse.json({
      data: {
        documentStyle: myDesign.current
          ? { ...STYLE, resumeTemplate: 'resume', myDesign: myDesign.current }
          : STYLE,
      },
    }),
  ),
  api.mutation('SaveMyDesign', ({ variables }) => {
    requests.push({ operation: 'SaveMyDesign', variables });
    myDesign.current = SAVED_DESIGN;
    return HttpResponse.json({
      data: { saveMyDesign: { ...STYLE, resumeTemplate: 'design', myDesign: SAVED_DESIGN } },
    });
  }),
  api.mutation('ReadResumeLook', () => {
    requests.push({ operation: 'ReadResumeLook', variables: {} });
    myDesign.current = SAVED_DESIGN;
    return HttpResponse.json({
      data: { readResumeLook: { ...STYLE, resumeTemplate: 'resume', myDesign: SAVED_DESIGN } },
    });
  }),
  api.mutation('DeleteMyDesign', () => {
    requests.push({ operation: 'DeleteMyDesign', variables: {} });
    myDesign.current = null;
    return HttpResponse.json({ data: { deleteMyDesign: STYLE } });
  }),
  api.query('DocumentTemplates', () =>
    HttpResponse.json({
      data: {
        documentTemplates: {
          resumeTemplates: [
            // My resume: your Word file, the look read from your PDF, or Classic without either.
            {
              id: 'resume',
              name: 'My resume',
              description: 'Your look.',
              fontSize: myDesign.current ? 10 : 11,
              margin: myDesign.current ? 15 : 20,
              fontName: wordTemplate.current ? null : 'Pagella',
              available: !!wordTemplate.current || !!myDesign.current,
            },
            {
              id: 'classic',
              name: 'Classic',
              description: 'Serif.',
              fontSize: 11,
              margin: 20,
              fontName: 'Pagella',
            },
            {
              id: 'modern',
              name: 'Modern',
              description: 'Sans.',
              fontSize: 11,
              margin: 19,
              fontName: 'Heros',
            },
            {
              id: 'compact',
              name: 'Compact',
              description: 'Small.',
              fontSize: 10,
              margin: 15,
              fontName: 'Heros',
            },
          ],
          myResume: {
            source: wordTemplate.current ? 'word' : myDesign.current ? 'pdf' : 'none',
            fileName: wordTemplate.current?.fileName ?? (myDesign.current ? 'ada.pdf' : null),
          },
          coverLetterLayouts: [
            { id: 'auto', name: 'Automatic', description: 'DIN for German.' },
            { id: 'din', name: 'DIN 5008', description: 'German standard.' },
            { id: 'modern', name: 'Modern', description: 'Header.' },
          ],
          wordTemplate: wordTemplate.current,
          designPrompt: 'I attached my resume. Describe its design as JSON.',
          rendererConfigured: true,
          rendererAvailable: false,
        },
      },
    }),
  ),
  api.mutation('UpdateDocumentStyle', ({ variables }) => {
    requests.push({ operation: 'UpdateDocumentStyle', variables });
    const { designAccent, ...input } = variables['input'] as { designAccent?: string | null };
    // Like the API: a colour for My design is saved into My design.
    if (designAccent && myDesign.current)
      myDesign.current = { ...myDesign.current, accent: designAccent };
    return HttpResponse.json({
      data: { updateDocumentStyle: { ...STYLE, ...input, myDesign: myDesign.current } },
    });
  }),
  api.query('SavedAnswers', () => HttpResponse.json({ data: { savedAnswers: [...savedAnswers] } })),
  api.mutation('SaveAnswer', ({ variables }) => {
    requests.push({ operation: 'SaveAnswer', variables });
    const question = variables['question'] as string;
    const row: SavedAnswer = {
      id: savedAnswers.find((a) => a.question === question)?.id ?? savedAnswers.length + 1,
      question,
      answer: variables['answer'] as string,
      updatedAt: '2026-11-05T12:00:00.000Z',
    };
    savedAnswers.splice(
      0,
      savedAnswers.length,
      ...savedAnswers.filter((a) => a.question !== question),
      row,
    );
    return HttpResponse.json({ data: { saveAnswer: row } });
  }),
  api.mutation('DeleteSavedAnswer', ({ variables }) => {
    requests.push({ operation: 'DeleteSavedAnswer', variables });
    const rest = savedAnswers.filter((a) => a.id !== variables['id']);
    savedAnswers.splice(0, savedAnswers.length, ...rest);
    return HttpResponse.json({ data: { deleteSavedAnswer: variables['id'] } });
  }),
  api.query('Stories', () => HttpResponse.json({ data: { stories: [...stories] } })),
  api.query('StoryDrafts', ({ variables }) => {
    const dismissed = (variables['dismissed'] as string[] | undefined) ?? [];
    const key = (line: string) =>
      line
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    return HttpResponse.json({
      data: { storyDrafts: storyDrafts.filter((d) => !dismissed.includes(key(d.line))) },
    });
  }),
  api.mutation('DraftStory', ({ variables }) => {
    requests.push({ operation: 'DraftStory', variables });
    return HttpResponse.json({ data: { draftStory: freeStoryDraft(variables['line'] as string) } });
  }),
  api.mutation('SaveStory', ({ variables }) => {
    requests.push({ operation: 'SaveStory', variables });
    const input = variables['input'] as Omit<Story, 'updatedAt' | 'id'> & { id?: number };
    if (!input.title.trim()) {
      return HttpResponse.json({
        errors: [
          {
            message: 'no title',
            extensions: {
              apiCode: 'STORY_INVALID',
              apiParams: { title: 120, part: 2000, tags: 10 },
            },
          },
        ],
      });
    }
    const row: Story = {
      ...input,
      id: input.id ?? stories.length + 1,
      updatedAt: '2026-11-09T12:00:00.000Z',
    };
    stories.splice(0, stories.length, row, ...stories.filter((x) => x.id !== row.id));
    return HttpResponse.json({ data: { saveStory: row } });
  }),
  api.mutation('DeleteStory', ({ variables }) => {
    requests.push({ operation: 'DeleteStory', variables });
    stories.splice(0, stories.length, ...stories.filter((x) => x.id !== variables['id']));
    return HttpResponse.json({ data: { deleteStory: variables['id'] } });
  }),
  api.query('MyProfile', () => HttpResponse.json({ data: { myProfile: withOthers() } })),
  api.mutation('SaveLanguageResume', ({ variables }) => {
    requests.push({ operation: 'SaveLanguageResume', variables });
    const language = variables['language'] as string;
    const kept = otherResumes.filter((r) => r.language !== language);
    otherResumes.splice(0, otherResumes.length, ...kept, {
      language,
      text: variables['text'] as string,
      fileName: null,
      updatedAt: '2026-10-31T10:00:00.000Z',
    });
    return HttpResponse.json({ data: { saveLanguageResume: withOthers() } });
  }),
  api.mutation('DeleteLanguageResume', ({ variables }) => {
    requests.push({ operation: 'DeleteLanguageResume', variables });
    const kept = otherResumes.filter((r) => r.language !== variables['language']);
    otherResumes.splice(0, otherResumes.length, ...kept);
    return HttpResponse.json({ data: { deleteLanguageResume: withOthers() } });
  }),
  api.query('TranslationPrompt', ({ variables }) => {
    requests.push({ operation: 'TranslationPrompt', variables });
    return HttpResponse.json({
      data: {
        translationPrompt: `Please translate my resume into ${String(variables['language'])}`,
      },
    });
  }),
  api.mutation('UpdateProfile', ({ variables }) => {
    requests.push({ operation: 'UpdateProfile', variables });
    const input = variables['input'] as Partial<Profile>;
    return HttpResponse.json({ data: { updateProfile: { ...PROFILE, ...input } } });
  }),
  // A resume file in another language, e.g. /profile/resume/de. Saved straight away.
  http.post(`${RESUME_UPLOAD_URL}/:language`, ({ params }) => {
    const language = params['language'] as string;
    requests.push({ operation: 'UploadLanguageResume', variables: { language } });
    const kept = otherResumes.filter((r) => r.language !== language);
    otherResumes.splice(0, otherResumes.length, ...kept, {
      language,
      text: 'Ada Lovelace\nEntwicklerin',
      fileName: 'lebenslauf.pdf',
      updatedAt: '2026-11-01T10:00:00.000Z',
    });
    return HttpResponse.json(withOthers(), { status: 201 });
  }),
  http.post(RESUME_UPLOAD_URL, ({ request }) => {
    // jsdom's File and FormData don't survive Node's fetch intact (the name is lost, and on
    // Node 24 reading the body aborts), so check the request is multipart without parsing it.
    const sent = request.headers.get('content-type')?.startsWith('multipart/form-data') ?? false;
    requests.push({ operation: 'UploadResume', variables: { sent } });
    return HttpResponse.json(
      { ...PROFILE, resumeFileName: 'new cv.pdf', resumeText: 'Text from the PDF' },
      { status: 201 },
    );
  }),
);
