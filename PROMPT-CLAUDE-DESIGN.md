# Direction visuelle de « Barthélemy »

## Le produit

Barthélemy est un tableau de bord local (application web sur `localhost`, utilisée sous Windows) qui suit les projets de développement menés avec un agent IA comme Claude Code. Il répond à quatre questions : **quels projets, combien de temps, où en est chaque projet, quand ai-je travaillé dessus.**

Utilisateur : un développeur seul, qui l'ouvre plusieurs fois par jour pour reprendre le fil. L'interface est **en français**. Ton : un outil de travail sobre et précis, avec du caractère, pas un tableau de bord générique.

## Périmètre : écrans à produire

Voici le périmètre complet, pour que les jetons et les composants couvrent dès le départ tous les besoins. **Ne dessine pas ces écrans maintenant** : l'ordre de travail ci-dessous s'applique.

### Écrans principaux

| # | Écran | Contenu |
|---|---|---|
| 1 | **Tableau de bord** | Graphe de contributions annuel, bascule « Jour / Heure » (grille 7 × 24), bandeau de 24 h du jour sélectionné, liste des projets en cartes |
| 2 | **Fiche projet** | En-tête (nom, couleur, dossier, agent, dernière activité), bloc Contexte (issu du « brain », la base de fiches Markdown de mes projets), tuiles de statistiques, bloc État d'avancement avec badge et bouton « Générer le nouvel état », mini-graphe du projet seul, historique des prompts avec recherche, filtre par date et bouton d'export |
| 3 | **Réglages** | Projets suivis ou exclus, couleur et nom d'un projet, comptage des slash commands, démarrage avec Windows, masquage des secrets dans les exports, chemin du brain et du CLI, état des hooks |
| 4 | **Premier lancement** | Assistant en 3 ou 4 étapes : installation des hooks, import de l'historique existant (avec progression), liaison au brain, connexion du CLI (facultative) |

### Panneaux et fenêtres modales

- **Détail d'un jour** : panneau latéral ouvert au clic sur une case du graphe (projets du jour, prompts, minutes, bandeau de 24 h).
- **Export** : choix du format (Markdown, JSON, TXT, CSV), de la période, option de masquage des secrets.
- **Génération d'état** : progression pendant l'appel, puis résultat ; variante « CLI non connecté » qui explique quoi faire.
- **Prompt complet** : affichage d'un long prompt avec un bouton pour le copier.

### États transverses (écrans 1 et 2)

- **Vide** : aucun projet ou aucun prompt encore, avec un lien vers le premier lancement.
- **Chargement** : squelettes à la place du graphe et des cartes.
- **Erreur** : serveur injoignable, import échoué, brain introuvable.
- **Projet sans fiche brain** : le bloc Contexte propose de lancer `/brain-update`.

### Hors écrans

- **Icône de l'application**, issue du logo : onglet du navigateur, raccourci Windows, zone de notification.

## Ordre de travail (à respecter strictement)

1. **Trois propositions de logo** avant toute autre chose. Je choisis, puis tu continues.
2. **Direction artistique** construite à partir du logo choisi : jetons de design (couleurs, typographie, espacements, rayons, ombres, bordures, durées d'animation).
3. **Bloc Composants** : tous les composants de l'outil, construits uniquement avec ces jetons.
4. **Écran principal, en thème sombre uniquement.** Fais d'abord l'écran principal en sombre. Je valide, puis tu déclines.
5. Après ma validation seulement : thème clair, puis les autres écrans.

Ne passe pas à l'étape suivante sans mon accord.

## Étape 1 : trois idées de logo

Propose **trois directions de logo différentes**, pas trois variantes de la même idée. Pour chacune :

- le logo en grand, et en petit (16 px et 32 px, pour l'icône d'onglet et la zone de notification Windows) ;
- sur fond sombre et sur fond clair ;
- l'idée en une phrase et la couleur dominante proposée.

Pistes possibles, non obligatoires : la grille de contributions (cases de jours), le temps (horloge, sablier), le journal de bord ou le carnet, un « B » construit en cases. Le nom vient d'un prénom : le logo peut jouer sur un personnage discret qui consigne et veille, sans être enfantin.

Le logo choisi sert ensuite de base à toute l'identité visuelle (couleur d'accent, formes, rayons).

## Étape 2 : système de jetons (variables CSS)

**Règle absolue : tout passe par des variables CSS.** Aucune valeur écrite en dur dans les composants ou les écrans. Aucun style en ligne pour un espacement, un rayon, une couleur ou une taille. Modifier un jeton doit modifier partout ce qui l'utilise.

Organise les jetons en trois niveaux :

1. **Primitifs** : la palette brute (`--gray-50` à `--gray-950`, teinte d'accent…), l'échelle d'espacement (`--space-1` à `--space-10`, base 4 px), les rayons (`--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-full`), les tailles de texte, les graisses, les ombres, les durées et courbes d'animation.
2. **Sémantiques** : `--color-bg`, `--color-surface`, `--color-surface-raised`, `--color-border`, `--color-text`, `--color-text-muted`, `--color-accent`, `--color-success`, `--color-warning`, `--color-danger`, `--color-focus`… Ce sont eux que les thèmes sombre et clair redéfinissent.
3. **De composant** : uniquement quand c'est utile (`--button-height`, `--card-padding`, `--cell-size`, `--cell-gap`…), et toujours dérivés des niveaux précédents.

Le thème sombre est le thème par défaut. Le thème clair ne doit redéfinir que les jetons sémantiques.

### Couleurs de projet (contrainte forte)

- Chaque projet a sa propre couleur, définie par **une seule variable de teinte** (`--project-hue`). Les nuances (fond, texte, cases du graphe) en sont dérivées, de préférence en `oklch()`, pour qu'un projet n'ait qu'une valeur à changer.
- **Le vert est réservé** à l'état « plusieurs projets le même jour ». Les teintes de projet évitent donc la plage verte (environ 90° à 170°) pour ne jamais être confondues avec lui.
- Prévois une palette d'au moins 10 teintes de projet bien distinctes entre elles, lisibles sur fond sombre et sur fond clair.
- Intensité du graphe : 4 paliers plus un palier « vide ». La teinte du projet reste la même ; seule la luminosité varie (`--cell-level-1` à `--cell-level-4`).
- L'information ne doit jamais reposer uniquement sur la couleur (contraste suffisant, valeurs visibles dans les info-bulles, formes ou icônes pour les états).

## Étape 3 : le bloc Composants (source unique)

Crée **un bloc Composants unique** qui réunit tout ce qui est utilisé dans les interfaces. Il est la **base centrale du design system**.

- Chaque composant y est défini **une seule fois**.
- Les écrans utilisent des **instances liées** à ces composants, jamais des copies détachées. Quand je modifie un composant dans ce bloc, la modification se répercute sur tous les écrans.
- Chaque composant montre ses variantes et ses états : normal, survol, focus clavier, actif, désactivé, chargement, vide, erreur.
- Chaque composant n'utilise que des jetons de l'étape 2.

Composants attendus :

- **Base** : boutons (principal, secondaire, discret, danger, icône seule), champ de recherche, liste déroulante, case à cocher, interrupteur, contrôle segmenté (« Jour / Heure »), onglets, info-bulle, menu déroulant (dont le menu d'export : Markdown, JSON, TXT, CSV), fenêtre modale, notification temporaire (toast), squelette de chargement, état vide.
- **Identité projet** : pastille de couleur, puce « nom du projet » colorée, badge d'agent (Claude, Cursor…).
- **États** : badge « À jour », badge « Obsolète (+N commits) », badge « Estimé » (durée incertaine), indicateur de chargement pendant la génération d'un état.
- **Données** : tuile de statistique (nombre de prompts, temps total, sessions), carte projet, ligne d'historique de prompt (heure, durée, type normal ou slash command, texte repliable), bloc « Contexte du projet », bloc « État d'avancement » avec le bouton « Générer le nouvel état ».
- **Graphe** : case de contribution (vide, 4 paliers par projet, multi-projets), légende « Moins → Plus » avec les pastilles des projets, sélecteur d'année, info-bulle d'un jour (liste des projets avec prompts et minutes), bandeau de 24 heures pour un jour, grille 7 jours × 24 heures.
- **Navigation** : en-tête de l'application avec le logo, navigation principale, fil d'Ariane de la fiche projet.

## Étape 4 : l'écran principal, en sombre seulement

Fais d'abord l'écran principal en sombre. Je valide, puis tu déclines.

Contenu de l'écran principal (tableau de bord) :

1. **En haut : le graphe de contributions annuel**, sur le modèle du graphe de contributions GitHub : 53 colonnes (semaines) × 7 lignes (jours), la semaine la plus récente à droite, noms des mois au-dessus, `Lun`, `Mer`, `Ven` à gauche. Cases carrées aux coins légèrement arrondis. Au-dessus : « *N prompts sur la dernière année* ». À droite : le sélecteur d'année. En bas à droite : la légende. Un jour avec un seul projet prend la couleur de ce projet ; un jour avec plusieurs projets est vert.
2. Sous le graphe : le contrôle « Jour / Heure » qui bascule vers la grille 7 jours × 24 heures, et le bandeau de 24 heures du jour sélectionné.
3. **Liste des projets** en cartes : pastille et nom du projet, agent utilisé, nombre de prompts, temps passé, dernière activité, badge « À jour » ou « Obsolète ».
4. Montre des données réalistes : 6 à 8 projets, un an d'activité irrégulière, plusieurs jours multi-projets.

## Étape 5 : déclinaisons (après validation)

Décline ensuite le reste du périmètre, dans cet ordre, en sombre, avec une validation à chaque étape :

1. Fiche projet.
2. Panneau « Détail d'un jour » et fenêtre Export.
3. Réglages et premier lancement.
4. Fenêtres « Génération d'état » et « Prompt complet ».
5. États vides, de chargement et d'erreur.
6. Thème clair de l'ensemble, en ne changeant que les jetons sémantiques.

## Ce que j'attends en sortie

- Pour le passage dans Claude Code : un fichier `tokens.css` (jetons, thèmes sombre et clair) et un fichier `components.css` (composants, n'utilisant que les jetons). Les écrans ne font qu'assembler ces composants.
- Dans Claude Code, l'ordre de mise en place sera : d'abord la DA (jetons), puis les composants, puis les interfaces construites sur ces deux couches, pour un résultat harmonieux.
- Aucune valeur en dur, aucun style en ligne, aucun composant redessiné localement dans un écran.
- Accessibilité : contraste conforme WCAG AA, focus clavier visible, animations respectant `prefers-reduced-motion`.

Commence par l'étape 1 : les trois propositions de logo.
