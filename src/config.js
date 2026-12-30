// Emplacements et constantes. Aucun chemin en dur : tout part du dossier utilisateur
// et peut être remplacé par une variable d'environnement (tests, installation portable).
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOST = '127.0.0.1';
export const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadConfig(env = process.env) {
  const home = env.USERPROFILE || env.HOME || os.homedir();
  const appData = env.APPDATA || path.join(home, '.config');
  const dataDir = env.BARTHELEMY_DATA || path.join(appData, 'Barthelemy');
  return {
    home,
    port: Number(env.BARTHELEMY_PORT) || 8777,
    dataDir,
    dbFile: path.join(dataDir, 'barthelemy.db'),
    logFile: path.join(dataDir, 'barthelemy.log'),
    // Hors d'%APPDATA% : un hook lancé par l'application Claude empaquetée (MSIX) y
    // écrirait dans une copie privée que le serveur ne verrait pas.
    spoolFile: path.join(env.BARTHELEMY_SPOOL || path.join(home, '.barthelemy', 'spool'), 'events.jsonl'),
    claudeDir: env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
    startMenuDir: path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    // Écrit par AI Progress Tracker à son démarrage.
    trackerFile: path.join(home, '.progress-tracker', 'location.json'),
    webDir: path.join(APP_DIR, 'web'),
  };
}
