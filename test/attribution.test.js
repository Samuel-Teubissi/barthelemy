import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createAttribution, childProjects, createMatcher, assign } from '../src/attribution.js';
import { openDb } from '../src/db.js';
import { ingest } from '../src/ingest.js';
import { createApp } from '../src/server.js';
import { hook, sandbox, transcript } from './helpers.js';

function folder({ dir }) {
  const root = path.join(dir, 'Dev');
  for (const d of ['site/.git', 'site-rs/.git', 'MON STUDIO', 'notes/projects', '_save', '.claude']) fs.mkdirSync(path.join(root, d), { recursive: true });
  return root;
}
test('dossiers reconnus, notes et sauvegardes exclues', (t) => {
  const root = folder(sandbox(t));
  assert.deepEqual([...childProjects(root, path.join(root, 'notes/projects')).keys()].sort(), ['mon studio', 'site', 'site-rs']);
  assert.equal(childProjects(path.join(root, 'site')), null); // dépôt git
  assert.equal(childProjects(path.join(root, 'MON STUDIO')), null); // projet sans git
});
test('chemins Windows, Git Bash, relatifs, et noms voisins', () => {
  const children = new Map([['site', 1], ['site-rs', 1], ['mon studio', 1], ['jeu', 1]]);
  const m = createMatcher('C:\\Users\\x\\Dev', children);
  const f = (t, cwd = 'C:\\Users\\x\\Dev') => [...m({ texts: [t], cwd })];
  assert.deepEqual(f('C:\\Users\\x\\Dev\\site-rs\\src\\a.rs'), ['site-rs']);
  assert.deepEqual(f('cd /c/Users/x/Dev/site && ls'), ['site']);
  assert.deepEqual(f('ls "C:/Users/x/Dev/MON STUDIO/app"'), ['mon studio']);
  assert.deepEqual(f('cat Jeu/src/main.rs'), ['jeu']);
  assert.deepEqual(f('cd Jeu'), ['jeu']);
  assert.deepEqual(f('gh repo view github.com/moi/Jeu/x'), []);
  assert.deepEqual(f('echo jeu'), []);
  assert.deepEqual(f('C:/Users/x/Development/jeu/a'), []);
  assert.deepEqual(f('npm test', 'C:\\Users\\x\\Dev\\Jeu\\src'), ['jeu']);
});
test('une demande sans indice suit la précédente, le début suit la première', () => {
  const p = [1, 2, 3, 4].map((id) => ({ id, project_id: 9, submitted_at: `${id}` }));
  assert.deepEqual(assign(p, new Map([[2, 5], [4, 6]]), 9), [5, 5, 5, 6]);
  assert.deepEqual(assign(p, new Map(), 9), [9, 9, 9, 9]);
});
test('en direct : chaque fin de tour classe la demande, sans tout relire', async (context) => {
  const root = folder(sandbox(context)); const file = path.join(root, 's.jsonl'); fs.writeFileSync(file, '');
  const db = openDb(':memory:'); const a = createAttribution(db);
  const t = (n) => new Date(Date.UTC(2027, 0, 1, 0, 0, n)).toISOString();
  const ev = (hook_event_name, n, extra) => ingest(db, { hook_event_name, session_id: 's', cwd: root, transcript_path: file, received_at: t(n), ...extra });
  const use = (n, name, p) => fs.appendFileSync(file, JSON.stringify({ type: 'assistant', timestamp: t(n), sessionId: 's', cwd: root, message: { content: [{ type: 'tool_use', name, input: { file_path: path.join(root, p) } }] } }) + '\n');
  const names = () => db.prepare('SELECT j.name FROM prompts p JOIN projects j ON j.id=p.project_id ORDER BY p.submitted_at').all().map((r) => r.name);
  ev('UserPromptSubmit', 1, { prompt: 'a' }); use(2, 'Edit', 'site/x'); ev('Stop', 3); await a.run('s');
  assert.deepEqual(names(), ['site']);
  ev('UserPromptSubmit', 4, { prompt: 'b' });
  assert.deepEqual(names(), ['site', 'site']);
  use(5, 'Read', 'site/x'); use(6, 'Edit', 'MON STUDIO/x'); ev('Stop', 7); await a.run('s');
  assert.deepEqual(names(), ['site', 'MON STUDIO']);
  ev('UserPromptSubmit', 8, { prompt: 'c' }); ev('Stop', 9); await a.run('s'); await a.run();
  assert.deepEqual(names(), ['site', 'MON STUDIO', 'MON STUDIO']);
  await a.stop(); db.close();
});

test('serveur : l’historique importé et un Stop reçu classent les demandes', async (t) => {
  const box = sandbox(t);
  const root = folder(box);
  const edit = (session, time, file) => ({ type: 'assistant', timestamp: time, sessionId: session, cwd: root, message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: path.join(root, file) } }] } });
  const day = '2026-03-10T09:0';
  transcript(box.config, 'dev', 'ancienne', [
    { type: 'user', uuid: 'u', sessionId: 'ancienne', cwd: root, timestamp: `${day}0:00.000Z`, message: { role: 'user', content: 'Bonjour' } },
    edit('ancienne', `${day}1:00.000Z`, 'site/a.js')]);
  const app = createApp(box.config);
  const base = `http://127.0.0.1:${await app.start()}`;
  box.cleanup(() => app.stop());
  const post = (url, body) => fetch(base + url, { method: 'POST', headers: { origin: base }, body: JSON.stringify(body) });
  const until = async (expected) => {
    let names;
    for (let i = 0; i < 100; i++) {
      names = (await (await fetch(`${base}/api/projects`)).json()).filter((p) => p.prompts).map((p) => p.name).sort();
      if (names.join() === expected) return;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
    }
    assert.equal(names.join(), expected);
  };
  await post('/api/import', {});
  await until('site');
  const file = transcript(box.config, 'dev', 'nouvelle', [edit('nouvelle', `${day}6:00.000Z`, 'site-rs/a.rs')]);
  await post('/event', hook('UserPromptSubmit', 'nouvelle', root, `${day}5:00.000Z`, { prompt: 'Salut', transcript_path: file }));
  await post('/event', hook('Stop', 'nouvelle', root, `${day}7:00.000Z`));
  await until('site,site-rs');
});
