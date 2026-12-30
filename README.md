# Barthélemy

Tableau de bord local (Windows) des projets menés avec un agent IA : quels projets, combien de temps, où ils en sont, quand.

## Prérequis

- Windows 10 ou 11
- [Node.js 24](https://nodejs.org) ou plus récent
- Facultatifs : git, CLI Claude

## Installer ou mettre à jour

Disponible dès la première Release. Dans PowerShell :

```powershell
irm https://github.com/Samuel-Teubissi/barthelemy/releases/latest/download/install.ps1 -OutFile "$env:TEMP\barthelemy-install.ps1"; powershell -ExecutionPolicy Bypass -File "$env:TEMP\barthelemy-install.ps1"
```

La même commande met à jour. Le programme va dans `%LOCALAPPDATA%\Programs\BarthelemyServeur`, les données dans `%APPDATA%\Barthelemy`.
Les hooks de Claude Code s'installent depuis l'application, avec ton accord.

## Désinstaller

```powershell
& "$env:LOCALAPPDATA\Programs\BarthelemyServeur\barthelemy.cmd" uninstall
```

Supprime ensuite le dossier du programme. Les données sont conservées tant que tu ne les supprimes pas.

## Confidentialité

Les données restent sur la machine, sauf lors d'un appel à `claude -p` (voir `ARCHITECTURE.md`).

## Développement

`npm start` lance le serveur sur http://127.0.0.1:8777, `npm test` les tests. `npm run demo` ouvre un tableau de bord de test sur http://127.0.0.1:8778, avec des données fictives et une année 2025 vide.

Publier une version : mettre à jour `version` dans `package.json`, puis pousser le tag `vX.Y.Z` correspondant.

## Licence

Aucune licence n'est accordée pour le code à ce jour. Les polices IBM Plex sont sous SIL OFL (`web/fonts/LICENSE.txt`).
