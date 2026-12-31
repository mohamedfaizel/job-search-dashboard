import { describe, expect, it } from 'vitest';
import { lookedBackFarEnough } from './record-run';
import { fitsWords, titleWords } from './word-match';

describe('titleWords', () => {
  it('drops seniority and filler words', () => {
    expect(titleWords(['Senior Frontend (m/w/d)'])).toEqual(['frontend']);
  });

  it('drops words every job has, unless nothing else is left', () => {
    expect(titleWords(['Frontend Developer'])).toEqual(['frontend']);
    expect(titleWords(['Software Engineer'])).toEqual(['software', 'engineer']);
  });

  it('joins the words of several titles once', () => {
    expect(titleWords(['React Developer', 'react engineer', ''])).toEqual(['react']);
    expect(titleWords(undefined)).toEqual([]);
  });
});

describe('fitsWords', () => {
  it('keeps a job whose title has a title word, in any order', () => {
    expect(fitsWords({ title: 'Frontend Developer (Senior)' }, ['Senior Frontend'], [])).toBe(true);
    expect(fitsWords({ title: 'Frontend-Entwickler' }, ['Senior Frontend'], [])).toBe(true);
  });

  it('drops a job that only shares the seniority word', () => {
    expect(fitsWords({ title: 'Senior Java Fullstack Entwickler' }, ['Senior Frontend'], [])).toBe(
      false,
    );
  });

  it('keeps a job whose title or ad names a skill as a whole word', () => {
    const job = { title: 'Senior Fullstack', description: 'Wir nutzen React-Komponenten.' };
    expect(fitsWords(job, ['Senior Frontend'], ['React'])).toBe(true);
    expect(fitsWords({ title: 'Reactive Systems Engineer' }, ['Frontend'], ['react'])).toBe(false);
    expect(fitsWords({ title: 'Dev', description: 'C# and .NET' }, ['Frontend'], ['C#'])).toBe(
      true,
    );
  });

  it('finds a skill of several words as written', () => {
    const job = { title: 'Developer', description: 'Experience with Google Cloud is a plus' };
    expect(fitsWords(job, ['Frontend'], ['google cloud'])).toBe(true);
    expect(fitsWords(job, ['Frontend'], ['amazon web services'])).toBe(false);
  });

  it('keeps every job when there is nothing to check', () => {
    expect(fitsWords({ title: 'Anything' }, ['Senior'], [' '])).toBe(true);
    expect(fitsWords({ title: 'Anything', description: null }, undefined, undefined)).toBe(true);
  });
});

describe('lookedBackFarEnough', () => {
  it('is true only when the earlier run looked back at least as far', () => {
    expect(lookedBackFarEnough({ maxAgeDays: 30 }, 7)).toBe(true);
    expect(lookedBackFarEnough({ maxAgeDays: 7 }, 7)).toBe(true);
    expect(lookedBackFarEnough({ maxAgeDays: 3 }, 30)).toBe(false);
  });

  it('is false when the run saved no window', () => {
    expect(lookedBackFarEnough({}, 3)).toBe(false);
    expect(lookedBackFarEnough(null, 3)).toBe(false);
    expect(lookedBackFarEnough('x', 3)).toBe(false);
  });
});
