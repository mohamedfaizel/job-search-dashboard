/**
 * Job titles that name the same job, in English and German. "Add similar titles" suggests the
 * rest of a group when one of your titles is in it. A built-in list: no AI, so it costs nothing.
 * German ads often add "(m/w/d)", which the search ignores, so it is left out here.
 */
const GROUPS: string[][] = [
  [
    'Software Engineer',
    'Software Developer',
    'Softwareentwickler',
    'Software-Entwickler',
    'Programmierer',
  ],
  [
    'Backend Developer',
    'Backend Engineer',
    'Backend-Entwickler',
    'Softwareentwickler Backend',
    'Server-Entwickler',
  ],
  [
    'Frontend Developer',
    'Frontend Engineer',
    'Frontend-Entwickler',
    'Webentwickler',
    'Web Developer',
  ],
  ['Full Stack Developer', 'Fullstack Developer', 'Full Stack Engineer', 'Fullstack-Entwickler'],
  ['Java Developer', 'Java Engineer', 'Java-Entwickler', 'Java Entwickler'],
  ['Python Developer', 'Python Engineer', 'Python-Entwickler'],
  ['.NET Developer', 'C# Developer', '.NET-Entwickler', 'C#-Entwickler'],
  ['JavaScript Developer', 'TypeScript Developer', 'React Developer', 'Node.js Developer'],
  ['Mobile Developer', 'iOS Developer', 'Android Developer', 'App-Entwickler'],
  [
    'Embedded Software Engineer',
    'Embedded Developer',
    'Embedded-Softwareentwickler',
    'Firmware-Entwickler',
  ],
  ['DevOps Engineer', 'Site Reliability Engineer', 'Platform Engineer', 'DevOps-Ingenieur'],
  ['Cloud Engineer', 'Cloud Architect', 'AWS Engineer', 'Azure Engineer', 'Cloud-Ingenieur'],
  ['QA Engineer', 'Test Engineer', 'Software Tester', 'Testautomatisierer', 'Softwaretester'],
  ['Data Scientist', 'Data-Scientist', 'Datenwissenschaftler', 'Machine Learning Scientist'],
  ['Machine Learning Engineer', 'ML Engineer', 'AI Engineer', 'KI-Entwickler', 'KI-Ingenieur'],
  ['Data Engineer', 'Dateningenieur', 'Big Data Engineer', 'ETL Developer'],
  ['Data Analyst', 'Datenanalyst', 'BI Analyst', 'Business Intelligence Analyst'],
  ['Business Analyst', 'Business-Analyst', 'IT Business Analyst', 'Requirements Engineer'],
  ['Product Manager', 'Product Owner', 'Produktmanager', 'Produktmanagerin'],
  ['Project Manager', 'Projektmanager', 'Projektleiter', 'IT-Projektleiter'],
  ['Scrum Master', 'Agile Coach', 'Agile Delivery Lead'],
  ['UX Designer', 'UI Designer', 'UX/UI Designer', 'Product Designer', 'UX-Designer'],
  ['IT Security Engineer', 'Security Engineer', 'Cyber Security Analyst', 'IT-Sicherheitsexperte'],
  ['System Administrator', 'Systemadministrator', 'Linux Administrator', 'IT-Administrator'],
  ['Network Engineer', 'Netzwerkadministrator', 'Netzwerktechniker', 'Network Administrator'],
  ['IT Support', 'IT Support Specialist', 'Helpdesk', 'IT-Supporter', 'First Level Support'],
  ['SAP Consultant', 'SAP Berater', 'SAP-Berater', 'SAP Entwickler', 'SAP ABAP Developer'],
  ['IT Consultant', 'IT-Berater', 'Technology Consultant', 'Solutions Consultant'],
  ['Solution Architect', 'Software Architect', 'Softwarearchitekt', 'Lösungsarchitekt'],
  [
    'Engineering Manager',
    'Team Lead Software',
    'Teamleiter Softwareentwicklung',
    'Head of Engineering',
  ],
  [
    'Marketing Manager',
    'Marketingmanager',
    'Online Marketing Manager',
    'Performance Marketing Manager',
  ],
  [
    'Sales Manager',
    'Account Executive',
    'Vertriebsmitarbeiter',
    'Key Account Manager',
    'Vertriebsleiter',
  ],
  ['Recruiter', 'Talent Acquisition Specialist', 'Personalreferent', 'HR Generalist'],
  ['Accountant', 'Buchhalter', 'Finanzbuchhalter', 'Bilanzbuchhalter'],
  ['Controller', 'Financial Analyst', 'Finanzanalyst', 'Financial Controller'],
  ['Customer Support', 'Customer Success Manager', 'Kundenbetreuer', 'Kundenservice'],
  ['Mechanical Engineer', 'Maschinenbauingenieur', 'Konstrukteur', 'Entwicklungsingenieur'],
  ['Electrical Engineer', 'Elektroingenieur', 'Elektrotechniker', 'Hardware Engineer'],
];

/** At most this many titles in one search: each title is one search on the paid sources. */
export const MAX_TITLES = 5;

/** "Backend-Entwickler (m/w/d)" → "backend-entwickler". */
const norm = (title: string) =>
  title
    .toLowerCase()
    .replace(/\((?:[mwfdxgn*]\s*\/?\s*){2,}\)|\(all genders?\)|\(gn\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** "Backend Developer, Java Entwickler" → ["Backend Developer", "Java Entwickler"]. */
export const splitTitles = (text: string) =>
  text
    .split(',')
    .map((title) => title.trim())
    .filter(Boolean);

/**
 * Titles that name the same job as one of yours, not yet in your list. A title matches a group
 * when it is one of its titles; if none is, when it contains one (so "Senior Java Developer"
 * finds the Java group).
 */
export function similarTitles(titles: string[]): string[] {
  const have = new Set(titles.map(norm));
  const exact = GROUPS.filter((group) => group.some((title) => have.has(norm(title))));
  const groups = exact.length
    ? exact
    : GROUPS.filter((group) =>
        group.some((title) => [...have].some((mine) => mine.includes(norm(title)))),
      );
  const ideas = new Map<string, string>();
  for (const title of groups.flat()) {
    const key = norm(title);
    if (!have.has(key) && !ideas.has(key)) ideas.set(key, title);
  }
  return [...ideas.values()];
}
