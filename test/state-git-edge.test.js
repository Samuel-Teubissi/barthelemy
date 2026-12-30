import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { locate } from '../src/statetracker.js';
import { commit, git, tracked, write } from './state-helpers.js';

test('git : historique réécrit, dépôt vide et dépôt dans un sous-dossier', async (t) => {
  const { dir, start, save, check, project: make } = tracked(t);
  const project = start(() => git(dir, 'init', '-q'));
  await save(project);
  assert.equal((await check(project)).kind, 'ok', 'dépôt sans commit');
  write(dir, 'a.txt', 'un');
  commit(dir, 'Un');
  await save(project);
  git(dir, 'commit', '-q', '--amend', '-m', 'Autre');
  git(dir, 'reflog', 'expire', '--expire=now', '--all');
  git(dir, 'gc', '-q', '--prune=now');
  assert.equal((await check(project)).kind, 'stale', 'l’ancien commit n’existe plus');
  const parent = make('parent');
  for (const name of ['un', 'deux']) {
    fs.mkdirSync(path.join(parent, name));
    git(path.join(parent, name), 'init', '-q');
    const found = await locate({ path: parent });
    assert.deepEqual([found.vcs, found.dir && path.basename(found.dir)], name === 'un' ? ['git', 'un'] : ['none', undefined]);
  }
});
