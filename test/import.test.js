import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { openDb } from '../src/db.js';
import { importHistory, readTranscript } from '../src/importer.js';
import { ingest } from '../src/ingest.js';
import { hook, row, sandbox, transcript } from './helpers.js';

const setup = (t) => { const box = sandbox(t); const db = openDb(':memory:'); t.after(() => db.close()); return { ...box, db, cwd: box.project('alpha') }; };
const prompts = (db) => db.prepare('SELECT * FROM prompts ORDER BY submitted_at').all();

test('seules les saisies réelles sont importées', async (t) => {
  const { db, config, cwd } = setup(t);
  transcript(config, 'alpha', 's1', [
    row.user('s1', cwd, '09:00:00', 'Premier <system-reminder>caché</system-reminder>'),
    row.assistant('s1', cwd, '09:02:00'),
    row.user('s1', cwd, '09:03:00', [{ type: 'tool_result', content: 'x' }]),
    row.user('s1', cwd, '09:04:00', 'méta', { isMeta: true }),
    row.user('s1', cwd, '09:04:10', 'résumé', { isCompactSummary: true }),
    row.user('s1', cwd, '09:04:20', 'sous-agent', { isSidechain: true }),
    row.user('s1', cwd, '09:04:30', '<task-notification>fini</task-notification>', { origin: { kind: 'task-notification' } }),
    row.user('s1', cwd, '09:04:40', '<local-command-stdout>ok</local-command-stdout>'),
    row.user('s1', cwd, '09:04:50', '<command-name>/clear</command-name>\n<command-args></command-args>'),
    row.user('s1', cwd, '09:10:00', '<command-message>echo</command-message>\n<command-name>/echo</command-name>\n<command-args>bonjour</command-args>'),
    row.user('s1', cwd, '09:11:00', [{ type: 'text', text: '[Request interrupted by user]' }]),
    row.user('s1', cwd, '09:12:00', [{ type: 'image', source: {} }, { type: 'text', text: 'Regarde' }]),
    { type: 'attachment', uuid: 'q', sessionId: 's1', cwd, timestamp: row.assistant('s1', cwd, '09:13:00').timestamp,
      attachment: { type: 'queued_command', prompt: 'En file', source_uuid: 'q1', origin: { kind: 'human' }, timestamp: row.assistant('s1', cwd, '09:12:30').timestamp } },
    '{"type":"user", cassé "type":"user"',
  ]);
  const result = await importHistory(db, config);
  assert.deepEqual(prompts(db).map((p) => [p.text, p.kind, p.duration_ms / 1000, p.has_attachment]),
    [['Premier', 'prompt', 180, 0], ['/echo bonjour', 'slash_command', 60, 0], ['Regarde', 'prompt', 0, 1], ['En file', 'prompt', 0, 0]]);
  assert.deepEqual([result.prompts, result.rejected, result.unreadable], [4, 1, 0]);
  assert.ok(prompts(db).every((p) => p.source === 'import' && p.end_reason === 'transcript'));
});

test('réimporter n’ajoute rien ; un fichier allongé reprend au dernier prompt', async (t) => {
  const { db, config, cwd } = setup(t);
  const file = transcript(config, 'alpha', 's1', [row.user('s1', cwd, '09:00:00', 'Un'), row.assistant('s1', cwd, '09:01:00'), row.user('s1', cwd, '09:05:00', 'Deux — été'), row.assistant('s1', cwd, '09:06:00')]);
  await importHistory(db, config);
  assert.deepEqual(await importHistory(db, config), { files: 0, done: 0, prompts: 0, rejected: 0, unreadable: 0 });
  fs.appendFileSync(file, [row.assistant('s1', cwd, '09:08:00'), row.user('s1', cwd, '09:10:00', 'Trois')].map((r) => JSON.stringify(r) + '\n').join(''));
  const { offset } = db.prepare('SELECT offset FROM import_files').get();
  assert.ok(offset > 0);
  assert.equal((await importHistory(db, config)).prompts, 1);
  assert.deepEqual(prompts(db).map((p) => [p.text, p.duration_ms / 60_000]), [['Un', 1], ['Deux — été', 3], ['Trois', 0]]);
});

test('les lignes recopiées dans une session dérivée ne comptent qu’une fois', async (t) => {
  const { db, config, cwd } = setup(t);
  const shared = [row.user('s1', cwd, '09:00:00', 'Un'), row.assistant('s1', cwd, '09:01:00')];
  transcript(config, 'alpha', 's1', shared);
  transcript(config, 'alpha', 's2', [...shared.map((r) => ({ ...r, sessionId: 's2' })), row.user('s2', cwd, '10:00:00', 'Suite')]);
  await importHistory(db, config);
  assert.deepEqual(prompts(db).map((p) => p.text), ['Un', 'Suite']);
});

test('hook et import du même prompt sont rapprochés, dans les deux sens', async (t) => {
  const { db, config, cwd } = setup(t);
  ingest(db, hook('UserPromptSubmit', 's1', cwd, '09:00:01', { prompt: 'Un', prompt_id: 'x1' }));
  ingest(db, hook('Stop', 's1', cwd, '09:02:01'));
  transcript(config, 'alpha', 's1', [row.user('s1', cwd, '09:00:00', 'Un'), row.assistant('s1', cwd, '09:01:00'), row.user('s1', cwd, '09:30:00', 'Deux')]);
  await importHistory(db, config);
  ingest(db, hook('UserPromptSubmit', 's1', cwd, '09:30:01', { prompt: 'Deux', prompt_id: 'x2' }));
  assert.deepEqual(prompts(db).map((p) => [p.text, p.source, p.duration_ms]), [['Un', 'hook', 120_000], ['Deux', 'import', 0]]);
});

test('les pauses longues sont enregistrées et une ligne coupée entre deux blocs est lue', async (t) => {
  const { config, cwd } = setup(t);
  const file = transcript(config, 'alpha', 's1', [row.user('s1', cwd, '09:00:00', 'x'.repeat(5 * 1024 * 1024)), row.assistant('s1', cwd, '09:01:00'), row.assistant('s1', cwd, '10:00:00')]);
  const { prompts: [p] } = await readTranscript(file);
  assert.equal(p.text.length, 5 * 1024 * 1024);
  assert.deepEqual(p.pauses.map(([a, b]) => (b - a) / 60_000), [59]);
});

test('sans dossier Claude, l’import ne trouve rien et ne plante pas', async (t) => {
  const { db, config } = setup(t);
  assert.equal((await importHistory(db, config)).files, 0);
});
