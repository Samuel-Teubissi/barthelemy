import assert from 'node:assert/strict';
import test from 'node:test';
import { between, recap } from '../web/lib/recap.js';

const day = (date, ...projects) => ({ date, projects: projects.map(([id, prompts, ms]) => ({ id, prompts, ms, estimated: false })),
  prompts: projects.reduce((n, p) => n + p[1], 0), ms: projects.reduce((n, p) => n + p[2], 0) });
const projects = [{ id: 3, prompts: 0, ms: 0 }, { id: 2, prompts: 2, ms: 1000 }, { id: 1, prompts: 40, ms: 9000 }];
const cells = [day('2025-12-31', [1, 9, 500]), day('2026-03-01', [1, 2, 100]), day('2026-03-02', [2, 5, 200]), day('2026-03-03', [1, 1, 200]), day('2026-03-09', [1, 1, 100])];

test('le récapitulatif ne compte que l’année choisie, sauf les totaux', () => {
  const r = recap({ cells, projects, year: 2026 });
  assert.deepEqual([r.prompts, r.ms, r.activeDays, r.activeProjects, r.streak, r.allPrompts, r.allMs], [9, 600, 4, 2, 3, 42, 10000]);
  assert.deepEqual(r.record, { date: '2026-03-02', prompts: 5 });
});

test('les projets sont classés par temps passé, même ceux sans activité', () => {
  assert.deepEqual(recap({ cells, projects, year: 2026 }).ranking,
    [{ id: 1, ms: 400, prompts: 4, share: 67 }, { id: 2, ms: 200, prompts: 5, share: 33 }, { id: 3, ms: 0, prompts: 0, share: 0 }]);
});

test('une période inclut ses deux bornes et peut commencer l’année d’avant', () => {
  assert.deepEqual(between(cells, '2025-12-31', '2026-03-01'), { prompts: 11, ms: 600 });
  assert.deepEqual(between(cells, '2026-03-03'), { prompts: 2, ms: 300 });
});

test('une année sans activité', () => {
  const r = recap({ cells: [], projects, year: 2025 });
  assert.deepEqual([r.prompts, r.ms, r.activeDays, r.streak, r.record], [0, 0, 0, 0, null]);
});
