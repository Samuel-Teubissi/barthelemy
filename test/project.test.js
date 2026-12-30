import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { findCli, testCli } from '../src/cli.js';
import { brainStatus, parseSheet, projectContext } from '../src/context.js';
import { openDb } from '../src/db.js';
import { ingest } from '../src/ingest.js';
import { pathKey } from '../src/projects.js';
import { projectDetail, promptPage } from '../src/stats.js';
import { at, hook, sandbox } from './helpers.js';

const write = (file, text = '') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const SHEET = (folder) => `# Autre nom\n\n> **Dossier** : \`${folder}\`\n> **Dernière MAJ** : 2026-03-01\n\n## Objectif\n\nUne **API** de [devis](x).\n\n## État actuel\n\n- Devis finis\n- [x] fait\n\n## Prochaines étapes\n\n- [ ] Relances\n`;

test('fiche projet : compteurs, périodes et premier prompt', (t) => {
  const { project } = sandbox(t);
  const db = openDb(':memory:');
  const say = (day, start, end, prompt) => { ingest(db, hook('UserPromptSubmit', 's', project('a'), at(start, day), { prompt })); ingest(db, hook('Stop', 's', project('a'), at(end, day))); };
  say('2026-01-05', '09:00:00', '09:10:00', 'Début');
  say('2026-03-02', '09:00:00', '09:10:00', 'Février passé');
  say('2026-03-10', '09:00:00', '09:10:00', 'Été');
  const detail = projectDetail(db, 1, Date.parse(at('12:00:00')));
  assert.deepEqual([detail.prompts, detail.active_days, detail.week_prompts, detail.sessions, detail.first_day, detail.first_prompt], [3, 3, 1, 1, '2026-01-05', 'Début']);
  assert.deepEqual(detail.periods.map((p) => [p.id, p.count]), [['d7', 1], ['d30', 2], ['year', 3], ['all', 3]]);
  assert.equal(projectDetail(db, 99), null);

  const page = promptPage(db, { projectId: 1, limit: 2 });
  assert.deepEqual([page.matching, page.prompts.map((p) => p.text), page.days.map((d) => d.date)], [3, ['Été', 'Février passé'], ['2026-03-02', '2026-03-10']]);
  const last = promptPage(db, { projectId: 1, limit: 2, page: 9 });
  assert.deepEqual([last.page, last.pages, last.prompts.map((p) => p.text)], [2, 2, ['Début']], 'une page trop loin donne la dernière');
  assert.deepEqual(promptPage(db, { projectId: 1, q: 'ete' }).prompts.map((p) => p.text), ['Été'], 'recherche sans accents');
});

test('contexte : fiche trouvée par son dossier, puis par son nom, sinon absente', (t) => {
  const { dir, project } = sandbox(t);
  const brainDir = path.join(dir, 'brain');
  const own = (name) => ({ name, path: project(name), path_key: pathKey(project(name)) });
  write(path.join(brainDir, 'projects', 'devis.md'), SHEET(project('api')));
  write(path.join(brainDir, 'projects', 'mon-site.md'), 'Un site.');
  write(path.join(brainDir, 'projects', '_TEMPLATE.md'));
  assert.deepEqual(brainStatus(brainDir), { state: 'ok', sheets: 2 });
  const found = projectContext(own('api'), { brainDir });
  assert.deepEqual([found.kind, found.source, found.body, found.points, found.updated], ['brain', 'brain · projects/devis.md', 'Une API de devis.', ['Devis finis', 'Relances'], '2026-03-01']);
  assert.equal(projectContext(own('Mon Site'), { brainDir }).body, 'Un site.');
  assert.equal(projectContext(own('inconnu'), { brainDir }).kind, 'missing');
  assert.equal(projectContext(own('api'), { brainDir: path.join(dir, 'absent') }).kind, 'lost');
});

test('sans brain : README et premier prompt, ou rien, sans erreur', (t) => {
  const { project } = sandbox(t);
  const own = { name: 'api', path: project('api'), path_key: pathKey(project('api')) };
  assert.deepEqual(projectContext(own, { brainDir: '' }), { kind: 'local', source: null, body: '', first_prompt: null, file: null });
  write(path.join(own.path, 'README.md'), '# API\n\n![badge](x)\n\n```\ncode\n```\n\nFacture les ateliers.\n');
  const context = projectContext(own, { brainDir: '', firstPrompt: 'Crée une API' });
  assert.deepEqual([context.body, context.first_prompt, context.source], ['Facture les ateliers.', 'Crée une API', 'README.md']);
});

test('un texte sans structure ne bloque pas la lecture', () => {
  assert.deepEqual(parseSheet(''), { folder: undefined, updated: undefined, body: '', points: [] });
});

test('CLI : version la plus récente, chemin des réglages prioritaire, absence prévue', async (t) => {
  const { dir } = sandbox(t);
  const env = { APPDATA: path.join(dir, 'roaming'), LOCALAPPDATA: path.join(dir, 'local'), PATH: '' };
  const search = (configured = '') => findCli(configured, { home: dir, env, platform: 'win32' });
  assert.equal(search(), null);
  assert.deepEqual(await testCli(null), { state: 'missing' });
  write(path.join(env.APPDATA, 'Claude', 'claude-code', '2.9.0', 'claude.exe'));
  const recent = write(path.join(env.LOCALAPPDATA, 'Packages', 'Claude_x', 'LocalCache', 'Roaming', 'Claude', 'claude-code', '2.10.0', 'abc', 'claude.exe'));
  assert.equal(search(), recent);
  const own = write(path.join(dir, 'outils', 'claude.exe'));
  assert.equal(search(own), own);
  assert.equal(search(path.join(dir, 'absent.exe')), null);
  assert.equal((await testCli(process.execPath)).state, 'error', 'un autre programme n’est pas pris pour le CLI');
});
