/*
 * Service worker de Tiona : rend l'app utilisable hors ligne.
 *
 * - Interface (index.html, manifeste, icônes) : réseau d'abord, cache en secours,
 *   pour que les mises à jour arrivent dès que le serveur est joignable.
 * - Fichiers compilés (assets/*, noms avec empreinte, dont le worker PDF.js) :
 *   mis en cache à l'installation, servis depuis le cache.
 * - Polices PDF.js : mises en cache à l'installation, servies depuis le cache.
 * - PDF ouverts (pdf/<livre>/<numéro>.pdf) : servis depuis le cache s'ils y sont
 *   (ouverture instantanée, même sans réseau), puis rafraîchis en arrière-plan.
 *
 * VERSION et ASSETS sont remplis par `npm run build` (voir vite.config.ts) : à
 * chaque nouvelle compilation, l'ancien cache d'app est supprimé. Le cache des
 * PDF est conservé.
 */
const VERSION = '6df01318dc';
const ASSETS = ["assets/index-BMNAqMN5.css","assets/index-GDi4IEuT.js","assets/pdf.worker.min-yatZIOMy.mjs"];
const CACHE_APP = `tiona-app-${VERSION}`;
const CACHE_PDFJS = 'tiona-pdfjs-4.10.38';
const CACHE_PDF = 'tiona-pdf';

const APP = [
  './',
  'manifest.webmanifest',
  'icones/icone-192.png',
  'icones/icone-512.png',
  'icones/icone-maskable-512.png',
  'icones/apple-touch-icon.png',
  ...ASSETS,
];

const PDFJS = [
  ...[
    'FoxitDingbats.pfb', 'FoxitFixed.pfb', 'FoxitFixedBold.pfb', 'FoxitFixedBoldItalic.pfb',
    'FoxitFixedItalic.pfb', 'FoxitSerif.pfb', 'FoxitSerifBold.pfb', 'FoxitSerifBoldItalic.pfb',
    'FoxitSerifItalic.pfb', 'FoxitSymbol.pfb', 'LiberationSans-Bold.ttf',
    'LiberationSans-BoldItalic.ttf', 'LiberationSans-Italic.ttf', 'LiberationSans-Regular.ttf',
  ].map((f) => `pdfjs/standard_fonts/${f}`),
];

const CACHES_CONNUS = [CACHE_APP, CACHE_PDFJS, CACHE_PDF];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const [app, pdfjs] = await Promise.all([caches.open(CACHE_APP), caches.open(CACHE_PDFJS)]);
    await app.addAll(APP.map((u) => new Request(u, { cache: 'reload' })));
    const manquants = [];
    for (const u of PDFJS) if (!(await pdfjs.match(u))) manquants.push(u);
    if (manquants.length) await pdfjs.addAll(manquants);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const nom of await caches.keys()) {
      if (nom.startsWith('tiona-') && !CACHES_CONNUS.includes(nom)) await caches.delete(nom);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const chemin = url.pathname;

  if (/\/pdf\/[a-z]+\/\d+\.pdf$/.test(chemin)) {
    // Une requête partielle (Range) va directement au réseau.
    if (req.headers.has('range')) return;
    event.respondWith(pdfDepuisCache(event, url));
  } else if (chemin.includes('/pdfjs/')) {
    event.respondWith(cacheDAbord(req, CACHE_PDFJS));
  } else if (chemin.includes('/assets/')) {
    event.respondWith(cacheDAbord(req, CACHE_APP));
  } else if (req.mode === 'navigate') {
    event.respondWith(reseauDAbord(req, './'));
  } else {
    event.respondWith(reseauDAbord(req));
  }
});

async function cacheDAbord(req, nomCache) {
  const cache = await caches.open(nomCache);
  const trouve = await cache.match(req, { ignoreSearch: true });
  if (trouve) return trouve;
  const rep = await fetch(req);
  if (rep.ok) cache.put(req, rep.clone());
  return rep;
}

async function reseauDAbord(req, cleCache) {
  const cache = await caches.open(CACHE_APP);
  try {
    const rep = await fetch(req, { cache: 'no-cache' });
    if (rep.ok) cache.put(cleCache || req, rep.clone());
    return rep;
  } catch (err) {
    const trouve = await cache.match(cleCache || req, { ignoreSearch: true });
    if (trouve) return trouve;
    throw err;
  }
}

async function pdfDepuisCache(event, url) {
  const cle = url.origin + url.pathname; // sans ?query
  const cache = await caches.open(CACHE_PDF);
  const trouve = await cache.match(cle);

  const depuisReseau = fetch(cle, { cache: 'no-cache' }).then(async (rep) => {
    if (rep.ok) await cache.put(cle, rep.clone());
    else if (rep.status === 404) await cache.delete(cle); // supprimé sur le PC
    return rep;
  });

  if (trouve) {
    // Rafraîchit le PDF en arrière-plan, sans faire attendre l'affichage.
    event.waitUntil(depuisReseau.catch(() => {}));
    return trouve;
  }
  try {
    return await depuisReseau;
  } catch {
    return new Response('Hors ligne : ce PDF n’a pas encore été ouvert sur cet appareil.', {
      status: 503,
      statusText: 'Hors ligne',
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Tiona-Hors-Ligne': '1' },
    });
  }
}
