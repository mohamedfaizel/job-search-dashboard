import { describe, expect, it } from 'vitest';
import { FLUENT_GERMAN, germanTip, searchedWords, titleTips, titleWords, TITLE_WORD } from './tips';

const job = (title: string, hidden: boolean, tooMuchGerman = false) => ({
  title,
  hidden,
  tooMuchGerman,
});
const many = (n: number, title: string, hidden: boolean, tooMuchGerman = false) =>
  Array.from({ length: n }, () => job(title, hidden, tooMuchGerman));

describe('search tuner', () => {
  it('splits titles into useful words', () => {
    expect([...titleWords('Senior Java-Entwickler (m/w/d) für Backend & C++')]).toEqual([
      'senior',
      'java',
      'entwickler',
      'backend',
      'c++',
    ]);
  });

  it('suggests a word you keep hiding', () => {
    const jobs = [...many(5, 'Senior Java Developer', true), job('Java Developer', false)];
    const tips = titleTips(jobs, new Set(['developer', 'java']));
    expect(tips).toEqual([{ kind: TITLE_WORD, value: 'senior', hidden: 5, total: 5 }]);
  });

  it('needs 5 hidden jobs and 80% of them hidden', () => {
    expect(titleTips(many(4, 'Senior Tester', true), new Set())).toEqual([]);
    const mixed = [...many(5, 'Senior Tester', true), ...many(2, 'Senior Tester', false)];
    expect(titleTips(mixed, new Set())).toEqual([]);
  });

  it('shows at most 3 tips, most hidden first', () => {
    const jobs = [
      ...many(7, 'alpha', true),
      ...many(6, 'bravo', true),
      ...many(5, 'charlie', true),
      ...many(5, 'delta', true),
    ];
    expect(titleTips(jobs, new Set()).map((t) => t.value)).toEqual(['alpha', 'bravo', 'charlie']);
  });

  it('suggests skipping fluent German when you hide most such jobs', () => {
    expect(germanTip(many(5, 'Dev', true, true))).toEqual({
      kind: FLUENT_GERMAN,
      value: '',
      hidden: 5,
      total: 5,
    });
    expect(germanTip([...many(5, 'Dev', true, true), ...many(3, 'Dev', false, true)])).toBeNull();
    expect(germanTip(many(9, 'Dev', true, false))).toBeNull();
  });

  it('collects the words you search for', () => {
    expect([...searchedWords([['Frontend Developer'], ['React']])]).toEqual([
      'frontend',
      'developer',
      'react',
    ]);
  });
});
