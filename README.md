# Sunday Service — Tiona

Webapp mobile / tablette : on tape un numéro sur un pavé numérique, on choisit un livre
(Antema, FF, FFPM, Tsanta) et le PDF correspondant s'affiche en plein écran, sans bordures.

## Programme du culte

« Programme du culte » → « + Ajouter », puis taper chaque chant (numéro + livre) dans l'ordre.
Dans la liste : ↑ ↓ pour réordonner, ✕ pour retirer, toucher un chant pour l'ouvrir.
« Commencer » ouvre le premier chant ; on passe au suivant / précédent en balayant
l'écran vers la gauche / la droite ou avec les flèches ‹ › en bas. Le programme est gardé
sur l'appareil (localStorage) jusqu'à « Vider le programme ».

À droite de chaque chant s'affiche sa tonalité de départ (`Do dia …`). Pour un chant à plusieurs
versions (`(1)`, `(2)`…, comme FFPM 261), la tonalité de départ de chaque version : `(1): F`, `(2): Eb`.
Les changements de tonalité à l'intérieur d'un chant ne sont pas affichés.

### Cultes enregistrés

Dans le programme, le bouton disquette enregistre la liste sous un nom (par défaut « Culte du »
+ le dimanche suivant) ; un culte du même nom est remplacé. Le bouton dossier liste les cultes
enregistrés : toucher un culte le charge à la place du programme (« Annuler » dans le message
pour revenir en arrière), le crayon le renomme, la corbeille le supprime.
Les cultes sont gardés par le serveur dans `tiona/cultes.json` (en ligne : dans Redis) : ils sont partagés entre tous les appareils.

## Thème clair / sombre

Par défaut, l'app suit le réglage de l'appareil. Le bouton à droite de la loupe passe de
« comme l'appareil » (écran) à « clair » (soleil) puis « sombre » (lune) ; le choix est gardé sur l'appareil.
Les PDF restent toujours sur fond blanc.

## Version en ligne (Vercel)

L'app peut aussi tourner en ligne, sans le PC, sur le plan gratuit de Vercel : PDF dans
Vercel Blob (privé), cultes et titres dans Upstash Redis, accès protégé par un code.
Toutes les étapes sont dans [DEPLOIEMENT.md](DEPLOIEMENT.md).

## Lancer en local

Les PDF ne sont pas dans le repo : ils sont lus depuis `../tiona` (à côté de ce dossier),
organisés ainsi : `tiona/<livre>/<numéro>.pdf`.

1. Double-cliquer sur `Lancer Tiona.bat` (ou `python serveur.py`).
2. Ouvrir l'adresse affichée (`http://192.168.x.x:8000`) sur le téléphone / la tablette, sur le même Wi-Fi.

Autre dossier ou autre port : `python serveur.py "D:\chemin\vers\tiona" 8080`

## Titres et recherche

Le serveur liste les PDF présents dans `tiona/<livre>/` (`/api/chants`). Quand on tape un numéro,
chaque bouton de livre affiche le titre du chant (ou `—` s'il n'existe pas dans ce livre).
La loupe, à côté de « Programme du culte », ouvre une recherche par titre ou numéro (accents ignorés).

Les titres sont lus dans les PDF par la webapp elle-même (PDF.js, ligne `12. Titre`, `FF12. Titre`,
`ANTEMA 3. Titre`, `TSANTA 7. Titre`, plus la tonalité `Do dia …`), en arrière-plan à la première
ouverture, puis gardés par le serveur dans `tiona/titres.json`. Un PDF modifié est relu automatiquement.
Pour tout réindexer, supprimer `titres.json`.

## Installer sur l'écran d'accueil et utiliser hors ligne

L'app a un manifeste (`web/public/manifest.webmanifest`) et un service worker (`web/public/sw.js`) :

- installée sur l'écran d'accueil, elle s'ouvre en plein écran, sans barre de navigateur ;
- l'interface et PDF.js sont mis en cache dès la première visite ;
- chaque PDF ouvert une fois reste dans le cache de l'appareil : il s'ouvre ensuite
  instantanément, même sans Wi-Fi ou PC éteint. Quand le serveur est joignable, le PDF
  est rafraîchi en arrière-plan (une modification sur le PC apparaît à l'ouverture suivante).
- un PDF jamais ouvert sur l'appareil affiche « Hors ligne : … n'a pas encore été ouvert ».

**Important : les navigateurs n'activent le service worker (et l'installation sur Android)
qu'en HTTPS** (ou sur `localhost`). En `http://192.168.x.x`, l'app marche comme avant,
mais sans mode hors ligne. Deux façons d'avoir HTTPS :

1. **Certificat local avec [mkcert](https://github.com/FiloSottile/mkcert)** (Android et iOS) :
   ```
   mkcert -install
   mkcert -cert-file cert.pem -key-file cle.pem 192.168.x.x
   ```
   Placer `cert.pem` et `cle.pem` à côté de `serveur.py` : le serveur passe tout seul en
   `https://`. Installer ensuite le certificat racine de mkcert (`mkcert -CAROOT`,
   fichier `rootCA.pem`) sur le téléphone / la tablette et lui faire confiance
   (iOS : Réglages > Général > Informations > Réglages des certificats).
   Garder une IP fixe pour le PC (réservation DHCP dans la box), sinon refaire le certificat.
2. **Android / Chrome uniquement, pour tester** : ouvrir `chrome://flags/#unsafely-treat-insecure-origin-as-secure`,
   y ajouter `http://192.168.x.x:8000`, activer, relancer Chrome.

Puis : Android/Chrome → menu ⋮ > « Installer l'application » ;
iPhone/iPad/Safari → Partager > « Sur l'écran d'accueil ».

La version du cache est recalculée à chaque `npm run build` : rien à incrémenter à la main.

## Structure

- `web/` — interface React + TypeScript (Vite, Tailwind CSS, composants shadcn/ui, PDF.js 4.10.38)
  - `web/src/` — code source
  - `web/dist/` — version compilée, servie par `serveur.py` (versionnée, pour lancer sans Node.js)
  - `web/src/lib/chants.ts` — index des chants, extraction des titres et recherche (sans lien avec l'interface)
- `web/public/manifest.webmanifest`, `web/public/icones/` — installation sur l'écran d'accueil
- `web/public/sw.js` — service worker (cache hors ligne de l'interface, de PDF.js et des PDF ouverts)
- `serveur.py` — petit serveur Python local (bibliothèque standard uniquement) : sert `web/dist` et les PDF
- `tiona_api.py` — routes de l'API (`/api/...`, `/pdf/...`), communes au serveur local et à Vercel
- `api/index.py`, `stockage_vercel.py`, `vercel.json`, `requirements.txt` — version en ligne sur Vercel
- `outils/envoyer_pdf.py` — envoie les PDF du PC vers Vercel Blob

## Modifier l'interface

Nécessite Node.js 20 ou plus récent.

```
cd web
npm install
npm run dev     # développement : http://localhost:5173 (lancer aussi `python serveur.py` pour les PDF)
npm run build   # recompile web/dist, à committer avec le code
```

Ajouter un composant shadcn : `npx shadcn@latest add <composant>` depuis `web/`.

## Skill de design « impeccable »

Le skill [impeccable](https://github.com/pbakaus/impeccable) (v4.13.1, licence Apache 2.0) est versionné dans
`.claude/skills/impeccable/` : toute session Claude Code qui clone ce dépôt l'a automatiquement.
Pour le mettre à jour, recopier le dossier `.claude/skills/impeccable/` du dépôt d'origine.
