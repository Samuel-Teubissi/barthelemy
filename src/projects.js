// Identité d'un projet (racine git, sinon dossier) et attribution de sa teinte.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { transaction } from './db.js';

/** Teintes nommées du design (--hue-project-1 … 10). */
export const PALETTE = [18, 42, 68, 200, 222, 245, 268, 292, 318, 342];
/** Plage verte réservée aux jours à plusieurs projets, telle que le sélecteur la refuse. */
const GREEN = [130, 170];
/** Marge plus large pour les teintes choisies automatiquement. */
const AUTO_EXCLUDED = [90, 170];

export const pathKey = (p) => {
  const key = path.resolve(p).replaceAll('\\', '/').replace(/(?<=.)\/+$/, '');
  return process.platform === 'win32' ? key.toLowerCase() : key;
};

/**
 * Dossiers « scratch-… » que Claude crée pour les discussions sans projet : ils forment
 * ensemble un seul projet. Renvoie leur racine commune, ou null.
 */
const scratchRoot = (p) => p.match(/^(.+?[\\/]scratch-workspaces)([\\/]|$)/i)?.[1] ?? null;
export const isScratch = (p) => scratchRoot(path.resolve(p)) !== null;
const SCRATCH_NAME = 'Scratch';

export function findRoot(cwd, home = os.homedir()) {
  const start = path.resolve(cwd);
  const scratch = scratchRoot(start);
  if (scratch) return scratch;
  // Worktree créé par Claude Code, y compris s'il a été supprimé depuis.
  const worktree = start.match(/^(.+?)[\\/]\.claude[\\/]worktrees[\\/]/);
  if (worktree) return findRoot(worktree[1], home);
  for (let dir = start; ; dir = path.dirname(dir)) {
    // Un dépôt posé sur le dossier utilisateur (dotfiles) n'est pas la racine de tous les projets.
    if (dir === path.dirname(dir) || (pathKey(dir) === pathKey(home) && dir !== start)) return start;
    const git = path.join(dir, '.git');
    const stat = fs.statSync(git, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isDirectory()) return dir;
    try {
      const target = fs.readFileSync(git, 'utf8').match(/^gitdir:\s*(.+?)\s*$/m)?.[1] ?? '';
      const main = path.resolve(dir, target).match(/^(.+)[\\/]\.git[\\/]worktrees[\\/]/);
      return main ? main[1] : dir;
    } catch {
      return dir;
    }
  }
}

const distance = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

export function pickHue(key, used) {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  for (let i = 0; i < PALETTE.length; i++) {
    const hue = PALETTE[(hash + i) % PALETTE.length];
    if (!used.includes(hue)) return hue;
  }
  // Palette épuisée : la teinte la plus éloignée de toutes celles déjà prises.
  let best = PALETTE[hash % PALETTE.length];
  let score = -1;
  for (let hue = 0; hue < 360; hue++) {
    if (hue >= AUTO_EXCLUDED[0] && hue <= AUTO_EXCLUDED[1]) continue;
    const gap = Math.min(...used.map((u) => distance(u, hue)));
    if (gap > score) [best, score] = [hue, gap];
  }
  return best;
}

export const isValidHue = (hue) => Number.isInteger(hue) && hue >= 0 && hue < 360 && !(hue >= GREEN[0] && hue <= GREEN[1]);

export function resolveProject(db, cwd, at = new Date().toISOString()) {
  const root = findRoot(cwd);
  const key = pathKey(root);
  const found = db.prepare('SELECT * FROM projects WHERE path_key = ?').get(key);
  if (found) return found;
  const used = db.prepare('SELECT hue FROM projects').all().map((r) => r.hue);
  return db.prepare('INSERT INTO projects (path, path_key, name, hue, created_at) VALUES (?, ?, ?, ?, ?) RETURNING *')
    .get(root, key, isScratch(root) ? SCRATCH_NAME : path.basename(root) || root, pickHue(key, used), at);
}

/** Réunit les projets « scratch-… » enregistrés avant leur regroupement. Renvoie leur nombre. */
export function regroupScratch(db) {
  const rows = db.prepare(`SELECT p.*, (SELECT count(*) FROM prompts WHERE project_id = p.id) AS prompts FROM projects p`).all().filter((p) => isScratch(p.path));
  const root = rows[0] && scratchRoot(path.resolve(rows[0].path));
  const key = root && pathKey(root);
  if (!rows.some((p) => p.path_key !== key)) return 0;
  // Le projet déjà regroupé l'emporte ; sinon le plus fourni donne sa couleur au groupe.
  const keep = rows.find((p) => p.path_key === key) ?? rows.toSorted((a, b) => b.prompts - a.prompts)[0];
  transaction(db, () => {
    for (const { id } of rows) {
      if (id === keep.id) continue;
      for (const table of ['sessions', 'prompts']) db.prepare(`UPDATE ${table} SET project_id = ? WHERE project_id = ?`).run(keep.id, id);
      db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    }
    if (keep.path_key !== key) db.prepare('UPDATE projects SET path = ?, path_key = ?, name = ? WHERE id = ?').run(root, key, SCRATCH_NAME, keep.id);
    db.prepare('UPDATE projects SET tracked = ? WHERE id = ?').run(Number(rows.some((p) => p.tracked)), keep.id);
  });
  return rows.length;
}

/** Renvoie le projet modifié, null s'il n'existe pas, ou lève une TypeError si une valeur est refusée. */
export function updateProject(db, id, patch) {
  if (!db.prepare('SELECT 1 FROM projects WHERE id = ?').get(id)) return null;
  const changes = {};
  if ('name' in patch) {
    if (typeof patch.name !== 'string' || !patch.name.trim() || patch.name.length > 120) throw new TypeError('name');
    changes.name = patch.name.trim();
  }
  if ('hue' in patch) {
    if (!isValidHue(patch.hue)) throw new TypeError('hue');
    changes.hue = patch.hue;
  }
  if ('tracked' in patch) {
    if (typeof patch.tracked !== 'boolean') throw new TypeError('tracked');
    changes.tracked = Number(patch.tracked);
  }
  for (const [column, value] of Object.entries(changes)) db.prepare(`UPDATE projects SET ${column} = ? WHERE id = ?`).run(value, id);
  return db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
}
