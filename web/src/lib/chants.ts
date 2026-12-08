/**
 * Index des chants : liste servie par serveur.py + extraction des titres avec PDF.js.
 * Module sans dépendance à l'interface (utilisé par hooks/use-index-chants.ts) :
 *
 *   import { creerIndex } from '@/lib/chants';
 *   const index = creerIndex({ pdfjsLib, optionsPdf, onChange: () => setVersion((v) => v + 1),
 *                              enPause: () => lectureEnCours });
 *   await index.charger();          // GET api/chants, puis indexation en arrière-plan
 *   index.get('ffpm', 12);          // { livre, numero, titre, ton, tons } | undefined
 *   index.chercher('fanahy');       // [{ livre, numero, titre, ton }, ...]
 */

import type { DocumentInitParameters, PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'

import type { LivreId } from '@/lib/livres'

type PdfjsLib = typeof import('pdfjs-dist')

/** titre === null : pas encore indexé ; '' : titre introuvable dans le PDF. */
/**
 * ton : tonalité de départ du chant ; tons : tonalité de départ de chaque version
 * « (1) », « (2) »… quand le PDF en contient plusieurs (sinon vide).
 */
export type InfoChant = { livre: LivreId; numero: number; titre: string | null; ton: string; tons: string[] }

export const NOMS_LIVRES: Record<LivreId, string> = { antema: 'Antema', ff: 'FF', ffpm: 'FFPM', tsanta: 'Tsanta' };
export const ORDRE_LIVRES: LivreId[] = ['ffpm', 'ff', 'antema', 'tsanta'];

/* ---------- Extraction du titre (logique reprise de l'ancien backend Node) ---------- */
// Le titre est la ligne « <préfixe><numéro>. <titre> » en tête du PDF :
// FFPM « 12. », FF « FF12. », Antema « ANTEMA 3. », Tsanta « TSANTA 7. ».
const PREFIXES: Record<LivreId, string> = { ffpm: '', ff: 'FF\\s*', antema: 'ANTEMA\\s*', tsanta: 'TSANTA\\s*' };

export function trouverTitre(items: TextItem[], livre: LivreId, num: number | string) {
  const motif = new RegExp(`(?:^|[^0-9A-Za-z])${PREFIXES[livre]}0*${Number(num)}\\s*\\.(.*)$`, 'i');
  for (let i = 0; i < items.length; i++) {
    const m = items[i].str.match(motif);
    if (!m) continue;
    let titre = m[1].trim();
    // Titre dans l'élément de texte suivant si la ligne a été coupée après le point.
    for (let j = i + 1; !titre && j < items.length && j <= i + 3; j++) titre = items[j].str.trim();
    if (titre) return titre.replace(/\s+/g, ' ');
  }
  return '';
}

const MOTIF_TON = /\bdo\s*dia\s*([A-G])\s*([b#♭♯](?![a-z]))?/i
// Marque de version, seule ou en tête de ligne : « (1) », « (2) »… (logique de l'ancien backend).
const MOTIF_VERSION = /^\s*\(\s*([1-9])\s*\)/

function tonEn(items: TextItem[], i: number) {
  // « Do dia G », « Do dia Eb »… (la note peut être coupée en deux éléments : « E » + « b »).
  // « dia » doit être dans l'élément lui-même : sinon « (2) » + « Do dia E » donnerait « E » au lieu de « Eb ».
  if (!/dia/i.test(items[i].str)) return ''
  const texte = items[i].str + ' ' + (items[i + 1] ? items[i + 1].str : '')
  const m = texte.match(MOTIF_TON)
  return m ? m[1].toUpperCase() + (m[2] || '').replace('♭', 'b').replace('♯', '#') : ''
}

export function trouverTon(items: TextItem[]) {
  for (let i = 0; i < items.length; i++) {
    const t = tonEn(items, i)
    if (t) return t
  }
  return ''
}

/**
 * Tonalité de départ de chaque version « (1) », « (2) »… : la première « Do dia … »
 * qui suit la marque de version. Les changements de tonalité dans une version sont ignorés.
 * Renvoie [] si le chant n'a pas de versions numérotées.
 */
export function trouverTonsParVersion(items: TextItem[]) {
  const tons: string[] = []
  let version = 0
  let derniere = 0
  for (let i = 0; i < items.length; i++) {
    const v = items[i].str.match(MOTIF_VERSION)
    if (v) {
      version = Number(v[1])
      derniere = Math.max(derniere, version)
    }
    if (!version || tons[version - 1]) continue
    const t = tonEn(items, i)
    if (t) tons[version - 1] = t
  }
  // Au moins deux versions, sinon ce n'est pas un chant à versions.
  if (derniere < 2) return []
  return Array.from({ length: derniere }, (_, k) => tons[k] ?? '')
}

/** Titre et tonalités d'un document PDF.js déjà ouvert (toutes les pages, pour les versions). */
export async function extraireInfos(doc: PDFDocumentProxy, livre: LivreId, num: number | string) {
  let items: TextItem[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const contenu = await page.getTextContent()
    items = items.concat(contenu.items.filter((it): it is TextItem => 'str' in it && typeof it.str === 'string'))
  }
  return { titre: trouverTitre(items, livre, num), ton: trouverTon(items), tons: trouverTonsParVersion(items) }
}

const normaliser = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cle = (livre: LivreId, num: number | string) => `${livre}/${Number(num)}`;
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

type OptionsIndex = {
  pdfjsLib: PdfjsLib
  optionsPdf?: Partial<DocumentInitParameters>
  base?: string
  onChange?: () => void
  enPause?: () => boolean
}

type Infos = { titre: string; ton: string; tons: string[] }

export type IndexChants = ReturnType<typeof creerIndex>

export function creerIndex({ pdfjsLib, optionsPdf = {}, base = '', onChange = () => {}, enPause = () => false }: OptionsIndex) {
  // Map "livre/numero" -> { livre, numero, titre, ton } ; titre === null : pas encore indexé.
  let chants: Map<string, InfoChant> | null = null;
  let aEnvoyer: { livre: LivreId; numero: number; titre: string; ton: string; tons: string[] }[] = [];
  let minuterieEnvoi: ReturnType<typeof setTimeout> | undefined;
  let indexationEnCours = false;

  async function charger() {
    const rep = await fetch(`${base}api/chants`, { cache: 'no-store' });
    if (!rep.ok) throw new Error(`api/chants : ${rep.status}`);
    const { chants: liste } = (await rep.json()) as { chants: InfoChant[] };
    chants = new Map(liste.map((c) => [cle(c.livre, c.numero), { ...c, tons: c.tons ?? [] }]));
    onChange();
    indexerEnFond();
  }

  async function envoyerTitres() {
    if (!aEnvoyer.length) return;
    const lot = aEnvoyer;
    aEnvoyer = [];
    try {
      await fetch(`${base}api/titres`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titres: lot }),
      });
    } catch (err) {
      console.warn('Envoi des titres impossible', err);
    }
  }

  function memoriser(livre: LivreId, num: number | string, infos: Infos) {
    const c = chants && chants.get(cle(livre, num));
    if (!c) return;
    c.titre = infos.titre;
    c.ton = infos.ton;
    c.tons = infos.tons;
    aEnvoyer.push({ livre, numero: Number(num), titre: infos.titre, ton: infos.ton, tons: infos.tons });
    clearTimeout(minuterieEnvoi);
    if (aEnvoyer.length >= 20) envoyerTitres();
    else minuterieEnvoi = setTimeout(envoyerTitres, 1500);
    onChange();
  }

  /** À appeler quand l'interface ouvre un PDF : récupère le titre s'il manque. */
  function surDocumentOuvert(doc: PDFDocumentProxy, livre: LivreId, num: number | string) {
    const c = chants && chants.get(cle(livre, num));
    if (c && c.titre === null) {
      extraireInfos(doc, livre, num).then((infos) => memoriser(livre, num, infos)).catch(() => {});
    }
  }

  /* Indexation en arrière-plan des PDF dont le titre n'est pas encore connu.
     Un seul PDF à la fois, en pause quand enPause() est vrai (lecture d'un chant). */
  async function indexerEnFond() {
    if (indexationEnCours || !chants) return;
    indexationEnCours = true;
    try {
      for (const c of chants.values()) {
        if (c.titre !== null) continue;
        while (enPause() || document.hidden) await attendre(1000);
        if (c.titre !== null) continue; // indexé entre-temps (ouvert par l'utilisateur)
        let doc: PDFDocumentProxy | undefined;
        try {
          doc = await pdfjsLib.getDocument({ url: `${base}pdf/${c.livre}/${c.numero}.pdf`, ...optionsPdf }).promise;
          memoriser(c.livre, c.numero, await extraireInfos(doc, c.livre, c.numero));
        } catch (err) {
          console.warn(`Indexation ${c.livre} ${c.numero} impossible`, err);
          c.titre = ''; // ne pas réessayer pendant cette session
          onChange();
        } finally {
          if (doc) doc.destroy();
        }
        await attendre(30);
      }
    } finally {
      indexationEnCours = false;
      envoyerTitres();
    }
  }

  /** Recherche par titre et/ou numéro, accents ignorés. */
  function chercher(requete: string): InfoChant[] {
    if (!chants) return [];
    const q = normaliser(requete.trim());
    if (!q) return [];
    const mots = q.split(/\s+/);
    const trouves: { c: InfoChant; rang: number }[] = [];
    for (const c of chants.values()) {
      const titre = normaliser(c.titre || '');
      const texte = `${normaliser(NOMS_LIVRES[c.livre])} ${c.numero} ${titre}`;
      const tokens = texte.split(/[^a-z0-9]+/);
      // Chaque mot doit apparaître ; un nombre doit correspondre exactement au numéro.
      const ok = mots.every((m) => (/^\d+$/.test(m) ? c.numero === Number(m) || tokens.includes(m) : texte.includes(m)));
      if (!ok) continue;
      const rang = /^\d+$/.test(q) && c.numero === Number(q) ? 0 : titre.startsWith(q) ? 1 : 2;
      trouves.push({ c, rang });
    }
    trouves.sort((a, b) => a.rang - b.rang
      || ORDRE_LIVRES.indexOf(a.c.livre) - ORDRE_LIVRES.indexOf(b.c.livre)
      || a.c.numero - b.c.numero);
    return trouves.map((t) => t.c);
  }

  return {
    charger,
    chercher,
    surDocumentOuvert,
    get pret() { return chants !== null; },
    get: (livre: LivreId, num: number | string) => (chants ? chants.get(cle(livre, num)) : undefined),
    tous: () => (chants ? [...chants.values()] : []),
    progression: () => {
      const tous = chants ? [...chants.values()] : [];
      return { faits: tous.filter((c) => c.titre !== null).length, total: tous.length };
    },
  };
}
