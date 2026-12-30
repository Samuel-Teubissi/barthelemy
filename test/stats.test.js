import assert from 'node:assert/strict';
import test from 'node:test';
import { openDb } from '../src/db.js';
import { ingest } from '../src/ingest.js';
import { updateProject } from '../src/projects.js';
import { updateSettings } from '../src/settings.js';
import { activity, dayDetail, dayHours, merge, projectList, quartiles, workOf } from '../src/stats.js';
import { at, hook, sandbox } from './helpers.js';

const MIN = 60_000;
function setup(t) {
  const box = sandbox(t);
  const db = openDb(':memory:');
  t.after(() => db.close());
  const turn = (session, name, start, end, prompt = `${session} ${start}`) => {
    const cwd = box.project(name);
    ingest(db, hook('UserPromptSubmit', session, cwd, start, { prompt }));
    ingest(db, hook('Stop', session, cwd, end));
  };
  return { ...box, db, turn };
}

test('fusion d’intervalles et quartiles', () => {
  assert.deepEqual(merge([[5, 7], [1, 3], [2, 4]]), [[1, 4], [5, 7]]);
  const level = quartiles([1, 2, 3, 4, 100]);
  assert.deepEqual([0, 1, 2, 3, 100].map(level), [0, 1, 1, 2, 4]);
});

test('les pauses plus longues que le plafond sont retirées et la durée est estimée', () => {
  const start = Date.parse(at('09:00:00'));
  const prompt = { submitted_at: at('09:00:00'), ended_at: at('11:00:00'), end_reason: 'transcript', pauses: JSON.stringify([[start + 10 * MIN, start + 100 * MIN]]) };
  const cut = workOf(prompt, 30 * MIN);
  assert.equal(cut.intervals.reduce((n, [a, b]) => n + b - a, 0), 30 * MIN);
  assert.equal(cut.estimated, true);
  const whole = workOf(prompt, 120 * MIN);
  assert.equal(whole.intervals[0][1] - whole.intervals[0][0], 120 * MIN);
  assert.equal(whole.estimated, false);
});

test('deux sessions parallèles du même projet ne comptent pas deux fois', (t) => {
  const { db, turn } = setup(t);
  turn('s1', 'alpha', '09:00:00', '09:20:00');
  turn('s2', 'alpha', '09:10:00', '09:30:00');
  assert.equal(projectList(db)[0].ms, 30 * MIN);
  assert.equal(projectList(db)[0].prompts, 2);
});

test('un tour à cheval sur minuit est réparti sur deux jours', (t) => {
  const { db, turn } = setup(t);
  turn('s1', 'alpha', at('23:50:00', '2026-03-10'), at('00:30:00', '2026-03-11'));
  const cells = activity(db, { from: '2026-03-01', to: '2026-03-31' });
  assert.deepEqual(cells.map((c) => [c.date, c.prompts, c.ms / MIN]), [['2026-03-10', 1, 10], ['2026-03-11', 0, 30]]);
  updateSettings(db, { day_boundary_hour: 4 });
  assert.deepEqual(activity(db, { from: '2026-03-01', to: '2026-03-31' }).map((c) => [c.date, c.ms / MIN]), [['2026-03-10', 40]]);
});

test('jour à plusieurs projets, bandeau horaire et détail', (t) => {
  const { db, turn } = setup(t);
  turn('s1', 'alpha', '09:00:00', '09:20:00');
  turn('s2', 'beta', '09:30:00', '10:50:00');
  const [cell] = activity(db, { from: '2026-03-10', to: '2026-03-10' });
  assert.equal(cell.projects.length, 2);
  const hours = dayHours(db, { date: '2026-03-10' });
  assert.deepEqual([9, 10, 11].map((h) => [hours[h].projects.length, hours[h].ms / MIN, hours[h].level]), [[2, 50, 4], [1, 50, 4], [0, 0, 0]]);
  const detail = dayDetail(db, '2026-03-10');
  assert.equal(detail.prompts.length, 2);
  assert.equal(detail.ms, 100 * MIN);
});

test('une commande seule ne compte pas par défaut, son temps compte', (t) => {
  const { db, turn } = setup(t);
  turn('s1', 'alpha', '09:00:00', '09:10:00', '/brain-update');
  turn('s1', 'alpha', '10:00:00', '10:10:00', '/echo bonjour');
  assert.deepEqual([projectList(db)[0].prompts, projectList(db)[0].ms], [1, 20 * MIN]);
  updateSettings(db, { count_slash_commands: true });
  assert.equal(projectList(db)[0].prompts, 2);
});

test('un projet exclu disparaît des totaux, ses prompts restent', (t) => {
  const { db, turn } = setup(t);
  turn('s1', 'alpha', '09:00:00', '09:10:00');
  const { id } = projectList(db)[0];
  updateProject(db, id, { tracked: false });
  assert.equal(projectList(db).length, 0);
  assert.equal(activity(db, { from: '2026-03-10', to: '2026-03-10' }).length, 0);
  assert.equal(projectList(db, { all: true })[0].prompts, 1);
  assert.throws(() => updateProject(db, id, { hue: 150 }), TypeError);
});
