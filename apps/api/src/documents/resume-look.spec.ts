import { cmyk, grayscale, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { fontFamily, fontKind, isColourful, openFontId, readResumeLook } from './resume-look';

const navy = rgb(0x1f / 255, 0x3a / 255, 0x68 / 255);

/** A one-page resume made with pdf-lib, in the look the options ask for. */
async function resume(look: {
  serif?: boolean;
  centred?: boolean;
  upperHeadings?: boolean;
  rule?: boolean;
  bar?: boolean;
  colour?: boolean;
  datesRight?: boolean;
  skillsFirst?: boolean;
  small?: boolean;
  twoColumns?: boolean;
  nameSize?: number;
  nameCaps?: boolean;
  space?: 'gray' | 'cmyk';
  photo?: boolean;
  colourRuleOnly?: boolean;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const bold = await doc.embedFont(
    look.serif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold,
  );
  const font = await doc.embedFont(look.serif ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const accent =
    look.space === 'gray'
      ? grayscale(0.2)
      : look.space === 'cmyk'
        ? cmyk(0.7, 0.45, 0, 0.6)
        : look.colour === false || look.colourRuleOnly
          ? rgb(0, 0, 0)
          : navy;
  const ruleColour = look.colourRuleOnly ? navy : accent;
  const nameSize = look.nameSize ?? 26;
  const body = look.small ? 9 : 11;
  const name = look.nameCaps ? 'MOHAMED FAIZEL' : 'Mohamed Faizel';
  const nameWidth = bold.widthOfTextAtSize(name, nameSize);
  page.drawText(name, {
    x: look.centred ? (595 - nameWidth) / 2 : 50,
    y: 790,
    size: nameSize,
    font: bold,
    color: accent,
  });
  let y = 750;
  const sections = look.skillsFirst
    ? ['Skills', 'Experience', 'Education']
    : ['Summary', 'Experience', 'Skills', 'Education'];
  for (const section of sections) {
    const title = look.upperHeadings ? section.toUpperCase() : section;
    page.drawText(title, { x: 50, y, size: 13, font: bold, color: accent });
    if (look.rule) {
      page.drawLine({
        start: { x: 50, y: y - 4 },
        end: { x: 545, y: y - 4 },
        thickness: 0.6,
        color: ruleColour,
      });
    }
    if (look.bar) {
      page.drawRectangle({ x: 40, y: y - 1, width: 4, height: 12, color: accent });
    }
    y -= 20;
    page.drawText('Senior Frontend Engineer at Example GmbH', { x: 50, y, size: body, font });
    page.drawText('08/2022 – 05/2026', {
      x: look.datesRight ? 460 : 50,
      y: look.datesRight ? y : y - 14,
      size: body,
      font,
    });
    y -= 30;
    for (let i = 0; i < 3; i++) {
      page.drawText('Built dashboards used by many teams every day.', {
        x: look.twoColumns ? 260 : 60,
        y,
        size: body,
        font,
      });
      y -= 15;
    }
    y -= 10;
  }
  if (look.photo) {
    // A 1×1 PNG is enough to count as a photo.
    const png = await doc.embedPng(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    );
    page.drawImage(png, { x: 480, y: 760, width: 60, height: 60 });
  }
  return doc.save();
}

describe('fontFamily', () => {
  it('drops the subset tag, style and PostScript endings', () => {
    expect(fontFamily('ABCDEF+ArialMT')).toBe('Arial');
    expect(fontFamily('TimesNewRomanPS-BoldMT')).toBe('Times New Roman');
    expect(fontFamily('Calibri-Bold')).toBe('Calibri');
    expect(fontFamily('SourceSans3-Regular')).toBe('Source Sans 3');
    expect(fontFamily('LatoBold')).toBe('Lato');
  });
});

describe('fontKind and openFontId', () => {
  it('tells serif, sans and the LaTeX look apart', () => {
    expect(fontKind('Times New Roman')).toBe('serif');
    expect(fontKind('Arial')).toBe('sans');
    expect(fontKind('Noto Sans')).toBe('sans');
    expect(fontKind('CMR10')).toBe('latin');
    expect(fontKind('LM Roman')).toBe('latin');
  });

  it('finds the open font of the same family', () => {
    expect(openFontId('Lato')).toBe('lato');
    expect(openFontId('Source Sans 3')).toBe('sourcesans');
    expect(openFontId('EB Garamond')).toBe('garamond');
    expect(openFontId('Arial')).toBeNull();
  });
});

describe('isColourful', () => {
  it('is false for black, white and grey', () => {
    expect(isColourful('#000000')).toBe(false);
    expect(isColourful('#777777')).toBe(false);
    expect(isColourful('#1f3a68')).toBe(true);
  });
});

describe('readResumeLook', () => {
  it('reads a left, sans-serif resume with coloured headings and a rule', async () => {
    const look = await readResumeLook(await resume({ rule: true, upperHeadings: true }));
    expect(look).toMatchObject({
      font: 'sans',
      fontName: 'Helvetica',
      fontId: null,
      accent: '1F3A68',
      align: 'left',
      nameColour: 'accent',
      nameSize: 'huge',
      nameStyle: 'bold',
      headingStyle: 'rule',
      headingCase: 'upper',
      headingColour: 'accent',
      dates: 'below',
      density: 'normal',
      skillsFirst: false,
      twoColumns: false,
      photo: false,
    });
  });

  it('reads a centred serif resume with bars, dates on the right and skills first', async () => {
    const look = await readResumeLook(
      await resume({
        serif: true,
        centred: true,
        bar: true,
        datesRight: true,
        skillsFirst: true,
        small: true,
      }),
    );
    expect(look).toMatchObject({
      font: 'serif',
      fontName: 'Times',
      align: 'centre',
      headingStyle: 'bar',
      headingCase: 'normal',
      dates: 'right',
      skillsFirst: true,
      density: 'compact',
    });
  });

  it('reads a black and white resume with plain headings and two columns', async () => {
    const look = await readResumeLook(await resume({ colour: false, twoColumns: true }));
    expect(look).toMatchObject({
      accent: '222222',
      nameColour: 'black',
      headingColour: 'black',
      headingStyle: 'plain',
      twoColumns: true,
    });
  });

  it('reads a grey resume with a caps name of normal size and a photo', async () => {
    const look = await readResumeLook(
      await resume({ space: 'gray', nameCaps: true, nameSize: 13, photo: true }),
    );
    expect(look).toMatchObject({
      accent: '222222',
      nameStyle: 'caps',
      nameSize: 'normal',
      photo: true,
    });
  });

  it('reads a CMYK colour and a large name', async () => {
    const look = await readResumeLook(await resume({ space: 'cmyk', nameSize: 18 }));
    expect(look?.accent).toBe('1F3E61');
    expect(look?.nameSize).toBe('large');
    expect(look?.headingColour).toBe('accent');
  });

  it('takes the colour of the lines when all text is black', async () => {
    const look = await readResumeLook(await resume({ rule: true, colourRuleOnly: true }));
    expect(look).toMatchObject({
      accent: '1F3A68',
      headingStyle: 'rule',
      headingColour: 'black',
      nameColour: 'black',
    });
  });

  it('gives null for a file that is not a PDF or has no text', async () => {
    expect(await readResumeLook(new TextEncoder().encode('not a pdf'))).toBeNull();
    const empty = await PDFDocument.create();
    empty.addPage();
    expect(await readResumeLook(await empty.save())).toBeNull();
  });
});
