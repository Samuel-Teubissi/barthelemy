CREATE TABLE projects (
  id         INTEGER PRIMARY KEY,
  path       TEXT NOT NULL,               -- chemin affiché, casse d'origine
  path_key   TEXT NOT NULL UNIQUE,        -- chemin normalisé, sert d'identité
  name       TEXT NOT NULL,
  hue        INTEGER NOT NULL,            -- teinte OKLCH 0-359, seule valeur de couleur
  tracked    INTEGER NOT NULL DEFAULT 1,
  vcs        TEXT NOT NULL DEFAULT 'git',
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  id              TEXT PRIMARY KEY,
  project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  started_at      TEXT NOT NULL,
  ended_at        TEXT,
  source          TEXT,
  agent           TEXT NOT NULL DEFAULT 'claude',
  transcript_path TEXT
);
CREATE INDEX idx_sessions_project ON sessions(project_id);

CREATE TABLE prompts (
  id             INTEGER PRIMARY KEY,
  session_id     TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  project_id     INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  submitted_at   TEXT NOT NULL,
  ended_at       TEXT,                    -- NULL tant que le tour est ouvert
  end_reason     TEXT,                    -- stop | next_prompt | session_end | transcript | timeout
  duration_ms    INTEGER,                 -- ended_at - submitted_at, pauses comprises
  pauses         TEXT NOT NULL DEFAULT '[]', -- [[début, fin], …] en ms, déduites au calcul du temps
  kind           TEXT NOT NULL DEFAULT 'prompt', -- prompt | slash_command
  command        TEXT,
  args           TEXT,
  text           TEXT NOT NULL,
  has_attachment INTEGER NOT NULL DEFAULT 0,
  source         TEXT NOT NULL DEFAULT 'hook', -- hook | import
  prompt_id      TEXT,                    -- identifiant de tour de l'agent (non unique)
  uuid           TEXT UNIQUE,             -- identifiant de ligne du transcript
  UNIQUE (session_id, submitted_at, kind)
);
CREATE INDEX idx_prompts_project_time ON prompts(project_id, submitted_at);
CREATE INDEX idx_prompts_open ON prompts(session_id) WHERE ended_at IS NULL;

CREATE TABLE project_context (
  project_id           INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  summary              TEXT,
  summary_at           TEXT,
  summary_prompt_count INTEGER
);

CREATE TABLE snapshots (
  id            INTEGER PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL,
  vcs           TEXT NOT NULL,
  git_head      TEXT,
  shadow_commit TEXT,
  manifest_hash TEXT,
  state_text    TEXT NOT NULL,
  model         TEXT,
  prompt_count  INTEGER NOT NULL
);

CREATE TABLE import_files (
  path     TEXT PRIMARY KEY,
  size     INTEGER NOT NULL,
  mtime_ms INTEGER NOT NULL,
  offset   INTEGER NOT NULL,              -- début de la ligne du dernier prompt lu
  rejected INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
