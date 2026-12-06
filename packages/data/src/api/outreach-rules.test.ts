import { describe, expect, it } from 'vitest';
import type { OutreachThread } from './outreach';
import {
  daysSince,
  dueOutreach,
  firstOutreachChannel,
  firstOutreachPurpose,
  followUpInDays,
  linkedInNoteMax,
  outreachCopyText,
  outreachStatusKey,
  outreachStepOpen,
  splitReasons,
} from './outreach-rules';
import type { JobContact } from './people';

const thread = (over: Partial<OutreachThread> = {}) =>
  ({
    purpose: 'HIRING_MANAGER_INTRO',
    status: 'DRAFTED',
    followUpCount: 0,
    allowedActions: ['EDIT'],
    ...over,
  }) as OutreachThread;
const latest = { sentAt: null } as OutreachThread['steps'][number]['latest'];

describe('Outreach rules shared by web and phone', () => {
  it('picks a channel that fits, email only with a published address', () => {
    expect(firstOutreachChannel('HIRING_MANAGER_INTRO', true)).toBe('EMAIL');
    expect(firstOutreachChannel('HIRING_MANAGER_INTRO', false)).toBe('LINKEDIN');
    expect(firstOutreachChannel('APPLICATION_FOLLOW_UP', false)).toBe('OTHER');
  });

  it('starts recruiters and HR with a recruiter intro, everyone else with a manager intro', () => {
    const who = (roleKind: string, roleKindByUser: string | null = null) =>
      firstOutreachPurpose({ roleKind, roleKindByUser } as JobContact);
    expect(who('RECRUITER')).toBe('RECRUITER_INTRO');
    expect(who('HIRING_LEAD', 'HR')).toBe('RECRUITER_INTRO');
    expect(who('HIRING_LEAD')).toBe('HIRING_MANAGER_INTRO');
  });

  it('adds the source line once, and the subject only when there is one', () => {
    expect(outreachCopyText('S', 'B', 'L')).toBe('S\n\nB\n\n--\nL');
    expect(outreachCopyText('', 'B', '')).toBe('B');
  });

  it('lets you edit the first message before it is sent, then only the next follow-up', () => {
    expect(outreachStepOpen(thread(), 0, latest)).toBe(true);
    expect(outreachStepOpen(thread({ status: 'SENT', followUpCount: 0 }), 0, latest)).toBe(false);
    expect(outreachStepOpen(thread({ status: 'SENT', followUpCount: 0 }), 1, latest)).toBe(true);
    expect(outreachStepOpen(thread({ allowedActions: [] }), 0, latest)).toBe(false);
  });

  it('counts the LinkedIn note with its source line', () => {
    expect(linkedInNoteMax(thread({ purpose: 'LINKEDIN_CONNECT' }), 0, 'x'.repeat(49))).toBe(150);
    expect(linkedInNoteMax(thread(), 0, 'x')).toBeUndefined();
  });

  it('names status buttons, splits reasons and finds due follow-ups', () => {
    expect(outreachStatusKey('NO_RESPONSE')).toBe('noResponse');
    expect(outreachStatusKey('FOLLOW_UP_SENT')).toBe('ready');
    const reasons = [
      { code: 'OLD_EVIDENCE', evidenceId: null, team: null, days: 140 },
      { code: 'TEAM_LEADER', evidenceId: 1, team: null, days: null },
    ] as JobContact['reasons'];
    expect(splitReasons(reasons).main?.code).toBe('TEAM_LEADER');
    expect(splitReasons(reasons).warning?.code).toBe('OLD_EVIDENCE');
    const anna = {
      threads: [
        { id: 1, status: 'FOLLOW_UP_DUE' },
        { id: 2, status: 'SENT' },
      ],
    } as JobContact;
    expect(dueOutreach([anna]).map((d) => d.thread.id)).toEqual([1]);
  });

  it('puts reminder dates at noon UTC', () => {
    expect(followUpInDays(7, new Date('2026-12-06T23:30:00.000Z'))).toBe(
      '2026-12-13T12:00:00.000Z',
    );
  });

  it('counts whole days since you wrote', () => {
    const now = Date.parse('2026-12-07T10:00:00.000Z');
    expect(daysSince('2026-12-01T11:00:00.000Z', now)).toBe(5);
    expect(daysSince('2026-12-08T10:00:00.000Z', now)).toBe(0);
  });
});
