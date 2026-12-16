import { describe, expect, it } from 'vitest';
import { achievementIdeas, bankLines, withAchievements } from './achievementIdeas';

const RESUME = [
  'Mohamed Example',
  'mo@example.com | +49 151 2345678 | https://github.com/mo',
  'Frontend Developer, Acme GmbH',
  '2019 – 2022',
  'Jan 2023 – Present',
  '• Cut page load time by 40% with lazy loading',
  '- Led a team of 6 developers on the payment app',
  '* Built 12 reusable React components',
  'React 18',
  '• Cut page load time by 40% with lazy loading',
].join('\n');

describe('achievementIdeas', () => {
  it('offers the lines with numbers, without bullets, dates, contacts or doubles', () => {
    expect(achievementIdeas(RESUME, '')).toEqual([
      'Cut page load time by 40% with lazy loading',
      'Led a team of 6 developers on the payment app',
      'Built 12 reusable React components',
    ]);
  });

  it('leaves out what the bank already has', () => {
    expect(achievementIdeas(RESUME, 'cut page load time by 40% with lazy loading\n')).not.toContain(
      'Cut page load time by 40% with lazy loading',
    );
  });

  it('offers at most 8 and skips very long lines', () => {
    const many = Array.from({ length: 12 }, (_, i) => `Shipped feature number ${i + 1} on time`);
    expect(achievementIdeas([...many, `${'x '.repeat(120)} 5`].join('\n'), '')).toHaveLength(8);
  });
});

describe('the bank', () => {
  it('reads and adds lines', () => {
    expect(bankLines(' a \n\n b')).toEqual(['a', 'b']);
    expect(withAchievements('a\n', ['b', 'c'])).toBe('a\nb\nc');
  });
});
