import assert from 'node:assert/strict';
import test from 'node:test';
import { openDb } from '../src/db.js';
import { exportHistory, preciseDuration } from '../src/export.js';
import { ingest } from '../src/ingest.js';
import { maskSecrets } from '../src/secrets.js';
import { updateSettings } from '../src/settings.js';
import { hook, sandbox } from './helpers.js';

// Faux secrets assemblés à l'exécution : aucun motif de clé n'apparaît dans le dépôt.
const fake = (prefix, length = 32) => prefix + 'a1B2'.repeat(length / 4);

test('chaque forme de secret est masquée, le texte autour reste', () => {
  const secrets = [fake('sk-ant-api03-'), fake('sk-proj-'), fake('sk_live_'), fake('ghp_'), fake('github_pat_'), fake('glpat-'), fake('npm_'), fake('xoxb-'),
    'AKIA' + 'ABCD1234'.repeat(2), fake('AIza', 36), `${fake('eyJ')}.${fake('eyJ')}.${fake('')}`,
    `-----BEGIN RSA PRIVATE KEY-----\n${fake('')}\n-----END RSA PRIVATE KEY-----`];
  for (const secret of secrets) {
    const masked = maskSecrets(`avant ${secret} après`);
    assert.equal(masked, 'avant •••••••• après', secret.slice(0, 12));
  }
});

test('valeurs nommées : le nom reste, la valeur est masquée', () => {
  const value = 'Tr0ub4dor&3';
  for (const [text, expected] of [
    [`DB_PASSWORD=${value}`, 'DB_PASSWORD=••••••••'],
    [`{"api_key": "${value}"}`, '{"api_key": "••••••••"}'],
    [`mot de passe : ${value}`, 'mot de passe : ••••••••'],
    [`Authorization: Bearer ${fake('')}`, 'Authorization: Bearer ••••••••'],
    [`postgres://admin:${value}@localhost/base`, 'postgres://admin:••••••••@localhost/base'],
  ]) assert.equal(maskSecrets(text), expected);
});

test('un texte ordinaire n’est pas modifié', () => {
  for (const text of ['Ajoute un champ mot de passe au formulaire', 'Le token expire trop vite, corrige', 'https://exemple.test/a:b?c=d', 'task-force-de-developpement-web', 'heure : 14:32'])
    assert.equal(maskSecrets(text), text);
});

function filled(t) {
  const { project } = sandbox(t);
  const db = openDb(':memory:');
  const secret = fake('sk-ant-api03-');
  const say = (session, cwd, start, end, prompt) => { ingest(db, hook('UserPromptSubmit', session, cwd, start, { prompt })); ingest(db, hook('Stop', session, cwd, end)); };
  say('s1', project('api'), '09:00:00', '09:02:10', 'Première ligne\nseconde "ligne", avec virgule');
  say('s1', project('api'), '10:00:00', '10:00:30', `Utilise ${secret}`);
  say('s1', project('api'), '10:30:00', '10:30:01', '/brain-update');
  say('s2', project('site'), '11:00:00', '11:01:00', '=1+1');
  const [api] = db.prepare("SELECT * FROM projects WHERE name = 'api'").all();
  return { db, api, secret };
}

test('markdown : titre, jour, session, heure et durée', (t) => {
  const { db, api } = filled(t);
  const { content, filename, count } = exportHistory(db, { project: api, format: 'md' });
  assert.equal(filename, 'barthelemy-api.md');
  assert.equal(count, 2, 'une commande sans texte n’est pas exportée par défaut');
  assert.match(content, /^# api\n\n2 prompts · exporté le .+ · secrets masqués\n\n## 2026-03-10\n\n### Session de 09:00\n\n- \*\*09:00\*\* \(2 min 10 s\) Première ligne\n {2}seconde/);
});

test('json : relisible, filtres indiqués, commandes sur demande', (t) => {
  const { db, api } = filled(t);
  const data = JSON.parse(exportHistory(db, { project: api, format: 'json', commands: true, from: '2026-03-10', to: '2026-03-10' }).content);
  assert.deepEqual(data.prompts.map((p) => [p.kind, p.duration_ms]), [['prompt', 130_000], ['prompt', 30_000], ['slash_command', 1000]]);
  assert.deepEqual(data.filters, { from: '2026-03-10', to: '2026-03-10', commands: true, masked: true });
  assert.equal(JSON.parse(exportHistory(db, { project: api, format: 'json', from: '2026-03-11' }).content).prompts.length, 0);
});

test('csv : champs échappés, formules neutralisées, tous projets', (t) => {
  const { db } = filled(t);
  const { content, filename } = exportHistory(db, { format: 'csv', from: '2026-03-10', to: '2026-03-10' });
  assert.equal(filename, 'barthelemy-2026-03-10.csv');
  assert.ok(content.startsWith('\uFEFF"project"'));
  assert.ok(content.includes('"Première ligne\nseconde ""ligne"", avec virgule"'));
  assert.ok(content.includes(`"'=1+1"`));
});

test('masquage : dans tous les formats, réglable, et outrepassable', (t) => {
  const { db, api, secret } = filled(t);
  for (const format of ['md', 'json', 'txt', 'csv']) {
    assert.ok(!exportHistory(db, { project: api, format }).content.includes(secret), format);
    assert.ok(exportHistory(db, { project: api, format, mask: false }).content.includes(secret), format);
  }
  updateSettings(db, { mask_secrets: false });
  assert.ok(exportHistory(db, { project: api, format: 'txt' }).content.includes(secret));
});

test('durée précise', () => {
  assert.deepEqual([500, 45_000, 130_000, 3_900_000].map(preciseDuration), ['1 s', '45 s', '2 min 10 s', '1 h 05']);
});
