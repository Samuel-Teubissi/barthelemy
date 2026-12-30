import assert from 'node:assert/strict';
import test from 'node:test';
import { collect } from '../src/statetracker.js';
import { commit, git, tracked, write } from './state-helpers.js';

test('git : à jour malgré des fichiers non commités, puis commits et fichiers comptés', async (t) => {
  const { config, db, dir, start, save, check } = tracked(t);
  const project = start(() => { git(dir, 'init', '-q'); write(dir, 'a.txt', 'un\n'); commit(dir, 'Départ'); write(dir, 'brouillon.txt', 'x'); });
  assert.equal(await check(project), null, 'aucun état enregistré');
  assert.equal((await save(project)).vcs, 'git');
  assert.equal((await check(project)).kind, 'ok', 'le brouillon existait déjà');
  write(dir, 'brouillon.txt', 'plus long');
  assert.deepEqual(await check(project), { kind: 'stale', commits: 0, files: 1, prompts: 0 });
  write(dir, '.env', 'CLE=valeur-tres-secrete');
  write(dir, 'a.txt', 'deux\n');
  commit(dir, 'Relances ajoutées');
  const now = await check(project);
  assert.deepEqual([now.kind, now.commits], ['stale', 1]);
  const { log, diff, stat, files } = await collect(db, config, project);
  assert.match(log, /Relances ajoutées/);
  assert.match(diff, /\+deux/);
  assert.ok(![diff, stat, files.join()].some((text) => /secrete|\.env/.test(text)), 'aucun fichier de secrets transmis');
});
