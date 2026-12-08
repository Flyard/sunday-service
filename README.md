# Sunday Service — Tiona

Webapp mobile / tablette : on tape un numéro sur un pavé numérique, on choisit un livre
(Antema, FF, FFPM, Tsanta) et le PDF correspondant s'affiche en plein écran, sans bordures.

## Lancer

Les PDF ne sont pas dans le repo : ils sont lus depuis `../tiona` (à côté de ce dossier),
organisés ainsi : `tiona/<livre>/<numéro>.pdf`.

1. Double-cliquer sur `Lancer Tiona.bat` (ou `python serveur.py`).
2. Ouvrir l'adresse affichée (`http://192.168.x.x:8000`) sur le téléphone / la tablette, sur le même Wi-Fi.

Autre dossier ou autre port : `python serveur.py "D:\chemin\vers\tiona" 8080`

## Structure

- `web/` — interface React + TypeScript (Vite, Tailwind CSS, composants shadcn/ui, PDF.js 4.10.38)
  - `web/src/` — code source
  - `web/dist/` — version compilée, servie par `serveur.py` (versionnée, pour lancer sans Node.js)
- `serveur.py` — petit serveur Python (bibliothèque standard uniquement) : sert `web/dist` et les PDF

## Modifier l'interface

Nécessite Node.js 20 ou plus récent.

```
cd web
npm install
npm run dev     # développement : http://localhost:5173 (lancer aussi `python serveur.py` pour les PDF)
npm run build   # recompile web/dist, à committer avec le code
```

Ajouter un composant shadcn : `npx shadcn@latest add <composant>` depuis `web/`.
