import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATES, draftsFrom, fillTemplate, templateValues } from './messageTemplates';
import { CONNECT_LIMIT } from './recruiterDrafts';

const input = {
  language: 'en',
  firstName: 'Ada',
  fullName: 'Ada Lovelace',
  headline: 'Data Engineer',
  yearsExperience: 7,
  skills: ['SQL', 'Python', 'dbt', 'Airflow'],
  achievement: 'Cut the nightly load from 4 h to 40 min.',
  title: 'Data Engineer',
  company: 'Zalando',
  recipient: 'Jana',
};

describe('message templates', () => {
  it('fills every placeholder for the job and person', () => {
    expect(templateValues(input)).toMatchObject({
      name: 'Jana',
      years: '7',
      skills: 'SQL, Python and dbt',
      achievement: 'Cut the nightly load from 4 h to 40 min',
    });
    expect(fillTemplate('Hi {name}, {title} at {company}. {unknown}', templateValues(input))).toBe(
      'Hi Jana, Data Engineer at Zalando. {unknown}',
    );
  });

  it('leaves no gap where a value is empty', () => {
    const values = templateValues({ ...input, recipient: '', yearsExperience: null });
    expect(values.years).toBe('');
    expect(fillTemplate('Hi {name}, thanks !  \nBye ', values)).toBe('Hi, thanks!\nBye');
  });

  it('uses your template in the job’s language, else the app’s wording', () => {
    const own = draftsFrom(input, [
      { kind: 'recruiter', language: 'en', body: 'Dear {name}, about {title}.' },
      { kind: 'thanks', language: 'de', body: 'Danke {name}' },
    ]);
    expect(own.recruiter).toBe('Dear Jana, about Data Engineer.');
    expect(own.thanks).toContain('Thank you for taking the time');
    const german = draftsFrom({ ...input, language: 'de' }, [
      { kind: 'thanks', language: 'de', body: 'Danke {name}' },
    ]);
    expect(german.thanks).toBe('Danke Jana');
  });

  it('keeps the connection note to LinkedIn’s limit', () => {
    const long = draftsFrom(input, [{ kind: 'connect', language: 'en', body: 'x'.repeat(500) }]);
    expect(long.connect).toHaveLength(CONNECT_LIMIT);
  });

  it('has the same placeholders in English and German', () => {
    const words = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const kind of ['connect', 'recruiter', 'thanks'] as const) {
      expect(words(DEFAULT_TEMPLATES.de[kind])).toEqual(words(DEFAULT_TEMPLATES.en[kind]));
    }
  });
});
