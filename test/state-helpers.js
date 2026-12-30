import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { ingest } from '../src/ingest.js';
import { collect, freshness, saveSnapshot } from '../src/statetracker.js';
import { hook, sandbox } from './helpers.js';

export const write = (dir, file, text) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };
export const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@exemple.test', '-c', 'commit.gpgSign=false', '-c', 'init.defaultBranch=main', ...args], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
export const commit = (dir, message) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', message); };

/** Projet suivi dans un dossier temporaire, avec de quoi enregistrer un état et le comparer. */
export function tracked(t, name = 'api') {
  const box = sandbox(t);
  const db = openDb(':memory:');
  const dir = box.project(name);
  const start = (prepare) => {
    prepare?.(dir);
    ingest(db, hook('UserPromptSubmit', 's', dir, '09:00:00', { prompt: 'Début' }));
    return db.prepare('SELECT * FROM projects WHERE id = 1').get();
  };
  const save = async (project) => { const { snapshot, prompt_count: n } = await collect(db, box.config, project); saveSnapshot(db, project.id, { snapshot, text: 'Fait', promptCount: n }); return snapshot; };
  return { ...box, db, dir, start, save, check: (project) => freshness(db, box.config, project) };
}
