import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { APP_DIR } from '../src/config.js';
import { createApp } from '../src/server.js';
import { sandbox } from './helpers.js';

async function setup(t) {
  const box = sandbox(t);
  const app = createApp(box.config);
  const port = await app.start();
  box.cleanup(() => app.stop());
  const base = `http://127.0.0.1:${port}`;
  const call = (url, method = 'GET', body, headers = { origin: base }) => fetch(base + url, { method, headers, body: body && JSON.stringify(body) });
  return { ...box, app, port, base, call };
}

function runHook(env, input) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(APP_DIR, 'hook', 'hook.js')], { env: { ...process.env, ...env } });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.on('close', (code) => resolve({ code, output }));
    child.stdin.end(input);
  });
}

test('un prompt passé par hook.js apparaît dans l’API avec sa durée', async (t) => {
  const { env, port, project, call } = await setup(t);
  const variables = { ...env, BARTHELEMY_PORT: String(port) };
  const send = (name, extra) => runHook(variables, JSON.stringify({ hook_event_name: name, session_id: 's1', cwd: project('ailleurs'), ...extra }));
  assert.deepEqual(await send('UserPromptSubmit', { prompt: 'Bonjour é', prompt_id: 'p' }), { code: 0, output: '' });
  await send('Stop');
  const [found] = await (await call('/api/projects')).json();
  assert.deepEqual([found.name, found.prompts, found.agent], ['ailleurs', 1, 'claude']);
  assert.ok(found.ms > 0 && !found.estimated);
});

test('hook.js : serveur éteint → file d’attente ; entrée illisible ou appel interne → rien', async (t) => {
  const { env, config, dir } = sandbox(t);
  const variables = { ...env, BARTHELEMY_PORT: '1' };
  const event = JSON.stringify({ hook_event_name: 'Stop', session_id: 's', cwd: dir });
  const results = [await runHook(variables, event)];
  assert.equal(JSON.parse(fs.readFileSync(config.spoolFile, 'utf8')).session_id, 's');
  results.push(...await Promise.all([runHook(variables, 'pas du json'), runHook({ ...variables, BARTHELEMY_INTERNAL: '1' }, event)]));
  assert.deepEqual(results, Array(3).fill({ code: 0, output: '' }));
  assert.equal(fs.readFileSync(config.spoolFile, 'utf8').trim().split('\n').length, 1);
});

test('une page web tierce ne peut ni écrire ni se faire passer pour l’hôte local', async (t) => {
  const { call, port } = await setup(t);
  const evil = { origin: 'https://exemple.test' };
  assert.equal((await call('/api/settings', 'PUT', { lang: 'en' }, evil)).status, 403);
  assert.equal((await call('/api/settings', 'PUT', { lang: 'en' }, {})).status, 403);
  assert.equal((await call('/event', 'POST', {}, evil)).status, 403);
  const status = await new Promise((resolve) => http.get({ host: '127.0.0.1', port, path: '/api/projects', headers: { host: 'exemple.test' } }, (r) => { r.resume(); resolve(r.statusCode); }));
  assert.equal(status, 403);
});

test('réglages et projets : valeurs validées', async (t) => {
  const { call } = await setup(t);
  assert.equal((await (await call('/api/settings')).json()).idle_cap_minutes, 30);
  assert.equal((await call('/api/settings', 'PUT', { idle_cap_minutes: 0 })).status, 400);
  assert.equal((await call('/api/settings', 'PUT', { constructor: 1 })).status, 400);
  assert.equal((await (await call('/api/settings', 'PUT', { idle_cap_minutes: 5 })).json()).idle_cap_minutes, 5);
  assert.equal((await call('/api/projects/99', 'PATCH', { name: 'x' })).status, 404);
  assert.equal((await call('/api/activity?from=hier&to=2026-01-01')).status, 400);
});

test('les fichiers hors de web/ ne sont pas servis', async (t) => {
  const { call } = await setup(t);
  for (const url of ['/..%2fpackage.json', '/..%5csrc%5cserver.js', '/%', '/absent.js']) assert.ok([400, 404].includes((await call(url)).status), url);
});

test('fiche, historique, export et ouverture de la fiche par l’API', async (t) => {
  const { app, call, config, project } = await setup(t);
  const opened = [];
  config.openFile = (file) => opened.push(file);
  const event = (name, extra) => call('/event', 'POST', { hook_event_name: name, session_id: 's', cwd: project('api'), received_at: new Date().toISOString(), ...extra }, {});
  await event('UserPromptSubmit', { prompt: 'Bonjour' });
  await event('Stop');
  const detail = await (await call('/api/projects/1')).json();
  assert.deepEqual([detail.prompts, detail.context.kind, detail.context.first_prompt], [1, 'local', 'Bonjour']);
  assert.equal((await (await call('/api/projects/1/prompts?q=BONJ')).json()).matching, 1);
  const file = await call('/api/projects/1/export?format=txt');
  assert.match(file.headers.get('content-disposition'), /filename="barthelemy-api\.txt"/);
  assert.match(await file.text(), /Bonjour/);
  assert.equal((await call('/api/projects/1/export?format=exe')).status, 400);
  assert.equal((await call('/api/projects/9')).status, 404);
  assert.equal((await call('/api/projects/1/open-sheet', 'POST')).status, 404);
  fs.writeFileSync(path.join(project('api'), 'README.md'), 'Une API.');
  assert.equal((await call('/api/projects/1/open-sheet', 'POST')).status, 200);
  assert.equal(path.basename(opened[0]), 'README.md');
  assert.ok(app);
});

test('hooks : installés et retirés par l’API, fichier illisible laissé intact', async (t) => {
  const { call, config } = await setup(t);
  const installed = async () => (await (await call('/api/setup')).json()).hooks?.filter((h) => h.installed).length;
  assert.equal(await installed(), 0);
  assert.equal((await call('/api/hooks', 'POST', { action: 'install' }, {})).status, 403, 'refusé hors de l’interface');
  assert.equal((await call('/api/hooks', 'POST', { action: 'install' })).status, 200);
  assert.equal(await installed(), 4);
  await call('/api/hooks', 'POST', { action: 'uninstall' });
  assert.equal(await installed(), 0);
  const file = path.join(config.claudeDir, 'settings.json');
  fs.writeFileSync(file, '{ cassé');
  assert.equal(await installed(), undefined);
  assert.equal((await call('/api/hooks', 'POST', { action: 'install' })).status, 409);
  assert.equal(fs.readFileSync(file, 'utf8'), '{ cassé');
});
