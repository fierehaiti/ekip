// Who has access to which program: the pure part of `scripts/access.mjs`. A program is a
// GitHub team of the organization; the record of who was given what is kept on this computer
// only (git-ignored), and the sign-in list the exchange endpoint allows is made from it.

export interface TeamRecord {
  /** Each login (lower-cased) and the team slugs it was given, sorted. */
  people: Record<string, string[]>;
}

const LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const SLUG = /^[a-z\d][a-z\d-]{0,99}$/;

/** A GitHub login as GitHub allows it: letters, digits and single hyphens, at most 39. */
export function validLogin(login: string): boolean {
  return LOGIN.test(String(login ?? ''));
}

/** Team slugs from "a,b , c": lower-cased, each once; null when one is not a slug. */
export function parseTeams(text: string | undefined | null): string[] | null {
  const list = String(text ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (list.some((s) => !SLUG.test(s))) return null;
  return [...new Set(list)].sort();
}

/** The command's words: the action, then `--name value` pairs and `--flag`s. */
export function parseArgs(argv: string[]): { action: string | null; opts: Record<string, string | true> } {
  const opts: Record<string, string | true> = {};
  let action: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        opts[a.slice(2)] = next;
        i++;
      } else opts[a.slice(2)] = true;
    } else if (!action) action = a;
  }
  return { action, opts };
}

/** The local record, read from its file's text; an empty one when there is none or it cannot be read. */
export function readRecord(text: string | null | undefined): TeamRecord {
  try {
    const v = JSON.parse(String(text ?? ''));
    const people: Record<string, string[]> = {};
    for (const [login, teams] of Object.entries(v?.people ?? {})) {
      if (validLogin(login) && Array.isArray(teams)) people[login.toLowerCase()] = [...new Set(teams.map(String))].sort();
    }
    return { people };
  } catch {
    return { people: {} };
  }
}

/** The record once a person was given these teams (added to what they had). */
export function withGrant(record: TeamRecord, login: string, teams: string[]): TeamRecord {
  const key = login.toLowerCase();
  return { people: { ...record.people, [key]: [...new Set([...(record.people[key] ?? []), ...teams])].sort() } };
}

/** The record once a person was taken off these teams, or off everything when `teams` is null. */
export function withRemoval(record: TeamRecord, login: string, teams: string[] | null): TeamRecord {
  const key = login.toLowerCase();
  const people = { ...record.people };
  const left = teams ? (people[key] ?? []).filter((t) => !teams.includes(t)) : [];
  if (left.length) people[key] = left;
  else delete people[key];
  return { people };
}

/** The sign-in list for the exchange endpoint: the owner first, then everyone in the record, each once. */
export function signInList(owner: string, record: TeamRecord): string[] {
  const rest = Object.keys(record.people).filter((l) => l !== owner.toLowerCase()).sort();
  return [owner, ...rest];
}

/** What GitHub says about the organization, for comparison with the record. */
export interface RemoteState {
  members: string[];
  invited: Record<string, string[]>; // login → team slugs of the pending invitation
  teams: Record<string, string[]>; // team slug → member logins
}

export interface Difference {
  login: string;
  note: string;
}

/** Every difference between the record and GitHub: people missing on either side, teams that differ. */
export function compare(record: TeamRecord, remote: RemoteState, owner: string): Difference[] {
  const lower = (xs: string[]) => xs.map((x) => x.toLowerCase());
  const members = new Set(lower(remote.members));
  const invited = Object.fromEntries(Object.entries(remote.invited).map(([l, t]) => [l.toLowerCase(), t]));
  const teamsOf = (login: string) =>
    Object.entries(remote.teams)
      .filter(([, people]) => lower(people).includes(login))
      .map(([slug]) => slug)
      .sort();
  const out: Difference[] = [];
  for (const [login, want] of Object.entries(record.people)) {
    if (members.has(login)) {
      const have = teamsOf(login);
      if (want.join(',') !== have.join(',')) out.push({ login, note: `teams on GitHub: ${have.join(', ') || 'none'}; recorded: ${want.join(', ')}` });
    } else if (invited[login]) {
      const have = [...invited[login]].sort();
      if (want.join(',') !== have.join(',')) out.push({ login, note: `invited to: ${have.join(', ') || 'no team'}; recorded: ${want.join(', ')}` });
    } else out.push({ login, note: 'recorded, but neither a member nor invited on GitHub' });
  }
  for (const login of members) {
    if (login !== owner.toLowerCase() && !record.people[login]) out.push({ login, note: `member on GitHub (teams: ${teamsOf(login).join(', ') || 'none'}), not recorded` });
  }
  for (const login of Object.keys(invited)) {
    if (!record.people[login] && !members.has(login)) out.push({ login, note: 'invited on GitHub, not recorded' });
  }
  return out.sort((a, b) => a.login.localeCompare(b.login));
}
