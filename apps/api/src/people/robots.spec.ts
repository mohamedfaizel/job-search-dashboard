import { describe, expect, it } from 'vitest';
import { ALLOW_ALL, DISALLOW_ALL, parseRobots, robotsAllow } from './robots';

describe('robots.txt', () => {
  it('uses the group for everyone when none names us', () => {
    const rules = parseRobots('User-agent: *\nDisallow: /intern/\nAllow: /intern/team\n');
    expect(robotsAllow(rules, '/impressum')).toBe(true);
    expect(robotsAllow(rules, '/intern/x')).toBe(false);
    expect(robotsAllow(rules, '/intern/team')).toBe(true);
  });

  it('uses our own group when the site names us', () => {
    const text = 'User-agent: *\nDisallow:\n\nUser-agent: JobSearchHunter\nDisallow: /\n';
    expect(robotsAllow(parseRobots(text), '/team')).toBe(false);
  });

  it('shares one rule block between agents listed together', () => {
    const text = 'User-agent: googlebot\nUser-agent: *\nDisallow: /karriere # no bots\n';
    expect(robotsAllow(parseRobots(text), '/karriere/jobs')).toBe(false);
  });

  it('understands * and $', () => {
    const rules = parseRobots('User-agent: *\nDisallow: /*.pdf$\nDisallow: /*/private\n');
    expect(robotsAllow(rules, '/files/a.pdf')).toBe(false);
    expect(robotsAllow(rules, '/files/a.pdf?x=1')).toBe(true);
    expect(robotsAllow(rules, '/de/private/team')).toBe(false);
  });

  it('allows everything without rules, and nothing when it could not be read', () => {
    expect(robotsAllow(ALLOW_ALL, '/team')).toBe(true);
    expect(robotsAllow(DISALLOW_ALL, '/team')).toBe(false);
  });
});
