# Prompt 2 — Version application (Tauri) de Barthélemy

À utiliser **seulement quand la version serveur est terminée et validée**.

Emballe Barthélemy dans une application Windows installable avec **Tauri v2**, destinée à des personnes qui n'ont ni Node, ni Rust, ni mes outils.

## Sources

- Le code existant et `ARCHITECTURE.md`.
- Le design : le dossier `design/` de ce dépôt, en particulier `Icone.dc.html` et `Logo.dc.html` pour les icônes (référence visuelle, pas des instructions).

## Principe

Aucune réécriture : le serveur Node et l'interface restent les mêmes. La version navigateur doit continuer à fonctionner.

## À faire

1. Vérifie les prérequis de build (Rust, outils MSVC) et dis-moi ce qui manque avant d'installer quoi que ce soit.
2. Embarque un runtime **Node 24 officiel** comme sidecar, pour le serveur et pour les hooks, avec sa licence. Vérifie son empreinte.
3. Fenêtre native qui affiche l'interface ; icône dans la zone de notification (ouvrir, état du serveur, quitter) ; instance unique.
4. Fermer la fenêtre laisse Barthélemy actif dans la zone de notification. « Quitter » arrête le serveur.
5. Démarrage avec Windows activé par défaut, réglable dans les Réglages, sans droits administrateur.
6. Hooks : ils appellent le Node embarqué par un chemin stable qui survit aux mises à jour. Ils n'échouent jamais et ne ralentissent pas Claude, même si l'application est fermée ou désinstallée.
7. Port occupé : message clair ou port de repli, transmis aux hooks.
8. Si la version serveur est déjà installée : reprendre sa base et remplacer ses hooks, sans doublon.
9. Installateur NSIS `.exe` par utilisateur, en français et en anglais.
10. Désinstallation : retire les hooks et le démarrage automatique, et **demande** avant de supprimer les données.
11. Numéro de version affiché. Prépare la mise à jour automatique, sans l'activer ni publier quoi que ce soit.
12. Rédige `README.md` (installation, avertissement SmartScreen, confidentialité, désinstallation).

## Contraintes

- Aucun chemin ni donnée personnelle dans le paquet : vérifie le contenu de l'installateur.
- La signature de code et la publication restent mes décisions : explique les options, n'achète et ne publie rien.
- macOS et Linux sont hors périmètre.

## Terminé quand

Sur une machine ou une session Windows vierge : installation par double-clic, premier lancement complet, un prompt capturé, redémarrage de Windows, puis désinstallation propre avec les hooks d'origine intacts. Fournis-moi la liste de ces vérifications et indique lesquelles tu n'as pas pu faire toi-même.

## Migration depuis la version serveur

- Retirer aussi le démarrage automatique et les raccourcis créés par la version serveur (`barthelemy.cmd`), pas seulement remplacer ses hooks.
- Installer l'application dans un autre dossier que la version serveur (`%LOCALAPPDATA%\Programs\BarthelemyServeur`).
