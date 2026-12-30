import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { collect } from '../src/statetracker.js';
import { tracked, write } from './state-helpers.js';

test('dépôt fantôme : rien n’est écrit dans le projet, secrets et gros fichiers exclus', async (t) => {
  const { config, db, dir, start, save, check } = tracked(t);
  const project = start(() => {
    write(dir, 'src/a.js', 'un\n');
    write(dir, '.gitignore', 'ignore.txt\n!.env\n');
    for (const file of ['ignore.txt', '.env', 'cle.pem', 'node_modules/x/index.js']) write(dir, file, 'secret');
    write(dir, 'gros.txt', 'x'.repeat(1024 * 1024 + 1));
  });
  const before = fs.readdirSync(dir).sort();
  assert.equal((await save(project)).vcs, 'shadow');
  assert.deepEqual(fs.readdirSync(dir).sort(), before);
  const shadow = path.join(config.dataDir, 'shadow', '1.git');
  assert.deepEqual(execFileSync('git', [`--git-dir=${shadow}`, 'ls-tree', '-r', '--name-only', 'HEAD'], { encoding: 'utf8' }).trim().split('\n'), ['.gitignore', 'src/a.js']);
  assert.equal((await check(project)).kind, 'ok');
  write(dir, 'src/a.js', 'deux\n');
  write(dir, 'src/b é.js', 'neuf\n');
  assert.deepEqual(await check(project), { kind: 'stale', commits: 0, files: 2, prompts: 0 });
  // Une génération ignorée prend un instantané mais ne change pas la comparaison.
  assert.match((await collect(db, config, project)).diff, /\+deux[\s\S]*\+neuf|\+neuf[\s\S]*\+deux/);
  assert.equal((await check(project)).files, 2);
  await save(project);
  assert.equal((await check(project)).kind, 'ok');
});
