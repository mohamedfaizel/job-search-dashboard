import { describe, expect, it } from 'vitest';
import { RESUME_SWATCHES, styleInputOf } from './documents';
import type { DocumentStyle } from './types';

describe('styleInputOf', () => {
  it('keeps every setting and My design colour, and drops what is read-only', () => {
    const style = {
      resumeTemplate: 'design',
      coverLetterLayout: 'auto',
      accentColor: RESUME_SWATCHES[0].hex,
      font: 'auto',
      showPhoto: false,
      hasPhoto: true,
      picked: true,
      myDesign: { accent: '0E7C66' },
      fontSize: 10,
      margin: null,
      lineSpacing: 1,
      compact: false,
      skillsStyle: 'index',
      skillsBold: true,
      headingStyle: 'auto',
      datesSide: 'right',
      bulletStyle: 'dot',
    } as unknown as DocumentStyle;
    const input = styleInputOf(style);
    expect(input).toMatchObject({ resumeTemplate: 'design', fontSize: 10, designAccent: '0E7C66' });
    expect(input).not.toHaveProperty('hasPhoto');
    expect(styleInputOf({ ...style, myDesign: null }).designAccent).toBeNull();
  });
});
