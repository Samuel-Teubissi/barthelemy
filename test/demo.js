// Barthélemy sur des données fictives, dans un dossier temporaire : npm run demo
// L'année en cours et 2024 ont de l'activité ; 2025 est vide, pour voir un tableau de bord sans prompt.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HOST, loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { ingest } from '../src/ingest.js';
import { createApp } from '../src/server.js';

const DAY = 86_400_000;
const MINUTE = 60_000;
const PROJECTS = ['site-boulangerie', 'application-mobile', 'api-reservations', 'refonte-du-portail-client'];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barthelemy-demo-'));
const env = { USERPROFILE: dir, HOME: dir, APPDATA: path.join(dir, 'appdata'), CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), BARTHELEMY_PORT: process.env.BARTHELEMY_PORT || '8778' };
const config = loadConfig(env);
fs.mkdirSync(config.dataDir, { recursive: true });
const db = openDb(config.dbFile);

let session = 0;
/** Quelques tours de `project` le jour donné, à partir de 9 h. */
function work(day, project, turns, minutes) {
  const cwd = path.join(dir, 'projets', project);
  fs.mkdirSync(cwd, { recursive: true });
  const id = `demo-${++session}`;
  const start = new Date(day).setHours(9, 0, 0, 0);
  for (let i = 0; i < turns; i++) {
    const at = start + i * 30 * MINUTE;
    if (at + minutes * MINUTE > Date.now()) return;
    const hook = (name, time, extra) => ingest(db, { hook_event_name: name, session_id: id, cwd, received_at: new Date(time).toISOString(), ...extra });
    hook('UserPromptSubmit', at, { prompt: `Demande fictive ${i + 1} sur ${project}`, prompt_id: `${id}-${i}` });
    hook('Stop', at + minutes * MINUTE);
  }
}

for (let ago = 120; ago >= 0; ago--) {
  const day = Date.now() - ago * DAY;
  if (new Date(day).getFullYear() === 2025 || ago % 7 > 4) continue;
  work(day, PROJECTS[(ago * 3) % 7 % PROJECTS.length], 1 + (ago % 6), 5 + (ago % 4) * 5);
  if (ago % 5 === 0) work(day, PROJECTS[0], 2, 12);
}
for (let i = 0; i < 40; i++) work(new Date(2024, 2, 4 + i * 3), PROJECTS[i % 2], 1 + (i % 4), 10);

const app = createApp(config, db);
await app.start();
console.log(`Démonstration : http://${HOST}:${config.port} (Ctrl+C pour arrêter)`);

const quit = async () => { await app.stop(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); process.exit(0); };
config.quit = quit;
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
