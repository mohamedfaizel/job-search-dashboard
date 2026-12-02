/** The robots.txt rules that apply to us on one site. */
export interface RobotsRules {
  allow: string[];
  disallow: string[];
}

/** Our name in robots.txt. A site can block us by name, or everyone with "*". */
export const ROBOTS_AGENT = 'JobSearchHunter';

/** Nothing is blocked (the site has no robots.txt). */
export const ALLOW_ALL: RobotsRules = { allow: [], disallow: [] };
/** Everything is blocked (robots.txt could not be read: we don't guess). */
export const DISALLOW_ALL: RobotsRules = { allow: [], disallow: ['/'] };

interface Group {
  agents: string[];
  rules: RobotsRules;
}

/**
 * Reads robots.txt (RFC 9309): the group for our name if there is one, else the group for "*".
 * Comments and unknown lines are ignored.
 */
export function parseRobots(text: string, agent = ROBOTS_AGENT): RobotsRules {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split('#')[0]?.trim() ?? '';
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: { allow: [], disallow: [] } };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current || value === '') continue;
    if (field === 'allow') current.rules.allow.push(value);
    if (field === 'disallow') current.rules.disallow.push(value);
  }
  const name = agent.toLowerCase();
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && name.includes(a)));
  const chosen = mine.length > 0 ? mine : groups.filter((g) => g.agents.includes('*'));
  return {
    allow: chosen.flatMap((g) => g.rules.allow),
    disallow: chosen.flatMap((g) => g.rules.disallow),
  };
}

/** True when the rules let us read this path. The longest matching rule wins; a tie allows. */
export function robotsAllow(rules: RobotsRules, path: string): boolean {
  const longest = (list: string[]) =>
    Math.max(-1, ...list.filter((rule) => pathMatches(rule, path)).map((rule) => rule.length));
  return longest(rules.allow) >= longest(rules.disallow);
}

/** robots.txt path matching: a prefix, where "*" is any text and a final "$" ends the path. */
function pathMatches(rule: string, path: string): boolean {
  const anchored = rule.endsWith('$');
  const parts = (anchored ? rule.slice(0, -1) : rule).split('*');
  let at = 0;
  for (const [i, part] of parts.entries()) {
    if (i === 0) {
      if (!path.startsWith(part)) return false;
      at = part.length;
      continue;
    }
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  if (!anchored) return true;
  const last = parts[parts.length - 1] ?? '';
  return parts.length === 1 ? at === path.length : path.endsWith(last) && at <= path.length;
}
