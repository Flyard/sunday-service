# Sunday Service — Tiona

Webapp mobile / tablette : on tape un numéro sur un pavé numérique, on choisit un livre
(Antema, FF, FFPM, Tsanta) et le PDF correspondant s'affiche en plein écran, sans bordures.

## Lancer

Les PDF ne sont pas dans le repo : ils sont lus depuis `../tiona` (à côté de ce dossier),
organisés ainsi : `tiona/<livre>/<numéro>.pdf`.

1. Double-cliquer sur `Lancer Tiona.bat` (ou `python serveur.py`).
2. Ouvrir l'adresse affichée (`http://192.168.x.x:8000`) sur le téléphone / la tablette, sur le même Wi-Fi.

Autre dossier ou autre port : `python serveur.py "D:\chemin\vers\tiona" 8080`

## Titres et recherche

Le serveur liste les PDF présents dans `tiona/<livre>/` (`/api/chants`). Quand on tape un numéro,
chaque bouton de livre affiche le titre du chant (ou `—` s'il n'existe pas dans ce livre).
La loupe en haut à droite ouvre une recherche par titre ou numéro (accents ignorés).

Les titres sont lus dans les PDF par la webapp elle-même (PDF.js, ligne `12. Titre`, `FF12. Titre`,
`ANTEMA 3. Titre`, `TSANTA 7. Titre`, plus la tonalité `Do dia …`), en arrière-plan à la première
ouverture, puis gardés par le serveur dans `tiona/titres.json`. Un PDF modifié est relu automatiquement.
Pour tout réindexer, supprimer `titres.json`.

## Structure

- `index.html` — interface (HTML/CSS/JS, sans framework)
- `chants.mjs` — index des chants, extraction des titres et recherche, sans lien avec l’interface (réutilisable depuis React)
- `serveur.py` — petit serveur Python (bibliothèque standard uniquement)
- `pdfjs/` — PDF.js 4.10.38 (Mozilla, licence Apache 2.0), rendu des PDF
