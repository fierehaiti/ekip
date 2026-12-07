// Checks the pure part of the access script: logins, team lists, the local record, the
// sign-in list and the comparison with GitHub. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, parseArgs, parseTeams, readRecord, signInList, validLogin, withGrant, withRemoval } from '../src/access.ts';

test('a login is checked the way GitHub allows it', () => {
  for (const good of ['a', 'some-one', 'A1', 'x'.repeat(39)]) assert.equal(validLogin(good), true, good);
  for (const bad of ['', '-a', 'a-', 'a--b', 'a b', 'a_b', 'x'.repeat(40), 'a/b']) assert.equal(validLogin(bad), false, bad);
});

test('teams are read as slugs, each once, sorted; a bad one refuses the whole list', () => {
  assert.deepEqual(parseTeams(' batilab, afih-general ,batilab'), ['afih-general', 'batilab']);
  assert.deepEqual(parseTeams('BatiLab'), ['batilab']);
  assert.deepEqual(parseTeams(''), []);
  assert.equal(parseTeams('ok,not ok'), null);
  assert.equal(parseTeams('a/b'), null);
});

test('the command\'s words', () => {
  assert.deepEqual(parseArgs(['grant', '--login', 'someone', '--teams', 'a,b', '--dry-run']),
    { action: 'grant', opts: { login: 'someone', teams: 'a,b', 'dry-run': true } });
  assert.deepEqual(parseArgs(['remove', '--dry-run', '--login', 'x']), { action: 'remove', opts: { 'dry-run': true, login: 'x' } });
  assert.deepEqual(parseArgs([]), { action: null, opts: {} });
});

test('the local record is read safely', () => {
  assert.deepEqual(readRecord(null), { people: {} });
  assert.deepEqual(readRecord('not json'), { people: {} });
  assert.deepEqual(readRecord('{"organization":"o","people":{"Some-One":["b","a","a"],"bad login":["x"],"x":"nope"}}'), { people: { 'some-one': ['a', 'b'] } });
});

test('granting adds teams; removing takes some, or all and the person', () => {
  let r = withGrant({ people: {} }, 'Some-One', ['batilab']);
  r = withGrant(r, 'some-one', ['afih-general', 'batilab']);
  assert.deepEqual(r, { people: { 'some-one': ['afih-general', 'batilab'] } });
  assert.deepEqual(withRemoval(r, 'some-one', ['batilab']), { people: { 'some-one': ['afih-general'] } });
  assert.deepEqual(withRemoval(r, 'SOME-ONE', ['afih-general', 'batilab']), { people: {} });
  assert.deepEqual(withRemoval(r, 'some-one', null), { people: {} });
  assert.deepEqual(withRemoval(r, 'nobody', null), r);
});

test('the sign-in list: the owner first, then everyone recorded, each once', () => {
  assert.deepEqual(signInList('owner', { people: { zed: ['a'], amy: ['b'], owner: ['c'] } }), ['owner', 'amy', 'zed']);
  assert.deepEqual(signInList('owner', { people: {} }), ['owner']);
});

test('the record is compared with GitHub, every difference named', () => {
  const record = { people: { amy: ['batilab'], bob: ['cefih'], cat: ['cefih'], dan: ['batilab'] } };
  const remote = {
    members: ['owner', 'Amy', 'bob', 'eve'],
    invited: { cat: ['cefih'], fay: ['batilab'] },
    teams: { batilab: ['amy', 'eve'], cefih: [] },
  };
  assert.deepEqual(compare(record, remote, 'owner'), [
    { login: 'bob', note: 'teams on GitHub: none; recorded: cefih' },
    { login: 'dan', note: 'recorded, but neither a member nor invited on GitHub' },
    { login: 'eve', note: 'member on GitHub (teams: batilab), not recorded' },
    { login: 'fay', note: 'invited on GitHub, not recorded' },
  ]);
  assert.deepEqual(compare({ people: {} }, { members: ['owner'], invited: {}, teams: {} }, 'owner'), []);
});
