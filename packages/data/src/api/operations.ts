// GraphQL documents. The operation names (JobsPage, CreateJob…) also identify requests in
// the browser's network tab and in MSW test handlers.

const JOB_FIELDS = /* GraphQL */ `
  fragment JobFields on Job {
    id
    source
    title
    company {
      id
      name
      logoUrl
    }
    url
    postedAt
    seniority
    jobFunction
    skills
    city
    countryCode
    language
    salaryMinUsd
    salaryMaxUsd
    salaryEstimated
    provider
    alsoOn
    hasAd
    germanLevel
    workplace
    visa
    industry
    postingStatus
    checkedAt
    lastCheck
    checkReason
    applicationStatus
    matchStatus
    matchScore
    fitScore
    fitEstimate
    applyScore
    skipReason
    createdAt
  }
`;

export const JOBS_PAGE = /* GraphQL */ `
  query JobsPage($filter: JobFilterInput, $sort: JobSortInput, $page: Int!, $pageSize: Int!) {
    jobsPage(filter: $filter, sort: $sort, page: $page, pageSize: $pageSize) {
      total
      page
      pageSize
      items {
        ...JobFields
      }
    }
  }
  ${JOB_FIELDS}
`;

/** One job by id, for opening a job that isn't on the current page (e.g. from the Apply queue). */
export const JOB = /* GraphQL */ `
  query Job($id: ID!) {
    job(id: $id) {
      ...JobFields
      description
    }
  }
  ${JOB_FIELDS}
`;

/** Only a job's ad text: table pages leave it out, and the popup loads it when it opens. */
export const JOB_AD = /* GraphQL */ `
  query JobAd($id: ID!) {
    job(id: $id) {
      id
      description
    }
  }
`;

export const MY_APPLICATIONS = /* GraphQL */ `
  query MyApplications {
    myApplications {
      status
      updatedAt
      followedUpAt
      followUpDue
      job {
        ...JobFields
      }
    }
  }
  ${JOB_FIELDS}
`;

export const JOB_FILTER_OPTIONS = /* GraphQL */ `
  query JobFilterOptions {
    jobFilterOptions {
      companies
      seniorities
      jobFunctions
      skills
      cities
      countryCodes
      languages
      providers
      industries
    }
  }
`;

export const CREATE_JOB = /* GraphQL */ `
  mutation CreateJob($input: CreateJobInput!) {
    createJob(input: $input) {
      ...JobFields
    }
  }
  ${JOB_FIELDS}
`;

export const UPDATE_JOB_STATUS = /* GraphQL */ `
  mutation UpdateJobStatus($id: ID!, $status: ApplicationStatus!) {
    updateJobStatus(id: $id, status: $status) {
      id
      applicationStatus
    }
  }
`;

/** Opens the job's link to see if it is still open. Returns the job with the answer. */
export const CHECK_JOB_STILL_OPEN = /* GraphQL */ `
  mutation CheckJobStillOpen($id: ID!) {
    checkJobStillOpen(id: $id) {
      ...JobFields
    }
  }
  ${JOB_FIELDS}
`;

/** Says you followed up on an application. Returns your whole tracker. */
export const MARK_FOLLOWED_UP = /* GraphQL */ `
  mutation MarkFollowedUp($jobId: ID!) {
    markFollowedUp(jobId: $jobId) {
      status
      updatedAt
      followedUpAt
      followUpDue
      job {
        ...JobFields
      }
    }
  }
  ${JOB_FIELDS}
`;

export const HIDE_JOB = /* GraphQL */ `
  mutation HideJob($id: ID!) {
    hideJob(id: $id)
  }
`;

export const UNHIDE_JOB = /* GraphQL */ `
  mutation UnhideJob($id: ID!) {
    unhideJob(id: $id)
  }
`;

export const HIDDEN_JOB_COUNT = /* GraphQL */ `
  query HiddenJobCount {
    hiddenJobCount
  }
`;

const SYNC_RESULT_FIELDS = /* GraphQL */ `
  pages
  fetched
  created
  updated
  totalAvailable
  hasMore
  creditsRemaining
  creditsCharged
  jobsAlreadyPaid
  newSince
  resumed
  warnings
  merged
  bySource {
    source
    fetched
    created
    merged
    skipped
    hasMore
  }
`;

export const SYNC_JOBS = /* GraphQL */ `
  mutation SyncJobs($input: SyncJobsInput!) {
    syncJobs(input: $input) {
      ${SYNC_RESULT_FIELDS}
    }
  }
`;

const SYNC_RUN_FIELDS = /* GraphQL */ `
  id
  startedAt
  finishedAt
  complete
  fetched
  created
  updated
  creditsCharged
  jobsAlreadyPaid
  savedSearchId
  savedSearchName
  scheduled
  summary
  source
  boards
  canContinue
`;

const SAVED_SEARCH_FIELDS = /* GraphQL */ `
  id
  name
  source
  extraSources
  boards
  titles
  skills
  countryCodes
  locations
  languages
  skipFluentGerman
  remoteOnly
  excludeTitles
  employmentTypes
  minSalaryEur
  maxAgeDays
  pageSize
  maxPages
  onlyNew
  schedule
  runAt
  nextRunAt
  scheduleNote
  autopilot
  autoQueueFitMin
  autoQueueNeedsVisa
  autoHideFitBelow
  autoQueueMaxPerDay
  autoKits
  kitScoreTarget
  kitUseMaster
  kitMasterMin
  kitWriteResume
  kitWriteCover
  kitWriteAnswers
  kitRewrite
  lastKitRun {
    kits
    costCents
    savedPercent
    currency
  }
  createdAt
  lastRun {
    ${SYNC_RUN_FIELDS}
  }
`;

export const SAVED_SEARCHES = /* GraphQL */ `
  query SavedSearches {
    savedSearches {
      ${SAVED_SEARCH_FIELDS}
    }
  }
`;

export const SYNC_RUNS = /* GraphQL */ `
  query SyncRuns($limit: Int) {
    syncRuns(limit: $limit) {
      ${SYNC_RUN_FIELDS}
    }
  }
`;

export const CREATE_SAVED_SEARCH = /* GraphQL */ `
  mutation CreateSavedSearch($input: SavedSearchInput!) {
    createSavedSearch(input: $input) {
      ${SAVED_SEARCH_FIELDS}
    }
  }
`;

export const UPDATE_SAVED_SEARCH = /* GraphQL */ `
  mutation UpdateSavedSearch($id: Int!, $input: SavedSearchInput!) {
    updateSavedSearch(id: $id, input: $input) {
      ${SAVED_SEARCH_FIELDS}
    }
  }
`;

export const DELETE_SAVED_SEARCH = /* GraphQL */ `
  mutation DeleteSavedSearch($id: Int!) {
    deleteSavedSearch(id: $id)
  }
`;

export const RUN_SAVED_SEARCH = /* GraphQL */ `
  mutation RunSavedSearch($id: Int!, $resume: Boolean) {
    runSavedSearch(id: $id, resume: $resume) {
      ${SYNC_RESULT_FIELDS}
    }
  }
`;

export const CONTINUE_IMPORT = /* GraphQL */ `
  mutation ContinueImport($runId: Int!) {
    continueImport(runId: $runId) {
      ${SYNC_RESULT_FIELDS}
    }
  }
`;

export const SET_SAVED_SEARCH_SCHEDULE = /* GraphQL */ `
  mutation SetSavedSearchSchedule($id: Int!, $input: ScheduleInput!) {
    setSavedSearchSchedule(id: $id, input: $input) {
      ${SAVED_SEARCH_FIELDS}
    }
  }
`;

export const SET_SAVED_SEARCH_AUTOPILOT = /* GraphQL */ `
  mutation SetSavedSearchAutopilot($id: Int!, $input: AutopilotInput!) {
    setSavedSearchAutopilot(id: $id, input: $input) {
      ${SAVED_SEARCH_FIELDS}
    }
  }
`;

export const SET_KIT_WRITES = /* GraphQL */ `
  mutation SetKitWrites($cover: Boolean, $answers: Boolean) {
    setKitWrites(cover: $cover, answers: $answers) {
      ${SAVED_SEARCH_FIELDS}
    }
  }
`;

export const UNDO_AUTOPILOT = /* GraphQL */ `
  mutation UndoAutopilot($notificationId: Int!) {
    undoAutopilot(notificationId: $notificationId)
  }
`;

export const UNDO_MAIL_AUTO = /* GraphQL */ `
  mutation UndoMailAuto($notificationId: Int!) {
    undoMailAuto(notificationId: $notificationId)
  }
`;

export const SET_MAIL_AUTO_STATUS = /* GraphQL */ `
  mutation SetMailAutoStatus($on: Boolean!) {
    setMailAutoStatus(on: $on)
  }
`;

export const KIT_RUN = /* GraphQL */ `
  query KitRun {
    kitRun {
      running
      total
      done
      written
      failed
      reason
      startedAt
      jobId
      usedMaster
      belowTarget
      costCents
      currency
      savedPercent
    }
  }
`;

export const WRITE_COVER_LETTER = /* GraphQL */ `
  mutation WriteCoverLetter($jobId: ID!) {
    writeCoverLetter(jobId: $jobId)
  }
`;

export const WRITE_APPLY_QUEUE_KITS = /* GraphQL */ `
  mutation WriteApplyQueueKits($input: QueueKitsInput!) {
    writeApplyQueueKits(input: $input) {
      running
      total
      done
      written
      failed
      reason
      startedAt
      jobId
      usedMaster
      belowTarget
      costCents
      currency
      savedPercent
    }
  }
`;

export const SET_BRIEFING = /* GraphQL */ `
  mutation SetBriefing($input: BriefingInput!) {
    setBriefing(input: $input)
  }
`;

export const SET_WEEKLY_REPORT = /* GraphQL */ `
  mutation SetWeeklyReport($on: Boolean!) {
    setWeeklyReport(on: $on)
  }
`;

export const REGISTER_PUSH_TOKEN = /* GraphQL */ `
  mutation RegisterPushToken($token: String!) {
    registerPushToken(token: $token)
  }
`;

export const UNREGISTER_PUSH_TOKEN = /* GraphQL */ `
  mutation UnregisterPushToken($token: String!) {
    unregisterPushToken(token: $token)
  }
`;

export const IMPORT_BUDGET = /* GraphQL */ `
  query ImportBudget {
    importBudget {
      used
      cap
    }
  }
`;

const USER_FIELDS = /* GraphQL */ `
  id
  email
  name
  role
  locale
  aiProvider
  aiBackup
  onboarded
`;

export const FINISH_ONBOARDING = /* GraphQL */ `
  mutation FinishOnboarding {
    finishOnboarding {
      ${USER_FIELDS}
    }
  }
`;

export const SET_LOCALE = /* GraphQL */ `
  mutation SetLocale($locale: String!) {
    setLocale(locale: $locale) {
      ${USER_FIELDS}
    }
  }
`;

export const ME = /* GraphQL */ `
  query Me {
    me {
      ${USER_FIELDS}
    }
  }
`;

/** A login step: logged in (user), or a code to type next with its ticket. */
const STEP_FIELDS = /* GraphQL */ `
  next
  ticket
  sentTo
  resendIn
  user {
    ${USER_FIELDS}
  }
`;

export const SIGN_UP = /* GraphQL */ `
  mutation SignUp($input: SignUpInput!) {
    signUp(input: $input) {
      ${STEP_FIELDS}
    }
  }
`;

export const LOG_IN = /* GraphQL */ `
  mutation LogIn($input: LogInInput!) {
    logIn(input: $input) {
      ${STEP_FIELDS}
    }
  }
`;

export const CONFIRM_EMAIL_CODE = /* GraphQL */ `
  mutation ConfirmEmailCode($ticket: String!, $code: String!) {
    confirmEmailCode(ticket: $ticket, code: $code) {
      ${STEP_FIELDS}
    }
  }
`;

export const CONFIRM_TWO_STEP_CODE = /* GraphQL */ `
  mutation ConfirmTwoStepCode($ticket: String!, $code: String!) {
    confirmTwoStepCode(ticket: $ticket, code: $code) {
      ${STEP_FIELDS}
    }
  }
`;

export const RESEND_EMAIL_CODE = /* GraphQL */ `
  mutation ResendEmailCode($ticket: String!) {
    resendEmailCode(ticket: $ticket) {
      ${STEP_FIELDS}
    }
  }
`;

export const GOOGLE_LOG_IN_URL = /* GraphQL */ `
  query GoogleLogInUrl($app: Boolean!, $invite: String) {
    googleLogInUrl(app: $app, invite: $invite) {
      url
    }
  }
`;

export const GOOGLE_LOG_IN = /* GraphQL */ `
  mutation GoogleLogIn($code: String!, $state: String!) {
    googleLogIn(code: $code, state: $state) {
      ${STEP_FIELDS}
    }
  }
`;

export const TWO_STEP_STATUS = /* GraphQL */ `
  query TwoStepStatus {
    twoStepStatus {
      on
      since
      backupLeft
    }
  }
`;

export const START_TWO_STEP = /* GraphQL */ `
  mutation StartTwoStep {
    startTwoStep {
      secret
      link
      qrSvg
    }
  }
`;

export const CONFIRM_TWO_STEP = /* GraphQL */ `
  mutation ConfirmTwoStep($code: String!) {
    confirmTwoStep(code: $code)
  }
`;

export const STOP_TWO_STEP = /* GraphQL */ `
  mutation StopTwoStep($code: String!) {
    stopTwoStep(code: $code)
  }
`;

export const LOG_OUT = /* GraphQL */ `
  mutation LogOut {
    logOut
  }
`;

const PROFILE_FIELDS = /* GraphQL */ `
  firstName
  lastName
  gender
  dateOfBirth
  nationality
  headline
  targetRoles
  locations
  skills
  keywords
  languages
  yearsExperience
  linkedinUrl
  githubUrl
  websiteUrl
  resumeText
  resumeFileName
  resumeLanguage
  otherResumes {
    language
    text
    fileName
    updatedAt
  }
  phone
  address
  workPermit
  noticePeriod
  salaryExpectation
  relocation
  employmentType
  workplacePreference
  drivingLicence
  applicationNotes
  achievements
  resumeMaxPages
  keepMySections
  notifyNewMatches
  fillSavedAnswers
  showStretches
  matchFitMin
  briefingOn
  briefingAt
  weeklyReport
  mailAutoStatus
  autoNoReply
  resumeSuggestions {
    code
    detail
  }
  resumeReviewPrompt
  customFields {
    label
    value
  }
  updatedAt
`;

export const MY_PROFILE = /* GraphQL */ `
  query MyProfile {
    myProfile {
      ${PROFILE_FIELDS}
    }
  }
`;

export const SAVE_LANGUAGE_RESUME = /* GraphQL */ `
  mutation SaveLanguageResume($language: String!, $text: String!) {
    saveLanguageResume(language: $language, text: $text) {
      ${PROFILE_FIELDS}
    }
  }
`;

export const DELETE_LANGUAGE_RESUME = /* GraphQL */ `
  mutation DeleteLanguageResume($language: String!) {
    deleteLanguageResume(language: $language) {
      ${PROFILE_FIELDS}
    }
  }
`;

export const TRANSLATION_PROMPT = /* GraphQL */ `
  query TranslationPrompt($language: String!) {
    translationPrompt(language: $language)
  }
`;

export const UPDATE_PROFILE = /* GraphQL */ `
  mutation UpdateProfile($input: ProfileInput!) {
    updateProfile(input: $input) {
      ${PROFILE_FIELDS}
    }
  }
`;

export const RESUME_MATCHER_STATUS = /* GraphQL */ `
  query ResumeMatcherStatus($checkAi: Boolean) {
    resumeMatcherStatus(checkAi: $checkAi) {
      configured
      reachable
      aiConfigured
      aiHealthy
      aiProvider
      aiModel
      message
      error
    }
  }
`;

const MATCHER_RESUME_FIELDS = /* GraphQL */ `
  state
  fileName
  syncedAt
  message
  error
`;

export const MY_MATCHER_RESUME = /* GraphQL */ `
  query MyMatcherResume {
    myMatcherResume {
      ${MATCHER_RESUME_FIELDS}
    }
  }
`;

export const SYNC_RESUME_TO_MATCHER = /* GraphQL */ `
  mutation SyncResumeToMatcher {
    syncResumeToMatcher {
      ${MATCHER_RESUME_FIELDS}
    }
  }
`;

const JOB_MATCH_FIELDS = /* GraphQL */ `
  fragment JobMatchFields on JobMatch {
    jobId
    status
    error
    score
    keywordMatchBefore
    keywordMatch
    skillsCoverage
    titleMatch
    sectionCompleteness
    dateConsistency
    missingKeywords
    injectableKeywords
    recommendations
    resumeFileName
    startedAt
    finishedAt
    outdated
  }
`;

export const JOB_MATCH = /* GraphQL */ `
  query JobMatch($jobId: ID!) {
    jobMatch(jobId: $jobId) {
      ...JobMatchFields
    }
  }
  ${JOB_MATCH_FIELDS}
`;

export const MATCH_JOB = /* GraphQL */ `
  mutation MatchJob($jobId: ID!) {
    matchJob(jobId: $jobId) {
      ...JobMatchFields
    }
  }
  ${JOB_MATCH_FIELDS}
`;

const TAILORED_RESUME_FIELDS = /* GraphQL */ `
  fragment TailoredResumeFields on TailoredResume {
    jobId
    status
    error
    score
    coverLetter
    resumeFileName
    startedAt
    finishedAt
    outdated
  }
`;

export const TAILORED_RESUME = /* GraphQL */ `
  query TailoredResume($jobId: ID!) {
    tailoredResume(jobId: $jobId) {
      ...TailoredResumeFields
    }
  }
  ${TAILORED_RESUME_FIELDS}
`;

export const TAILOR_RESUME = /* GraphQL */ `
  mutation TailorResume($jobId: ID!) {
    tailorResume(jobId: $jobId) {
      ...TailoredResumeFields
    }
  }
  ${TAILORED_RESUME_FIELDS}
`;

const JOB_INSIGHTS_FIELDS = /* GraphQL */ `
  fragment JobInsightsFields on JobInsights {
    jobId
    title
    normalizedTitle
    language
    languageDetected
    germanRequired
    germanLevel
    germanLevelEstimated
    resumeLanguage
    checkedAgainst
    hasResume
    languages
    languagesCustom
    skills {
      term
      inResume
      youHave
      relatedTo
    }
    keywords {
      term
      inResume
      youHave
      relatedTo
    }
    removed {
      term
      everywhere
    }
    skillsCoverage
    keywordsCoverage
    titleMatch
    score
    jobResume {
      text
      fileName
      coverLetter
      formAnswers
      claudeCheck
      claudeAnswers
      updatedAt
      skillsCoverage
      keywordsCoverage
      titleMatch
      score
      aiStatus
      aiScore
      aiError
      aiMissing
      aiTips
      nowCovered
      stillMissing
      usedMaster
      costCents
      currency
      factCheck {
        kind
        text
        where
        context
      }
      addedSkills
    }
    prompt
    interviewPrompt
    mockInterviewPrompt
    mockInterviewPromptDe
    interviewAt
    interviewInCalendar
    interviewPrep {
      text
      updatedAt
    }
    stories {
      id
      title
      matches
    }
    storiesInLetter
  }
`;

export const JOB_INSIGHTS = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  query JobInsights($jobId: ID!) {
    jobInsights(jobId: $jobId) {
      ...JobInsightsFields
    }
  }
`;

export const REMOVE_INSIGHT_TERM = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation RemoveInsightTerm($jobId: ID!, $term: String!, $everywhere: Boolean) {
    removeInsightTerm(jobId: $jobId, term: $term, everywhere: $everywhere) {
      ...JobInsightsFields
    }
  }
`;

export const SET_HAVE_TERM = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation SetHaveTerm($jobId: ID!, $term: String!, $have: Boolean, $keyword: Boolean) {
    setHaveTerm(jobId: $jobId, term: $term, have: $have, keyword: $keyword) {
      ...JobInsightsFields
    }
  }
`;

export const SET_JOB_LANGUAGES = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation SetJobLanguages($jobId: ID!, $languages: String) {
    setJobLanguages(jobId: $jobId, languages: $languages) {
      ...JobInsightsFields
    }
  }
`;

export const MATCH_JOB_RESUME = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation MatchJobResume($jobId: ID!) {
    matchJobResume(jobId: $jobId) {
      ...JobInsightsFields
    }
  }
`;

export const RESTORE_INSIGHT_TERM = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation RestoreInsightTerm($jobId: ID!, $term: String!) {
    restoreInsightTerm(jobId: $jobId, term: $term) {
      ...JobInsightsFields
    }
  }
`;

export const REMOVE_RESUME_SKILL = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation RemoveResumeSkill($jobId: ID!, $skill: String!) {
    removeResumeSkill(jobId: $jobId, skill: $skill) {
      ...JobInsightsFields
    }
  }
`;

export const EDIT_JOB_RESUME = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation EditJobResume(
    $jobId: ID!
    $resume: String!
    $coverLetter: String!
    $formAnswers: String!
  ) {
    editJobResume(
      jobId: $jobId
      resume: $resume
      coverLetter: $coverLetter
      formAnswers: $formAnswers
    ) {
      ...JobInsightsFields
    }
  }
`;

export const SAVE_COVER_LETTER = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation SaveCoverLetter($jobId: ID!, $coverLetter: String!) {
    saveCoverLetter(jobId: $jobId, coverLetter: $coverLetter) {
      ...JobInsightsFields
    }
  }
`;

export const SAVE_JOB_RESUME_TEXT = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation SaveJobResumeText($jobId: ID!, $text: String!) {
    saveJobResumeText(jobId: $jobId, text: $text) {
      ...JobInsightsFields
    }
  }
`;

export const SAVE_INTERVIEW_PREP = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation SaveInterviewPrep($jobId: ID!, $text: String!) {
    saveInterviewPrep(jobId: $jobId, text: $text) {
      ...JobInsightsFields
    }
  }
`;

export const SET_INTERVIEW_DATE = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation SetInterviewDate($jobId: ID!, $at: DateTime) {
    setInterviewDate(jobId: $jobId, at: $at) {
      ...JobInsightsFields
    }
  }
`;

export const DELETE_INTERVIEW_PREP = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation DeleteInterviewPrep($jobId: ID!) {
    deleteInterviewPrep(jobId: $jobId) {
      ...JobInsightsFields
    }
  }
`;

export const DELETE_JOB_RESUME = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation DeleteJobResume($jobId: ID!) {
    deleteJobResume(jobId: $jobId) {
      ...JobInsightsFields
    }
  }
`;

const APPLY_QUEUE_FIELDS = /* GraphQL */ `
  jobId
  title
  company
  url
  ready
  hasCover
  rewriteChanges
  kitScore
  addedAt
  number
  postingStatus
  applicationStatus
`;

export const APPLY_QUEUE = /* GraphQL */ `
  query ApplyQueue {
    myApplyQueue {
      ${APPLY_QUEUE_FIELDS}
    }
  }
`;

export const ADD_TO_APPLY_QUEUE = /* GraphQL */ `
  mutation AddToApplyQueue($jobIds: [ID!]!) {
    addToApplyQueue(jobIds: $jobIds) {
      ${APPLY_QUEUE_FIELDS}
    }
  }
`;

export const MOVE_IN_APPLY_QUEUE = /* GraphQL */ `
  mutation MoveInApplyQueue($jobId: ID!, $direction: QueueDirection!) {
    moveInApplyQueue(jobId: $jobId, direction: $direction) {
      ${APPLY_QUEUE_FIELDS}
    }
  }
`;

export const REMOVE_FROM_APPLY_QUEUE = /* GraphQL */ `
  mutation RemoveFromApplyQueue($jobIds: [ID!]!) {
    removeFromApplyQueue(jobIds: $jobIds) {
      ${APPLY_QUEUE_FIELDS}
    }
  }
`;

export const APPLY_QUEUE_PROMPT = /* GraphQL */ `
  query ApplyQueuePrompt {
    applyQueuePrompt {
      prompt
      jobIds
      waiting
    }
  }
`;

export const SAVE_APPLY_QUEUE_REPLY = /* GraphQL */ `
  mutation SaveApplyQueueReply($text: String!) {
    saveApplyQueueReply(text: $text) {
      ${APPLY_QUEUE_FIELDS}
    }
  }
`;

export const RECALCULATE_FIT = /* GraphQL */ `
  mutation RecalculateFit {
    recalculateFit
  }
`;

export const MY_TABLE_SETTINGS = /* GraphQL */ `
  query MyTableSettings {
    myTableSettings
  }
`;

export const SAVE_TABLE_SETTINGS = /* GraphQL */ `
  mutation SaveTableSettings($settings: String!) {
    saveTableSettings(settings: $settings)
  }
`;

export const START_JOBS_VISIT = /* GraphQL */ `
  mutation StartJobsVisit {
    startJobsVisit
  }
`;

const DOCUMENT_STYLE_FIELDS = /* GraphQL */ `
  resumeTemplate
  coverLetterLayout
  accentColor
  font
  showPhoto
  hasPhoto
  picked
  fontSize
  margin
  lineSpacing
  compact
  skillsStyle
  skillsBold
  headingStyle
  datesSide
  bulletStyle
  myDesign {
    font
    accent
    nameSize
    nameStyle
    nameColour
    align
    headingStyle
    headingCase
    headingColour
    dates
    companyFirst
    density
    skillsFirst
    photo
    twoColumns
    fontName
    fontId
  }
`;

export const DOCUMENT_STYLE = /* GraphQL */ `
  query DocumentStyle {
    documentStyle {
      ${DOCUMENT_STYLE_FIELDS}
    }
  }
`;

export const UPDATE_DOCUMENT_STYLE = /* GraphQL */ `
  mutation UpdateDocumentStyle($input: DocumentStyleInput!) {
    updateDocumentStyle(input: $input) {
      ${DOCUMENT_STYLE_FIELDS}
    }
  }
`;

export const SAVE_MY_DESIGN = /* GraphQL */ `
  mutation SaveMyDesign($reply: String!) {
    saveMyDesign(reply: $reply) {
      ${DOCUMENT_STYLE_FIELDS}
    }
  }
`;

export const DELETE_MY_DESIGN = /* GraphQL */ `
  mutation DeleteMyDesign {
    deleteMyDesign {
      ${DOCUMENT_STYLE_FIELDS}
    }
  }
`;

export const READ_RESUME_LOOK = /* GraphQL */ `
  mutation ReadResumeLook {
    readResumeLook {
      ${DOCUMENT_STYLE_FIELDS}
    }
  }
`;

export const DOCUMENT_TEMPLATES = /* GraphQL */ `
  query DocumentTemplates {
    documentTemplates {
      resumeTemplates {
        id
        name
        description
        fontSize
        margin
        fontName
        available
      }
      myResume {
        source
        fileName
      }
      coverLetterLayouts {
        id
        name
        description
      }
      wordTemplate {
        language
        fileName
        usable
        sections
        warnings
      }
      designPrompt
      rendererConfigured
      rendererAvailable
    }
  }
`;

/** Phone app: Google's sign-in page for Gmail or Calendar, marked as the app's. */
export const GOOGLE_CONNECT_URL = /* GraphQL */ `
  query GoogleConnectUrl($calendar: Boolean!, $drafts: Boolean) {
    googleConnectUrl(calendar: $calendar, drafts: $drafts)
  }
`;

/** Phone app: finishes the Google sign-in the app got back. */
export const FINISH_GOOGLE_CONNECT = /* GraphQL */ `
  mutation FinishGoogleConnect($code: String!, $state: String!) {
    finishGoogleConnect(code: $code, state: $state)
  }
`;

export const GMAIL_STATUS = /* GraphQL */ `
  query GmailStatus {
    gmailStatus {
      configured
      accounts {
        id
        email
        connectedAt
        lastSyncAt
        lastError
        sendGrantedAt
        draftGrantedAt
      }
    }
  }
`;

export const GOOGLE_CALENDAR = /* GraphQL */ `
  query GoogleCalendar {
    googleCalendar {
      configured
      email
      lastError
    }
  }
`;

export const DISCONNECT_GOOGLE_CALENDAR = /* GraphQL */ `
  mutation DisconnectGoogleCalendar {
    disconnectGoogleCalendar
  }
`;

export const MAIL_SUGGESTIONS = /* GraphQL */ `
  query MailSuggestions {
    mailSuggestions {
      id
      jobId
      jobTitle
      company
      currentStatus
      status
      accountEmail
      fromAddress
      subject
      snippet
      receivedAt
    }
  }
`;

export const SYNC_GMAIL = /* GraphQL */ `
  mutation SyncGmail {
    syncGmail {
      accounts
      suggestions
      moved
      warnings
    }
  }
`;

export const DISCONNECT_GMAIL = /* GraphQL */ `
  mutation DisconnectGmail($id: Int!) {
    disconnectGmail(id: $id)
  }
`;

export const APPROVE_MAIL_SUGGESTION = /* GraphQL */ `
  mutation ApproveMailSuggestion($id: Int!) {
    approveMailSuggestion(id: $id)
  }
`;

export const DISMISS_MAIL_SUGGESTION = /* GraphQL */ `
  mutation DismissMailSuggestion($id: Int!) {
    dismissMailSuggestion(id: $id)
  }
`;

export const RESUME_PDF_CHECK = /* GraphQL */ `
  query ResumePdfCheck($jobId: ID!, $template: String) {
    resumePdfCheck(jobId: $jobId, template: $template) {
      jobId
      template
      items {
        code
        ok
        detail
      }
    }
  }
`;

export const NOTIFICATIONS = /* GraphQL */ `
  query Notifications {
    notifications {
      unread
      items {
        id
        kind
        searchName
        count
        fitMin
        at
        refId
        hidden
        kept
        mails
        undone
        failed
        belowTarget
        target
        usedMaster
        rewritten
        blocked
        avgScore
        costCents
        savedPercent
        currency
        reason
        backupUsed
        backupReason
        mainAi
        backupAi
        briefing {
          newJobs
          kits
          followUps
          interviews
          replies
        }
        weekly {
          applied
          replies
          interviews
          newJobs
          goodJobs
          alerts
          tips
          best {
            id
            name
            jobs
            good
          }
          pause {
            id
            name
            jobs
            good
            runAt
          }
        }
        alerts {
          already
          good
          chrome
          watch {
            companyId
            company
            jobs
          }
        }
        readAt
        createdAt
        jobs {
          id
          title
          company
          fit
          status
        }
      }
    }
  }
`;

export const MARK_NOTIFICATIONS_READ = /* GraphQL */ `
  mutation MarkNotificationsRead {
    markNotificationsRead
  }
`;

export const SAVED_ANSWERS = /* GraphQL */ `
  query SavedAnswers {
    savedAnswers {
      id
      question
      answer
      updatedAt
    }
  }
`;

export const SAVE_ANSWER = /* GraphQL */ `
  mutation SaveAnswer($question: String!, $answer: String!) {
    saveAnswer(question: $question, answer: $answer) {
      id
      question
      answer
      updatedAt
    }
  }
`;

export const DELETE_SAVED_ANSWER = /* GraphQL */ `
  mutation DeleteSavedAnswer($id: Int!) {
    deleteSavedAnswer(id: $id)
  }
`;

export const SAVE_CLAUDE_ANSWERS = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation SaveClaudeAnswers($jobId: ID!, $answers: String!) {
    saveClaudeAnswers(jobId: $jobId, answers: $answers) {
      ...JobInsightsFields
    }
  }
`;

export const MY_API_KEYS = /* GraphQL */ `
  query MyApiKeys {
    myApiKeys {
      kind
      last4
      model
      credits
      requestsLeft
      paused
      updatedAt
      monthlyLimit
      usedThisMonth
      limitReached
    }
  }
`;

export const SAVE_API_KEY = /* GraphQL */ `
  mutation SaveApiKey($input: SaveApiKeyInput!) {
    saveApiKey(input: $input) {
      kind
      last4
      model
      credits
      updatedAt
      monthlyLimit
      usedThisMonth
      limitReached
    }
  }
`;

export const DELETE_API_KEY = /* GraphQL */ `
  mutation DeleteApiKey($kind: ApiKeyKind!) {
    deleteApiKey(kind: $kind)
  }
`;

export const TEST_API_KEY = /* GraphQL */ `
  mutation TestApiKey($kind: ApiKeyKind!) {
    testApiKey(kind: $kind) {
      ok
      credits
      error
    }
  }
`;

export const SET_API_KEY_LIMIT = /* GraphQL */ `
  mutation SetApiKeyLimit($input: SetMonthlyLimitInput!) {
    setApiKeyLimit(input: $input) {
      kind
      last4
      model
      credits
      updatedAt
      monthlyLimit
      usedThisMonth
      limitReached
    }
  }
`;

export const UPDATE_NOTIFICATION_SETTINGS = /* GraphQL */ `
  mutation UpdateNotificationSettings($input: NotificationSettingsInput!) {
    updateNotificationSettings(input: $input) {
      ${PROFILE_FIELDS}
    }
  }
`;

export const SET_API_KEY_PAUSED = /* GraphQL */ `
  mutation SetApiKeyPaused($kind: ApiKeyKind!, $paused: Boolean!) {
    setApiKeyPaused(kind: $kind, paused: $paused) {
      kind
      paused
    }
  }
`;

export const SET_API_KEY_MODEL = /* GraphQL */ `
  mutation SetApiKeyModel($kind: ApiKeyKind!, $model: String) {
    setApiKeyModel(kind: $kind, model: $model) {
      kind
      last4
      model
      credits
      updatedAt
      monthlyLimit
      usedThisMonth
      limitReached
    }
  }
`;

export const SET_AI_PROVIDER = /* GraphQL */ `
  mutation SetAiProvider($provider: AiProvider!) {
    setAiProvider(provider: $provider) {
      ${USER_FIELDS}
    }
  }
`;

export const SET_AI_BACKUP = /* GraphQL */ `
  mutation SetAiBackup($provider: AiProvider) {
    setAiBackup(provider: $provider) {
      ${USER_FIELDS}
    }
  }
`;

const RESUME_BUILD_FIELDS = `language doc outOfDate languages profileLanguages maxPages savedAt`;

export const RESUME_BUILD = /* GraphQL */ `
  query ResumeBuild($language: String) {
    resumeBuild(language: $language) {
      ${RESUME_BUILD_FIELDS}
    }
  }
`;

export const RESUME_BUILD_PROMPT = /* GraphQL */ `
  query ResumeBuildPrompt($language: String!) {
    resumeBuildPrompt(language: $language)
  }
`;

export const SAVE_RESUME_BUILD = /* GraphQL */ `
  mutation SaveResumeBuild($language: String!, $doc: String!) {
    saveResumeBuild(language: $language, doc: $doc) {
      ${RESUME_BUILD_FIELDS}
    }
  }
`;

export const RESTART_RESUME_BUILD = /* GraphQL */ `
  mutation RestartResumeBuild($language: String!, $reply: String) {
    restartResumeBuild(language: $language, reply: $reply) {
      ${RESUME_BUILD_FIELDS}
    }
  }
`;

const JOB_RESUME_BUILD_FIELDS = `jobId title company language hasCopy doc masterDoc profileLanguages maxPages savedAt`;

export const JOB_RESUME_COPIES = /* GraphQL */ `
  query JobResumeCopies {
    jobResumeCopies {
      jobId
      title
      company
      savedAt
    }
  }
`;

export const JOB_RESUME_BUILD = /* GraphQL */ `
  query JobResumeBuild($jobId: String!) {
    jobResumeBuild(jobId: $jobId) {
      ${JOB_RESUME_BUILD_FIELDS}
    }
  }
`;

export const START_JOB_RESUME_BUILD = /* GraphQL */ `
  mutation StartJobResumeBuild($jobId: String!) {
    startJobResumeBuild(jobId: $jobId) {
      ${JOB_RESUME_BUILD_FIELDS}
    }
  }
`;

export const SAVE_JOB_RESUME_BUILD = /* GraphQL */ `
  mutation SaveJobResumeBuild($jobId: String!, $doc: String!) {
    saveJobResumeBuild(jobId: $jobId, doc: $doc) {
      ${JOB_RESUME_BUILD_FIELDS}
    }
  }
`;

export const RESET_JOB_RESUME_BUILD = /* GraphQL */ `
  mutation ResetJobResumeBuild($jobId: String!) {
    resetJobResumeBuild(jobId: $jobId) {
      ${JOB_RESUME_BUILD_FIELDS}
    }
  }
`;

export const COPY_SECTION_TO_MASTER = /* GraphQL */ `
  mutation CopySectionToMaster($jobId: String!, $sectionId: String!) {
    copySectionToMaster(jobId: $jobId, sectionId: $sectionId) {
      ${JOB_RESUME_BUILD_FIELDS}
    }
  }
`;

export const IMPROVE_SECTION_PROMPT = /* GraphQL */ `
  query ImproveSectionPrompt($input: ImproveSectionInput!) {
    improveSectionPrompt(input: $input)
  }
`;

export const IMPROVE_SECTION = /* GraphQL */ `
  mutation ImproveSection($input: ImproveSectionInput!) {
    improveSection(input: $input) {
      sectionId
      before
      after
      section
      findings {
        kind
        text
        where
        context
      }
    }
  }
`;

const COVER_LETTER_TEMPLATE_FIELDS = `language text savedAt`;

export const COVER_LETTER_TEMPLATE = /* GraphQL */ `
  query CoverLetterTemplate($language: String!) {
    coverLetterTemplate(language: $language) {
      ${COVER_LETTER_TEMPLATE_FIELDS}
    }
  }
`;

export const SAVE_COVER_LETTER_TEMPLATE = /* GraphQL */ `
  mutation SaveCoverLetterTemplate($language: String!, $text: String!) {
    saveCoverLetterTemplate(language: $language, text: $text) {
      ${COVER_LETTER_TEMPLATE_FIELDS}
    }
  }
`;

const JOB_COVER_LETTER_FIELDS = `jobId title company language text hasCopy savedAt`;

export const JOB_COVER_LETTER = /* GraphQL */ `
  query JobCoverLetter($jobId: String!) {
    jobCoverLetter(jobId: $jobId) {
      ${JOB_COVER_LETTER_FIELDS}
    }
  }
`;

export const SAVE_JOB_COVER_LETTER = /* GraphQL */ `
  mutation SaveJobCoverLetter($jobId: String!, $text: String!) {
    saveJobCoverLetter(jobId: $jobId, text: $text) {
      ${JOB_COVER_LETTER_FIELDS}
    }
  }
`;

export const IMPROVE_LETTER_PROMPT = /* GraphQL */ `
  query ImproveLetterPrompt($input: ImproveLetterInput!) {
    improveLetterPrompt(input: $input)
  }
`;

export const IMPROVE_LETTER = /* GraphQL */ `
  mutation ImproveLetter($input: ImproveLetterInput!) {
    improveLetter(input: $input) {
      before
      after
      findings {
        kind
        text
        where
        context
      }
    }
  }
`;

const STORY_FIELDS = `id title situation task action result reflection tags updatedAt`;

export const STORIES = /* GraphQL */ `
  query Stories {
    stories {
      ${STORY_FIELDS}
    }
  }
`;

export const SAVE_STORY = /* GraphQL */ `
  mutation SaveStory($input: StoryInput!) {
    saveStory(input: $input) {
      ${STORY_FIELDS}
    }
  }
`;

const STORY_DRAFT_FIELDS = `line title situation task action result reflection tags missing ai`;

export const STORY_DRAFTS = /* GraphQL */ `
  query StoryDrafts($dismissed: [String!]) {
    storyDrafts(dismissed: $dismissed) {
      ${STORY_DRAFT_FIELDS}
    }
  }
`;

export const DRAFT_STORY = /* GraphQL */ `
  mutation DraftStory($line: String!) {
    draftStory(line: $line) {
      ${STORY_DRAFT_FIELDS}
    }
  }
`;

export const SET_JOB_STORIES = /* GraphQL */ `
  ${JOB_INSIGHTS_FIELDS}
  mutation SetJobStories($jobId: ID!, $on: Boolean!) {
    setJobStories(jobId: $jobId, on: $on) {
      ...JobInsightsFields
    }
  }
`;

export const DELETE_STORY = /* GraphQL */ `
  mutation DeleteStory($id: Int!) {
    deleteStory(id: $id)
  }
`;

export const FUNNEL = /* GraphQL */ `
  query Funnel {
    funnel {
      tracked
      applied
      interviews
      offers
      rejected
      waiting
      responseRate
      interviewRate
      offerRate
      medianDaysToReply
      appliedLast7Days
      appliedLast30Days
      bySource {
        source
        applied
        interviews
        offers
      }
    }
  }
`;

export const JOB_TRUST = /* GraphQL */ `
  query JobTrust($id: ID!) {
    jobTrust(id: $id) {
      level
      flags
      reposts
      firstPostedAt
      ageDays
    }
  }
`;

export const SALARY_RESEARCH = /* GraphQL */ `
  query SalaryResearch($jobId: ID!) {
    salaryResearch(jobId: $jobId) {
      currency
      basis
      sampleSize
      estimatedCount
      low
      median
      high
      jobMin
      jobMax
      ask
      examples {
        jobId
        title
        company
        min
        max
      }
      expectation
      prompt
    }
  }
`;

const ADMIN_USER_FIELDS = `
  id
  name
  email
  role
  joinedAt
  lastSeenAt
  disabled
  hasJobKey
  importsThisMonth
  peopleAllowed
  peopleAllowedAt
  peopleAllowedByName
`;

export const ADMIN_USERS = /* GraphQL */ `
  query AdminUsers {
    adminUsers {
      ${ADMIN_USER_FIELDS}
    }
  }
`;

export const SET_USER_ROLE = /* GraphQL */ `
  mutation SetUserRole($input: SetUserRoleInput!) {
    setUserRole(input: $input) {
      ${ADMIN_USER_FIELDS}
    }
  }
`;

export const SET_USER_DISABLED = /* GraphQL */ `
  mutation SetUserDisabled($input: SetUserDisabledInput!) {
    setUserDisabled(input: $input) {
      ${ADMIN_USER_FIELDS}
    }
  }
`;

export const SET_PEOPLE_ALLOWED = /* GraphQL */ `
  mutation SetPeopleAllowed($input: SetPeopleAllowedInput!) {
    setPeopleAllowed(input: $input) {
      ${ADMIN_USER_FIELDS}
    }
  }
`;

export const DELETE_USER = /* GraphQL */ `
  mutation DeleteUser($input: DeleteUserInput!) {
    deleteUser(input: $input)
  }
`;

export const SIGNUP_STATE = /* GraphQL */ `
  query SignupState($invite: String) {
    signupState(invite: $invite)
  }
`;

const APP_SETTINGS_FIELDS = `
  signupMode
  dailyCreditCap
  maxSavedSearches
  schedulerOn
  stillOpenOn
  aiScoreOn
  poolAutoApprove
  poolKeyLimit
  poolWaitHours
  peopleRollout
  outreachRollout
  gmailSendRollout
  aiRunningPerUser
  waitingJobsPerUser
  schedulerOffInEnv
  stillOpenOffInEnv
  peopleLocked
`;

export const APP_SETTINGS = /* GraphQL */ `
  query AppSettings {
    appSettings {
      ${APP_SETTINGS_FIELDS}
    }
  }
`;

export const UPDATE_APP_SETTINGS = /* GraphQL */ `
  mutation UpdateAppSettings($input: UpdateAppSettingsInput!) {
    updateAppSettings(input: $input) {
      ${APP_SETTINGS_FIELDS}
    }
  }
`;

const INVITE_FIELDS = `
  id
  token
  createdAt
  expiresAt
  maxUses
  uses
  state
`;

export const INVITES = /* GraphQL */ `
  query Invites {
    invites {
      ${INVITE_FIELDS}
    }
  }
`;

export const CREATE_INVITE = /* GraphQL */ `
  mutation CreateInvite($input: CreateInviteInput!) {
    createInvite(input: $input) {
      ${INVITE_FIELDS}
    }
  }
`;

export const CANCEL_INVITE = /* GraphQL */ `
  mutation CancelInvite($id: Int!) {
    cancelInvite(id: $id)
  }
`;

export const ADMIN_QUEUES = /* GraphQL */ `
  query AdminQueues {
    adminQueues {
      driver
      redisOk
      redisMemory
      lagSeconds
      workers
      lastBeatAt
      alarm
      queues {
        queue
        waiting
        running
        delayed
        failed
      }
      failed {
        id
        kind
        queue
        code
        failedAt
      }
    }
  }
`;

export const RETRY_FAILED_JOB = /* GraphQL */ `
  mutation RetryFailedJob($id: Int!) {
    retryFailedJob(id: $id)
  }
`;

export const REMOVE_FAILED_JOB = /* GraphQL */ `
  mutation RemoveFailedJob($id: Int!) {
    removeFailedJob(id: $id)
  }
`;

export const ADMIN_OVERVIEW = /* GraphQL */ `
  query AdminOverview {
    adminOverview {
      users
      newThisWeek
      activeThisWeek
      withJobKey
      importsToday
      jobsAddedToday
      jobsRemovedLastNight
      week {
        day
        imports
      }
      health {
        service
        state
        offInEnv
        nextRunAt
        memoryPercent
      }
    }
  }
`;

const MY_POOL_KEY_FIELDS = `
  state
  requestedAt
  note
  askAgainAt
  limit
  used
  poolEmpty
  readyAt
`;

export const MY_POOL_KEY = /* GraphQL */ `
  query MyPoolKey {
    myPoolKey {
      ${MY_POOL_KEY_FIELDS}
    }
  }
`;

export const REQUEST_POOL_KEY = /* GraphQL */ `
  mutation RequestPoolKey {
    requestPoolKey {
      ${MY_POOL_KEY_FIELDS}
    }
  }
`;

export const CANCEL_POOL_KEY_REQUEST = /* GraphQL */ `
  mutation CancelPoolKeyRequest {
    cancelPoolKeyRequest {
      ${MY_POOL_KEY_FIELDS}
    }
  }
`;

export const GIVE_POOL_KEY_BACK = /* GraphQL */ `
  mutation GivePoolKeyBack {
    givePoolKeyBack {
      ${MY_POOL_KEY_FIELDS}
    }
  }
`;

const KEY_POOL_FIELDS = `
  free
  assigned
  empty
  limit
  autoApprove
  waitHours
  keys {
    id
    status
    holder
    used
    credits
    note
    createdAt
  }
  requests {
    id
    name
    email
    createdAt
  }
`;

export const KEY_POOL = /* GraphQL */ `
  query KeyPool {
    keyPool {
      ${KEY_POOL_FIELDS}
    }
  }
`;

export const ADD_POOL_KEYS = /* GraphQL */ `
  mutation AddPoolKeys($input: AddPoolKeysInput!) {
    addPoolKeys(input: $input) {
      added
      duplicates
      invalid
    }
  }
`;

export const APPROVE_KEY_REQUEST = /* GraphQL */ `
  mutation ApproveKeyRequest($id: Int!) {
    approveKeyRequest(id: $id) {
      ${KEY_POOL_FIELDS}
    }
  }
`;

export const DENY_KEY_REQUEST = /* GraphQL */ `
  mutation DenyKeyRequest($input: DenyKeyRequestInput!) {
    denyKeyRequest(input: $input) {
      ${KEY_POOL_FIELDS}
    }
  }
`;

export const TAKE_BACK_POOL_KEY = /* GraphQL */ `
  mutation TakeBackPoolKey($id: Int!, $passOn: Boolean) {
    takeBackPoolKey(id: $id, passOn: $passOn) {
      ${KEY_POOL_FIELDS}
    }
  }
`;

export const REMOVE_POOL_KEY = /* GraphQL */ `
  mutation RemovePoolKey($id: Int!) {
    removePoolKey(id: $id) {
      ${KEY_POOL_FIELDS}
    }
  }
`;

const MESSAGE_FIELDS = /* GraphQL */ `
  fragment MessageFields on Message {
    id
    fromAdmin
    authorName
    topic
    body
    createdAt
  }
`;

export const MY_MESSAGES = /* GraphQL */ `
  query MyMessages {
    myMessages {
      unread
      items {
        ...MessageFields
      }
    }
  }
  ${MESSAGE_FIELDS}
`;

export const SEND_MESSAGE = /* GraphQL */ `
  mutation SendMessage($input: SendMessageInput!) {
    sendMessage(input: $input) {
      ...MessageFields
    }
  }
  ${MESSAGE_FIELDS}
`;

export const MARK_MY_MESSAGES_READ = /* GraphQL */ `
  mutation MarkMyMessagesRead {
    markMyMessagesRead
  }
`;

export const ADMIN_CONVERSATIONS = /* GraphQL */ `
  query AdminConversations {
    adminConversations {
      userId
      name
      email
      lastBody
      lastFromAdmin
      lastAt
      unread
    }
  }
`;

export const ADMIN_CONVERSATION = /* GraphQL */ `
  query AdminConversation($userId: Int!) {
    adminConversation(userId: $userId) {
      ...MessageFields
    }
  }
  ${MESSAGE_FIELDS}
`;

export const REPLY_MESSAGE = /* GraphQL */ `
  mutation ReplyMessage($input: ReplyMessageInput!) {
    replyMessage(input: $input) {
      ...MessageFields
    }
  }
  ${MESSAGE_FIELDS}
`;

export const ALERT_JOBS = /* GraphQL */ `
  query AlertJobs {
    alertJobs {
      on
      chromeReminder
      skipped
      checkedAt
      senders {
        board
        name
        on
        jobs
      }
    }
  }
`;

export const SET_ALERT_JOBS = /* GraphQL */ `
  mutation SetAlertJobs($on: Boolean!) {
    setAlertJobs(on: $on)
  }
`;

export const SET_ALERT_SENDER = /* GraphQL */ `
  mutation SetAlertSender($board: String!, $on: Boolean!) {
    setAlertSender(board: $board, on: $on)
  }
`;

export const CHECK_ALERT_EMAILS = /* GraphQL */ `
  mutation CheckAlertEmails {
    checkAlertEmails {
      mails
      added
      completed
      skipped
      warnings
    }
  }
`;

export const SET_ALERT_CHROME_REMINDER = /* GraphQL */ `
  mutation SetAlertChromeReminder($on: Boolean!) {
    setAlertChromeReminder(on: $on)
  }
`;

export const CHROME_JOBS = /* GraphQL */ `
  query ChromeJobs {
    chromeJobs {
      total
      batch {
        ref
        jobId
        url
        title
        company
      }
    }
  }
`;

export const ADD_JOB_FROM_PAGE = /* GraphQL */ `
  mutation AddJobFromPage($input: PageCaptureInput!) {
    addJobFromPage(input: $input) {
      jobId
      title
      company
      outcome
      via
      skipped
      aiProblem
      draft {
        title
        companyName
        url
        city
        countryCode
        workplace
        description
        via
      }
    }
  }
`;

export const ALERT_SETUP = /* GraphQL */ `
  query AlertSetup($searchId: Int!) {
    alertSetup(searchId: $searchId) {
      board
      name
      emails
      jobs
      url
    }
  }
`;

export const WATCH_SUGGESTIONS = /* GraphQL */ `
  query WatchSuggestions {
    watchSuggestions {
      companyId
      company
      board
      jobs
    }
  }
`;

export const WATCH_COMPANY = /* GraphQL */ `
  mutation WatchCompany($companyId: Int!) {
    watchCompany(companyId: $companyId)
  }
`;

export const DISMISS_WATCH_SUGGESTION = /* GraphQL */ `
  mutation DismissWatchSuggestion($companyId: Int!) {
    dismissWatchSuggestion(companyId: $companyId)
  }
`;

export const MY_DATA = /* GraphQL */ `
  query MyData {
    myData
  }
`;

export const AM_LAST_ADMIN = /* GraphQL */ `
  query AmLastAdmin {
    amLastAdmin
  }
`;

export const DELETE_MY_ACCOUNT = /* GraphQL */ `
  mutation DeleteMyAccount($input: DeleteMyAccountInput!) {
    deleteMyAccount(input: $input)
  }
`;

export const SKIP_RULES = /* GraphQL */ `
  query SkipRules {
    skipRules {
      words
      skipGerman
    }
  }
`;

export const SET_SKIP_RULES = /* GraphQL */ `
  mutation SetSkipRules($input: SkipRulesInput!) {
    setSkipRules(input: $input) {
      words
      skipGerman
    }
  }
`;

/** Settings: Applied jobs with no news for 30 days move to No reply by themselves. */
export const SET_AUTO_NO_REPLY = /* GraphQL */ `
  mutation SetAutoNoReply($on: Boolean!) {
    setAutoNoReply(on: $on)
  }
`;

/** Undo in the bell: the jobs moved to No reply go back to Applied. */
export const UNDO_NO_REPLY = /* GraphQL */ `
  mutation UndoNoReply($notificationId: Int!) {
    undoNoReply(notificationId: $notificationId)
  }
`;

/** Stops follow-up drafts in one Gmail address. */
export const STOP_GMAIL_DRAFTS = /* GraphQL */ `
  mutation StopGmailDrafts($id: Int!) {
    stopGmailDrafts(id: $id)
  }
`;

export const SEARCH_TIPS = /* GraphQL */ `
  query SearchTips {
    searchTips {
      kind
      value
      hidden
      total
    }
  }
`;

export const ANSWER_SEARCH_TIP = /* GraphQL */ `
  mutation AnswerSearchTip($input: SearchTipAnswerInput!) {
    answerSearchTip(input: $input)
  }
`;

const OFFER_NOTE_FIELDS = /* GraphQL */ `
  jobId
  notes
  aiWritten
  offerAmount
  place
  writtenAt
`;

export const OFFER_NOTE = /* GraphQL */ `
  query OfferNote($jobId: ID!) {
    offerNote(jobId: $jobId) {
      ${OFFER_NOTE_FIELDS}
    }
  }
`;

export const SET_OFFER_AMOUNT = /* GraphQL */ `
  mutation SetOfferAmount($jobId: ID!, $amount: Int) {
    setOfferAmount(jobId: $jobId, amount: $amount) {
      ${OFFER_NOTE_FIELDS}
    }
  }
`;

export const REWRITE_OFFER_NOTES = /* GraphQL */ `
  mutation RewriteOfferNotes($jobId: ID!) {
    rewriteOfferNotes(jobId: $jobId) {
      ${OFFER_NOTE_FIELDS}
    }
  }
`;

export const AI_SCORE_ENABLED = /* GraphQL */ `
  query AiScoreEnabled {
    aiScoreEnabled
  }
`;

const VIDEO_GUIDE_FIELDS = /* GraphQL */ `
  fragment VideoGuideFields on VideoGuide {
    id
    youtubeId
    title
    language
    visible
  }
`;

export const VIDEO_GUIDES = /* GraphQL */ `
  query VideoGuides($locale: String!) {
    videoGuides(filter: { locale: $locale }) {
      ...VideoGuideFields
    }
  }
  ${VIDEO_GUIDE_FIELDS}
`;

export const ADMIN_VIDEO_GUIDES = /* GraphQL */ `
  query AdminVideoGuides {
    adminVideoGuides {
      ...VideoGuideFields
    }
  }
  ${VIDEO_GUIDE_FIELDS}
`;

export const ADD_VIDEO_GUIDE = /* GraphQL */ `
  mutation AddVideoGuide($input: AddVideoGuideInput!) {
    addVideoGuide(input: $input) {
      ...VideoGuideFields
    }
  }
  ${VIDEO_GUIDE_FIELDS}
`;

export const UPDATE_VIDEO_GUIDE = /* GraphQL */ `
  mutation UpdateVideoGuide($input: UpdateVideoGuideInput!) {
    updateVideoGuide(input: $input) {
      ...VideoGuideFields
    }
  }
  ${VIDEO_GUIDE_FIELDS}
`;

export const DELETE_VIDEO_GUIDE = /* GraphQL */ `
  mutation DeleteVideoGuide($id: Int!) {
    deleteVideoGuide(id: $id)
  }
`;

export const ORDER_VIDEO_GUIDES = /* GraphQL */ `
  mutation OrderVideoGuides($ids: [Int!]!) {
    orderVideoGuides(input: { ids: $ids }) {
      ...VideoGuideFields
    }
  }
  ${VIDEO_GUIDE_FIELDS}
`;
