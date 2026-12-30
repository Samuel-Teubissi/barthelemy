// Ouvre un fichier avec l'application par défaut du système.
import { spawn } from 'node:child_process';

const OPENERS = { win32: 'explorer.exe', darwin: 'open' };

export function openFile(file) {
  const child = spawn(OPENERS[process.platform] ?? 'xdg-open', [file], { detached: true, stdio: 'ignore' });
  child.on('error', () => { /* pas d'application associée : rien à faire de plus */ });
  child.unref();
}
