// Checks which board the scripts work on: --title first, then config.json's defaultProject.
// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardChoice, findBoard } from './lib/board.mjs';

const board = (id, number, title, owner) => ({ id, number, title, owner: { login: owner } });
const projects = [board('P1', 1, 'AFiH General', 'some-org'), board('P2', 2, 'CEFiH', 'some-org'), board('P9', 1, 'Mine', 'someone')];
const config = { defaultProject: { owner: 'Some-Org', number: 1 } };

test('--title wins; otherwise config.json\'s defaultProject; otherwise nothing', () => {
  assert.deepEqual(boardChoice({ title: ' CEFiH ' }, config), { by: 'title', title: 'CEFiH' });
  assert.deepEqual(boardChoice({}, config), { by: 'default', owner: 'Some-Org', number: 1 });
  assert.deepEqual(boardChoice({ title: '  ' }, config), { by: 'default', owner: 'Some-Org', number: 1 });
  assert.deepEqual(boardChoice({}, {}), { by: 'none' });
  assert.deepEqual(boardChoice({}, { defaultProject: { owner: 'x', number: 0 } }), { by: 'none' });
  assert.deepEqual(boardChoice({}, { defaultProject: { owner: '', number: 3 } }), { by: 'none' });
});

test('the board is found by title, by owner and number, or read from GitHub', async () => {
  const never = async () => assert.fail('GitHub should not be asked');
  assert.equal((await findBoard({ title: 'CEFiH' }, config, projects, never)).ref.id, 'P2');
  assert.equal((await findBoard({}, config, projects, never)).ref.id, 'P1');
  const shared = await findBoard({}, { defaultProject: { owner: 'partner', number: 5 } }, projects, async (o, n) => board('P5', n, 'Partner board', o));
  assert.equal(shared.ref.id, 'P5');
});

test('a board that cannot be found is said plainly', async () => {
  assert.match((await findBoard({ title: 'No such board' }, config, projects, async () => null)).error, /No board titled "No such board"/);
  assert.match((await findBoard({}, { defaultProject: { owner: 'x', number: 7 } }, projects, async () => null)).error, /x #7 is not visible/);
  assert.match((await findBoard({}, {}, projects, async () => null)).error, /No board named/);
});
