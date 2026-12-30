import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { openDb } from '../src/db.js';
import { ingest, replaySpool, sweep } from '../src/ingest.js';
import { findRoot, pickHue, PALETTE } from '../src/projects.js';
import { updateSettings } from '../src/settings.js';
import { at, hook, row, sandbox, transcript } from './helpers.js';

const setup = (t) => { const box = sandbox(t); const db = openDb(':memory:'); t.after(() => db.close()); return { ...box, db }; };
const prompts = (db) => db.prepare('SELECT * FROM prompts ORDER BY submitted_at').all();

test('un prompt puis Stop donnent une durée mesurée', (t) => {
  const { db, project } = setup(t);
  const cwd = project('alpha');
  ingest(db, hook('SessionStart', 's1', cwd, '09:00:00', { source: 'startup' }));
  ingest(db, hook('UserPromptSubmit', 's1', cwd, '09:01:00', { prompt: 'Bonjour', prompt_id: 'p1' }));
  ingest(db, hook('Stop', 's1', cwd, '09:03:30'));
  const [p] = prompts(db);
  assert.equal(p.duration_ms, 150_000);
  assert.equal(p.end_reason, 'stop');
  assert.equal(p.source, 'hook');
  assert.equal(db.prepare('SELECT agent FROM sessions').get().agent, 'claude');
  assert.equal(db.prepare('SELECT name FROM projects').get().name, 'alpha');
});

test('un prompt suivant clôt le tour interrompu, SessionEnd clôt le dernier', (t) => {
  const { db, project } = setup(t);
  const cwd = project('alpha');
  ingest(db, hook('UserPromptSubmit', 's1', cwd, '09:00:00', { prompt: 'Un' }));
  ingest(db, hook('UserPromptSubmit', 's1', cwd, '09:05:00', { prompt: 'Deux' }));
  ingest(db, hook('SessionEnd', 's1', cwd, '09:06:00'));
  assert.deepEqual(prompts(db).map((p) => [p.end_reason, p.duration_ms]), [['next_prompt', 300_000], ['session_end', 60_000]]);
  assert.equal(db.prepare('SELECT ended_at FROM sessions').get().ended_at, at('09:06:00'));
});

test('doublon, Stop sans prompt et événement inconnu sont ignorés', (t) => {
  const { db, project } = setup(t);
  const event = hook('UserPromptSubmit', 's1', project('alpha'), '09:00:00', { prompt: 'Un', prompt_id: 'p1' });
  assert.equal(ingest(db, event), true);
  assert.equal(ingest(db, event), false);
  assert.equal(ingest(db, { ...event, received_at: at('09:00:02') }), false);
  assert.equal(ingest(db, hook('Stop', 'autre', event.cwd, '09:00:00')), false);
  assert.equal(ingest(db, hook('PreToolUse', 's1', event.cwd, '09:00:00')), false);
  assert.equal(ingest(db, { agent: 'inconnu' }), false);
  assert.equal(prompts(db).length, 1);
});

test('le même texte renvoyé plus tard est un nouveau prompt', (t) => {
  const { db, project } = setup(t);
  const cwd = project('alpha');
  ingest(db, hook('UserPromptSubmit', 's1', cwd, '09:00:00', { prompt: 'continue', prompt_id: 'p1' }));
  ingest(db, hook('UserPromptSubmit', 's1', cwd, '09:00:08', { prompt: 'continue', prompt_id: 'p2' }));
  assert.equal(prompts(db).length, 2);
});

test('les commandes sont classées, celles de l’interface ignorées', (t) => {
  const { db, project } = setup(t);
  const cwd = project('alpha');
  for (const [i, prompt] of ['/echo bonjour le monde', '/brain-update', '/clear', '/home/x est un chemin', '/plugin:skill a\nb'].entries())
    ingest(db, hook('UserPromptSubmit', 's1', cwd, `09:0${i}:00`, { prompt }));
  assert.deepEqual(prompts(db).map((p) => [p.kind, p.command, p.args]), [
    ['slash_command', '/echo', 'bonjour le monde'], ['slash_command', '/brain-update', ''],
    ['prompt', null, null], ['slash_command', '/plugin:skill', 'a\nb']]);
});

test('le balayage plafonne un tour muet, et un Stop tardif rétablit la vraie fin', (t) => {
  const { db, project } = setup(t);
  const cwd = project('alpha');
  ingest(db, hook('UserPromptSubmit', 's1', cwd, '09:00:00', { prompt: 'Long' }));
  assert.equal(sweep(db, Date.parse(at('09:29:00'))), 0);
  assert.equal(sweep(db, Date.parse(at('10:00:00'))), 1);
  assert.deepEqual([prompts(db)[0].end_reason, prompts(db)[0].duration_ms], ['timeout', 30 * 60_000]);
  ingest(db, hook('Stop', 's1', cwd, '10:10:00'));
  assert.deepEqual([prompts(db)[0].end_reason, prompts(db)[0].duration_ms], ['stop', 70 * 60_000]);
});

test('le balayage respecte le réglage et lit la fin dans le transcript', (t) => {
  const { db, project, config } = setup(t);
  const cwd = project('alpha');
  updateSettings(db, { idle_cap_minutes: 5 });
  const file = transcript(config, 'alpha', 's1', [row.user('s1', cwd, '09:00:00', 'Un'), row.assistant('s1', cwd, '09:04:00'), { type: 'mode' }]);
  fs.utimesSync(file, new Date(at('09:04:00')), new Date(at('09:04:00')));
  ingest(db, hook('UserPromptSubmit', 's1', cwd, '09:00:00', { prompt: 'Un', transcript_path: file }));
  assert.equal(sweep(db, Date.parse(at('09:08:00'))), 0, 'transcript encore récent');
  assert.equal(sweep(db, Date.parse(at('09:20:00'))), 1);
  assert.deepEqual([prompts(db)[0].end_reason, prompts(db)[0].duration_ms], ['transcript', 240_000]);
});

test('la file d’attente est rejouée dans l’ordre, lignes illisibles comptées', (t) => {
  const { db, project, config } = setup(t);
  const cwd = project('alpha');
  fs.mkdirSync(path.dirname(config.spoolFile), { recursive: true });
  fs.writeFileSync(config.spoolFile, [JSON.stringify(hook('UserPromptSubmit', 's1', cwd, '09:00:00', { prompt: 'Un' })), '{cassé',
    JSON.stringify(hook('Stop', 's1', cwd, '09:01:00'))].join('\n') + '\n');
  assert.deepEqual(replaySpool(db, config.spoolFile), { replayed: 2, rejected: 1 });
  assert.equal(prompts(db)[0].duration_ms, 60_000);
  assert.equal(fs.existsSync(config.spoolFile), false);
});

test('racine du projet : git, sous-dossier, worktree, dossier utilisateur', (t) => {
  const { dir, project } = setup(t);
  const repo = project('repo');
  fs.mkdirSync(path.join(repo, '.git', 'worktrees', 'w'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'src'));
  assert.equal(findRoot(path.join(repo, 'src'), dir), repo);
  const linked = project('repo-w');
  fs.writeFileSync(path.join(linked, '.git'), `gitdir: ${path.join(repo, '.git', 'worktrees', 'w').replaceAll('\\', '/')}\n`);
  assert.equal(path.normalize(findRoot(linked, dir)), repo);
  assert.equal(findRoot(path.join(repo, '.claude', 'worktrees', 'supprimé', 'src'), dir), repo);
  fs.mkdirSync(path.join(dir, '.git'));
  const plain = project('sans-git');
  assert.equal(findRoot(plain, dir), plain);
});

test('teintes : palette d’abord, puis jamais dans le vert', () => {
  const used = [];
  for (let i = 0; i < 25; i++) used.push(pickHue(`projet-${i}`, used));
  assert.equal(new Set(used).size, 25);
  assert.deepEqual(used.slice(0, 10).sort((a, b) => a - b), PALETTE);
  assert.ok(used.every((h) => h < 90 || h > 170));
});
