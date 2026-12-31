import type { MyDesign } from '@jobsearch/data';
import { describe, expect, it } from 'vitest';
import { designChips } from './designChips';

// Echo the key, so the test sees which labels were picked.
const t = ((key: string) => key) as unknown as Parameters<typeof designChips>[1];

const base = {
  font: 'serif',
  align: 'left',
  headingStyle: 'rule',
  headingCase: 'normal',
  dates: 'below',
  companyFirst: false,
  skillsFirst: false,
  density: 'normal',
} as MyDesign;

describe('designChips', () => {
  it('lists only what is set', () => {
    expect(designChips(base, t)).toEqual([
      'myDesignFont.serif',
      'myDesignAlign.left',
      'myDesignHeading.rule',
      'myDesignDatesBelow',
    ]);
  });

  it('adds caps, right dates, company first, skills first and compact', () => {
    const all = {
      ...base,
      headingCase: 'upper',
      dates: 'right',
      companyFirst: true,
      skillsFirst: true,
      density: 'compact',
    } as MyDesign;
    expect(designChips(all, t)).toEqual([
      'myDesignFont.serif',
      'myDesignAlign.left',
      'myDesignHeading.rule',
      'myDesignCaps',
      'myDesignDatesRight',
      'myDesignCompanyFirst',
      'myDesignSkillsFirst',
      'myDesignCompact',
    ]);
  });
});
