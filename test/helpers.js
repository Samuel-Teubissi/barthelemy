import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.js';

/** Dossier temporaire et configuration isolée : aucun test ne touche aux données réelles. */
export function sandbox(t, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barthelemy-test-'));
  // Une seule fonction de nettoyage : le serveur doit libérer la base avant la suppression du dossier.
  const cleanups = [];
  t.after(async () => {
    for (const cleanup of cleanups) await cleanup();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  const variables = { USERPROFILE: dir, HOME: dir, APPDATA: path.join(dir, 'appdata'), CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), ...env };
  const project = (name) => { const p = path.join(dir, 'dev', name); fs.mkdirSync(p, { recursive: true }); return p; };
  return { dir, env: variables, config: { ...loadConfig(variables), port: 0 }, project, cleanup: (fn) => cleanups.push(fn) };
}

export const at = (time, day = '2026-03-10') => new Date(`${day}T${time}`).toISOString();

export const hook = (name, session, cwd, time, extra = {}) => ({ hook_event_name: name, session_id: session, cwd, received_at: time.includes('T') ? time : at(time), ...extra });

let counter = 0;
export const row = {
  user: (session, cwd, time, content, extra = {}) => ({ type: 'user', uuid: `u${++counter}`, promptId: `p${counter}`, sessionId: session, cwd,
    timestamp: at(time), message: { role: 'user', content }, ...extra }),
  assistant: (session, cwd, time) => ({ type: 'assistant', uuid: `a${++counter}`, sessionId: session, cwd, timestamp: at(time), message: { role: 'assistant', content: [] } }),
};

export function transcript(config, folder, session, rows) {
  const file = path.join(config.claudeDir, 'projects', folder, `${session}.jsonl`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r)) + '\n').join(''));
  return file;
}
