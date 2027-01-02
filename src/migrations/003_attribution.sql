-- Repère de lecture des transcripts pour rattacher les demandes à leur projet (attribution.js).
CREATE TABLE IF NOT EXISTS attribution_progress (
  session_id TEXT PRIMARY KEY,
  offset     INTEGER NOT NULL,            -- premier indice du dernier tour lu, ou fin du fichier
  since      TEXT NOT NULL                -- heure du dernier prompt classé
);
