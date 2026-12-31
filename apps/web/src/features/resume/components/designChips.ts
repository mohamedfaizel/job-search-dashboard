import type { MyDesign } from '@jobsearch/data';
import type { useTranslations } from 'next-intl';

/** What My design took from your resume, as short labels. */
export function designChips(d: MyDesign, t: ReturnType<typeof useTranslations<'Resume.look'>>) {
  return [
    t(`myDesignFont.${d.font}`),
    t(`myDesignAlign.${d.align}`),
    t(`myDesignHeading.${d.headingStyle}`),
    d.headingCase === 'upper' ? t('myDesignCaps') : null,
    d.dates === 'right' ? t('myDesignDatesRight') : t('myDesignDatesBelow'),
    d.companyFirst ? t('myDesignCompanyFirst') : null,
    d.skillsFirst ? t('myDesignSkillsFirst') : null,
    d.density === 'compact' ? t('myDesignCompact') : null,
  ].filter((c): c is string => !!c);
}
