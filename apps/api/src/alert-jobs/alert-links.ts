/** The boards whose job alert you can set up from a saved search, in the order shown. */
export const SETUP_BOARDS = ['stepstone', 'linkedin', 'indeed', 'xing'] as const;
export type SetupBoard = (typeof SETUP_BOARDS)[number];

/** "Backend Developer" → "backend-developer", as StepStone writes it in its addresses. */
function slug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const query = (params: Record<string, string>) =>
  new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '')).toString();

/**
 * The board's own job search with your title and city filled in. You open it in your browser and
 * press "Save as job alert" there; the app never opens it itself.
 */
export function alertSearchUrl(board: SetupBoard, title: string, city: string): string {
  const what = title.trim();
  const where = city.trim();
  switch (board) {
    case 'stepstone': {
      const path = [slug(what) || 'jobs', where ? `in-${slug(where)}` : ''].filter(Boolean);
      return `https://www.stepstone.de/jobs/${path.join('/')}`;
    }
    case 'linkedin':
      return `https://www.linkedin.com/jobs/search/?${query({ keywords: what, location: where })}`;
    case 'indeed':
      return `https://de.indeed.com/jobs?${query({ q: what, l: where })}`;
    case 'xing':
      return `https://www.xing.com/jobs/search?${query({ keywords: what, location: where })}`;
  }
}
