import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { openDb } from '../src/db.js';
import { ingest } from '../src/ingest.js';
import { getSettings } from '../src/settings.js';
import { workOf } from '../src/stats.js';
import { syncTracker } from '../src/tracker.js';
import { at, hook, sandbox } from './helpers.js';

function setup(t) {
  const box = sandbox(t);
  const db = openDb(':memory:');
  t.after(() => db.close());
  const stateDir = path.join(box.dir, 'state');
  fs.mkdirSync(stateDir);
  const install = () => {
    fs.mkdirSync(path.dirname(box.config.trackerFile), { recursive: true });
    fs.writeFileSync(box.config.trackerFile, JSON.stringify({ stateDir }));
  };
  const task = (data) => fs.writeFileSync(path.join(stateDir, 'claude-a-1.json'),
    JSON.stringify({ cliSessionId: 's1', started: at('09:00:02'), ...data }));
  ingest(db, hook('UserPromptSubmit', 's1', box.project('alpha'), '09:00:00', { prompt: 'Un' }));
  const prompt = () => db.prepare('SELECT * FROM prompts').get();
  const worked = (now) => workOf(prompt(), getSettings(db).idle_cap_minutes * 60_000, Date.parse(at(now))).intervals
    .reduce((n, [a, b]) => n + b - a, 0);
  return { db, config: box.config, install, task, prompt, worked };
}

test('sans Progress Tracker installé, rien ne change', (t) => {
  const { db, config, task } = setup(t);
  task({ status: 'done', ended: at('09:10:00') });
  assert.equal(syncTracker(db, config), 0);
});

test('la fin et les coupures du tracker remplacent les mesures, même après Stop', (t) => {
  const { db, config, install, task, prompt, worked } = setup(t);
  install();
  ingest(db, hook('Stop', 's1', '', '09:12:00'));
  const cut = [Date.parse(at('09:02:00')), Date.parse(at('09:03:00'))];
  task({ status: 'done', ended: at('09:10:00'), pauses: [cut] });
  assert.equal(syncTracker(db, config), 1);
  assert.equal(prompt().end_reason, 'tracker');
  assert.equal(worked('10:00:00'), 9 * 60_000);
  assert.equal(syncTracker(db, config), 0);
});

test('une coupure en cours arrête le compteur d’un tour ouvert', (t) => {
  const { db, config, install, task, prompt, worked } = setup(t);
  install();
  task({ status: 'running', offlineSince: at('09:01:00') });
  assert.equal(syncTracker(db, config), 1);
  assert.equal(prompt().ended_at, null);
  assert.equal(worked('09:05:00'), 60_000);
});
