// Checks which boards the picker lists: filtered by owner when the settings say so, and the
// boards named one by one. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { namedBoards, ownerFilter, pickBoards } from '../src/boards.ts';

const board = (id, owner, more = {}) => ({ id, number: Number(id.slice(1)), title: `Board ${id}`, url: `https://github.com/${owner}/${id}`, owner, ...more });

test('with no owners set, every board of the person is kept', () => {
  assert.equal(ownerFilter({}), null);
  assert.equal(ownerFilter({ projectOwners: [] }), null);
  assert.equal(ownerFilter({ projectOwners: ['  ', 3] }), null);
  const list = pickBoards([board('P1', 'me'), board('P2', 'some-org')], [], {});
  assert.deepEqual(list.map((b) => b.id), ['P1', 'P2']);
});

test('with owners set, only their boards are kept from the person\'s own lists', () => {
  const settings = { projectOwners: ['Some-Org'] };
  assert.deepEqual([...ownerFilter(settings)], ['some-org']);
  const list = pickBoards([board('P1', 'me'), board('P2', 'some-org'), board('P3', 'other-org')], [], settings);
  assert.deepEqual(list.map((b) => b.id), ['P2']);
});

test('boards named one by one are kept whoever owns them, each once, closed ones left out', () => {
  const settings = { projectOwners: ['some-org'] };
  const list = pickBoards(
    [board('P2', 'some-org'), board('P4', 'some-org', { closed: true }), null],
    [board('P2', 'some-org'), board('P5', 'partner'), null, board('P6', 'partner', { closed: true })],
    settings,
  );
  assert.deepEqual(list.map((b) => b.id), ['P2', 'P5']);
  assert.equal('closed' in list[0], false);
});

test('the named boards: the default first, then the team boards, each once, bad entries left out', () => {
  const named = namedBoards({
    defaultProject: { owner: 'some-org', number: 1 },
    teamProjects: [{ owner: 'Some-Org', number: 1 }, { owner: 'some-org', number: 2 }, { owner: '', number: 3 }, { owner: 'x', number: 0 }, { owner: 'x', number: 1.5 }, null, 'nope'],
  });
  assert.deepEqual(named, [{ owner: 'some-org', number: 1 }, { owner: 'some-org', number: 2 }]);
  assert.deepEqual(namedBoards({}), []);
  assert.deepEqual(namedBoards({ teamProjects: 'nope' }), []);
});

test('the boards named in the settings come first, in their order; the others keep their order', () => {
  const settings = { projectOwners: ['org'], defaultProject: { owner: 'org', number: 1 }, teamProjects: [{ owner: 'org', number: 1 }, { owner: 'org', number: 2 }, { owner: 'org', number: 3 }] };
  const own = [board('P3', 'org'), board('P9', 'org'), board('P2', 'org'), board('P1', 'org')];
  const named = [board('P1', 'org'), board('P2', 'org'), board('P3', 'org')];
  assert.deepEqual(pickBoards(own, named, settings).map((b) => b.id), ['P1', 'P2', 'P3', 'P9']);
  assert.deepEqual(pickBoards([board('P5', 'a'), board('P4', 'b')], [], {}).map((b) => b.id), ['P5', 'P4']);
});
