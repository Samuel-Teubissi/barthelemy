// Générations d'état en cours : une par projet, gardée en mémoire jusqu'à « Enregistrer » ou « Ignorer ».
import path from 'node:path';
import { findCli } from './cli.js';
import { projectContext } from './context.js';
import { getSettings } from './settings.js';
import { collect, saveSnapshot } from './statetracker.js';
import { projectPrompts } from './stats.js';
import { CliError, writeState } from './summarizer.js';

/** Étapes montrées dans la fenêtre : contexte, changements, prompts, rédaction. */
const STEP = { context: 0, changes: 1, prompts: 2, writing: 3 };

export function createGenerations(db, config, log) {
  const jobs = new Map();
  const write = config.writeState ?? writeState;

  const view = (job) => (job ? { state: job.state, step: job.step, ms: (job.ended ?? Date.now()) - job.started, commits: job.commits, files: job.files, first: job.first,
    points: job.points ?? [], code: job.code, error: job.error } : { state: 'idle' });

  async function run(project, job) {
    const settings = getSettings(db);
    const { signal } = job.abort;
    try {
      const prompts = projectPrompts(db, { projectId: project.id });
      const { file, ...context } = projectContext(project, { brainDir: settings.brain_dir, firstPrompt: prompts[0]?.text });
      job.step = STEP.changes;
      const changes = await collect(db, config, project, { signal });
      Object.assign(job, { step: STEP.prompts, commits: changes.commits, files: changes.file_count, first: !changes.last });
      const since = changes.last?.created_at ?? '';
      const recent = prompts.filter((p) => p.submitted_at > since).reverse();
      job.step = STEP.writing;
      const cli = findCli(settings.cli_path, { home: config.home });
      const result = await write(cli, { lang: settings.lang, cwd: path.join(config.dataDir, 'cli'), signal, project, context, changes, prompts: recent });
      Object.assign(job, { state: 'done', ended: Date.now(), points: result.points, pending: { snapshot: changes.snapshot, text: result.points.join('\n'), model: result.model, promptCount: changes.prompt_count } });
      log(`état : projet ${project.id}, ${changes.snapshot.vcs}, ${result.model}, ${job.ended - job.started} ms, ${result.cost ?? '?'} $`);
    } catch (error) {
      if (signal.aborted) return;
      Object.assign(job, { state: 'error', ended: Date.now(), code: error.code, error: error instanceof CliError ? error.message : 'Les changements du projet n’ont pas pu être lus.' });
      log(`état : projet ${project.id}, échec (${error.message} ${error.cause ?? ''})`);
    }
  }

  return {
    view: (id) => view(jobs.get(id)),
    start(project) {
      if (jobs.get(project.id)?.state === 'running') return view(jobs.get(project.id));
      if (!findCli(getSettings(db).cli_path, { home: config.home }) && !config.writeState) return { state: 'error', code: 'missing' };
      const job = { state: 'running', step: STEP.context, started: Date.now(), commits: 0, files: 0, first: false, abort: new AbortController() };
      job.done = run(project, job);
      jobs.set(project.id, job);
      return view(job);
    },
    /** « Annuler » ou « Ignorer » : l'état précédent n'est pas touché. */
    cancel(id) {
      jobs.get(id)?.abort.abort();
      jobs.delete(id);
      return view();
    },
    save(id) {
      const job = jobs.get(id);
      if (job?.state !== 'done') return null;
      saveSnapshot(db, id, job.pending);
      jobs.delete(id);
      return true;
    },
    stop: () => { for (const job of jobs.values()) job.abort.abort(); return Promise.all([...jobs.values()].map((job) => job.done)); },
  };
}
