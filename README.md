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

## Titres et recherche

Le serveur liste les PDF présents dans `tiona/<livre>/` (`/api/chants`). Quand on tape un numéro,
chaque bouton de livre affiche le titre du chant (ou `—` s'il n'existe pas dans ce livre).
La loupe en haut à droite ouvre une recherche par titre ou numéro (accents ignorés).

Les titres sont lus dans les PDF par la webapp elle-même (PDF.js, ligne `12. Titre`, `FF12. Titre`,
`ANTEMA 3. Titre`, `TSANTA 7. Titre`, plus la tonalité `Do dia …`), en arrière-plan à la première
ouverture, puis gardés par le serveur dans `tiona/titres.json`. Un PDF modifié est relu automatiquement.
Pour tout réindexer, supprimer `titres.json`.

## Installer sur l'écran d'accueil et utiliser hors ligne

L'app a un manifeste (`manifest.webmanifest`) et un service worker (`sw.js`) :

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

Après une modification de `index.html` ou de PDF.js, incrémenter `VERSION` dans `sw.js`.

## Structure

- `index.html` — interface (HTML/CSS/JS, sans framework)
- `chants.mjs` — index des chants, extraction des titres et recherche, sans lien avec l’interface (réutilisable depuis React)
- `serveur.py` — petit serveur Python (bibliothèque standard uniquement)
- `manifest.webmanifest`, `icones/` — installation sur l'écran d'accueil
- `sw.js` — service worker (cache hors ligne de l'interface, de PDF.js et des PDF ouverts)
- `pdfjs/` — PDF.js 4.10.38 (Mozilla, licence Apache 2.0), rendu des PDF
