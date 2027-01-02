// Adaptateur Claude Code : seul fichier qui connaît le format de ses hooks et de ses
// transcripts. Ce format n'est pas une API publique : tout changement se corrige ici.

const EVENTS = { SessionStart: 'session_start', UserPromptSubmit: 'prompt', Stop: 'turn_end', SessionEnd: 'session_end' };

/** Commandes traitées par l'interface de Claude Code : elles ne demandent aucun travail à l'IA. */
const UI_COMMANDS = new Set(('add-dir agents autocompact bug clear color compact config context copy cost desktop diff doctor effort exit export '
  + 'extra-usage fast feedback help hooks ide keybindings login logout mcp memory mobile model output-style passes permissions plan plugin '
  + 'plugins privacy-settings quit release-notes reload-plugins remote-control rename resume rewind sandbox settings skills stats status '
  + 'statusline tasks terminal-setup theme upgrade usage vim').split(' ').map((c) => '/' + c));

/** Sépare une commande de son texte. Un chemin comme /usr/bin n'est pas une commande. */
export function classify(text) {
  const match = text.match(/^\s*(\/[\p{L}\p{N}][\p{L}\p{N}:._-]*)(?:\s+([\s\S]*))?$/u);
  if (!match) return { kind: 'prompt', command: null, args: null };
  return { kind: 'slash_command', command: match[1], args: match[2]?.trim() ?? '' };
}

const isUiCommand = (text) => UI_COMMANDS.has(classify(text).command);

/** Événement de hook → événement commun, ou null s'il ne nous concerne pas. */
export function parseHookEvent(raw) {
  const type = EVENTS[raw?.hook_event_name];
  if (!type || typeof raw.session_id !== 'string' || !raw.session_id || typeof raw.cwd !== 'string' || !raw.cwd) return null;
  const at = new Date(raw.received_at ?? Date.now());
  if (Number.isNaN(at.getTime())) return null;
  const event = { type, agent: 'claude', sessionId: raw.session_id, cwd: raw.cwd, at: at.toISOString(),
    transcriptPath: typeof raw.transcript_path === 'string' ? raw.transcript_path : null };
  if (type === 'session_start') event.source = typeof raw.source === 'string' ? raw.source : 'startup';
  if (type === 'prompt') {
    if (typeof raw.prompt !== 'string') return null;
    const text = cleanText(raw.prompt);
    if (!text || isUiCommand(text) || isSynthetic(text)) return null;
    Object.assign(event, { text, promptId: typeof raw.prompt_id === 'string' ? raw.prompt_id : null, ...classify(text) });
  }
  return event;
}

const cleanText = (text) => text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
const isSynthetic = (text) => /^(<local-command-|<task-notification>|<bash-(input|stdout|stderr)>|\[Request interrupted)/.test(text);

function typedText(raw) {
  const command = raw.match(/<command-name>\s*(\/?[^<\s]+)\s*<\/command-name>/);
  if (!command || !/^\s*<command-/.test(raw)) return cleanText(raw);
  const args = raw.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1].trim() ?? '';
  return `${command[1].startsWith('/') ? '' : '/'}${command[1]} ${args}`.trim();
}

const NEEDLES = ['"type":"user"', '"type":"assistant"', '"type":"queued_command"'].map((s) => Buffer.from(s));

/**
 * Ligne de transcript (Buffer) → { type: 'prompt' | 'activity', … }, null si elle est sans intérêt,
 * undefined si elle est illisible.
 */
export function parseTranscriptLine(line) {
  if (!NEEDLES.some((needle) => line.includes(needle))) return null;
  let row;
  try {
    row = JSON.parse(line.toString('utf8'));
  } catch {
    return undefined;
  }
  if (row.isSidechain || typeof row.timestamp !== 'string') return null;
  const at = Date.parse(row.timestamp);
  if (Number.isNaN(at)) return undefined;
  if (row.type === 'assistant') return { type: 'activity', at };
  if (row.type === 'attachment') {
    const queued = row.attachment;
    if (queued?.type !== 'queued_command' || queued.origin?.kind !== 'human' || queued.isMeta) return null;
    return prompt(row, queued.prompt, Date.parse(queued.timestamp) || at, queued.source_uuid ?? row.uuid);
  }
  if (row.type !== 'user') return null;
  const content = row.message?.content;
  if (Array.isArray(content) && content.some((part) => part.type === 'tool_result')) return { type: 'activity', at };
  if (row.isMeta || row.isCompactSummary || (row.origin && row.origin.kind !== 'human')) return null;
  return prompt(row, content, at, row.uuid);
}

const TOOL_USE = Buffer.from('"tool_use"');
const WRITE_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

/** Ligne de transcript → chemins et commandes des outils appelés par l'agent, ou null. */
export function parseToolUse(line) {
  if (!line.includes(TOOL_USE)) return null;
  let row;
  try { row = JSON.parse(line.toString('utf8')); } catch { return null; }
  const at = Date.parse(row.timestamp);
  if (row.type !== 'assistant' || row.isSidechain || Number.isNaN(at) || !Array.isArray(row.message?.content)) return null;
  const tools = row.message.content.filter((part) => part.type === 'tool_use');
  if (!tools.length) return null;
  const texts = tools.flatMap(({ input }) => [input?.file_path, input?.notebook_path, input?.path, input?.command]).filter((v) => typeof v === 'string');
  return { at, texts, cwd: typeof row.cwd === 'string' ? row.cwd : null, sessionId: row.sessionId, writes: tools.some((t) => WRITE_TOOLS.has(t.name)) };
}

function prompt(row, content, at, uuid) {
  const parts = Array.isArray(content) ? content : [{ type: 'text', text: content }];
  const attachment = parts.some((part) => part.type !== 'text');
  const text = typedText(parts.filter((part) => typeof part.text === 'string').map((part) => part.text).join('\n')) || (attachment ? '[image]' : '');
  // Une interruption (Échap) clôt le tour : c'est une activité, pas une saisie.
  if (/^\[Request interrupted/.test(text)) return { type: 'activity', at };
  if (!text || isSynthetic(text) || isUiCommand(text)) return null;
  return { type: 'prompt', at, text, uuid, attachment, promptId: row.promptId ?? null, sessionId: row.sessionId, cwd: row.cwd, ...classify(text) };
}
