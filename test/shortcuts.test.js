import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { APP_DIR } from '../src/config.js';
import { createApp } from '../src/server.js';
import { autostartStatus, createShortcuts, removeShortcuts, setAutostart, supported } from '../src/shortcuts.js';
import { sandbox } from './helpers.js';

const skip = !supported && 'raccourcis Windows';
const readLink = (file) => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  '$t = Join-Path $env:TEMP ("b" + $PID + ".lnk"); Copy-Item -LiteralPath $env:LINK $t; $l = (New-Object -ComObject WScript.Shell).CreateShortcut($t); $r = @{ target = $l.TargetPath; args = $l.Arguments; style = $l.WindowStyle } | ConvertTo-Json; Remove-Item $t; $r'],
{ env: { ...process.env, LINK: file }, encoding: 'utf8' }));

test('raccourcis : créés, pointent sur barthelemy.cmd, puis retirés sans toucher aux autres', { skip }, async (t) => {
  const { config, dir } = sandbox(t);
  config.desktopDir = path.join(dir, 'Bureau d’été');
  fs.mkdirSync(config.desktopDir);
  fs.writeFileSync(path.join(config.desktopDir, 'autre.lnk'), 'x');
  const files = await createShortcuts(config);
  assert.equal(files.length, 2);
  assert.deepEqual(fs.readdirSync(config.desktopDir).sort(), ['Barthélemy.lnk', 'autre.lnk'].sort());
  assert.deepEqual(readLink(files[1]), { target: path.join(APP_DIR, 'barthelemy.cmd'), args: 'open --pause', style: 7 });
  assert.equal((await removeShortcuts(config)).length, 2);
  assert.deepEqual(fs.readdirSync(config.desktopDir), ['autre.lnk']);
});

test('démarrage avec Windows : activé puis désactivé depuis les réglages', { skip }, async (t) => {
  const { config, cleanup } = sandbox(t);
  const app = createApp(config);
  const base = `http://127.0.0.1:${await app.start()}`;
  cleanup(() => app.stop());
  const set = async (on) => { const r = await fetch(`${base}/api/autostart`, { method: 'POST', headers: { origin: base }, body: JSON.stringify({ on }) }); return [r.status, (await r.json()).autostart]; };
  assert.equal(autostartStatus(config), false);
  assert.deepEqual(await set(true), [200, true]);
  assert.equal(readLink(path.join(config.startMenuDir, 'Startup', 'Barthélemy.lnk')).args, 'start');
  assert.equal((await (await fetch(`${base}/api/setup`)).json()).autostart, true);
  assert.deepEqual(await set(false), [200, false]);
  await Promise.all([set(true), set(false)]);
  assert.equal(autostartStatus(config), false, 'deux demandes rapprochées : la dernière l’emporte');
  assert.equal((await set('oui'))[0], 400);
  assert.equal(await setAutostart(config, false), false, 'sans effet la seconde fois');
});
