import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { getDocumentProxy, getResolvedPDFJS } from 'unpdf';
import type { MyDesign } from './my-design';
import { DEFAULT_DESIGN } from './my-design';

/**
 * Reads the look of your uploaded PDF resume without any AI: its colour, font, header, headings
 * and date place, straight from the file. The result is a My design, so "My resume" can rebuild
 * the same look as a clean one-column PDF. Only the first page is read: that is where the look is.
 */

/** One piece of text on the first page. */
interface Piece {
  text: string;
  x: number;
  /** From the bottom of the page, as PDFs count. */
  y: number;
  width: number;
  size: number;
  bold: boolean;
  /** "#rrggbb", lower case. */
  colour: string;
}

/** A filled or stroked shape: lines under headings and small bars before them. */
interface Shape {
  x: number;
  y: number;
  width: number;
  height: number;
  colour: string;
}

/** Section titles in English and German, to find the headings. */
const HEADINGS =
  /^(professional |career |work |relevant |technical |core |key )?(summary|profile|about me|objective|experience|employment( history)?|work history|education|skills|competencies|expertise|highlights|achievements|projects|certifications?|courses|languages|interests|publications|awards|references|volunteering|berufserfahrung|erfahrung|ausbildung|bildung|kenntnisse|fähigkeiten|kompetenzen|sprachen|profil|zusammenfassung|projekte|zertifikate|interessen|weiterbildung)$/i;
const SKILLS = /skills|competencies|expertise|kenntnisse|fähigkeiten|kompetenzen/i;
const EXPERIENCE = /experience|employment|work history|berufserfahrung|erfahrung/i;

/** A date or date range: "08/2022 – 05/2026", "2016 - 2024", "Jan 2022 – today". */
const DATE =
  /(?:\d{1,2}[./])?\d{4}\s*[-–—]\s*(?:(?:\p{L}{3,9}\.?\s+)?(?:\d{1,2}[./])?\d{4}|today|present|now|heute|current|jetzt|aktuell)/iu;

/** Open fonts the PDF renderer has, by family name, so a resume in Lato stays in Lato. */
const OPEN_FONTS: Record<string, string> = {
  roboto: 'roboto',
  inter: 'inter',
  opensans: 'opensans',
  lato: 'lato',
  sourcesans: 'sourcesans',
  sourcesanspro: 'sourcesans',
  sourcesans3: 'sourcesans',
  ibmplexsans: 'plex',
  montserrat: 'montserrat',
  notosans: 'noto',
  merriweather: 'merriweather',
  sourceserif: 'sourceserif',
  sourceserifpro: 'sourceserif',
  sourceserif4: 'sourceserif',
  ebgaramond: 'garamond',
};

const SERIF =
  /times|georgia|garamond|cambria|palatino|antiqua|merriweather|minion|charter|baskerville|didot|bodoni|caslon|pagella|termes|libertin|constantia|bookman|century schoolbook|serif/i;
const LATIN = /^(cm(r|bx|ti|ss)\d*|lm ?roman|latin modern|computer modern|sfrm)/i;

/** "ABCDEF+ArialMT" → "Arial", "TimesNewRomanPS-BoldMT" → "Times New Roman". */
export function fontFamily(baseFont: string): string {
  const name = baseFont
    .replace(/^[A-Z]{6}\+/, '')
    .split(/[-,]/)[0]
    ?.replace(/(PSMT|PS|MT)$/, '')
    .replace(/(Regular|Bold|Italic|Light|Medium|Semibold|SemiBold|Black)+$/, '');
  return (name ?? '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .trim();
}

/** sans, serif or the classic LaTeX look, from a family name. */
export function fontKind(family: string): MyDesign['font'] {
  if (LATIN.test(family)) return 'latin';
  if (/sans/i.test(family)) return 'sans';
  return SERIF.test(family) ? 'serif' : 'sans';
}

/** The FONTS id of the open font with this family, or null. */
export function openFontId(family: string): string | null {
  return OPEN_FONTS[family.toLowerCase().replace(/[^a-z0-9]/g, '')] ?? null;
}

/** Colourful, not black, white or grey. */
export function isColourful(hex: string): boolean {
  const v = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  return Math.max(r, g, b) - Math.min(r, g, b) > 40;
}

const toHex = (n: number) =>
  Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, '0');

/** A fill colour from the PDF's operators as "#rrggbb". */
function colourOf(args: unknown[], kind: 'rgb' | 'gray' | 'cmyk'): string {
  if (typeof args[0] === 'string') return args[0].toLowerCase();
  const n = args.map(Number);
  // pdf.js sends 0-255 for RGB and 0-1 for the others.
  if (kind === 'rgb') return `#${n.slice(0, 3).map(toHex).join('')}`;
  if (kind === 'gray') return `#${toHex((n[0] ?? 0) * 255).repeat(3)}`;
  const [c = 0, m = 0, y = 0, k = 0] = n;
  return `#${[c, m, y].map((v) => toHex(255 * (1 - v) * (1 - k))).join('')}`;
}

type Matrix = [number, number, number, number, number, number];

/** m × n, as PDF joins a new transform with the one in force. */
function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

const apply = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

/** The family names of the fonts on the first page, most used first. */
async function fontFamilies(bytes: Uint8Array): Promise<string[]> {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const fonts = doc.getPage(0).node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict);
    const counts = new Map<string, number>();
    for (const ref of fonts?.values() ?? []) {
      const font = doc.context.lookupMaybe(ref, PDFDict);
      const base = font?.lookupMaybe(PDFName.of('BaseFont'), PDFName)?.decodeText();
      if (!base) continue;
      const family = fontFamily(base);
      if (family) counts.set(family, (counts.get(family) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f);
  } catch {
    return [];
  }
}

/** Everything drawn on the first page: the text with its colour, and the shapes. */
async function readPage(bytes: Uint8Array) {
  const { OPS } = await getResolvedPDFJS();
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const page = await pdf.getPage(1);
  const [, , width, height] = page.view as [number, number, number, number];
  const ops = await page.getOperatorList();
  // The text runs in drawing order, with the colour each was drawn in.
  const runs: { text: string; colour: string }[] = [];
  const shapes: Shape[] = [];
  let fill = '#000000';
  let stroke = '#000000';
  let images = 0;
  // Where shapes really are: the drawing matrix, kept through save and restore.
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const saved: [Matrix, string, string][] = [];
  ops.fnArray.forEach((fn, i) => {
    const args = (ops.argsArray[i] ?? []) as unknown[];
    if (fn === OPS.save) saved.push([ctm, fill, stroke]);
    else if (fn === OPS.restore) [ctm, fill, stroke] = saved.pop() ?? [ctm, fill, stroke];
    else if (fn === OPS.transform) ctm = multiply(args.map(Number) as Matrix, ctm);
    else if (fn === OPS.setFillRGBColor) fill = colourOf(args, 'rgb');
    else if (fn === OPS.setFillGray) fill = colourOf(args, 'gray');
    else if (fn === OPS.setFillCMYKColor) fill = colourOf(args, 'cmyk');
    else if (fn === OPS.setStrokeRGBColor) stroke = colourOf(args, 'rgb');
    else if (fn === OPS.showText || fn === OPS.showSpacedText) {
      const glyphs = (Array.isArray(args[0]) ? args[0] : []) as unknown[];
      const text = glyphs
        .map((g) => (g && typeof g === 'object' ? ((g as { unicode?: string }).unicode ?? '') : ''))
        .join('');
      runs.push({ text, colour: fill });
    } else if (fn === OPS.constructPath) {
      const box = Object.values((args[2] ?? {}) as Record<string, number>);
      if (box.length === 4) {
        const [x0 = 0, y0 = 0, x3 = 0, y3 = 0] = box;
        const [ax, ay] = apply(ctm, x0, y0);
        const [bx, by] = apply(ctm, x3, y3);
        const [x1, y1, x2, y2] = [
          Math.min(ax, bx),
          Math.min(ay, by),
          Math.max(ax, bx),
          Math.max(ay, by),
        ];
        shapes.push({ x: x1, y: y1, width: x2 - x1, height: y2 - y1, colour: fill });
        // A stroked line is in the stroke colour; keep both, the colour test below picks one.
        if (stroke !== fill) {
          shapes.push({ x: x1, y: y1, width: x2 - x1, height: y2 - y1, colour: stroke });
        }
      }
    } else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      images += 1;
    }
  });

  const content = await page.getTextContent();
  const pieces: Piece[] = [];
  let run = 0;
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const text = item.str.trim();
    // The run that drew this text: the next one that holds it.
    let colour = '#000000';
    for (let r = run; r < runs.length; r++) {
      const drawn = runs[r];
      if (drawn && (drawn.text.includes(text) || text.includes(drawn.text.trim() || '\u0000'))) {
        colour = drawn.colour;
        run = r;
        break;
      }
    }
    let bold = false;
    try {
      bold = !!(page.commonObjs.get(item.fontName) as { bold?: boolean } | undefined)?.bold;
    } catch {
      // The font object isn't loaded: count it as normal.
    }
    const [a = 0, b = 0, , , x = 0, y = 0] = item.transform as number[];
    pieces.push({
      text,
      x,
      y,
      width: item.width,
      size: Math.hypot(a, b) || item.height,
      bold: bold || /bold|black|heavy/i.test(content.styles[item.fontName]?.fontFamily ?? ''),
      colour,
    });
  }
  const serifStyle = Object.values(content.styles).some((s) => s.fontFamily === 'serif');
  return { width, height, pieces, shapes, images, serifStyle };
}

/** The most common value, weighted. */
function mostOf<T>(entries: [T, number][]): T | undefined {
  const totals = new Map<T, number>();
  for (const [value, weight] of entries) totals.set(value, (totals.get(value) ?? 0) + weight);
  return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

const upper = (text: string) => /\p{L}/u.test(text) && text === text.toUpperCase();

/**
 * The look of a PDF resume as a My design, or null when it has no text to read (a scanned
 * image) or isn't a PDF.
 */
export async function readResumeLook(bytes: Uint8Array): Promise<MyDesign | null> {
  let page: Awaited<ReturnType<typeof readPage>>;
  try {
    page = await readPage(bytes);
  } catch {
    return null;
  }
  const { width, height, pieces, shapes } = page;
  if (pieces.length < 5) return null;

  // Body text: the size most characters have.
  const body = mostOf(pieces.map((p) => [Math.round(p.size * 2) / 2, p.text.length])) ?? 10;

  // The accent: the most used colourful text colour, else that of the lines.
  const textAccent = mostOf(
    pieces.filter((p) => isColourful(p.colour)).map((p) => [p.colour, p.text.length]),
  );
  const shapeAccent = mostOf(
    shapes.filter((s) => isColourful(s.colour)).map((s) => [s.colour, s.width]),
  );
  const accent = textAccent ?? shapeAccent ?? null;
  const isAccent = (colour: string) => accent !== null && colour === accent;

  // Your name: the biggest text in the top quarter of the page.
  const top = pieces.filter((p) => p.y > height * 0.7);
  const name = [...(top.length ? top : pieces)].sort((a, b) => b.size - a.size)[0];
  if (!name) return null;
  const ratio = name.size / body;
  const centre = Math.abs(name.x + name.width / 2 - width / 2) < width * 0.08;

  // Headings: short lines that name a section.
  const headings = pieces.filter(
    (p) => p !== name && p.text.length <= 40 && HEADINGS.test(p.text.replace(/[:|•]/g, '').trim()),
  );
  const nearHeading = (s: Shape, h: Piece) => Math.abs(s.y - h.y) < h.size * 1.6;
  const rules = shapes.filter((s) => s.height < 3 && s.width > width * 0.3);
  const bars = shapes.filter((s) => s.width > 1 && s.width < 14 && s.height > 4 && s.height < 30);
  const ruled = headings.filter((h) => rules.some((s) => nearHeading(s, h))).length;
  const barred = headings.filter((h) =>
    bars.some((s) => nearHeading(s, h) && s.x < h.x && h.x - s.x < 24),
  ).length;
  const half = Math.max(1, headings.length / 2);
  const order = [...headings].sort((a, b) => b.y - a.y).map((h) => h.text);
  const skillsAt = order.findIndex((t) => SKILLS.test(t));
  const experienceAt = order.findIndex((t) => EXPERIENCE.test(t));

  // Dates: on the right of the line, or at the start of their own line.
  const dates = pieces.filter((p) => DATE.test(p.text) && p.text.length < 40);
  const rightDates = dates.filter((p) => p.x > width * 0.5 && p.x + p.width > width * 0.75);

  // A second column: much text starting a third of the way in, not counting dates.
  const inner = pieces.filter(
    (p) => p.x > width * 0.3 && p.x < width * 0.7 && !DATE.test(p.text) && p !== name,
  );

  const families = await fontFamilies(bytes);
  const family = families[0] ?? null;

  return {
    ...DEFAULT_DESIGN,
    font: family ? fontKind(family) : page.serifStyle ? 'serif' : 'sans',
    accent: (accent ?? '#222222').replace('#', '').toUpperCase(),
    nameSize: ratio > 2.2 ? 'huge' : ratio > 1.4 ? 'large' : 'normal',
    nameStyle: upper(name.text) ? 'caps' : name.bold ? 'bold' : 'plain',
    nameColour: isAccent(name.colour) ? 'accent' : 'black',
    align: centre ? 'centre' : 'left',
    headingStyle: ruled >= half ? 'rule' : barred >= half ? 'bar' : 'plain',
    headingCase: headings.filter((h) => upper(h.text)).length >= half ? 'upper' : 'normal',
    headingColour: headings.filter((h) => isAccent(h.colour)).length >= half ? 'accent' : 'black',
    dates: dates.length && rightDates.length * 2 >= dates.length ? 'right' : 'below',
    density: body < 10 ? 'compact' : 'normal',
    skillsFirst: skillsAt >= 0 && (experienceAt < 0 || skillsAt < experienceAt),
    photo: page.images > 0,
    twoColumns: inner.length > pieces.length * 0.3,
    fontName: family,
    fontId: family ? openFontId(family) : null,
  };
}
