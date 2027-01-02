// Serveur local : réception des hooks, API et fichiers de l'interface.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { hookStatus, installHooks, uninstallHooks } from '../hook/install.js';
import { createAttribution } from './attribution.js';
import { findCli, testCli } from './cli.js';
import { HOST, loadConfig } from './config.js';
import { brainStatus, projectContext } from './context.js';
import { openDb } from './db.js';
import { FORMATS, exportHistory, slug } from './export.js';
import { importHistory, listTranscripts } from './importer.js';
import { openFile } from './open.js';
import { ingest, replaySpool, sweep } from './ingest.js';
import { createGenerations } from './generation.js';
import { regroupScratch, updateProject } from './projects.js';
import { getSettings, updateSettings } from './settings.js';
import { autostartStatus, setAutostart, supported } from './shortcuts.js';
import { freshness, savedState } from './statetracker.js';
import { syncTracker } from './tracker.js';
import { activeYears, activity, dayDetail, projectDetail, projectList, promptPage } from './stats.js';

const MAX_BODY = 32 * 1024 * 1024; // un prompt peut contenir de longs collages
const MAX_PAGE = 1000;
const SWEEP_MS = 5 * 60_000;
const TRACKER_MS = 5000; // reprise des mesures d'AI Progress Tracker
const STATE_MS = 5 * 60_000; // vérification en tâche de fond des états enregistrés
const STATE_AGE_MS = 10_000; // une fiche rouverte aussitôt ne relance pas la vérification
const STATE_WAIT_MS = 2000; // au-delà, la fiche s'affiche et le badge suivra
const STOP_DELAY_MS = 100;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };
const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
  // Les seuls styles en ligne sont des variables CSS (--project-hue, --col…).
  'content-security-policy': "default-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'" };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Réponse qui n'est pas du JSON : un fichier à enregistrer. */
class Download {
  constructor({ content, type, filename }) { Object.assign(this, { content, type, filename }); }
}

export function createApp(config, db = openDb(config.dbFile)) {
  const listeners = new Set();
  let importState = { running: false, last: null, error: null };

  const log = (message) => {
    try {
      fs.mkdirSync(config.dataDir, { recursive: true });
      fs.appendFileSync(config.logFile, `${new Date().toISOString()} ${message}\n`);
    } catch { /* un journal inaccessible ne doit pas arrêter le serveur */ }
  };
  const notify = (type, data = {}) => { for (const response of listeners) response.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); };

  const attribution = createAttribution(db, { log, onChange: () => notify('change') });
  const generations = createGenerations(db, config, log);
  const states = new Map(); // projet → { value, at, running }

  /** Compare l'état enregistré au dossier du projet ; prévient l'interface s'il a changé. */
  function checkState(project, maxAge = STATE_AGE_MS) {
    const known = states.get(project.id) ?? { value: null, at: 0, running: null };
    states.set(project.id, known);
    if (known.running) return known.running;
    if (Date.now() - known.at < maxAge) return Promise.resolve();
    known.running = freshness(db, config, project).catch((error) => { log(`état : projet ${project.id}, vérification impossible (${error.message})`); return known.value; }).then((value) => {
      const changed = JSON.stringify(value) !== JSON.stringify(known.value);
      Object.assign(known, { value, at: Date.now(), running: null });
      if (changed && !stopped) notify('change');
    });
    return known.running;
  }
  /** Un état enregistré s'affiche « à jour » tant que rien ne prouve le contraire. */
  const stateOf = (id) => {
    const saved = savedState(db, id);
    return saved && { ...saved, ...(states.get(id)?.value ?? { kind: 'ok', commits: 0, files: 0, prompts: 0 }) };
  };
  const withStates = (list) => list.map((p) => {
    const state = stateOf(p.id);
    return { ...p, state: state && { kind: state.kind, commits: state.commits, files: state.files, prompts: state.prompts } };
  });
  async function checkAll() {
    // L'un après l'autre : la vérification ne doit pas ralentir la machine.
    for (const project of db.prepare('SELECT * FROM projects WHERE tracked = 1 AND id IN (SELECT project_id FROM snapshots)').all()) {
      if (stopped) return;
      await checkState(project);
    }
  }
  let stopped = false;

  async function startImport() {
    if (importState.running) return;
    importState = { running: true, last: null, error: null };
    try {
      const result = await importHistory(db, config, (progress) => { importState.last = progress; notify('import', { running: true, ...progress }); });
      importState = { running: false, last: result, error: null };
      log(`import : ${result.prompts} prompts, ${result.done} fichiers, ${result.rejected} lignes rejetées, ${result.unreadable} fichiers illisibles`);
      await attribution.run();
    } catch (error) {
      importState = { running: false, last: importState.last, error: error.message };
      log(`import : échec (${error.message})`);
    }
    notify('import', { running: false, error: importState.error, ...importState.last });
    notify('change');
  }

  const day = (value, name) => {
    if (!DATE.test(value ?? '') || Number.isNaN(Date.parse(value))) throw new HttpError(400, `${name} : date AAAA-MM-JJ attendue`);
    return value;
  };

  const optionalDay = (query, name) => (query.has(name) ? day(query.get(name), name) : undefined);
  const flag = (query, name) => (query.has(name) ? query.get(name) === '1' : undefined);
  const whole = (value, max) => Math.min(max, Math.max(1, Math.trunc(Number(value)) || max));

  const projectRow = (id) => {
    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(Number(id));
    if (!row) throw new HttpError(404, 'Projet inconnu');
    return row;
  };
  const contextOf = (row, firstPrompt) => projectContext(row, { brainDir: getSettings(db).brain_dir, firstPrompt });

  function sendExport(query, project) {
    const format = query.get('format') ?? 'md';
    if (!Object.hasOwn(FORMATS, format)) throw new HttpError(400, 'Format inconnu');
    return new Download(exportHistory(db, { project, format, from: optionalDay(query, 'from'), to: optionalDay(query, 'to'), mask: flag(query, 'mask'),
      commands: flag(query, 'commands'), limit: query.has('limit') ? whole(query.get('limit'), MAX_PAGE) : undefined }));
  }

  /** État de l'installation, pour les Réglages et l'assistant. */
  function setup() {
    const settings = getSettings(db);
    let hooks = null;
    try { hooks = hookStatus(config); } catch { /* settings.json illisible : signalé par null */ }
    return { hooks, hooks_file: path.join(config.claudeDir, 'settings.json'), transcripts: listTranscripts(config.claudeDir).length,
      brain: brainStatus(settings.brain_dir), autostart: autostartStatus(config), cli: { path: findCli(settings.cli_path, { home: config.home }) } };
  }

  function changeHooks(action) {
    const run = { install: installHooks, uninstall: uninstallHooks }[action];
    if (!run) throw new HttpError(400, 'Action inconnue');
    try {
      const result = run(config);
      log(`hooks : ${action}${result.backup ? `, copie ${result.backup}` : ''}`);
      return result;
    } catch (error) {
      log(`hooks : échec (${error.message})`);
      throw new HttpError(409, error instanceof SyntaxError ? 'Le fichier settings.json de Claude Code est illisible : il n’a pas été modifié.' : 'Le fichier settings.json de Claude Code n’a pas pu être modifié.');
    }
  }

  const routes = [
    ['GET', /^\/api\/health$/, () => ({ app: 'barthelemy', ok: true, pid: process.pid })],
    ['POST', /^\/api\/stop$/, () => {
      if (!config.quit) throw new HttpError(409, 'Arrêt impossible');
      setTimeout(config.quit, STOP_DELAY_MS); // la réponse part d'abord
      return { stopping: true };
    }],
    ['GET', /^\/api\/projects$/, ({ query }) => withStates(projectList(db, { all: query.get('all') === '1' }))],
    ['GET', /^\/api\/projects\/(\d+)$/, async ({ params }) => {
      const row = projectRow(params[0]);
      if (savedState(db, row.id)) await Promise.race([checkState(row), new Promise((resolve) => { setTimeout(resolve, STATE_WAIT_MS).unref(); })]);
      const { first_prompt: firstPrompt, ...detail } = projectDetail(db, row.id);
      const { file, ...context } = contextOf(row, firstPrompt);
      return { ...detail, state: stateOf(row.id), slug: slug(row.name), context: { ...context, openable: Boolean(file) }, cli: Boolean(findCli(getSettings(db).cli_path, { home: config.home })) };
    }],
    ['GET', /^\/api\/projects\/(\d+)\/prompts$/, ({ params, query }) => promptPage(db, { projectId: projectRow(params[0]).id, q: query.get('q') ?? '',
      from: optionalDay(query, 'from'), to: optionalDay(query, 'to'), page: whole(query.get('page') ?? 1, Number.MAX_SAFE_INTEGER), limit: whole(query.get('limit') ?? 20, MAX_PAGE) })],
    ['GET', /^\/api\/projects\/(\d+)\/export$/, ({ params, query }) => sendExport(query, projectRow(params[0]))],
    ['GET', /^\/api\/projects\/(\d+)\/state$/, ({ params }) => generations.view(projectRow(params[0]).id)],
    ['POST', /^\/api\/projects\/(\d+)\/state$/, ({ params, body }) => {
      const row = projectRow(params[0]);
      if (body.action === 'generate') return generations.start(row);
      if (body.action === 'cancel') return generations.cancel(row.id);
      if (body.action !== 'save') throw new HttpError(400, 'Action inconnue');
      if (!generations.save(row.id)) throw new HttpError(409, 'Aucun état à enregistrer');
      states.delete(row.id);
      notify('change');
      return { state: 'saved' };
    }],
    ['GET', /^\/api\/export$/, ({ query }) => sendExport(query)],
    // Le chemin vient de la recherche de la fiche, jamais de la requête.
    ['POST', /^\/api\/projects\/(\d+)\/open-sheet$/, ({ params }) => {
      const { file } = contextOf(projectRow(params[0]));
      if (!file) throw new HttpError(404, 'Aucune fiche à ouvrir');
      (config.openFile ?? openFile)(file);
      return { opened: true };
    }],
    ['GET', /^\/api\/setup$/, setup],
    ['GET', /^\/api\/alerts$/, () => ({ unreadable: importState.running ? 0 : importState.last?.unreadable ?? 0, brain_lost: brainStatus(getSettings(db).brain_dir).state === 'lost' })],
    ['POST', /^\/api\/hooks$/, ({ body }) => changeHooks(body.action)],
    ['POST', /^\/api\/autostart$/, async ({ body }) => {
      if (typeof body.on !== 'boolean') throw new HttpError(400, 'Valeur refusée : on');
      if (!supported) throw new HttpError(409, 'Disponible seulement sous Windows');
      try {
        const autostart = await setAutostart(config, body.on);
        log(`démarrage avec Windows : ${autostart ? 'activé' : 'désactivé'}`);
        return { autostart };
      } catch (error) {
        log(`démarrage avec Windows : échec (${error.message})`);
        throw new HttpError(409, 'Windows a refusé la création du raccourci de démarrage.');
      }
    }],
    ['POST', /^\/api\/cli\/test$/, () => testCli(findCli(getSettings(db).cli_path, { home: config.home }))],
    ['PATCH', /^\/api\/projects\/(\d+)$/, ({ params, body }) => {
      let project;
      try {
        project = updateProject(db, Number(params[0]), body);
      } catch (error) {
        if (error instanceof TypeError) throw new HttpError(400, `Valeur refusée : ${error.message}`);
        throw error;
      }
      if (!project) throw new HttpError(404, 'Projet inconnu');
      notify('change');
      return withStates(projectList(db, { all: true })).find((p) => p.id === project.id);
    }],
    ['GET', /^\/api\/activity$/, ({ query }) => {
      const projectId = Number(query.get('project')) || undefined;
      return { years: activeYears(db), cells: activity(db, { from: day(query.get('from'), 'from'), to: day(query.get('to'), 'to'), projectId }) };
    }],
    ['GET', /^\/api\/days\/([\d-]+)$/, ({ params }) => dayDetail(db, day(params[0], 'jour'))],
    ['GET', /^\/api\/settings$/, () => getSettings(db)],
    ['PUT', /^\/api\/settings$/, ({ body }) => {
      const invalid = updateSettings(db, body);
      if (invalid.length) throw new HttpError(400, `Réglage refusé : ${invalid.join(', ')}`);
      notify('change');
      return getSettings(db);
    }],
    ['GET', /^\/api\/import$/, () => importState],
    ['POST', /^\/api\/import$/, () => { startImport(); return importState; }],
  ];

  const server = http.createServer(async (request, response) => {
    try {
      await handle(request, response);
    } catch (error) {
      if (!(error instanceof HttpError)) log(`${request.method} ${request.url?.split('?')[0]} : ${error.stack}`);
      if (response.headersSent) return response.destroy();
      send(response, error.status ?? 500, { error: error instanceof HttpError ? error.message : 'Erreur interne, voir le journal' });
    }
  });

  async function handle(request, response) {
    // Un nom d'hôte étranger signale une attaque par « DNS rebinding » depuis une page web.
    const { port } = server.address();
    const hosts = [`${HOST}:${port}`, `localhost:${port}`];
    if (!hosts.includes(request.headers.host)) throw new HttpError(403, 'Hôte refusé');
    const url = new URL(request.url, `http://${request.headers.host}`);
    const { origin } = request.headers;
    const localOrigin = hosts.some((host) => origin === `http://${host}`);

    if (url.pathname === '/event' && request.method === 'POST') {
      // Le hook n'envoie pas d'Origin ; un navigateur en envoie toujours un.
      if (origin && !localOrigin) throw new HttpError(403, 'Origine refusée');
      const event = await readJson(request);
      const changed = ingest(db, event);
      if (changed) notify('change');
      if (['Stop', 'SessionEnd'].includes(event.hook_event_name) && typeof event.session_id === 'string') attribution.run(event.session_id);
      return send(response, 202, { accepted: changed });
    }
    if (url.pathname === '/api/stream' && request.method === 'GET') return stream(response);
    if (url.pathname.startsWith('/api/')) {
      const matches = routes.filter(([, pattern]) => pattern.test(url.pathname));
      const route = matches.find(([method]) => method === request.method);
      if (!route) throw new HttpError(matches.length ? 405 : 404, matches.length ? 'Méthode refusée' : 'Route inconnue');
      const mutates = request.method !== 'GET';
      if (mutates && !localOrigin) throw new HttpError(403, 'Origine refusée');
      const body = mutates ? await readJson(request) : undefined;
      const result = await route[2]({ params: url.pathname.match(route[1]).slice(1), query: url.searchParams, body });
      if (!(result instanceof Download)) return send(response, 200, result);
      response.writeHead(200, { 'content-type': result.type, 'content-disposition': `attachment; filename="${result.filename}"`, 'cache-control': 'no-store', ...SECURITY });
      return response.end(result.content);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') throw new HttpError(405, 'Méthode refusée');
    return serveFile(response, url.pathname);
  }

  function stream(response) {
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', ...SECURITY });
    response.write('retry: 2000\n\n');
    listeners.add(response);
    response.on('close', () => listeners.delete(response));
  }

  async function serveFile(response, pathname) {
    let name;
    try {
      name = decodeURIComponent(pathname);
    } catch {
      throw new HttpError(400, 'Adresse illisible');
    }
    const file = path.join(config.webDir, name === '/' ? 'index.html' : name);
    if (!file.startsWith(config.webDir + path.sep) || !TYPES[path.extname(file)]) throw new HttpError(404, 'Fichier introuvable');
    const content = await fs.promises.readFile(file).catch(() => { throw new HttpError(404, 'Fichier introuvable'); });
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-cache', ...SECURITY });
    response.end(content);
  }

  let timer;
  let stateTimer;
  let trackerTimer;
  return {
    server, db, log,
    async start() {
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(config.port, HOST, resolve); });
      const { replayed, rejected } = replaySpool(db, config.spoolFile);
      if (replayed || rejected) log(`file d'attente : ${replayed} événements rejoués, ${rejected} rejetés`);
      const grouped = regroupScratch(db);
      if (grouped) log(`projets : ${grouped} dossiers scratch réunis`);
      sweep(db);
      syncTracker(db, config);
      attribution.run();
      trackerTimer = setInterval(() => { if (syncTracker(db, config)) notify('change'); }, TRACKER_MS);
      stateTimer = setInterval(checkAll, STATE_MS);
      checkAll();
      timer = setInterval(() => { if (sweep(db)) notify('change'); }, SWEEP_MS);
      return server.address().port;
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      clearInterval(stateTimer);
      clearInterval(trackerTimer);
      await attribution.stop();
      await generations.stop();
      await Promise.all([...states.values()].map((s) => s.running));
      for (const response of listeners) response.end();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}

function send(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Contenu trop volumineux');
    chunks.push(chunk);
  }
  if (!size) return {};
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'JSON illisible');
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Objet JSON attendu');
  return value;
}

if (import.meta.main) {
  const config = loadConfig();
  const app = createApp(config);
  try {
    const port = await app.start();
    app.log(`démarré sur http://${HOST}:${port}`);
    console.log(`Barthélemy : http://${HOST}:${port}`);
  } catch (error) {
    console.error(error.code === 'EADDRINUSE' ? `Le port ${config.port} est déjà utilisé.` : error.message);
    process.exit(1);
  }
  let quitting = false;
  const quit = async () => { if (quitting) return; quitting = true; app.log('arrêt'); await app.stop(); process.exit(0); };
  config.quit = quit;
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}
