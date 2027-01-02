# Barthélemy — Architecture détaillée

Tracker local des projets menés avec un agent IA (Claude Code en premier). Il répond à quatre questions : *quels projets, combien de temps, où en est-on, quand ai-je travaillé dessus.*

Principe directeur : **tout ce qui est mesurable se calcule localement (0 token)**. L'IA n'intervient que pour résumer, de façon différée, mise en cache et déclenchée à la demande.

---

## 1. Vue d'ensemble

```
 Claude Code (n'importe quel projet)
   │  hooks : SessionStart · UserPromptSubmit · Stop · SessionEnd
   ▼
 hook.js  ── POST http://127.0.0.1:8777/event ──►  Serveur Barthélemy
   │ (si serveur éteint : append dans spool/events.jsonl)   │
   │                                                         ├─ Ingestion (valide, dédoublonne)
   │                                                         ├─ SQLite  (barthelemy.db)
   │                                                         ├─ Importeur JSONL (historique passé)
   │                                                         ├─ Suivi d'état (git / dépôt fantôme / manifeste)
   │                                                         ├─ Résumeur IA (claude -p, à la demande)
   │                                                         └─ API REST + export
   ▼
 Dashboard web (même serveur) : graphe de contributions + fiches projet
```

Cinq composants, un seul processus serveur, une base de fichier unique.

## 2. Stack (décidée)

**Node.js 24 (déjà installé : v24.18.0), zéro dépendance npm.** Pas de `npm install`, pas de compilation, rien à mettre à jour : le projet démarre avec `node src/server.js`.

| Couche | Choix | Raison |
|---|---|---|
| Serveur | Node.js 24, module `http` natif | Aucune dépendance |
| Base | SQLite via `node:sqlite` (intégré), mode WAL | Un fichier, rien de natif à compiler sous Windows |
| Front | HTML + JS sans framework, graphe en SVG | Rien à builder, léger |
| Hook | `hook.js` minimal | Démarre vite, ne dépend d'aucun module |
| IA | CLI `claude -p --model haiku` | Voir §10 : une connexion unique du CLI est nécessaire |

### Lancement au quotidien

- **Démarrage automatique avec Windows (par défaut)** : une tâche planifiée « à l'ouverture de session » (`schtasks`), créée par `install.ps1`. Réglage pour la désactiver.
- **Lancement à la demande** : `barthelemy.cmd` (`start`, `stop`, `status`, `open`), idempotent : si le serveur tourne déjà, il ouvre juste le dashboard.
- **Raccourci Windows** : un `.lnk` sur le Bureau et dans le menu Démarrer, pointant sur `barthelemy.cmd open`. Il peut recevoir un raccourci clavier (propriété du raccourci) pour ouvrir le dashboard de n'importe où, même serveur arrêté.
- Le serveur tourne sans fenêtre visible (processus caché) ; les journaux vont dans `data/barthelemy.log`.

## 3. Arborescence cible

```
Barthelemy/
├─ ARCHITECTURE.md
├─ package.json
├─ src/
│  ├─ server.js            # démarrage, routes
│  ├─ db.js                # ouverture SQLite, migrations
│  ├─ migrations/001_init.sql
│  ├─ ingest.js            # traitement des événements de hooks
│  ├─ importer.js          # import des *.jsonl existants
│  ├─ projects.js          # identité projet, couleurs
│  ├─ attribution.js       # projet de chaque demande dans un dossier commun
│  ├─ statetracker.js      # instantanés, badge « obsolète » (git / dépôt fantôme / manifeste)
│  ├─ summarizer.js        # appels claude -p
│  ├─ stats.js             # agrégations pour le graphe
│  └─ export.js            # md / json / txt / csv
├─ hook/
│  ├─ hook.js              # appelé par Claude Code
│  └─ install.js           # écrit la config dans ~/.claude/settings.json
├─ web/
│  ├─ index.html · app.js · style.css
├─ spool/                  # file d'attente si serveur indisponible
└─ data/barthelemy.db
```

## 4. Capture : les hooks

### 4.1 Événements utilisés

| Hook Claude Code | Rôle dans Barthélemy |
|---|---|
| `SessionStart` | Enregistre la session et le projet (`cwd`), note la source (`startup`, `resume`, `clear`) |
| `UserPromptSubmit` | **Début de tour** : insère le prompt (texte, heure) |
| `Stop` | **Fin de tour** : ferme le prompt ouvert de la session, calcule la durée |
| `SessionEnd` | Ferme la session et clôt tout tour resté ouvert |

Chaque hook reçoit sur l'entrée standard un JSON. **Vérifié par test (Claude Code 2.1.335)** : `UserPromptSubmit` fournit `session_id`, `transcript_path`, `cwd`, `prompt_id`, `permission_mode`, `hook_event_name` et `prompt` (texte brut saisi). Le `prompt_id` sert de clé de dédoublonnage.

### 4.1bis Slash commands : comment les compter

Test réalisé avec une commande personnalisée : `/echo bonjour le monde` déclenche **un seul** événement `UserPromptSubmit`, dont `prompt` contient le texte brut complet `"/echo bonjour le monde"`. Une slash command avec du texte est donc **un seul prompt**, pas deux.

Règles retenues :

| Saisie | Compté ? | `kind` |
|---|---|---|
| Texte normal | Oui | `prompt` |
| `/commande texte…` (commande personnalisée ou skill, avec arguments) | Oui, comme **un** prompt (le texte est du travail demandé à l'IA) | `slash_command` |
| `/commande` seule (sans argument) | Réglable (`count_bare_commands`, défaut : non) | `slash_command` |
| Commandes d'interface (`/clear`, `/help`, `/model`…) | Non : elles sont traitées localement et peuvent ne pas atteindre le hook | — |

Subtilités :

- Le texte brut est conservé tel quel ; Barthélemy en dérive `command` (`/echo`) et `args` (`bonjour le monde`) pour l'affichage et les statistiques « commandes les plus utilisées ».
- Dans les transcripts (pour l'import), la saisie brute apparaît dans des enregistrements `queue-operation` (`operation: enqueue`, champ `content`, avec horodatage), et le message utilisateur correspondant contient `<command-name>/echo</command-name>` : l'importeur s'appuie sur ces deux marqueurs.
- Le comportement exact des commandes d'interface vis-à-vis des hooks reste à confirmer en M1 par un test dédié ; le modèle de données ne dépend pas du résultat (le champ `kind` suffit).

### 4.2 Configuration (écrite par `hook/install.js`)

Dans `~/.claude/settings.json`, **en fusionnant** avec l'existant (ne jamais écraser les hooks déjà présents, par exemple ceux du Progress Tracker) :

```json
{
  "hooks": {
    "SessionStart":     [{ "hooks": [{ "type": "command", "command": "node \"C:/chemin/vers/Barthelemy/hook/hook.js\"", "timeout": 5 }] }],
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node \"C:/chemin/vers/Barthelemy/hook/hook.js\"", "timeout": 5 }] }],
    "Stop":             [{ "hooks": [{ "type": "command", "command": "node \"C:/chemin/vers/Barthelemy/hook/hook.js\"", "timeout": 5 }] }],
    "SessionEnd":       [{ "hooks": [{ "type": "command", "command": "node \"C:/chemin/vers/Barthelemy/hook/hook.js\"", "timeout": 5 }] }]
  }
}
```

### 4.3 Contrat de `hook.js`

1. Lit stdin, ajoute `received_at` (horloge locale, ISO UTC).
2. `POST` vers `127.0.0.1:8777/event` avec un délai de 1 s.
3. En cas d'échec : ajoute la ligne dans `spool/events.jsonl`. Le serveur la rejoue au démarrage.
4. Sort **toujours avec le code 0** et sans rien écrire sur stdout, pour ne jamais perturber ni bloquer Claude.

Le hook ne fait aucun calcul : toute la logique est côté serveur.

## 5. Modèle de données (SQLite)

```sql
CREATE TABLE projects (
  id            INTEGER PRIMARY KEY,
  path          TEXT NOT NULL UNIQUE,      -- cwd normalisé (racine git si présente)
  name          TEXT NOT NULL,             -- modifiable
  color         TEXT NOT NULL,             -- #RRGGBB attribué à la création
  tracked       INTEGER NOT NULL DEFAULT 1,-- 0 = projet exclu
  vcs           TEXT NOT NULL DEFAULT 'git',-- git | shadow | manifest (détecté, voir §10.3)
  created_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  id            TEXT PRIMARY KEY,          -- session_id de Claude Code
  project_id    INTEGER NOT NULL REFERENCES projects(id),
  started_at    TEXT NOT NULL,
  ended_at      TEXT,
  source        TEXT,                      -- startup | resume | clear | import
  agent         TEXT NOT NULL DEFAULT 'claude' -- claude | cursor | codex | …
);

CREATE TABLE prompts (
  id            INTEGER PRIMARY KEY,
  session_id    TEXT NOT NULL REFERENCES sessions(id),
  project_id    INTEGER NOT NULL REFERENCES projects(id),
  submitted_at  TEXT NOT NULL,
  ended_at      TEXT,                      -- NULL tant que le tour est ouvert
  end_reason    TEXT,                      -- stop | next_prompt | session_end | transcript | open
  duration_ms   INTEGER,                   -- ended_at - submitted_at
  kind          TEXT NOT NULL DEFAULT 'prompt', -- prompt | slash_command | skill
  text          TEXT NOT NULL,
  has_attachment INTEGER NOT NULL DEFAULT 0,
  source        TEXT NOT NULL DEFAULT 'hook',   -- hook | import
  UNIQUE(session_id, submitted_at, kind)        -- dédoublonnage hook / import
);
CREATE INDEX idx_prompts_project_time ON prompts(project_id, submitted_at);

CREATE TABLE project_context (
  project_id    INTEGER PRIMARY KEY REFERENCES projects(id),
  first_prompt  TEXT,                      -- brut, rempli à la capture
  summary       TEXT,                      -- « ce que fera l'application », généré
  summary_at    TEXT,
  summary_prompt_count INTEGER             -- nb de prompts au moment du résumé
);

CREATE TABLE snapshots (
  id            INTEGER PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES projects(id),
  created_at    TEXT NOT NULL,
  vcs           TEXT NOT NULL,             -- méthode utilisée pour cet instantané
  git_head      TEXT,                      -- vcs = git : commit HEAD du projet
  shadow_commit TEXT,                      -- vcs = shadow : commit du dépôt fantôme
  manifest_hash TEXT,                      -- vcs = manifest : hash global du manifeste (voir §10.3)
  state_text    TEXT NOT NULL,             -- l'« état d'avancement » généré
  model         TEXT,
  prompt_count  INTEGER NOT NULL           -- nb de prompts à cet instant
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
```

Réglages initiaux dans `settings` : `idle_cap_minutes` (5), `count_slash_commands` (0), `mask_secrets` (1), `day_boundary_hour` (0).

### Règles d'ingestion

| Événement | Action |
|---|---|
| `SessionStart` | Résout le projet (§6), crée la session |
| `UserPromptSubmit` | Ferme tout tour encore ouvert de la même session (`end_reason = next_prompt`, fin = début du nouveau prompt), puis insère le prompt. Classe `kind` : texte commençant par `/` → `slash_command` |
| `Stop` | Cible le tour ouvert de la session : `ended_at`, `duration_ms`, `end_reason = stop` |
| `SessionEnd` | Ferme la session ; un tour resté ouvert prend la fin du dernier horodatage du transcript (`end_reason = transcript`) |

Un tour interrompu (Échap) ne déclenche pas `Stop`. Il est donc clos par le prompt suivant, par `SessionEnd`, ou par un balayage périodique des tours ouverts depuis plus de `idle_cap_minutes`.

## 6. Identité d'un projet

1. Prendre le `cwd` du hook.
2. Remonter jusqu'à la racine git (`.git`) si elle existe, sinon garder le `cwd`.
3. Normaliser (minuscules, séparateurs `/`, lettre de lecteur) puis chercher/créer dans `projects`.
4. Nom par défaut = nom du dossier, modifiable depuis l'interface.

Cela évite qu'un lancement depuis un sous-dossier crée un second « projet ».

**Dossier commun à plusieurs projets** (`attribution.js`) : si la discussion est ouverte dans un dossier sans `.git` qui contient au moins deux dépôts git (ex. `Dev`), chaque demande est rattachée au sous-dossier dont l'agent a touché les fichiers.

- Indices : chemins et commandes des appels d'outils du transcript ; une modification pèse plus qu'une lecture. Aucun appel à l'IA.
- Une demande sans indice suit la précédente ; sans aucun indice dans la discussion, elle reste dans le dossier commun.
- La session garde le dossier d'ouverture ; seul `prompts.project_id` change.
- Ignorés : les dossiers commençant par `.` ou `_`, `node_modules` et le dossier du brain.
- Le classement se fait au démarrage, après un import et à chaque `Stop`, en ne relisant que la fin du transcript.

### Couleurs

- À la création : teinte HSL = `hash(path) mod 360`, saturation et luminosité fixes (lisibles sur fond clair et sombre). La couleur est **stockée**, donc stable même si l'algorithme change.
- Contrôle de collision : si une teinte est à moins de 20° d'une existante, décaler jusqu'à trouver une place libre.
- Réservée : la couleur « multi-projets » (vert, voir §8) est exclue de la palette projet.
- Modifiable à la main.

## 7. Temps passé

- **Temps IA par prompt** = `duration_ms` (`UserPromptSubmit` → `Stop`).
- **Temps projet par jour** = union des intervalles `[submitted_at, ended_at]` des sessions du projet, **fusionnés** (deux sessions parallèles sur le même projet ne comptent pas deux fois).
- Un tour sans fin connue est plafonné à `idle_cap_minutes` et marqué « estimé » dans l'interface.
- Le temps d'attente de permission est inclus dans le tour, car c'est du temps de session réel. Une évolution possible est de le décompter via le hook `Notification`.

## 8. Graphe de contributions

### Données

`stats.js` expose les cellules par jour : pour chaque `(date, project_id)` → nombre de prompts et minutes de travail. Option « par heure » : grille 7 jours × 24 h pour répondre à « à quel moment de la journée ».

### Règle de couleur

| Situation du jour | Couleur de la cellule |
|---|---|
| Aucun prompt | Gris neutre |
| **1 projet** | Couleur du projet, intensité proportionnelle à l'activité (4 paliers) |
| **≥ 2 projets** | Vert « multi-projets » unique ; au survol, répartition par projet |

L'intensité utilise le nombre de prompts, ou les minutes selon un sélecteur.

### Rendu

**Référence visuelle (capture fournie : graphe de contributions GitHub)** : on reproduit la même mise en page.

- **Grille annuelle** : 53 colonnes (semaines) × 7 lignes (jours), les semaines défilant de gauche à droite, la plus récente à droite. Cellules carrées aux coins arrondis, petit espacement uniforme.
- **Repères** : noms des mois au-dessus, jours `Lun`, `Mer`, `Ven` à gauche (une ligne sur deux, comme sur la référence).
- **En-tête** : compteur « *N prompts sur la dernière année* », et à droite un sélecteur d'année (2026, 2025…) en boutons verticaux, l'année active en surbrillance.
- **Légende** : en bas à droite, « Moins ▫▫▫▫▫ Plus » pour l'intensité ; à côté, la pastille de chaque projet et la pastille « plusieurs projets ».
- **Thème** : fond sombre par défaut, cellules vides gris très foncé. Un thème clair est prévu.
- **Intensité** : 4 paliers (plus le palier « vide »). Pour un projet, la teinte du projet est conservée et seule la luminosité varie, du plus foncé au plus vif, comme les nuances de vert de la référence.
- **Seuils des paliers** : calculés par quartiles sur l'activité de l'année affichée, pour qu'un jour très chargé ne rende pas tous les autres pâles.

**Conflit de couleur à éviter** : la référence est verte, et le vert est la couleur « plusieurs projets ». Les teintes de projet excluent donc la plage verte (environ 90°–170°) pour qu'aucun projet ne soit confondu avec le multi-projets.

**Le « moment de la journée »** n'apparaît pas dans la grille annuelle, qui est à la journée comme sur GitHub. Il est donné de deux façons :

- **Au survol ou au clic d'une cellule** : bandeau de 24 cases (0 h → 23 h) pour ce jour, chaque case colorée par projet, avec les prompts de l'heure.
- **Vue « par heure »** (bouton sous le graphe) : grille de chaleur 7 jours × 24 heures sur la période choisie, montrant quand tu travailles habituellement (par exemple « surtout le soir »), filtrable par projet.

**Rendu technique** :

- SVG généré côté client à partir de `GET /api/activity?from=&to=&granularity=day|hour`.
- Info-bulle : date, liste des projets avec prompts et minutes.
- Clic sur une cellule : filtre la liste des projets et l'historique sur ce jour.
- Légende : un pastille par projet, plus la pastille verte « plusieurs projets ».
- Accessibilité : les paliers ne reposent pas que sur la couleur (valeur dans l'info-bulle et sur le lecteur d'écran).

## 9. Fiche projet

Chaque projet affiche :

- **En-tête** : nom, couleur, chemin, dernière activité.
- **Contexte** : premier prompt (brut) puis résumé « ce que fera l'application » (§10.1).
- **Compteurs** : nombre de prompts (hors commandes par défaut), temps total, nombre de sessions.
- **État d'avancement** : dernier instantané, badge d'obsolescence, bouton **Générer le nouvel état** (§10.2).
- **Historique** : liste chronologique des prompts avec heure, durée et texte repliable ; recherche plein texte ; bouton **Exporter** (§11).

## 10. Intelligence : appels IA

Tous les appels passent par `summarizer.js`, qui lance le CLI en processus enfant. Aucun appel automatique à chaque événement.

```
claude -p "<consigne + données>" --model haiku
```

Garde-fous communs : délai maximal (60 s), un seul appel à la fois par projet, résultat mis en cache en base, erreur affichée sans perdre l'état précédent. Les données envoyées sont préparées par Barthélemy ; le modèle n'a pas besoin d'outils.

### 10.0 Résultat du test de `claude -p` (09/12/2026)

- Le CLI **n'est pas dans le PATH**. Il est embarqué par l'application Claude, dans un dossier versionné : `%APPDATA%\Claude\claude-code\<version>\<hash>\claude.exe`. Barthélemy doit donc le **localiser dynamiquement** (dernier dossier de version) et permettre de saisir un chemin dans les réglages.
- Lancé depuis l'extérieur de l'application, il répond **« Not logged in · Please run /login »** (`no_credential`). Il ne réutilise pas la connexion de l'application de bureau : `~/.claude/.credentials.json` ne contient que des jetons de connecteurs MCP, pas de connexion à l'abonnement.
- Les hooks, eux, fonctionnent sans connexion (le test de §4.1bis l'a confirmé).
- **Conséquence** : une connexion unique du CLI à ton abonnement est nécessaire avant M5 (voir §17). Ensuite, Barthélemy vérifie l'état de connexion et affiche un message clair plutôt qu'une erreur brute si elle manque.
- **Reste à mesurer après connexion** : durée d'un appel (le démarrage seul prend ~1 s à vide) et impact sur le quota. `--output-format json` renvoie le coût et les tokens de chaque appel, que Barthélemy peut journaliser pour te montrer ce que consomment ses propres résumés.

### 10.1 Contexte du projet (« ce que fera l'application »)

- À la **capture** : `first_prompt` est stocké tel quel (0 token).
- **Génération du résumé** : déclenchée en fin du 2ᵉ tour de la première session, puis régénérée seulement si le nombre de prompts a doublé depuis `summary_prompt_count` ou sur demande. Entrée : les N premiers prompts (tronqués).
- Sortie : 3 à 5 lignes, sans mise en forme.

### 10.2 État d'avancement (bouton « Générer le nouvel état »)

**Détection d'obsolescence (sans IA)** : à l'ouverture d'une fiche (et en tâche de fond toutes les X minutes), `statetracker.js` compare l'instantané au projet actuel (pour un projet git : `git_head` contre le HEAD actuel ; pour les autres, voir §10.3) :

- identique et pas de modifications non commitées → « à jour »,
- sinon → badge « obsolète (+N commits, +M fichiers modifiés) ».
- Sans git : dépôt fantôme par défaut, manifeste en repli (§10.3).

**Génération (au clic)** : entrée = le delta depuis le dernier instantané : messages de commit, `git diff --stat`, extrait de diff borné, derniers prompts, ancien `state_text`. Le modèle produit un état mis à jour ; un nouvel instantané est enregistré avec le HEAD actuel. Premier instantané : se base sur l'arborescence, le README et les commits récents.

### 10.3 Projets sans git : le dépôt fantôme (choix par défaut)

Interface commune de `statetracker.js` : `snapshot(project)` et `changesSince(project, snapshot)` (liste de fichiers ajoutés / modifiés / supprimés, résumé de diff borné). Trois implémentations, choisies automatiquement et stockées dans `projects.vcs` :

| `vcs` | Quand | Mécanisme |
|---|---|---|
| `git` | Le projet a son propre `.git` | Commits du projet |
| `shadow` | **Pas de `.git`, git installé (cas par défaut)** | Dépôt git caché tenu par Barthélemy |
| `manifest` | Pas de `.git` et git absent de la machine | Manifeste de fichiers (hash) |

**Dépôt fantôme** :

- Emplacement : `data/shadow/<project_id>.git`, **hors du projet**. Barthélemy n'écrit jamais dans le dossier du projet : pas de `.git`, pas de fichier ajouté.
- Toutes les commandes passent par `git --git-dir=<fantôme> --work-tree=<projet> …`, et on n'exécute jamais `git init` dans le dossier du projet.
- Un instantané = `add -A` puis un commit dans le dépôt fantôme ; l'identifiant du commit est stocké dans `snapshots.shadow_commit`.
- Le delta transmis à l'IA = `git diff --stat` + extrait de diff borné, entre l'ancien et le nouvel instantané : même format qu'un projet git.
- **Badge « obsolète »** : on compare l'état actuel au dernier instantané avec `git status`/`diff` sur le dépôt fantôme (aucun commit nécessaire, aucun token). Pour limiter le coût, on ne relit que les fichiers dont la date ou la taille a changé.
- **Exclusions**, écrites dans `<fantôme>/info/exclude` (jamais dans le projet) : `node_modules`, `.git`, `dist`, `build`, `.venv`, `__pycache__`, binaires courants, fichiers au-delà d'une taille maximale (1 Mo par défaut). Si le projet a un `.gitignore`, il est respecté ; la liste reste modifiable par projet.
- Réglages du dépôt fantôme : identité de commit locale (« Barthélemy »), `core.autocrlf=false`, `gc.auto` activé.
- **Passage à git** : si un `.git` apparaît plus tard dans le projet, `vcs` bascule sur `git` ; le dépôt fantôme est conservé en archive, et le prochain instantané enregistre le `git_head` du projet. La comparaison avec l'ancien instantané `shadow` se fait alors sur la liste de fichiers, pas sur les commits.
- **Espace disque** : plafond par projet dans les réglages (`shadow_max_mb`, 200 par défaut) ; au-delà, avertissement et purge de l'historique le plus ancien proposée.

**Manifeste (repli sans git)** : table `files(snapshot_id, path, size, mtime, sha256)`. Le `manifest_hash` est le hash du manifeste trié. La comparaison donne les fichiers ajoutés, supprimés, modifiés, sans diff de contenu. Le hash est calculé seulement si taille ou date ont changé depuis le dernier passage.

**Complément pour tous les projets Claude** : les appels `Write` et `Edit` des transcripts donnent gratuitement la liste des fichiers touchés par l'IA depuis le dernier instantané, avec les prompts qui les ont provoqués. Cette liste enrichit l'entrée du résumé mais ne remplace pas la détection d'obsolescence (elle ignore les modifications faites à la main).

**Limites** : pas de messages de commit hors projets git (l'IA s'appuie sur les diffs et les derniers prompts) ; le premier instantané se base sur l'arborescence et le README ; les dates de modification ne servent que de raccourci, le contenu fait foi.

**Vie privée** : le dépôt fantôme contient une copie du contenu des fichiers suivis, dans `data/`. Les exclusions sont appliquées avant le premier commit, les fichiers de secrets courants (`.env`, `*.pem`, `*.key`) sont exclus par défaut, et la suppression d'un projet purge son dépôt fantôme.

## 11. Export de l'historique

`GET /api/projects/:id/export?format=md|json|txt|csv&from=&to=&session=&commands=0|1`

| Format | Structure |
|---|---|
| **md** | Titre du projet, compteurs, puis `## <date>` → `### Session <heure>` → `- **14:32** (2 min 10 s) texte…` |
| **json** | `{ project, exported_at, filters, prompts: [ {submitted_at, ended_at, duration_ms, kind, session_id, text} ] }` — réimportable |
| **txt** | Un bloc par prompt : `[AAAA-MM-JJ HH:MM] texte`, séparés par une ligne vide |
| **csv** | Une ligne par prompt, champ texte échappé |

Le masquage des secrets (`sk-…`, jetons, clés privées) s'applique à l'export si `mask_secrets = 1` ; une case permet de l'outrepasser pour une sauvegarde complète.

## 12. Import de l'historique existant

`importer.js` parcourt `~/.claude/projects/*/*.jsonl` :

- ne retient que les messages `user` **de saisie réelle** : exclut les `tool_result`, les méta-messages (`isMeta`), les résumés de compactage et le contenu synthétique ;
- reconstitue `ended_at` à partir du dernier message assistant avant le prompt suivant (`end_reason = transcript`) ;
- marque `source = import` ; la contrainte `UNIQUE` empêche les doublons avec les futurs événements de hooks ;
- lecture en flux, avec reprise (on mémorise le décalage par fichier) ;
- isolé dans un module parseur unique, car le format des transcripts n'est pas une API publique et peut évoluer.

## 13. API REST

| Route | Rôle |
|---|---|
| `POST /event` | Réception des hooks |
| `GET /api/projects` | Liste avec compteurs, temps, couleur, badge d'obsolescence |
| `GET /api/projects/:id` | Fiche complète |
| `PATCH /api/projects/:id` | Nom, couleur, `tracked` |
| `GET /api/projects/:id/prompts?q=&from=&to=` | Historique paginé |
| `GET /api/projects/:id/export` | Export (§11) |
| `POST /api/projects/:id/state` | Génère le nouvel état (§10.2) |
| `POST /api/projects/:id/summary` | Régénère le contexte (§10.1) |
| `GET /api/activity` | Données du graphe |
| `POST /api/import` | Lance l'import des transcripts |
| `GET/PUT /api/settings` | Réglages |

Le serveur écoute **uniquement sur `127.0.0.1`**. Les routes qui modifient quelque chose exigent un en-tête `Origin` local, pour qu'une page web tierce ouverte dans le navigateur ne puisse pas les appeler.

## 14. Sécurité et vie privée

- Tout est stocké localement ; rien ne sort, sauf les données passées à `claude -p` quand tu cliques ou quand un résumé est déclenché.
- Les prompts peuvent contenir des secrets : masquage configurable, projet excluable (`tracked = 0`), purge d'un projet ou d'une session possible.
- `install.js` sauvegarde `settings.json` avant modification et sait désinstaller proprement les hooks.
- Le hook n'exécute jamais de code issu du contenu des prompts.

## 15. Gestion des erreurs et robustesse

| Cas | Comportement |
|---|---|
| Serveur éteint | Les événements vont dans `spool/`, rejoués au démarrage dans l'ordre |
| Événement en double | Rejeté par `UNIQUE` |
| `Stop` sans prompt ouvert | Ignoré |
| Session jamais fermée | Balayage périodique : clôture après inactivité |
| Échec de `claude -p` | Message d'erreur, ancien état conservé |
| Format de transcript inconnu | L'importeur saute la ligne et compte les rejets |

## 16. Plan de réalisation

| Étape | Contenu | Valeur livrée |
|---|---|---|
| **M1** Socle | Serveur, SQLite, `hook.js`, `install.js`, ingestion | Prompts et durées capturés en direct |
| **M2** Import | Importeur des transcripts existants | Historique passé disponible |
| **M3** Dashboard | Liste des projets, compteurs, graphe de contributions, couleurs | Vision globale |
| **M4** Historique | Fiche projet, recherche, export md/json/txt/csv | Historique exploitable |
| **M5** État | Instantanés (git, dépôt fantôme, manifeste), badge d'obsolescence, bouton de génération, résumé de contexte | Avancement lisible |
| **M6** Finitions | Réglages, masquage de secrets, démarrage automatique, adaptateur pour un autre agent | Prêt pour un usage quotidien |

M1 à M3 donnent déjà le cœur du produit sans aucun appel IA.

## 17. Décisions prises

1. **Port** : `8777`.
2. **Slash commands** : une commande avec texte = un prompt (voir §4.1bis) ; commandes sans argument réglables.
3. **Démarrage** : automatique avec Windows par défaut, et lancement manuel possible (§2).
4. **Stack** : Node.js 24 sans dépendance (§2).
5. **Multi-agents** : champ `agent` dès M1 dans `sessions`. Chaque agent aura un **adaptateur** (`src/adapters/claude.js`, plus tard `cursor.js`…) qui transforme ses événements et transcripts en un format commun ; le reste du code ne connaît que ce format. Le hook transmet `agent` dans l'événement.

## 18. Reste à faire avant M5

- **Connecter le CLI à l'abonnement** (action de ta part, une seule fois) : dans un terminal, lancer le CLI embarqué puis `/login`. Je relance ensuite le test de `claude -p` et je note durée et consommation.
