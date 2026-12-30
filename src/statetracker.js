// Suivi d'état d'un projet, sans IA : instantané, puis ce qui a changé depuis.
// Quatre méthodes : git (dépôt du projet), shadow (dépôt fantôme dans les données de
// Barthélemy), manifest (sans git sur la machine), none (dossier absent, trop gros ou
// regroupant plusieurs projets : seul le nombre de prompts compte).
// Rien n'est jamais écrit dans le dossier du projet.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isScratch } from './projects.js';

const GIT_TIMEOUT_MS = 30_000;
const MAX_OUTPUT = 64 * 1024 * 1024;
const MAX_FILE = 1024 * 1024;
const MAX_FILES = 5000;
const MAX_TOTAL = 200 * 1024 * 1024;
const MAX_COMMITS = 40;
const MAX_LISTED = 150;
const MAX_DIFF = 14_000;
const MAX_STAT = 4000;

const IGNORED_DIRS = ['node_modules', '.git', 'dist', 'build', 'out', '.next', '.venv', 'venv', '__pycache__', 'vendor', 'target', '.cache', 'coverage'];
const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|bmp|psd|mp[34]|mov|mkv|webm|wav|flac|ogg|zip|7z|rar|gz|tar|exe|dll|so|dylib|bin|pdf|docx?|xlsx?|pptx?|woff2?|ttf|otf|db|sqlite3?|lock|map)$/i;
/** Fichiers de secrets courants : jamais copiés ni transmis, même si le projet les suit. */
const SECRET = /(^|\/)(\.env(\..+)?|\.npmrc|\.netrc|id_(rsa|dsa|ecdsa|ed25519)[^/]*|credentials(\.json)?|secrets?\.(json|ya?ml|toml)|service-account[^/]*\.json|[^/]+\.(pem|key|pfx|p12|keystore|jks))$/i;
const SECRET_EXAMPLE = /\.env\.(example|sample|template)$/i;
const isSecret = (file) => SECRET.test(file) && !SECRET_EXAMPLE.test(file);
/** Les mêmes, en motifs git, pour les écarter des diffs. */
const NO_SECRETS = ['.env', '.env.*', '.npmrc', '.netrc', 'id_rsa*', 'id_dsa*', 'id_ecdsa*', 'id_ed25519*', 'credentials', 'credentials.json', 'secret.*', 'secrets.*', 'service-account*.json',
  '*.pem', '*.key', '*.pfx', '*.p12', '*.keystore', '*.jks'].map((p) => `:(exclude,icase,glob)**/${p}`);

export class TooLarge extends Error {}

/**
 * Lance git sans exécuter ce que la configuration du projet pourrait demander (diff externe,
 * surveillance de fichiers, hooks) et sans prendre de verrou dans son dépôt.
 */
function git(cwd, args, { input, signal } = {}) {
  const safe = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.quotepath=false', '-c', 'core.longpaths=true', '--no-pager'];
  return new Promise((resolve, reject) => {
    const child = execFile('git', [...safe, ...args], { cwd, signal, timeout: GIT_TIMEOUT_MS, maxBuffer: MAX_OUTPUT, windowsHide: true,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
    child.stdin.on('error', () => { /* git a déjà rendu la main */ });
    child.stdin.end(input ?? '');
  });
}
const DIFF = ['diff', '--no-ext-diff', '--no-textconv', '--no-color'];
const parts = (text) => text.split('\0').filter(Boolean);

let gitFound;
export const hasGit = () => (gitFound ??= git(undefined, ['--version']).then(() => true, () => false));

const isDir = (p) => fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false;
const isRepo = (dir) => fs.existsSync(path.join(dir, '.git'));

/** Méthode et dossier de travail. Un dépôt unique juste en dessous du projet est le sien. */
export async function locate(project) {
  if (!isDir(project.path) || isScratch(project.path)) return { vcs: 'none' };
  const available = await hasGit();
  if (available && isRepo(project.path)) return { vcs: 'git', dir: project.path };
  const inside = fs.readdirSync(project.path, { withFileTypes: true }).filter((e) => e.isDirectory() && isRepo(path.join(project.path, e.name)));
  if (inside.length > 1) return { vcs: 'none' };
  if (available && inside.length) return { vcs: 'git', dir: path.join(project.path, inside[0].name) };
  return { vcs: available ? 'shadow' : 'manifest', dir: project.path };
}

const stamp = (dir, file) => {
  const stat = fs.lstatSync(path.join(dir, file), { throwIfNoEntry: false });
  return stat ? `${stat.size}-${Math.trunc(stat.mtimeMs)}` : 'supprimé';
};

/* ---- Dépôt du projet ---- */

async function dirtyFiles(dir, options) {
  const out = parts(await git(dir, ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames'], options));
  return Object.fromEntries(out.map((line) => line.slice(3)).slice(0, MAX_FILES).map((file) => [file, stamp(dir, file)]));
}
const headOf = (dir, options) => git(dir, ['rev-parse', '--verify', '-q', 'HEAD'], options).then((s) => s.trim(), () => null);
const known = (dir, commit, options) => git(dir, ['cat-file', '-e', `${commit}^{commit}`], options).then(() => true, () => false);

const byGit = {
  async snapshot({ dir }, options) {
    return { git_head: await headOf(dir, options), worktree: JSON.stringify(await dirtyFiles(dir, options)) };
  },
  async changes({ dir }, last, options) {
    const [head, dirty] = await Promise.all([headOf(dir, options), dirtyFiles(dir, options)]);
    const before = JSON.parse(last.worktree ?? '{}');
    const base = last.git_head && await known(dir, last.git_head, options) ? last.git_head : null;
    const commits = head === last.git_head ? 0 : head ? Number(await git(dir, ['rev-list', '--count', base ? `${base}..${head}` : head, ...(base ? [] : [`--since=${last.created_at}`]), '--'], options)) : 0;
    const files = new Set(Object.keys(dirty).filter((file) => dirty[file] !== before[file]));
    // Un fichier modifié qui ne l'est plus : commité, ou remis comme avant.
    if (head === last.git_head) for (const file of Object.keys(before)) if (!(file in dirty)) files.add(file);
    return { commits, files: [...files], moved: head !== last.git_head, base };
  },
  async delta({ dir }, base, files, options) {
    const range = base ?? (await headOf(dir, options) ? 'HEAD' : null);
    if (!range) return { log: '', stat: '', diff: '' };
    const [log, stat, diff] = await Promise.all([
      git(dir, ['log', `--max-count=${MAX_COMMITS}`, '--no-color', '--date=short', '--format=%ad %s', ...(base ? [`${base}..HEAD`] : []), '--'], options),
      git(dir, [...DIFF, '--stat=120', range, '--', '.', ...NO_SECRETS], options), git(dir, [...DIFF, '--unified=1', range, '--', '.', ...NO_SECRETS], options)]);
    return { log, stat, diff };
  },
  list: async ({ dir }, options) => parts(await git(dir, ['ls-files', '-z'], options)),
};

/* ---- Dépôt fantôme ---- */

const shadowArgs = ({ shadowDir, dir }) => [`--git-dir=${shadowDir}`, `--work-tree=${dir}`];

const SHADOW_CONFIG = `[core]
	bare = false
	autocrlf = false
	safecrlf = false
	logAllRefUpdates = false
[user]
	name = Barthélemy
	email = barthelemy@localhost
[commit]
	gpgSign = false
`;

async function ensureShadow(place, options) {
  if (fs.existsSync(path.join(place.shadowDir, 'HEAD'))) return;
  fs.mkdirSync(place.shadowDir, { recursive: true });
  await git(place.shadowDir, ['init', '--bare', '-q', place.shadowDir], options);
  // Écrit en une fois : un appel à git par réglage prendrait plusieurs secondes sous Windows.
  fs.appendFileSync(path.join(place.shadowDir, 'config'), SHADOW_CONFIG);
  fs.mkdirSync(path.join(place.shadowDir, 'info'), { recursive: true });
  fs.writeFileSync(path.join(place.shadowDir, 'info', 'exclude'), IGNORED_DIRS.map((d) => `${d}/\n`).join(''));
}

/** Fichiers pas encore suivis, sans les secrets, les binaires, les gros fichiers ni les dépôts imbriqués. */
async function untracked(place, options) {
  const files = [];
  let size = 0;
  for (const file of parts(await git(place.dir, [...shadowArgs(place), 'ls-files', '-z', '--others', '--exclude-standard'], options))) {
    if (file.endsWith('/') || isSecret(file) || BINARY.test(file)) continue;
    const stat = fs.lstatSync(path.join(place.dir, file), { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > MAX_FILE) continue;
    size += stat.size;
    if (files.push(file) > MAX_FILES || size > MAX_TOTAL) throw new TooLarge();
  }
  return files;
}

const byShadow = {
  async snapshot(place, options) {
    await ensureShadow(place, options);
    // Verrou laissé par un arrêt brutal : seul Barthélemy écrit dans ce dépôt.
    fs.rmSync(path.join(place.shadowDir, 'index.lock'), { force: true });
    const run = (args, extra) => git(place.dir, [...shadowArgs(place), ...args], { ...options, ...extra });
    const added = await untracked(place, options);
    await run(['add', '-u']);
    if (added.length) await run(['add', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: added.map((f) => `:(literal)${f}`).join('\0') });
    const tree = (await run(['write-tree'])).trim();
    const head = await run(['rev-parse', '--verify', '-q', 'HEAD']).then((s) => s.trim(), () => null);
    if (head && (await run(['rev-parse', 'HEAD^{tree}'])).trim() === tree) return { shadow_commit: head };
    await run(['commit', '-q', '--no-verify', '--allow-empty', '-m', new Date().toISOString()]);
    return { shadow_commit: (await run(['rev-parse', 'HEAD'])).trim() };
  },
  async changes(place, last, options) {
    const base = last.shadow_commit;
    if (!base || !fs.existsSync(path.join(place.shadowDir, 'HEAD')) || !await known(place.shadowDir, base, options)) return { commits: 0, files: [], moved: true, base: null };
    // `-c core.fileMode=false` : sous Windows les droits d'exécution ne veulent rien dire.
    const changed = parts(await git(place.dir, ['-c', 'core.fileMode=false', ...shadowArgs(place), ...DIFF, '--name-only', '-z', base, '--'], options));
    return { commits: 0, files: [...new Set([...changed, ...await untracked(place, options)])], moved: false, base };
  },
  async delta(place, base, files, options) {
    if (!base) return { log: '', stat: '', diff: '' };
    const run = (extra) => git(place.dir, [...shadowArgs(place), ...DIFF, ...extra, base, '--', '.', ...NO_SECRETS], options);
    const [stat, diff] = await Promise.all([run(['--stat=120']), run(['--unified=1'])]);
    return { log: '', stat, diff };
  },
  list: async (place, options) => parts(await git(place.dir, [...shadowArgs(place), 'ls-files', '-z'], options)),
};

/* ---- Manifeste ---- */

function walk(dir) {
  const found = [];
  const visit = (relative) => {
    for (const entry of fs.readdirSync(path.join(dir, relative), { withFileTypes: true })) {
      const file = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) { if (!IGNORED_DIRS.includes(entry.name) && !isRepo(path.join(dir, file))) visit(file); continue; }
      if (!entry.isFile() || isSecret(file) || BINARY.test(file)) continue;
      const stat = fs.statSync(path.join(dir, file), { throwIfNoEntry: false });
      if (!stat || stat.size > MAX_FILE) continue;
      if (found.push({ path: file, size: stat.size, mtime_ms: Math.trunc(stat.mtimeMs) }) > MAX_FILES) throw new TooLarge();
    }
  };
  visit('');
  return found;
}
const hash = (content) => createHash('sha256').update(content).digest('hex');

/** Le contenu n'est relu que si la taille ou la date a changé. */
function manifest(dir, previous) {
  const old = new Map(previous.map((f) => [f.path, f]));
  return walk(dir).map((file) => {
    const same = old.get(file.path);
    if (same && same.size === file.size && same.mtime_ms === file.mtime_ms) return { ...file, sha256: same.sha256 };
    return { ...file, sha256: hash(fs.readFileSync(path.join(dir, file.path))) };
  });
}

const byManifest = {
  async snapshot({ dir }, { previous = [] }) {
    const files = manifest(dir, previous);
    return { manifest_hash: hash(files.map((f) => `${f.path}\0${f.sha256}`).sort().join('\n')), files };
  },
  async changes({ dir }, last, { previous = [] }) {
    const old = new Map(previous.map((f) => [f.path, f.sha256]));
    const now = new Map(manifest(dir, previous).map((f) => [f.path, f.sha256]));
    const files = [...now].filter(([file, sha]) => old.get(file) !== sha).map(([file]) => file);
    for (const file of old.keys()) if (!now.has(file)) files.push(file);
    return { commits: 0, files, moved: false, base: 'manifest' };
  },
  delta: async () => ({ log: '', stat: '', diff: '' }),
  list: async ({ dir }) => walk(dir).map((f) => f.path),
};

const NOTHING = { snapshot: async () => ({}), changes: async () => ({ commits: 0, files: [], moved: false, base: null }), delta: async () => ({ log: '', stat: '', diff: '' }), list: async () => [] };
const METHODS = { git: byGit, shadow: byShadow, manifest: byManifest, none: NOTHING };

const lastSnapshot = (db, id) => db.prepare('SELECT * FROM snapshots WHERE project_id = ? ORDER BY id DESC LIMIT 1').get(id) ?? null;

/** Prépare le suivi d'un projet. Un dossier trop gros se rabat sur `none`. */
async function open(db, config, project) {
  const last = lastSnapshot(db, project.id);
  const place = { ...await locate(project), shadowDir: path.join(config.dataDir, 'shadow', `${project.id}.git`) };
  const previous = last?.vcs === 'manifest' ? db.prepare('SELECT path, size, mtime_ms, sha256 FROM files WHERE snapshot_id = ?').all(last.id) : [];
  return { last, place, previous };
}

const promptCount = (db, id) => db.prepare('SELECT count(*) AS n FROM prompts WHERE project_id = ?').get(id).n;

/** Le dernier état est-il encore vrai ? null si aucun état n'a été enregistré. */
export async function freshness(db, config, project) {
  const { last, place, previous } = await open(db, config, project);
  if (!last) return null;
  const prompts = Math.max(0, promptCount(db, project.id) - last.prompt_count);
  const byPrompts = { kind: prompts ? 'stale' : 'ok', commits: 0, files: 0, prompts };
  if (place.vcs !== last.vcs) return place.vcs === 'none' ? byPrompts : { ...byPrompts, kind: 'stale' };
  if (place.vcs === 'none') return byPrompts;
  try {
    const { commits, files, moved } = await METHODS[place.vcs].changes(place, last, { previous });
    return { kind: commits || files.length || moved ? 'stale' : 'ok', commits, files: files.length, prompts };
  } catch (error) {
    if (error instanceof TooLarge) return byPrompts;
    throw error;
  }
}

const clip = (text, max) => (text.length <= max ? text : `${text.slice(0, max)}\n[… coupé]`);

/** Prend un instantané et rassemble ce qui a changé depuis le précédent, pour la rédaction. */
export async function collect(db, config, project, { signal } = {}) {
  const { last, place, previous } = await open(db, config, project);
  const read = async (vcs) => {
    const method = METHODS[vcs];
    const options = { signal, previous };
    const comparable = last && last.vcs === vcs;
    const { commits, files, base } = comparable ? await method.changes(place, last, options) : { commits: 0, files: [], base: null };
    const snapshot = await method.snapshot(place, options);
    const { log, stat, diff } = await method.delta(place, base, files, options);
    const tree = base ? [] : (await method.list(place, options)).filter((f) => !isSecret(f));
    return { snapshot: { vcs, ...snapshot }, commits: base || !log ? commits : log.trim().split('\n').length, files: files.filter((f) => !isSecret(f)).slice(0, MAX_LISTED), file_count: files.length,
      tree: tree.slice(0, MAX_LISTED), tree_count: tree.length, log: log.trim(), stat: clip(stat.trim(), MAX_STAT), diff: clip(diff.trim(), MAX_DIFF) };
  };
  let result;
  try {
    result = await read(place.vcs);
  } catch (error) {
    if (!(error instanceof TooLarge)) throw error;
    result = await read('none');
  }
  return { ...result, last, prompt_count: promptCount(db, project.id) };
}

/** Enregistre l'état rédigé avec l'instantané pris au moment de sa génération. */
export function saveSnapshot(db, projectId, { snapshot, text, model, promptCount: count, at = new Date().toISOString() }) {
  const { vcs, git_head: head = null, shadow_commit: commit = null, manifest_hash: manifestHash = null, worktree = null, files = [] } = snapshot;
  const { id } = db.prepare(`INSERT INTO snapshots (project_id, created_at, vcs, git_head, shadow_commit, manifest_hash, worktree, state_text, model, prompt_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`).get(projectId, at, vcs, head, commit, manifestHash, worktree, text, model ?? null, count);
  const put = db.prepare('INSERT INTO files (snapshot_id, path, size, mtime_ms, sha256) VALUES (?, ?, ?, ?, ?)');
  for (const file of files) put.run(id, file.path, file.size, file.mtime_ms, file.sha256);
  // Seul le dernier manifeste sert aux comparaisons.
  db.prepare('DELETE FROM files WHERE snapshot_id IN (SELECT id FROM snapshots WHERE project_id = ? AND id < ?)').run(projectId, id);
  db.prepare('UPDATE projects SET vcs = ? WHERE id = ?').run(vcs, projectId);
  return id;
}

/** Dernier état enregistré, tel que la fiche l'affiche. */
export function savedState(db, projectId) {
  const last = lastSnapshot(db, projectId);
  return last && { points: last.state_text.split('\n').filter(Boolean), created_at: last.created_at, vcs: last.vcs, model: last.model };
}
