import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { APP_DIR } from '../src/config.js';
import { sandbox } from './helpers.js';

const listen = (server, port = 0) => new Promise((resolve) => { server.listen(port, '127.0.0.1', () => resolve(server.address().port)); });
const close = (server) => new Promise((resolve) => { server.close(resolve); });

/** Passe par barthelemy.cmd sous Windows, comme un utilisateur. */
function launch(env, ...args) {
  return new Promise((resolve) => {
    const options = { env: { ...process.env, ...env }, windowsHide: true };
    const child = process.platform === 'win32'
      ? spawn('cmd.exe', ['/d', '/s', '/c', `""${path.join(APP_DIR, 'barthelemy.cmd')}" ${args.join(' ')}"`], { ...options, windowsVerbatimArguments: true })
      : spawn(process.execPath, [path.join(APP_DIR, 'src', 'launcher.js'), ...args], options);
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (d) => { output += d; });
    child.on('exit', (code) => setTimeout(() => resolve({ code, output }), 50));
  });
}

test('lanceur : démarrer deux fois, état, arrêter deux fois', async (t) => {
  const { dir, env, cleanup } = sandbox(t);
  const probe = http.createServer();
  const port = await listen(probe);
  await close(probe);
  const vars = { ...env, BARTHELEMY_PORT: String(port), BARTHELEMY_DATA: path.join(dir, 'data'), BARTHELEMY_SPOOL: path.join(dir, 'spool') };
  cleanup(() => launch(vars, 'stop'));

  assert.equal((await launch(vars, 'status')).code, 3);
  const first = await launch(vars, 'start');
  assert.deepEqual([first.code, /est démarré/.test(first.output)], [0, true], first.output);
  const second = await launch(vars, 'start');
  assert.match(second.output, /tourne déjà/);
  const pid = (output) => output.match(/processus (\d+)/)[1];
  assert.equal(pid(first.output), pid(second.output));
  assert.match((await launch(vars, 'status')).output, /En marche/);
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/stop`, { method: 'POST', headers: { origin: 'http://ailleurs.test' } })).status, 403);
  assert.match((await launch(vars, 'stop')).output, /est arrêté/);
  assert.match((await launch(vars, 'stop')).output, /ne tournait pas/);
  assert.match(fs.readFileSync(path.join(dir, 'data', 'barthelemy.log'), 'utf8'), /démarré sur[\s\S]*arrêt/);
});

test('lanceur : port pris par un autre programme, commande inconnue', async (t) => {
  const { env, cleanup } = sandbox(t);
  const other = http.createServer((_, response) => response.end('autre'));
  const port = await listen(other);
  cleanup(() => close(other));
  const vars = { ...env, BARTHELEMY_PORT: String(port) };
  const [start, stop, unknown] = await Promise.all([launch(vars, 'start'), launch(vars, 'stop'), launch(vars, 'nimporte')]);
  assert.deepEqual([start.code, stop.code, unknown.code], [1, 1, 2]);
  assert.match(start.output, /autre programme/);
  assert.match(unknown.output, /Usage/);
});
