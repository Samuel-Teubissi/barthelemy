// Lanceur appelé par barthelemy.cmd : démarre, arrête et ouvre Barthélemy.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hookStatus, uninstallHooks } from '../hook/install.js';
import { APP_DIR, HOST, loadConfig } from './config.js';
import { openFile } from './open.js';
import { autostartStatus, createShortcuts, removeShortcuts, setAutostart, supported } from './shortcuts.js';

const START_TIMEOUT_MS = 30_000; // à l'ouverture de Windows, le disque est très sollicité
const STOP_TIMEOUT_MS = 15_000;
const PING_TIMEOUT_MS = 3000;
const POLL_MS = 150;

class Failure extends Error {}
const pause = () => new Promise((resolve) => { setTimeout(resolve, POLL_MS); });
const address = (config) => `http://${HOST}:${config.port}`;

/** Réponse de Barthélemy, false si le port est pris par un autre programme, null si rien ne répond. */
async function ping(config) {
  let response;
  try {
    response = await fetch(`${address(config)}/api/health`, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
  } catch (error) {
    return error.cause?.code === 'ECONNREFUSED' ? null : false;
  }
  const health = await response.json().catch(() => null);
  return health?.app === 'barthelemy' ? health : false;
}

export async function start(config) {
  const running = await ping(config);
  if (running) return { already: true, ...running };
  if (running === false) throw new Failure(`Le port ${config.port} est utilisé par un autre programme, ou Barthélemy ne répond plus.`);
  fs.mkdirSync(config.dataDir, { recursive: true });
  const log = fs.openSync(config.logFile, 'a');
  // Le dossier de travail n'est pas celui du programme, qui resterait verrouillé sous Windows.
  const child = spawn(process.execPath, [path.join(APP_DIR, 'src', 'server.js')], { cwd: config.dataDir, detached: true, windowsHide: true, stdio: ['ignore', log, log] });
  fs.closeSync(log);
  let ended = false;
  child.on('error', () => { ended = true; });
  child.on('exit', () => { ended = true; });
  child.unref();
  for (const limit = Date.now() + START_TIMEOUT_MS; Date.now() < limit;) {
    const health = await ping(config);
    // Un autre lancement au même moment a pu prendre le port : c'est aussi un succès.
    if (health) return { already: false, ...health };
    if (ended) break;
    await pause();
  }
  throw new Failure(`Barthélemy n'a pas démarré. Détail : ${config.logFile}`);
}

/** Renvoie false s'il n'y avait rien à arrêter. */
export async function stop(config) {
  const running = await ping(config);
  if (running === null) return false;
  if (running === false) throw new Failure(`Le programme qui utilise le port ${config.port} n'est pas Barthélemy, ou ne répond plus.`);
  const response = await fetch(`${address(config)}/api/stop`, { method: 'POST', headers: { origin: address(config) }, signal: AbortSignal.timeout(STOP_TIMEOUT_MS) });
  if (!response.ok) throw new Failure('Barthélemy a refusé de s’arrêter.');
  for (const limit = Date.now() + STOP_TIMEOUT_MS; Date.now() < limit; await pause()) if (await ping(config) === null) return true;
  throw new Failure('Barthélemy n’a pas fini de s’arrêter. Réessaie dans un moment.');
}

const say = (line) => console.log(line);
const started = (config, { already, pid }) => say(`${already ? 'Barthélemy tourne déjà' : 'Barthélemy est démarré'} : ${address(config)} (processus ${pid})`);

const COMMANDS = {
  async start(config) { started(config, await start(config)); },
  async stop(config) { say(await stop(config) ? 'Barthélemy est arrêté.' : 'Barthélemy ne tournait pas.'); },
  async open(config) {
    started(config, await start(config));
    (config.openFile ?? openFile)(`${address(config)}/`);
  },
  async status(config) {
    const running = await ping(config);
    say(running ? `En marche : ${address(config)} (processus ${running.pid})` : running === null ? 'Arrêté.' : `Le port ${config.port} est utilisé par un autre programme.`);
    if (supported) say(`Démarrage avec Windows : ${autostartStatus(config) ? 'activé' : 'désactivé'}`);
    let hooks;
    try { hooks = `${hookStatus(config).filter((h) => h.installed).length} sur 4`; } catch { hooks = 'settings.json illisible'; }
    say(`Hooks de Claude Code : ${hooks}`);
    say(`Données et journal : ${config.dataDir}`);
    if (!running) process.exitCode = 3;
  },
  async install(config) {
    if (!supported) throw new Failure('Les raccourcis ne sont créés que sous Windows.');
    for (const file of await createShortcuts(config)) say(`Raccourci : ${file}`);
    await setAutostart(config, true);
    say('Démarrage avec Windows : activé (réglable dans les Réglages).');
    say('Les hooks de Claude Code s’installent dans l’application, avec ton accord.');
  },
  async uninstall(config) {
    // Les hooks d'abord : ce sont les seuls à modifier un fichier qui n'est pas à Barthélemy.
    const { backup } = uninstallHooks(config);
    say(`Hooks retirés.${backup ? ` Copie de l'ancien fichier : ${backup}` : ''}`);
    if (supported) {
      await setAutostart(config, false);
      await removeShortcuts(config);
      say('Raccourcis et démarrage automatique retirés.');
    }
    if (await stop(config)) say('Barthélemy est arrêté.');
    say(`Tes données sont conservées dans ${config.dataDir}. Supprime ce dossier si tu n'en veux plus.`);
  },
};

const USAGE = `Usage : barthelemy <commande>

  start      démarre le serveur sans fenêtre
  stop       l'arrête
  status     dit s'il tourne, et ce qui est installé
  open       le démarre si besoin et ouvre le tableau de bord
  install    crée les raccourcis et le démarrage avec Windows
  uninstall  retire raccourcis, démarrage automatique et hooks, garde les données`;

export async function run(name, config = loadConfig()) {
  if (!Object.hasOwn(COMMANDS, name ?? '')) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  try {
    await COMMANDS[name](config);
  } catch (error) {
    console.error(error instanceof Failure ? error.message : `La commande a échoué : ${error.message}`);
    process.exitCode = 1;
  }
}

if (import.meta.main) await run(process.argv[2]);
