// Installe ou retire les quatre hooks dans le settings.json de Claude Code. Les autres
// réglages et hooks sont conservés ; une copie datée est faite avant chaque écriture.
import fs from 'node:fs';
import path from 'node:path';
import { APP_DIR, loadConfig } from '../src/config.js';

export const HOOK_EVENTS = ['SessionStart', 'UserPromptSubmit', 'Stop', 'SessionEnd'];
const script = path.join(APP_DIR, 'hook', 'hook.js').replaceAll('\\', '/');
const COMMAND = `node "${script}"`;
/** Reconnaît nos hooks même si l'application a été déplacée depuis leur installation. */
const isOurs = (hook) => typeof hook?.command === 'string' && /barth[eé]lemy[^"]*\/hook\/hook\.js"?\s*$/i.test(hook.command.replaceAll('\\', '/'))
  || hook?.command === COMMAND;

export const settingsFile = (config) => path.join(config.claudeDir, 'settings.json');

function read(file) {
  if (!fs.existsSync(file)) return {};
  const settings = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '') || '{}');
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('settings.json : objet attendu');
  return settings;
}

function withoutOurs(settings) {
  const hooks = {};
  for (const [event, groups] of Object.entries(settings.hooks ?? {})) {
    if (!Array.isArray(groups)) { hooks[event] = groups; continue; }
    const kept = groups.flatMap((group) => {
      if (!Array.isArray(group?.hooks) || !group.hooks.some(isOurs)) return [group];
      const others = group.hooks.filter((hook) => !isOurs(hook));
      return others.length ? [{ ...group, hooks: others }] : [];
    });
    if (kept.length || !groups.length) hooks[event] = kept;
  }
  const { hooks: _, ...rest } = settings;
  return Object.keys(hooks).length ? { ...settings, hooks } : rest;
}

function write(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let backup = null;
  if (fs.existsSync(file)) {
    backup = `${file}.barthelemy-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
    fs.copyFileSync(file, backup);
  }
  const temporary = `${file}.barthelemy.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(settings, null, 2) + '\n');
  fs.renameSync(temporary, file);
  return backup;
}

export function hookStatus(config) {
  const hooks = read(settingsFile(config)).hooks ?? {};
  return HOOK_EVENTS.map((event) => ({ event,
    installed: Array.isArray(hooks[event]) && hooks[event].some((group) => group?.hooks?.some((hook) => hook.command === COMMAND)) }));
}

export function installHooks(config) {
  const settings = withoutOurs(read(settingsFile(config)));
  settings.hooks ??= {};
  for (const event of HOOK_EVENTS) (settings.hooks[event] ??= []).push({ hooks: [{ type: 'command', command: COMMAND, timeout: 5 }] });
  return { backup: write(settingsFile(config), settings), hooks: hookStatus(config) };
}

export function uninstallHooks(config) {
  if (!fs.existsSync(settingsFile(config))) return { backup: null, hooks: hookStatus(config) };
  return { backup: write(settingsFile(config), withoutOurs(read(settingsFile(config)))), hooks: hookStatus(config) };
}

if (import.meta.main) {
  const action = { install: installHooks, uninstall: uninstallHooks, status: (config) => ({ hooks: hookStatus(config) }) }[process.argv[2]];
  if (!action) {
    console.error('Usage : node hook/install.js install | uninstall | status');
    process.exitCode = 1;
  } else {
    const { hooks, backup } = action(loadConfig());
    for (const { event, installed } of hooks) console.log(`${installed ? 'installé' : 'absent  '}  ${event}`);
    if (backup) console.log(`Copie de l'ancien fichier : ${backup}`);
  }
}
