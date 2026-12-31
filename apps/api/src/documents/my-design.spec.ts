import { describe, expect, it } from 'vitest';
import {
  buildDesignPrompt,
  DEFAULT_DESIGN,
  DesignReplyError,
  parseDesign,
  toDesign,
} from './my-design';
import { parseResume } from './resume-doc';
import { fontOf, resumeTex, templateFont } from './templates';

const REPLY = `Here is the design of your resume:
\`\`\`json
{
  "font": "serif",
  "accent": "#1e3a5f",
  "nameSize": "huge",
  "nameStyle": "caps",
  "nameColour": "accent",
  "align": "center",
  "headingStyle": "bar",
  "headingCase": "upper",
  "headingColour": "black",
  "dates": "right",
  "companyFirst": true,
  "density": "compact",
  "skillsFirst": true,
  "photo": true,
  "twoColumns": true
}
\`\`\``;

describe('My design', () => {
  it('asks Claude for every setting, as JSON only', () => {
    const prompt = buildDesignPrompt();
    expect(prompt).toContain('I attached my resume');
    // The font name and open font are read from the file itself, never asked from Claude.
    for (const key of Object.keys(DEFAULT_DESIGN).filter((k) => !k.startsWith('font'))) {
      expect(prompt).toContain(`"${key}":`);
    }
    expect(prompt).toContain('"font":');
    expect(prompt).toContain('Reply with only this JSON');
  });

  it('reads a reply in a code fence, with "center" spelled the American way', () => {
    expect(parseDesign(REPLY)).toEqual({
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
      density: 'compact',
      skillsFirst: true,
      photo: true,
      twoColumns: true,
      fontName: null,
      fontId: null,
    });
  });

  it('keeps a font name read from a file, without odd characters', () => {
    const d = toDesign({ fontName: 'Times New Roman\\input', fontId: 'lato' });
    expect(d.fontName).toBe('Times New Romaninput');
    expect(d.fontId).toBe('lato');
    expect(toDesign({ fontName: '  ', fontId: 'Bad Id!' })).toMatchObject({
      fontName: null,
      fontId: null,
    });
  });

  it('uses the default for a wrong or missing value, and never takes LaTeX', () => {
    const d = parseDesign('{"font": "\\\\input{/etc/passwd}", "accent": "red", "photo": "yes"}');
    expect(d.font).toBe('sans');
    expect(d.accent).toBe(DEFAULT_DESIGN.accent);
    expect(d.photo).toBe(false);
    expect(toDesign(null)).toEqual(DEFAULT_DESIGN);
  });

  it('refuses a reply without JSON', () => {
    expect(() => parseDesign('Sorry, I cannot see a file.')).toThrow(DesignReplyError);
    expect(() => parseDesign('{ not json }')).toThrow(DesignReplyError);
  });

  it('typesets a resume in My design', () => {
    const doc = parseResume(
      '# Jane Doe\n## Experience\n### Dev | Acme\nBerlin | 01/2020 - today\n- Built it.\n## Skills\n- React',
      'X',
    );
    const look = {
      template: 'design' as const,
      design: parseDesign(REPLY),
      accent: '1E3A5F',
      font: 'auto' as const,
      photo: null,
      language: 'en',
    };
    const tex = resumeTex(doc, look);
    expect(tex).toContain('TeX Gyre Pagella');
    expect(tex).toContain('\\definecolor{accent}{HTML}{1E3A5F}');
    expect(tex).toContain('\\MakeUppercase{Jane Doe}');
    expect(tex).toContain('\\begin{center}');
    // Company first, dates on the right, Skills before Experience.
    expect(tex).toContain('\\textbf{Acme}\\hfill{\\small\\color{muted}Berlin | 01/2020 - today}');
    expect(tex.indexOf('Skills')).toBeLessThan(tex.indexOf('Experience'));
    expect(tex).not.toContain('etc/passwd');
  });

  it('uses the open font your resume is in, unless you pick another type', () => {
    const design = { ...DEFAULT_DESIGN, fontId: 'lato', fontName: 'Lato' };
    const look = { template: 'design' as const, design, font: 'auto' as const, layout: null };
    expect(fontOf(look)).toBe('Lato');
    expect(fontOf({ ...look, font: 'merriweather' })).toBe('Merriweather');
    expect(fontOf({ ...look, design: { ...design, fontId: 'nope' } })).toBe('TeX Gyre Heros');
    expect(templateFont('design', design)).toBe('Lato');
    expect(templateFont('classic', null)).toBe('Pagella');
    expect(templateFont('jake', null)).toBe('Latin Modern Roman');
    expect(templateFont('design', null)).toBe('Heros');
  });
});
