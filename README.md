# Sunday Service — Tiona

Webapp mobile / tablette : on tape un numéro sur un pavé numérique, on choisit un livre
(Antema, FF, FFPM, Tsanta) et le PDF correspondant s'affiche en plein écran, sans bordures.

## Programme du culte

« Programme du culte » → « + Ajouter », puis taper chaque chant (numéro + livre) dans l'ordre.
Dans la liste : ↑ ↓ pour réordonner, ✕ pour retirer, toucher un chant pour l'ouvrir.
« Commencer » ouvre le premier chant ; on passe au suivant / précédent en balayant
l'écran vers la gauche / la droite ou avec les flèches ‹ › en bas. Le programme est gardé
sur l'appareil (localStorage) jusqu'à « Vider le programme ».

## Lancer

Les PDF ne sont pas dans le repo : ils sont lus depuis `../tiona` (à côté de ce dossier),
organisés ainsi : `tiona/<livre>/<numéro>.pdf`.

1. Double-cliquer sur `Lancer Tiona.bat` (ou `python serveur.py`).
2. Ouvrir l'adresse affichée (`http://192.168.x.x:8000`) sur le téléphone / la tablette, sur le même Wi-Fi.

Autre dossier ou autre port : `python serveur.py "D:\chemin\vers\tiona" 8080`

## Structure

- `index.html` — interface (HTML/CSS/JS, sans framework)
- `serveur.py` — petit serveur Python (bibliothèque standard uniquement)
- `pdfjs/` — PDF.js 4.10.38 (Mozilla, licence Apache 2.0), rendu des PDF
