import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/server.js';
import { savedState } from '../src/statetracker.js';
import { sandbox } from './helpers.js';
import { write } from './state-helpers.js';

test('génération par l’API : aperçu, ignorer, enregistrer, échec sans perte', async (t) => {
  const box = sandbox(t);
  let answer = async () => ({ points: ['Devis finis', 'Relances'], model: 'essai' });
  box.config.writeState = (...args) => answer(...args);
  const app = createApp(box.config);
  const base = `http://127.0.0.1:${await app.start()}`;
  box.cleanup(() => app.stop());
  const call = async (url, body) => { const r = await fetch(base + url, { method: body ? 'POST' : 'GET', headers: { origin: base }, body: body && JSON.stringify(body) }); return { status: r.status, ...await r.json() }; };
  const cwd = box.project('api');
  write(cwd, 'a.js', 'un');
  await call('/event', { hook_event_name: 'UserPromptSubmit', session_id: 's', cwd, prompt: 'Début', received_at: new Date().toISOString() });
  const url = '/api/projects/1/state';
  const settle = async () => { for (;;) { const job = await call(url); if (job.state !== 'running') return job; await new Promise((r) => { setTimeout(r, 20); }); } };
  const current = async () => (await call('/api/projects/1')).state;

  assert.equal((await call(url, { action: 'generate' })).state, 'running');
  const done = await settle();
  assert.deepEqual([done.state, done.points, done.first], ['done', ['Devis finis', 'Relances'], true]);
  await call(url, { action: 'cancel' });
  assert.equal(await current(), null, 'ignorer ne garde rien');
  assert.equal((await call(url, { action: 'save' })).status, 409);

  await call(url, { action: 'generate' });
  await settle();
  await call(url, { action: 'save' });
  assert.deepEqual([(await current()).kind, (await current()).points], ['ok', ['Devis finis', 'Relances']]);

  answer = async () => { throw new Error('détail interne'); };
  await call(url, { action: 'generate' });
  const failed = await settle();
  assert.equal(failed.state, 'error');
  assert.ok(!failed.error.includes('interne'));
  assert.deepEqual(savedState(app.db, 1).points, ['Devis finis', 'Relances']);
});
