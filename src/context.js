// Contexte d'un projet : sa fiche du brain, sinon son README et son premier prompt.
import fs from 'node:fs';
import path from 'node:path';
import { pathKey } from './projects.js';

const MAX_FILE = 512 * 1024;
const MAX_BODY = 420;
const MAX_POINT = 180;
const MAX_POINTS = 4;
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const slug = (s) => plain(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cut = (s, max) => (s.length <= max ? s : `${s.slice(0, s.lastIndexOf(' ', max) > max / 2 ? s.lastIndexOf(' ', max) : max)}…`);

/** Texte simple d'une ligne Markdown : l'interface n'affiche pas de mise en forme. */
const inline = (s) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/(\*\*|__|`)/g, '').replace(/\s+/g, ' ').trim();

function readText(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size <= MAX_FILE ? { text: fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''), mtime: stat.mtime } : null;
  } catch {
    return null;
  }
}

/** Découpe un Markdown en sections { title, lines }, blocs de code exclus. */
function sections(text) {
  const out = [{ title: '', lines: [] }];
  for (const line of text.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, '').split(/\r?\n/)) {
    const heading = line.match(/^#{1,6}\s+(.+)/);
    if (heading) out.push({ title: plain(heading[1]), lines: [] });
    else out.at(-1).lines.push(line);
  }
  return out;
}

const isProse = (line) => line.trim() && !/^\s*([-*+>|]|\d+\.|<!--|={3,}|-{3,})/.test(line);
function paragraph(lines) {
  const start = lines.findIndex((l) => isProse(l) && inline(l));
  if (start < 0) return '';
  const end = lines.findIndex((l, i) => i > start && !isProse(l));
  return cut(inline(lines.slice(start, end < 0 ? undefined : end).join(' ')), MAX_BODY);
}
const bullets = (lines) => lines.map((l) => l.match(/^\s{0,1}[-*+]\s+(?:\[ \]\s+)?(?!\[x\])(.+)/i)?.[1]).filter(Boolean).map((l) => cut(inline(l), MAX_POINT)).filter(Boolean);

export function parseSheet(text) {
  const list = sections(text);
  const named = (pattern) => list.find((s) => pattern.test(s.title))?.lines ?? [];
  const field = (name) => text.match(new RegExp(`^>?\\s*\\*\\*${name}\\*\\*\\s*:\\s*(.+)$`, 'im'))?.[1].trim();
  return {
    folder: field('Dossier')?.replace(/`/g, ''),
    updated: field('Dernière MAJ')?.match(/\d{4}-\d{2}-\d{2}/)?.[0],
    body: paragraph(named(/^(objectif|contexte|description|but|goal|overview)/)) || list.map((s) => paragraph(s.lines)).find(Boolean) || '',
    points: [...bullets(named(/^(etat|status)/)).slice(0, MAX_POINTS - 1), ...bullets(named(/^(prochaines? etapes?|next)/))].slice(0, MAX_POINTS),
  };
}

const isDir = (p) => fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** Les fiches sont dans `projects`, dans `projets`, sinon à la racine du dossier. */
function sheetsDir(brainDir) {
  return ['projects', 'projets'].map((name) => path.join(brainDir, name)).find(isDir) ?? brainDir;
}
const sheetFiles = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.md') && !/^(_|index\.md$|readme\.md$|contexte\.md$)/i.test(f));

/** state : unset | lost | ok, et nombre de fiches trouvées. */
export function brainStatus(brainDir) {
  if (!brainDir) return { state: 'unset', sheets: 0 };
  try {
    return { state: 'ok', sheets: sheetFiles(sheetsDir(brainDir)).length };
  } catch {
    return { state: 'lost', sheets: 0 };
  }
}

/** Fiche liée au projet : celle qui indique son dossier, sinon celle qui porte son nom. */
function findSheet(brainDir, project) {
  const dir = sheetsDir(brainDir);
  const names = [slug(project.name), slug(path.basename(project.path))];
  let byName = null;
  for (const file of sheetFiles(dir)) {
    const full = path.join(dir, file);
    const read = readText(full);
    if (!read) continue;
    const sheet = { ...parseSheet(read.text), file: full, source: `brain · ${path.relative(brainDir, full).replaceAll('\\', '/')}`, mtime: read.mtime };
    if (sheet.folder && path.isAbsolute(sheet.folder) && pathKey(sheet.folder) === project.path_key) return sheet;
    if (names.includes(slug(file.slice(0, -3)))) byName ??= sheet;
  }
  return byName;
}

/** kind : brain | missing (pas de fiche) | lost (dossier absent) | local (brain non configuré). */
export function projectContext(project, { brainDir, firstPrompt }) {
  const { state } = brainStatus(brainDir);
  if (state === 'lost') return { kind: 'lost', path: brainDir };
  if (state === 'ok') {
    const sheet = findSheet(brainDir, project);
    if (!sheet) return { kind: 'missing' };
    return { kind: 'brain', source: sheet.source, body: sheet.body, points: sheet.points, updated: sheet.updated ?? sheet.mtime.toISOString().slice(0, 10), file: sheet.file };
  }
  const readme = ['README.md', 'readme.md', 'Readme.md'].map((name) => path.join(project.path, name)).find((file) => readText(file));
  const body = readme ? parseSheet(readText(readme).text).body : '';
  return { kind: 'local', source: body ? 'README.md' : null, body, first_prompt: firstPrompt ? cut(inline(firstPrompt), MAX_BODY) : null, file: body ? readme : null };
}
