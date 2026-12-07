#!/usr/bin/env node
// Who has access to which program. A program is a team of the organization named first in
// config.json's projectOwners; its repository and board are given to that team.
//
//   npm run access -- grant  --login <login> --teams <slug,slug> [--dry-run]
//   npm run access -- remove --login <login> [--teams <slug,slug>] [--dry-run]
//   npm run access -- list
//
// grant:  invites the person with those teams, or adds them to the teams if they are a member.
// remove: takes them off those teams; with no --teams, off every team, cancels a pending
//         invitation and removes them from the organization.
// Every change is read back from GitHub. The record of who was given what is kept in
// afih-team.local.json, beside package.json, never committed. After grant and remove, the
// sign-in list for the exchange endpoint is printed with the command that sets it.
// Uses the GitHub CLI's sign-in (it needs admin:org). The token is never printed.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { compare, parseArgs, parseTeams, readRecord, signInList, validLogin, withGrant, withRemoval } from '../src/access.ts';

const here = new URL('..', import.meta.url);
const RECORD = new URL('afih-team.local.json', here);
const config = JSON.parse(readFileSync(new URL('public/config.json', here), 'utf8'));
const ORG = (Array.isArray(config.projectOwners) && config.projectOwners[0]) || config.defaultProject?.owner;
const { action, opts } = parseArgs(process.argv.slice(2));
const dry = opts['dry-run'] === true;

function fail(message) {
  console.error(message);
  process.exit(1);
}
if (!ORG) fail('config.json names no organization (projectOwners or defaultProject).');

/** One REST call through the GitHub CLI. 404 comes back as null when `missingOk`. */
function api(method, path, body = null, missingOk = false) {
  const args = ['api', '-X', method, path, '-H', 'Accept: application/vnd.github+json'];
  if (body) args.push('--input', '-');
  try {
    const out = execFileSync('gh', args, { input: body ? JSON.stringify(body) : undefined, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    return out.trim() ? JSON.parse(out) : {};
  } catch (e) {
    const text = String(e.stdout || '') + String(e.stderr || '');
    if (missingOk && /\b404\b|Not Found/.test(text)) return null;
    throw new Error(`${method} ${path}: ${text.trim().split('\n').slice(-2).join(' ')}`);
  }
}
const all = (path) => {
  const out = [];
  for (let page = 1; page < 50; page++) {
    const list = api('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    out.push(...list);
    if (list.length < 100) break;
  }
  return out;
};
const change = (method, path, body = null) => {
  console.log(`${dry ? 'would send' : 'sending'}: ${method} ${path}${body ? ` ${JSON.stringify(body)}` : ''}`);
  return dry ? null : api(method, path, body);
};

function readLocal() {
  return readRecord(existsSync(RECORD) ? readFileSync(RECORD, 'utf8') : null);
}
function writeLocal(record) {
  if (dry) return;
  writeFileSync(RECORD, `${JSON.stringify({ organization: ORG, people: record.people }, null, 2)}\n`, { mode: 0o600 });
}

function remoteState(teamSlugs) {
  const members = all(`orgs/${ORG}/members`).map((m) => m.login);
  const invited = {};
  for (const inv of all(`orgs/${ORG}/invitations`)) {
    if (!inv.login) continue;
    invited[inv.login] = all(`orgs/${ORG}/invitations/${inv.id}/teams`).map((t) => t.slug);
  }
  const teams = {};
  for (const slug of teamSlugs) teams[slug] = all(`orgs/${ORG}/teams/${slug}/members`).map((m) => m.login);
  return { members, invited, teams };
}

function teamIds(slugs) {
  return slugs.map((slug) => {
    const team = api('GET', `orgs/${ORG}/teams/${slug}`, null, true);
    if (!team) fail(`There is no team "${slug}" in ${ORG}. Nothing was changed.`);
    return team.id;
  });
}

function printSignIn(owner, record) {
  const list = signInList(owner, record).join(',');
  console.log(`\nSign-in list for the exchange endpoint (ALLOWED_LOGINS): ${list}`);
  console.log(`Set it from the Worker's folder with:\n  printf '%s' '${list}' | npx wrangler secret put ALLOWED_LOGINS`);
}

const owner = api('GET', 'user').login;
const login = typeof opts.login === 'string' ? opts.login.trim() : null;

if (action === 'grant') {
  if (!login || !validLogin(login)) fail('grant needs --login with a GitHub login.');
  const teams = parseTeams(typeof opts.teams === 'string' ? opts.teams : '');
  if (!teams || teams.length === 0) fail('grant needs --teams with one or more team slugs, comma-separated.');
  const user = api('GET', `users/${login}`, null, true);
  if (!user || user.type !== 'User') fail(`GitHub has no user "${login}". Nothing was changed.`);
  const ids = teamIds(teams);
  const membership = api('GET', `orgs/${ORG}/memberships/${user.login}`, null, true);
  if (membership?.state === 'active') {
    console.log(`${user.login} is a member of ${ORG}: adding them to ${teams.join(', ')}.`);
    for (const slug of teams) change('PUT', `orgs/${ORG}/teams/${slug}/memberships/${user.login}`, { role: 'member' });
  } else if (membership?.state === 'pending') {
    console.log(`${user.login} has a pending invitation to ${ORG}: adding the teams to it.`);
    for (const slug of teams) change('PUT', `orgs/${ORG}/teams/${slug}/memberships/${user.login}`, { role: 'member' });
  } else {
    console.log(`${user.login} is not in ${ORG}: inviting them with ${teams.join(', ')}.`);
    change('POST', `orgs/${ORG}/invitations`, { invitee_id: user.id, role: 'direct_member', team_ids: ids });
  }
  if (!dry) {
    const back = api('GET', `orgs/${ORG}/memberships/${user.login}`, null, true);
    console.log(`Read back: membership ${back ? back.state : 'none'}.`);
    for (const slug of teams) {
      const t = api('GET', `orgs/${ORG}/teams/${slug}/memberships/${user.login}`, null, true);
      console.log(`Read back: team ${slug}: ${t ? t.state : 'not a member or invitee'}.`);
    }
  }
  const record = withGrant(readLocal(), user.login, teams);
  writeLocal(record);
  printSignIn(owner, record);
} else if (action === 'remove') {
  if (!login || !validLogin(login)) fail('remove needs --login with a GitHub login.');
  const teams = opts.teams === undefined ? null : parseTeams(typeof opts.teams === 'string' ? opts.teams : '');
  if (opts.teams !== undefined && (!teams || teams.length === 0)) fail('--teams needs one or more team slugs, comma-separated.');
  if (teams) {
    teamIds(teams);
    for (const slug of teams) {
      if (api('GET', `orgs/${ORG}/teams/${slug}/memberships/${login}`, null, true)) change('DELETE', `orgs/${ORG}/teams/${slug}/memberships/${login}`);
      else console.log(`${login} is not on ${slug}: nothing to take off.`);
    }
  } else {
    const pending = all(`orgs/${ORG}/invitations`).find((i) => i.login?.toLowerCase() === login.toLowerCase());
    if (pending) change('DELETE', `orgs/${ORG}/invitations/${pending.id}`);
    if (api('GET', `orgs/${ORG}/memberships/${login}`, null, true)?.state === 'active') change('DELETE', `orgs/${ORG}/memberships/${login}`);
    else if (!pending) console.log(`${login} is neither a member of ${ORG} nor invited.`);
  }
  if (!dry) {
    const back = api('GET', `orgs/${ORG}/memberships/${login}`, null, true);
    console.log(`Read back: membership ${back ? back.state : 'none'}.`);
    for (const slug of teams ?? []) {
      const t = api('GET', `orgs/${ORG}/teams/${slug}/memberships/${login}`, null, true);
      console.log(`Read back: team ${slug}: ${t ? t.state : 'not a member'}.`);
    }
  }
  const record = withRemoval(readLocal(), login, teams);
  writeLocal(record);
  printSignIn(owner, record);
} else if (action === 'list') {
  const record = readLocal();
  const slugs = all(`orgs/${ORG}/teams`).map((t) => t.slug).sort();
  const remote = remoteState(slugs);
  console.log(`Organization ${ORG}; teams: ${slugs.join(', ') || 'none'}`);
  console.log(`Recorded on this computer: ${Object.keys(record.people).length} person(s)`);
  for (const [l, t] of Object.entries(record.people)) console.log(`  ${l}: ${t.join(', ')}`);
  console.log(`On GitHub: ${remote.members.length} member(s), ${Object.keys(remote.invited).length} pending invitation(s)`);
  for (const [slug, people] of Object.entries(remote.teams)) console.log(`  team ${slug}: ${people.join(', ') || '(nobody)'}`);
  const diff = compare(record, remote, owner);
  console.log(diff.length ? 'Differences:' : 'No difference between the record and GitHub.');
  for (const d of diff) console.log(`  DIFFERENT  ${d.login}: ${d.note}`);
  console.log(`\nSign-in list for the exchange endpoint (ALLOWED_LOGINS): ${signInList(owner, record).join(',')}`);
} else {
  fail('Usage: npm run access -- grant --login <login> --teams <slug,slug> [--dry-run] | remove --login <login> [--teams …] [--dry-run] | list');
}
