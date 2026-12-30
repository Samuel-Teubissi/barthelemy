-- Modifications non commitées au moment de l'instantané, { chemin: "taille-date" } en JSON :
-- sans elles, un état généré sur un dossier modifié serait aussitôt obsolète.
ALTER TABLE snapshots ADD COLUMN worktree TEXT;
CREATE INDEX idx_snapshots_project ON snapshots(project_id, id);

-- Manifeste des projets sans git, sur une machine sans git.
CREATE TABLE files (
  snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,
  size        INTEGER NOT NULL,
  mtime_ms    INTEGER NOT NULL,
  sha256      TEXT NOT NULL,
  PRIMARY KEY (snapshot_id, path)
) WITHOUT ROWID;
