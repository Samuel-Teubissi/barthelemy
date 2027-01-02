// Discussions ouvertes dans un dossier qui contient plusieurs projets (ex. « Dev ») : chaque
// demande est rattachée au projet dont l'agent a touché les fichiers. La session garde le
// dossier d'ouverture ; seul le projet des prompts change.
import fs from 'node:fs';
import path from 'node:path';
import { parseToolUse } from './adapters/claude.js';
import { transaction } from './db.js';
import { lines } from './importer.js';
import { isScratch, pathKey, resolveProject } from './projects.js';
import { getSettings } from './settings.js';

const WRITE_WEIGHT = 3; // modifier un fichier en dit plus que le lire
const MIN_REPOS = 2;
const win = process.platform === 'win32';
const normal = (text) => { const t = text.replace(/[\\/]+/g, '/'); return win ? t.toLowerCase() : t; };
const inside = (key, parent) => key === parent || key.startsWith(`${parent}/`);

/**
 * Projets contenus dans un dossier, Map nom normalisé → chemin, ou null si ce dossier est
 * lui-même un projet. Il faut au moins deux dépôts git pour ne pas découper un projet sans git.
 */
export function childProjects(root, brainDir) {
  if (isScratch(root) || fs.existsSync(path.join(root, '.git'))) return null;
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return null; }
  const brain = brainDir ? pathKey(brainDir) : null;
  const children = new Map();
  let repos = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || /^[._]/.test(entry.name) || entry.name === 'node_modules') continue;
    const dir = path.join(root, entry.name);
    // Les notes sur les projets ne sont pas un projet.
    if (brain && inside(brain, pathKey(dir))) continue;
    if (fs.existsSync(path.join(dir, '.git'))) repos++;
    children.set(normal(entry.name), dir);
  }
  return repos >= MIN_REPOS ? children : null;
}

/** Prépare la recherche des projets cités dans un appel d'outil. */
export function createMatcher(root, children) {
  const key = pathKey(root);
  const drive = key.match(/^([a-z]):\/(.*)$/);
  const roots = [key, ...(drive ? [`/${drive[1]}/${drive[2]}`, `/mnt/${drive[1]}/${drive[2]}`] : [])];
  // Le nom le plus long d'abord : « site-rs » avant « site ».
  const names = [...children.keys()].sort((a, b) => b.length - a.length);
  const nameAt = (text, at) => names.find((n) => text.startsWith(n, at) && !/[\p{L}\p{N}_.-]/u.test(text[at + n.length] ?? ''));

  return ({ texts, cwd }) => {
    const found = new Set();
    const where = cwd ? pathKey(cwd) : '';
    for (const raw of texts) {
      const text = normal(raw);
      for (const prefix of roots) {
        for (let at = text.indexOf(prefix); at !== -1; at = text.indexOf(prefix, at + 1)) {
          const next = at + prefix.length;
          const name = text[next] === '/' && nameAt(text, next + 1);
          if (name) found.add(name);
        }
      }
      if (where !== key) continue;
      // Chemins relatifs au dossier commun : « site/src », « cd site ».
      for (const { index, 0: lead } of text.matchAll(/(?:^|[\s"'=(])(?:\.\/)?/g)) {
        const at = index + lead.length;
        const name = nameAt(text, at);
        if (name && (text[at + name.length] === '/' || /\bcd\s+["']?(?:\.\/)?$/.test(text.slice(0, at)))) found.add(name);
      }
    }
    if (!found.size && where.startsWith(`${key}/`)) {
      const name = nameAt(where, key.length + 1);
      if (name) found.add(name);
    }
    return found;
  };
}

/** Choisit le projet de chaque prompt (triés). Sans indice, la demande suit la précédente. */
export function assign(prompts, votes, container, from = '') {
  const result = [];
  let previous = null;
  for (const p of prompts) {
    const kept = p.submitted_at < from && p.project_id !== container ? p.project_id : null;
    previous = votes.get(p.id) ?? kept ?? previous;
    result.push(previous);
  }
  const first = result.find((id) => id !== null) ?? container;
  return result.map((id) => id ?? first);
}

export function createAttribution(db, { log = () => {}, onChange = () => {} } = {}) {
  let stopped = false;
  let queue = Promise.resolve();

  async function one(session, root, children) {
    const size = fs.statSync(session.transcript_path, { throwIfNoEntry: false })?.size;
    if (size === undefined) return 0;
    const known = db.prepare('SELECT * FROM attribution_progress WHERE session_id = ?').get(session.id);
    if (known?.offset === size) return 0;
    const resume = known && known.offset < size ? known : { offset: 0, since: '' };

    const match = createMatcher(root, children);
    const uses = [];
    let end = resume.offset;
    for await (const { line, start } of lines(session.transcript_path, resume.offset)) {
      if (stopped) return 0;
      end = start + line.length + 1;
      const use = parseToolUse(line);
      if (!use || (use.sessionId && use.sessionId !== session.id)) continue;
      const names = match(use);
      if (names.size) uses.push({ at: new Date(use.at).toISOString(), start, names, weight: use.writes ? WRITE_WEIGHT : 1 });
    }

    return transaction(db, () => {
      const prompts = db.prepare('SELECT id, project_id, submitted_at FROM prompts WHERE session_id = ? ORDER BY submitted_at, id').all(session.id);
      const scores = new Map();
      let offset = end;
      let index = -1;
      for (const use of uses.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))) {
        while (index + 1 < prompts.length && prompts[index + 1].submitted_at <= use.at) index++;
        if (index < 0) continue;
        // Le dernier tour peut continuer : il sera relu depuis son premier indice.
        if (index === prompts.length - 1) offset = Math.min(offset, use.start);
        const score = scores.get(prompts[index].id) ?? scores.set(prompts[index].id, new Map()).get(prompts[index].id);
        for (const name of use.names) score.set(name, (score.get(name) ?? 0) + use.weight);
      }
      const votes = new Map();
      for (const p of prompts) {
        const score = scores.get(p.id);
        if (!score) continue;
        const [name] = [...score].reduce((best, item) => (item[1] > best[1] ? item : best));
        votes.set(p.id, resolveProject(db, children.get(name), p.submitted_at).id);
      }
      const targets = assign(prompts, votes, session.project_id, resume.since);
      let changed = 0;
      prompts.forEach((p, i) => {
        if (targets[i] === p.project_id) return;
        db.prepare('UPDATE prompts SET project_id = ? WHERE id = ?').run(targets[i], p.id);
        changed++;
      });
      db.prepare(`INSERT INTO attribution_progress (session_id, offset, since) VALUES (?, ?, ?)
        ON CONFLICT(session_id) DO UPDATE SET offset = excluded.offset, since = excluded.since`).run(session.id, offset, prompts.at(-1)?.submitted_at ?? '');
      return changed;
    });
  }

  async function pass(sessionId) {
    const sessions = db.prepare(`SELECT s.id, s.project_id, s.transcript_path, p.path FROM sessions s JOIN projects p ON p.id = s.project_id
      WHERE s.transcript_path IS NOT NULL ${sessionId ? 'AND s.id = ?' : ''}`).all(...(sessionId ? [sessionId] : []));
    const folders = new Map();
    let changed = 0;
    for (const session of sessions) {
      if (stopped) break;
      if (!folders.has(session.path)) folders.set(session.path, childProjects(session.path, getSettings(db).brain_dir));
      const children = folders.get(session.path);
      if (!children) continue;
      try {
        changed += await one(session, session.path, children);
      } catch (error) {
        log(`projets : discussion ${session.id} non classée (${error.message})`);
      }
    }
    if (changed && !stopped) {
      if (!sessionId) log(`projets : ${changed} demandes rattachées à leur projet`);
      onChange();
    }
    return changed;
  }

  return {
    /** Classe une discussion, ou toutes. Les passages se suivent, jamais en parallèle. */
    run(sessionId) {
      queue = queue.then(() => (stopped ? 0 : pass(sessionId))).catch((error) => { log(`projets : classement impossible (${error.message})`); return 0; });
      return queue;
    },
    async stop() { stopped = true; await queue; },
  };
}
