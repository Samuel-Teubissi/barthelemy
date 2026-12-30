// Réglages : valeur par défaut et validation de chaque clé.
const bool = (v) => (v === true || v === 1 || v === '1' ? true : v === false || v === 0 || v === '0' ? false : undefined);
const int = (min, max) => (v) => (Number.isInteger(Number(v)) && v !== '' && Number(v) >= min && Number(v) <= max ? Number(v) : undefined);
const oneOf = (...list) => (v) => (list.includes(v) ? v : undefined);
const text = (v) => (typeof v === 'string' && v.length <= 1024 ? v.trim() : undefined);

const SCHEMA = {
  idle_cap_minutes: [30, int(1, 240)],
  count_slash_commands: [false, bool],
  mask_secrets: [true, bool],
  day_boundary_hour: [0, int(0, 12)],
  lang: ['fr', oneOf('fr', 'en')],
  theme: ['dark', oneOf('dark', 'light')],
  brain_dir: ['', text],
  cli_path: ['', text],
};

export function getSettings(db) {
  const stored = new Map(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]));
  return Object.fromEntries(Object.entries(SCHEMA).map(([key, [fallback, parse]]) =>
    [key, stored.has(key) ? parse(stored.get(key)) ?? fallback : fallback]));
}

/** Renvoie la liste des clés refusées ; n'écrit rien si elle n'est pas vide. */
export function updateSettings(db, patch) {
  const entries = Object.entries(patch ?? {}).map(([key, value]) => [key, Object.hasOwn(SCHEMA, key) ? SCHEMA[key][1](value) : undefined]);
  const invalid = entries.filter(([, value]) => value === undefined).map(([key]) => key);
  if (invalid.length) return invalid;
  const put = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [key, value] of entries) put.run(key, typeof value === 'boolean' ? String(Number(value)) : String(value));
  return [];
}
