// Appelé par Claude Code à chaque événement. Transmet l'événement au serveur local, ou le
// met en attente si celui-ci est éteint. N'écrit rien sur stdout et sort toujours avec 0.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { loadConfig, HOST } from '../src/config.js';

const done = () => process.exit(0);
process.on('uncaughtException', done);
setTimeout(done, 4000).unref();

// Appel lancé par Barthélemy lui-même (génération d'état) : ne pas le compter comme un prompt.
if (process.env.BARTHELEMY_INTERNAL) done();

const config = loadConfig();
let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;

const body = JSON.stringify({ ...JSON.parse(input.replace(/^\uFEFF/, '')), agent: 'claude', received_at: new Date().toISOString() });

let settled = false;
const spool = () => {
  if (settled) return;
  settled = true;
  try {
    fs.mkdirSync(path.dirname(config.spoolFile), { recursive: true });
    fs.appendFileSync(config.spoolFile, body + '\n');
  } catch { /* rien ne doit gêner Claude */ }
  done();
};

const request = http.request({ host: HOST, port: config.port, path: '/event', method: 'POST', timeout: 1000,
  headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (response) => {
  response.resume();
  if (response.statusCode >= 500 || response.statusCode === 404) return spool();
  settled = true;
  response.on('end', done);
});
request.on('timeout', () => request.destroy(new Error('timeout')));
request.on('error', spool);
request.end(body);
