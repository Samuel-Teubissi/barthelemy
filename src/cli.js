// Recherche du CLI Claude et de son état de connexion.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const TIMEOUT_MS = 15_000;
const isFile = (p) => fs.statSync(p, { throwIfNoEntry: false })?.isFile() ?? false;
const dirs = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(p, e.name)); } catch { return []; } };
const byVersion = (a, b) => path.basename(b).localeCompare(path.basename(a), 'en', { numeric: true });

/** Chemin du CLI : celui des réglages s'il est rempli, sinon le premier trouvé. null si absent. */
export function findCli(configured, { home, env = process.env, platform = process.platform }) {
  if (configured) return isFile(configured) ? configured : null;
  const exe = platform === 'win32' ? 'claude.exe' : 'claude';
  const roots = [];
  if (env.APPDATA) roots.push(path.join(env.APPDATA, 'Claude', 'claude-code'));
  // Application installée par le Microsoft Store : son %APPDATA% est une copie privée.
  if (env.LOCALAPPDATA) {
    for (const dir of dirs(path.join(env.LOCALAPPDATA, 'Packages'))) {
      if (path.basename(dir).startsWith('Claude_')) roots.push(path.join(dir, 'LocalCache', 'Roaming', 'Claude', 'claude-code'));
    }
  }
  const versions = roots.flatMap(dirs).sort(byVersion).flatMap((version) => [version, ...dirs(version)]);
  const inPath = (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean);
  return [path.join(home, '.local', 'bin'), ...inPath, ...versions].map((dir) => path.join(dir, exe)).find(isFile) ?? null;
}

const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { timeout: TIMEOUT_MS, windowsHide: true, env: { ...process.env, BARTHELEMY_INTERNAL: '1' } },
    (error, stdout) => resolve({ failed: Boolean(error), stdout }));
});

/** Interroge le CLI sans envoyer de prompt. state : ok | missing | logged_out | error. */
export async function testCli(file) {
  if (!file) return { state: 'missing' };
  const [version, status] = await Promise.all([run(file, ['--version']), run(file, ['auth', 'status'])]);
  const number = version.stdout.match(/^\d+(\.\d+)+/)?.[0];
  if (version.failed || !number) return { state: 'error', path: file };
  let logged;
  try { logged = JSON.parse(status.stdout).loggedIn === true; } catch { logged = !status.failed; }
  return { state: logged ? 'ok' : 'logged_out', path: file, version: number };
}
