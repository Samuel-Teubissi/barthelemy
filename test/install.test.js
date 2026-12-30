import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { HOOK_EVENTS, hookStatus, installHooks, settingsFile, uninstallHooks } from '../hook/install.js';
import { sandbox } from './helpers.js';

const existing = { theme: 'dark', hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'autre-outil' }] }], PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'x' }] }] } };

test('installation puis désinstallation rendent le fichier d’origine', (t) => {
  const { config } = sandbox(t);
  const file = settingsFile(config);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(existing));
  const { backup, hooks } = installHooks(config);
  assert.deepEqual(JSON.parse(fs.readFileSync(backup, 'utf8')), existing);
  assert.deepEqual(hooks, HOOK_EVENTS.map((event) => ({ event, installed: true })));
  installHooks(config);
  const settings = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(settings.hooks.SessionStart.length, 2, 'pas de doublon après deux installations');
  assert.equal(settings.hooks.SessionStart[0].hooks[0].command, 'autre-outil');
  uninstallHooks(config);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), existing);
});

test('sans settings.json : créé puis vidé ; fichier illisible : jamais écrasé', (t) => {
  const { config } = sandbox(t);
  assert.ok(hookStatus(config).every((h) => !h.installed));
  assert.equal(installHooks(config).backup, null);
  uninstallHooks(config);
  assert.deepEqual(JSON.parse(fs.readFileSync(settingsFile(config), 'utf8')), {});
  fs.writeFileSync(settingsFile(config), '{ cassé');
  assert.throws(() => installHooks(config));
  assert.equal(fs.readFileSync(settingsFile(config), 'utf8'), '{ cassé');
});
