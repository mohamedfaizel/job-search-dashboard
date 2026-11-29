import { describe, expect, it } from 'vitest';
import {
  fromPersonio,
  fromRecruitee,
  fromSmartRecruiters,
  withSmartRecruitersText,
} from './more-feeds';

const PERSONIO = `<?xml version="1.0" encoding="UTF-8"?>
<workzag-jobs>
<position>
    <id>2908467</id>
    <subcompany>Acme SE &amp; Co. KG</subcompany>
    <office>Munich</office>
    <department>Product and Tech</department>
    <name>Software Developer (m/w/d)</name>
    <jobDescriptions>
        <jobDescription>
            <name>Your tasks</name>
            <value><![CDATA[<p>Build <b>APIs</b></p>]]></value>
        </jobDescription>
        <jobDescription>
            <name>Your profile</name>
            <value><![CDATA[<ul><li>TypeScript</li></ul>]]></value>
        </jobDescription>
    </jobDescriptions>
    <employmentType>permanent</employmentType>
    <schedule>full-time</schedule>
    <createdAt>2026-11-26T13:59:59+00:00</createdAt>
</position>
<position>
    <id>2903544</id>
    <office>Remote</office>
    <name>Working Student</name>
    <jobDescriptions></jobDescriptions>
    <employmentType>working_student</employmentType>
    <schedule>part-time</schedule>
</position>
<position><id>1</id></position>
</workzag-jobs>`;

describe('more feeds', () => {
  it('reads Personio XML', () => {
    const [first, second, ...rest] = fromPersonio(PERSONIO, 'acme');
    expect(rest).toEqual([]);
    expect(first).toMatchObject({
      id: '2908467',
      title: 'Software Developer (m/w/d)',
      url: 'https://acme.jobs.personio.de/job/2908467',
      company: 'Acme SE & Co. KG',
      location: 'Munich',
      remote: null,
      postedAt: new Date('2026-11-26T13:59:59Z'),
      employmentType: 'full-time',
      department: 'Product and Tech',
      description: 'Your tasks\nBuild APIs\n\nYour profile\n- TypeScript',
    });
    expect(second).toMatchObject({
      company: null,
      remote: true,
      postedAt: null,
      employmentType: 'internship',
      description: null,
    });
  });

  it('reads a SmartRecruiters list, then adds the text from its page', () => {
    const [posting] = fromSmartRecruiters(
      [
        {
          id: '744',
          name: 'Java Entwickler (m/w/d)',
          releasedDate: '2026-11-29T07:12:43.078Z',
          company: { identifier: 'BoschGroup', name: 'Bosch Group' },
          location: { city: 'stuttgart', country: 'de', remote: false },
          typeOfEmployment: { label: 'Full-time' },
        },
        { id: 'no-title' },
      ],
      'boschgroup',
    );
    expect(posting).toMatchObject({
      id: '744',
      url: 'https://jobs.smartrecruiters.com/BoschGroup/744',
      company: 'Bosch Group',
      location: 'stuttgart, DE',
      remote: false,
      employmentType: 'full-time',
      description: null,
    });
    const full = withSmartRecruitersText(posting!, {
      postingUrl: 'https://jobs.smartrecruiters.com/BoschGroup/744-java',
      jobAd: {
        sections: {
          jobDescription: { title: 'Job Description', text: '<p>Write Java</p>' },
          qualifications: { title: 'Qualifications', text: '' },
        },
      },
    });
    expect(full.url).toBe('https://jobs.smartrecruiters.com/BoschGroup/744-java');
    expect(full.description).toBe('Job Description\nWrite Java\n\nQualifications');
  });

  it('reads Recruitee', () => {
    const [job, onSite] = fromRecruitee({
      offers: [
        {
          id: 2830820,
          title: 'Software Developer (m/f/d)',
          careers_url: 'https://careers.chaos.com/o/software-developer-mfd',
          company_name: 'Chaos',
          city: 'Karlsruhe',
          country: 'Germany',
          remote: true,
          employment_type_code: 'fulltime_permanent',
          department: 'Engineering',
          published_at: '2026-11-18 11:13:07 UTC',
          description: '<p>Build 3D tools</p>',
          requirements: '<p>C++</p>',
        },
        {
          id: 2,
          title: 'Cook',
          careers_url: 'https://x.recruitee.com/o/cook',
          location: 'Gilching',
          on_site: true,
          employment_type_code: 'parttime',
        },
        { id: 3, title: 'No link' },
      ],
    });
    expect(job).toMatchObject({
      id: '2830820',
      company: 'Chaos',
      location: 'Karlsruhe, Germany',
      remote: true,
      postedAt: new Date('2026-11-18T11:13:07Z'),
      employmentType: 'full-time',
      description: 'Build 3D tools\n\nC++',
    });
    expect(job?.raw).not.toHaveProperty('description', expect.anything());
    expect(onSite).toMatchObject({
      location: 'Gilching',
      remote: false,
      employmentType: 'part-time',
    });
  });
});
