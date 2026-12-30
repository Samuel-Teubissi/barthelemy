// Raccourcis Windows : Bureau, menu Démarrer et démarrage automatique. Tous pointent sur
// barthelemy.cmd. Le démarrage automatique est un raccourci du dossier « Démarrage » : il ne
// demande pas de droits d'administrateur, contrairement à une tâche planifiée à l'ouverture
// de session, et se voit dans le Gestionnaire des tâches.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { APP_DIR } from './config.js';

const NAME = 'Barthélemy.lnk';
const TIMEOUT_MS = 30_000;
const MINIMIZED = 7; // la console du lanceur ne doit pas passer devant les autres fenêtres
export const supported = process.platform === 'win32';

const startupFile = (config) => path.join(config.startMenuDir, 'Startup', NAME);
const menuFile = (config) => path.join(config.startMenuDir, NAME);

// Les valeurs passent par l'environnement : aucun chemin n'est inséré dans le script.
const PREFIX = `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); `;
const CREATE = `${PREFIX}
$shell = New-Object -ComObject WScript.Shell
foreach ($link in (ConvertFrom-Json $env:BARTHELEMY_LINKS)) {
  $dir = Split-Path -LiteralPath $link.file
  [void][IO.Directory]::CreateDirectory($dir)
  # WScript.Shell écrit mal certains accents dans les noms de fichiers : on renomme ensuite.
  $temporary = Join-Path $dir 'barthelemy-tmp.lnk'
  $item = $shell.CreateShortcut($temporary)
  $item.TargetPath = $link.target
  $item.Arguments = $link.args
  $item.WorkingDirectory = $link.cwd
  $item.IconLocation = $link.icon
  $item.Description = $link.description
  $item.WindowStyle = ${MINIMIZED}
  $item.Save()
  Move-Item -LiteralPath $temporary -Destination $link.file -Force
}`;
const DESKTOP = `${PREFIX} [Console]::Write([Environment]::GetFolderPath('Desktop'))`;

const powershell = (script, env = {}) => new Promise((resolve, reject) => {
  const file = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  execFile(file, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { timeout: TIMEOUT_MS, windowsHide: true, env: { ...process.env, ...env } }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
});

/** Le Bureau peut être déplacé, par OneDrive par exemple : seul Windows connaît son chemin. */
const desktopFile = async (config) => {
  const dir = config.desktopDir ?? await powershell(DESKTOP);
  return dir ? path.join(dir, NAME) : null;
};

const create = (links) => powershell(CREATE, { BARTHELEMY_LINKS: JSON.stringify(links.map(({ file, args }) => ({ file, args,
  target: path.join(APP_DIR, 'barthelemy.cmd'), cwd: APP_DIR, icon: `${path.join(APP_DIR, 'web', 'barthelemy.ico')},0`, description: 'Barthélemy' }))) });

/** true, false, ou null quand le système n'est pas Windows. */
export const autostartStatus = (config) => (supported ? fs.existsSync(startupFile(config)) : null);

let pending = Promise.resolve();
/** Une demande à la fois : créer prend une seconde, et la dernière demande doit l'emporter. */
export function setAutostart(config, on) {
  const change = async () => {
    if (on) await create([{ file: startupFile(config), args: 'start' }]);
    else fs.rmSync(startupFile(config), { force: true });
    return autostartStatus(config);
  };
  const result = pending.then(change);
  pending = result.catch(() => { /* signalé à l'appelant */ });
  return result;
}

/** `--pause` garde la fenêtre ouverte si l'ouverture échoue, pour que l'erreur puisse être lue. */
export async function createShortcuts(config) {
  const files = [menuFile(config), await desktopFile(config)].filter(Boolean);
  await create(files.map((file) => ({ file, args: 'open --pause' })));
  return files;
}

export async function removeShortcuts(config) {
  const files = [menuFile(config), await desktopFile(config)].filter((file) => file && fs.existsSync(file));
  for (const file of files) fs.rmSync(file, { force: true });
  return files;
}
