# Mettre Tiona en ligne sur Vercel (plan gratuit Hobby)

En ligne, l'app tourne sans le PC : une adresse `https://….vercel.app` à ouvrir sur
n'importe quel téléphone ou tablette, avec le mode hors ligne et l'installation sur
l'écran d'accueil (Vercel fournit le HTTPS, plus besoin de mkcert).

Le serveur local (`python serveur.py`) continue de marcher comme avant, indépendamment.

## Comment c'est organisé

| Élément | Où | Détail |
|---|---|---|
| Interface (React) | fichiers statiques Vercel | recompilée par Vercel à chaque push (`web/dist`) |
| API Python | fonction Vercel `api/index.py` | mêmes routes que `serveur.py` (code commun : `tiona_api.py`) |
| PDF des chants | Vercel Blob, store **privé** | `pdf/<livre>/<numéro>.pdf`, lisibles seulement par la fonction |
| Index des PDF, titres, cultes | Upstash Redis (Marketplace Vercel) | voir `stockage_vercel.py` |
| Accès | code d'accès `TIONA_CODE` | demandé une fois par appareil (cookie d'un an) |

Les PDF ne sont jamais dans le repo : on les envoie depuis le PC avec `outils/envoyer_pdf.py`.

## Limites gratuites (décembre 2026)

| Service | Inclus | Usage prévu |
|---|---|---|
| Blob : stockage | 1 Go | taille totale des PDF (le script l'affiche) |
| Blob : envois (« Advanced Operations ») | **2 000 / mois** | 1 par PDF envoyé ou modifié |
| Blob : lectures hors cache (« Simple Operations ») | 10 000 / mois | 1 par PDF lu la première fois par mois ; ensuite cache Vercel |
| Blob : transfert | 10 Go / mois | largement suffisant, les PDF restent en cache sur les appareils |
| Upstash Redis | 500 000 commandes / mois, 250 Mo | 2 à 3 commandes à chaque ouverture de l'app |
| Fonctions Vercel | 1 million d'appels / mois | une par PDF ou action |

Si une limite Blob est dépassée, Vercel ne facture rien mais **bloque Blob pendant 30 jours**.
Le seul vrai risque est le nombre d'envois : s'il y a plus de 1 800 PDF, le script en envoie
1 800 et il faut le relancer le mois suivant pour le reste (il reprend où il s'était arrêté).
À éviter aussi : parcourir le store Blob dans le tableau de bord Vercel, chaque clic compte comme une opération.

Un PDF de plus de 4,4 Mo ne peut pas passer par une fonction Vercel : le script le signale et l'ignore.

## Étapes (à faire une seule fois)

Ton compte Vercel est déjà lié à GitHub, donc pas besoin de le connecter.

### 1. Créer le projet Vercel

1. Fusionner la PR « Déployer sur Vercel » dans `master`.
2. Sur [vercel.com/new](https://vercel.com/new), dans la liste des dépôts GitHub, choisir
   **Flyard/sunday-service** → **Import**.
3. Laisser les réglages par défaut (le fichier `vercel.json` du repo donne tout : framework
   « Other », compilation de `web/`, région Paris `cdg1`) → **Deploy**.
   Le premier déploiement s'ouvre déjà, mais sans PDF : c'est normal.

### 2. Créer le store Blob privé

1. Dans le projet : onglet **Storage** → **Create Database** (ou Create Storage) → **Blob** → **Continue**.
2. Nom : `tiona-pdf`. **Access : Private** (on ne peut plus le changer ensuite). Région : **Paris (cdg1)**.
3. Connecter le store au projet de la racine avec **les trois environnements** (Production, Preview
   et Development : le script d'envoi depuis le PC passe par Development). Si l'option
   **« Add a read-write token env var to this connection »** apparaît, on peut la cocher : elle
   évite le CLI à l'étape 6, mais elle n'est pas indispensable.

### 3. Créer la base Redis (Upstash)

1. Onglet **Storage** → **Create Database** → **Upstash** → **Upstash for Redis** → **Continue**.
2. Plan **Free**, région **Frankfurt (eu-central-1)** (la plus proche de Paris), nom `tiona`.
3. Connecter au projet, avec les trois environnements.

Vercel ajoute alors au projet, entre autres, `KV_REST_API_URL` et `KV_REST_API_TOKEN`.

### 4. Choisir le code d'accès

**Settings** → **Environment Variables** → **Add** :

- Key : `TIONA_CODE`
- Value : le code à donner aux musiciens (au moins 8 caractères, pas une date de naissance)
- Environnements : tous

Sans cette variable, l'app en ligne serait ouverte à tous ceux qui ont l'adresse,
y compris pour supprimer les cultes. Pour changer le code plus tard : modifier la variable puis
redéployer ; tous les appareils devront retaper le nouveau code.

### 5. Redéployer

**Deployments** → les trois points du dernier déploiement → **Redeploy**.
Les variables ajoutées aux étapes 2 à 4 ne sont prises en compte qu'au déploiement suivant.

### 6. Envoyer les PDF depuis le PC

Le script a besoin des identifiants du store Blob et de la base Redis. Le plus simple passe
par le CLI Vercel (Node.js est déjà installé sur le PC) :

1. Dans un terminal, depuis le dossier du repo :
   ```
   npm i -g vercel
   vercel login
   vercel link
   vercel env pull .env.local --environment=production
   ```
   `vercel link` : choisir le projet de la racine (celui qui a l'API). `vercel env pull` écrit
   dans `.env.local` (ignoré par git) `BLOB_STORE_ID`, un jeton `VERCEL_OIDC_TOKEN` et les
   variables `KV_REST_API_*`. Le jeton expire au bout de quelques heures : le script le renouvelle
   tout seul grâce à `vercel login`, sinon relancer `vercel env pull`.

   Les variables Upstash sont marquées « sensibles » : `vercel env pull` écrit `[SENSITIVE]`
   au lieu de leur valeur. Les copier à la main : **Storage** → la base Upstash → onglet
   **.env.local** → **Show secret**, puis mettre `KV_REST_API_URL` et `KV_REST_API_TOKEN` dans un
   fichier `.env.vercel` à la racine du repo (`NOM=valeur`, une par ligne, ignoré par git).

   Autre possibilité, sans CLI : si la variable `BLOB_READ_WRITE_TOKEN` existe dans
   **Settings** → **Environment Variables** (option « Add a read-write token env var » cochée
   en connectant le store), copier sa valeur, `KV_REST_API_URL` et `KV_REST_API_TOKEN` dans un
   fichier `.env.vercel` à la racine du repo, sous la forme `NOM=valeur`, une par ligne.
2. Installer les dépendances et faire un essai (Python 3.10 ou plus récent) :
   ```
   pip install -r requirements.txt
   python outils/envoyer_pdf.py --essai
   ```
   `--essai` n'envoie rien : il affiche le nombre de PDF, leur taille totale et ce qui serait envoyé.
3. Si le bilan est bon :
   ```
   python outils/envoyer_pdf.py
   ```
   Le script envoie les PDF, puis recopie en ligne les titres déjà extraits (`tiona/titres.json`)
   et les cultes déjà enregistrés (`tiona/cultes.json`).

Autre dossier que `../tiona` : `python outils/envoyer_pdf.py "D:\chemin\vers\tiona"`.

### 7. Utiliser l'app

1. Ouvrir l'adresse du projet (affichée sur la page du projet Vercel, du type
   `https://sunday-service-xxx.vercel.app`) sur le téléphone ou la tablette.
2. Taper le code d'accès.
3. Installer sur l'écran d'accueil : Android/Chrome → menu ⋮ > « Installer l'application » ;
   iPhone/iPad/Safari → Partager > « Sur l'écran d'accueil ».

Les titres manquants sont extraits par l'app à la première ouverture, comme en local.

## Ensuite

- **Ajouter ou modifier des PDF** : les mettre dans `tiona/` sur le PC, puis relancer
  `python outils/envoyer_pdf.py`. Seuls les PDF nouveaux ou modifiés sont envoyés.
  Une modification apparaît sur les appareils en une minute environ.
- **Retirer en ligne les PDF supprimés du PC** : `python outils/envoyer_pdf.py --supprimer`.
- **Modifier l'app** : chaque push sur `master` redéploie automatiquement ; chaque PR a sa
  propre adresse de prévisualisation.
- **Suivre la consommation** : tableau de bord Vercel → **Usage** (et la page de la base Upstash).

## Local et en ligne sont séparés

Les cultes et les titres enregistrés en ligne sont dans Redis ; ceux du serveur local restent dans
`tiona/cultes.json` et `tiona/titres.json`. Le script ne recopie les cultes locaux qu'une fois,
tant qu'aucun culte n'existe en ligne.
