import { describe, expect, it } from 'vitest';
import {
  addLines,
  lineKey,
  moveLine,
  numbersIn,
  pastedLines,
  setLine,
  toldByStory,
} from './achievementRows';

const bank = 'Cut load from 4 h to 40 min\nLed 12 reports\nTrained new people';

describe('achievement rows', () => {
  it('finds up to 2 numbers with their unit, not years', () => {
    expect(numbersIn('Cut load from 4 h to 40 min (2023)')).toEqual(['4 h', '40 min']);
    expect(numbersIn('Saved 20% and 3 days and 5 people')).toEqual(['20%', '3 days']);
    expect(numbersIn('Trained new people')).toEqual([]);
  });

  it('reads pasted text as lines without list marks', () => {
    expect(pastedLines('- One\n\n• Two \n  ')).toEqual(['One', 'Two']);
  });

  it('adds new lines once', () => {
    expect(addLines('A', ['a', 'B', 'b', ' '])).toBe('A\nB');
  });

  it('changes, removes and moves one line', () => {
    expect(setLine(bank, 2, 'Trained 5 people')).toBe(
      'Cut load from 4 h to 40 min\nLed 12 reports\nTrained 5 people',
    );
    expect(setLine(bank, 0, ' ')).toBe('Led 12 reports\nTrained new people');
    expect(setLine(bank, 9, 'x')).toBe(bank);
    expect(moveLine(bank, 2, 0)).toBe(
      'Trained new people\nCut load from 4 h to 40 min\nLed 12 reports',
    );
    expect(moveLine(bank, 0, 5)).toBe(bank);
  });

  it('knows when a story tells a line', () => {
    const story = { title: 'X', situation: '', task: '', action: '', result: 'We led 12 reports.' };
    expect(lineKey(' Led, 12! ')).toBe('led 12');
    expect(toldByStory('Led 12 reports', [story])).toBe(true);
    expect(toldByStory('Trained new people', [story])).toBe(false);
    expect(toldByStory('—', [story])).toBe(false);
  });
});
