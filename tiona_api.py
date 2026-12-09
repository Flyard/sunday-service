"""
Cœur de l'API Tiona, commun au serveur local (serveur.py) et à Vercel (api/index.py).

Routes :
    GET    /pdf/<livre>/<numéro>.pdf  le PDF d'un chant
    GET    /api/chants                index des chants (titres, tonalités)
    POST   /api/titres                titres extraits par la webapp
    GET    /api/cultes                cultes enregistrés
    POST   /api/cultes                enregistrer un culte
    PATCH  /api/cultes/<id>           renommer / remplacer les chants
    DELETE /api/cultes/<id>           supprimer
    GET    /api/session               {"protege", "connecte"} (code d'accès)
    POST   /api/connexion             {"code"} -> cookie de session

Le stockage (PDF, titres, cultes) est fourni par un objet « stockage » :
StockageLocal (dossier tiona/ sur le PC, ci-dessous) ou StockageVercel
(Vercel Blob + Redis, voir stockage_vercel.py).

Code d'accès : si la variable d'environnement TIONA_CODE est définie, les PDF
et l'API demandent ce code une fois par appareil (cookie valable un an).
"""
import hashlib
import hmac
import json
import os
import re
import tempfile
import threading
import time
import uuid
from datetime import datetime
from urllib.parse import parse_qs, urlsplit

LIVRES = {"antema", "ff", "ffpm", "tsanta"}
# Version du format d'extraction : une entrée d'une version plus ancienne est relue
# par la webapp (2 : tonalité de chaque version « (1) », « (2) » du chant).
FORMAT_TITRES = 2
MAX_CULTES = 500

ROUTE_PDF = re.compile(r"^/pdf/([a-z]+)/(\d{1,5})\.pdf$")
ROUTE_CULTE = re.compile(r"^/api/cultes/([a-z0-9-]{1,40})$")
NOM_PDF = re.compile(r"^0*(\d{1,5})\.pdf$", re.IGNORECASE)


def cle_chant(livre, numero):
    return f"{livre}/{int(numero)}"


def texte_court(valeur, maxi):
    if not isinstance(valeur, str):
        return ""
    return " ".join(valeur.split())[:maxi]


def maintenant():
    return datetime.now().isoformat(timespec="seconds")


# ---------- Stockage local : dossier tiona/ ----------


class StockageLocal:
    """PDF dans tiona/<livre>/<numéro>.pdf, titres et cultes en JSON dans tiona/."""

    def __init__(self, dossier, secours):
        self.dossier = dossier
        # Si tiona/ n'est pas accessible en écriture : JSON à côté du serveur.
        self.secours = secours
        self.verrou = threading.Lock()
        self._titres = None

    def dossier_donnees(self):
        if os.path.isdir(self.dossier) and os.access(self.dossier, os.W_OK):
            return self.dossier
        return self.secours

    def chemin_titres(self):
        return os.path.join(self.dossier_donnees(), "titres.json")

    def chemin_cultes(self):
        return os.path.join(self.dossier_donnees(), "cultes.json")

    def fichiers_pdf(self, livre):
        """{numéro: chemin} des PDF présents dans tiona/<livre>/."""
        d = os.path.join(self.dossier, livre)
        trouves = {}
        if not os.path.isdir(d):
            return trouves
        for nom in os.listdir(d):
            m = NOM_PDF.match(nom)
            if m:
                trouves.setdefault(int(m.group(1)), os.path.join(d, nom))
        return trouves

    @staticmethod
    def signature_fichier(fichier):
        st = os.stat(fichier)
        return f"{st.st_size}-{int(st.st_mtime)}"

    def pdfs(self):
        """{"livre/numéro": signature} ; la signature change quand le PDF change."""
        res = {}
        for livre in sorted(LIVRES):
            for numero, fichier in self.fichiers_pdf(livre).items():
                try:
                    res[cle_chant(livre, numero)] = self.signature_fichier(fichier)
                except OSError:
                    pass
        return res

    def ouvrir_pdf(self, livre, numero):
        """(taille, morceaux) ou None si absent."""
        fichier = self.fichiers_pdf(livre).get(int(numero))  # "007" -> 7, accepte aussi "007.pdf"
        if not fichier or not os.path.isfile(fichier):
            return None

        def morceaux():
            with open(fichier, "rb") as f:
                while bloc := f.read(256 * 1024):
                    yield bloc

        return os.path.getsize(fichier), morceaux()

    # Titres : gardés en mémoire, le serveur local est le seul à écrire le fichier.
    def titres(self):
        with self.verrou:
            if self._titres is None:
                try:
                    with open(self.chemin_titres(), encoding="utf-8") as f:
                        donnees = json.load(f)
                    self._titres = donnees if isinstance(donnees, dict) else {}
                except (OSError, ValueError):
                    self._titres = {}
            return dict(self._titres)

    def ajouter_titres(self, entrees):
        self.titres()
        with self.verrou:
            self._titres.update(entrees)
            ecrire_json_atomique(self.chemin_titres(), self._titres, prefixe=".titres-", indent=0, trier=True)

    def cultes(self):
        try:
            with open(self.chemin_cultes(), encoding="utf-8") as f:
                donnees = json.load(f)
            return donnees if isinstance(donnees, list) else []
        except (OSError, ValueError):
            return []

    def ecrire_cultes(self, cultes):
        ecrire_json_atomique(self.chemin_cultes(), cultes, prefixe=".cultes-", indent=1)


def ecrire_json_atomique(cible, objet, prefixe, indent, trier=False):
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(cible), prefix=prefixe, suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(objet, f, ensure_ascii=False, indent=indent, sort_keys=trier)
        os.replace(tmp, cible)
    except OSError:
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise


# ---------- Index des chants ----------
# Les titres sont extraits des PDF par le navigateur (PDF.js) puis renvoyés ici et
# gardés par le stockage, pour que la recherche soit instantanée sur tous les
# appareils. Une entrée est ignorée si le PDF a changé depuis (signature).


def construire_index(stockage):
    """[{"livre", "numero", "titre", "ton", "tons"}] pour tous les PDF disponibles.
    titre vaut null tant que le PDF n'a pas encore été indexé (ou a changé)."""
    pdfs = stockage.pdfs()
    titres = stockage.titres()
    chants = []
    for cle in sorted(pdfs, key=lambda c: (c.split("/")[0], int(c.split("/")[1]))):
        livre, numero = cle.split("/")
        connu = titres.get(cle)
        a_jour = isinstance(connu, dict) and connu.get("sig") == pdfs[cle] and connu.get("format") == FORMAT_TITRES
        chants.append({
            "livre": livre,
            "numero": int(numero),
            "titre": connu.get("titre", "") if a_jour else None,
            "ton": connu.get("ton", "") if a_jour else "",
            "tons": connu.get("tons", []) if a_jour else [],
        })
    return chants


def enregistrer_titres(stockage, entrees):
    """Enregistre [{"livre", "numero", "titre", "ton", "tons"}] envoyés par le navigateur."""
    pdfs = stockage.pdfs()
    nouveaux = {}
    for e in entrees[:500]:
        if not isinstance(e, dict) or e.get("livre") not in LIVRES:
            continue
        try:
            cle = cle_chant(e["livre"], e.get("numero"))
        except (TypeError, ValueError):
            continue
        if cle not in pdfs:
            continue
        tons = e.get("tons")
        nouveaux[cle] = {
            "titre": texte_court(e.get("titre"), 200),
            "ton": texte_court(e.get("ton"), 12),
            "tons": [texte_court(t, 12) for t in tons[:9] if isinstance(t, str)] if isinstance(tons, list) else [],
            "format": FORMAT_TITRES,
            "sig": pdfs[cle],
        }
    if nouveaux:
        stockage.ajouter_titres(nouveaux)
    return len(nouveaux)


# ---------- Cultes enregistrés ----------
# Programmes de culte nommés, partagés entre tous les appareils.


def lister_cultes(stockage):
    return sorted(stockage.cultes(), key=lambda c: c.get("date", ""), reverse=True)


def lire_chants(liste):
    chants = []
    for c in (liste if isinstance(liste, list) else [])[:100]:
        if not isinstance(c, dict) or c.get("livre") not in LIVRES:
            continue
        try:
            numero = int(c.get("numero"))
        except (TypeError, ValueError):
            continue
        if 1 <= numero <= 99999:
            chants.append({"livre": c["livre"], "numero": numero})
    return chants


def enregistrer_culte(stockage, donnees):
    """Enregistre {"nom", "chants": [{"livre", "numero"}]} ; remplace un culte du même nom."""
    nom = texte_court(donnees.get("nom"), 80)
    chants = lire_chants(donnees.get("chants"))
    if not nom or not chants:
        return None
    culte = {"id": uuid.uuid4().hex[:12], "nom": nom, "date": maintenant(), "chants": chants}
    with stockage.verrou:
        cultes = [c for c in stockage.cultes() if c.get("nom", "").casefold() != nom.casefold()]
        cultes.append(culte)
        stockage.ecrire_cultes(cultes[-MAX_CULTES:])
    return culte


def modifier_culte(stockage, ident, donnees):
    """Renomme un culte ({"nom"}) et/ou remplace ses chants ({"chants"}).
    Renvoie le culte, None s'il n'existe pas, "invalide" ou "conflit" (nom déjà pris)."""
    nom = texte_court(donnees.get("nom"), 80) if "nom" in donnees else None
    chants = lire_chants(donnees.get("chants")) if "chants" in donnees else None
    if nom == "" or chants == []:
        return "invalide"
    with stockage.verrou:
        cultes = stockage.cultes()
        culte = next((c for c in cultes if c.get("id") == ident), None)
        if not culte:
            return None
        if nom is not None:
            if any(c is not culte and c.get("nom", "").casefold() == nom.casefold() for c in cultes):
                return "conflit"
            culte["nom"] = nom
        if chants is not None:
            culte["chants"] = chants
            culte["date"] = maintenant()
        stockage.ecrire_cultes(cultes)
    return culte


def supprimer_culte(stockage, ident):
    with stockage.verrou:
        cultes = stockage.cultes()
        restants = [c for c in cultes if c.get("id") != ident]
        if len(restants) == len(cultes):
            return False
        stockage.ecrire_cultes(restants)
    return True


# ---------- Code d'accès ----------

COOKIE = "tiona_acces"
DUREE_COOKIE = 400 * 24 * 3600  # maximum accepté par les navigateurs


def code_acces():
    return os.environ.get("TIONA_CODE", "").strip()


def jeton_attendu(code):
    return hmac.new(code.encode("utf-8"), b"tiona-acces-v1", hashlib.sha256).hexdigest()


def lire_cookie(entete, nom):
    for morceau in (entete or "").split(";"):
        k, _, v = morceau.strip().partition("=")
        if k == nom:
            return v
    return ""


# ---------- Gestionnaire HTTP ----------


class GestionnaireApi:
    """Mixin pour un BaseHTTPRequestHandler : sert /api/... et /pdf/....

    La classe finale définit `stockage` et, pour tout autre chemin, `get_autre()`.
    """

    stockage = None
    https = False  # cookie « Secure »

    # -- utilitaires --

    def chemin(self):
        parties = urlsplit(self.path)
        # Sur Vercel, vercel.json réécrit /api/... et /pdf/... vers /api/index?chemin=...
        if parties.path.rstrip("/") in ("/api/index", "/api"):
            return parse_qs(parties.query).get("chemin", [""])[0]
        return parties.path

    def envoyer_json(self, objet, statut=200, entetes=()):
        corps = json.dumps(objet, ensure_ascii=False).encode("utf-8")
        self.send_response(statut)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corps)))
        self.send_header("Cache-Control", "no-cache")
        for k, v in entetes:
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(corps)

    def erreur(self, statut, message=""):
        self.envoyer_json({"erreur": message or str(statut)}, statut)

    def lire_json(self):
        """Corps JSON de la requête, ou None (erreur déjà envoyée)."""
        try:
            taille = int(self.headers.get("Content-Length", 0))
        except ValueError:
            self.erreur(400)
            return None
        if taille <= 0 or taille > 512 * 1024:
            self.erreur(413 if taille > 0 else 400)
            return None
        try:
            donnees = json.loads(self.rfile.read(taille).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self.erreur(400)
            return None
        if not isinstance(donnees, dict):
            self.erreur(400)
            return None
        return donnees

    def connecte(self):
        code = code_acces()
        if not code:
            return True
        return hmac.compare_digest(lire_cookie(self.headers.get("Cookie"), COOKIE), jeton_attendu(code))

    def autorise(self):
        """Vrai si la requête peut continuer ; sinon 401 déjà envoyé."""
        if self.connecte():
            return True
        self.erreur(401, "Code d'accès requis")
        return False

    # -- routes --

    def do_GET(self):
        chemin = self.chemin()
        if chemin == "/api/session":
            return self.envoyer_json({"protege": bool(code_acces()), "connecte": self.connecte()})
        m = ROUTE_PDF.match(chemin)
        if m or chemin.startswith(("/api/", "/pdf/")) or chemin in ("/api", "/pdf"):
            if not self.autorise():
                return None
            try:
                if m:
                    return self.envoyer_pdf(m.group(1), m.group(2))
                if chemin == "/api/chants":
                    return self.envoyer_json({"chants": construire_index(self.stockage)})
                if chemin == "/api/cultes":
                    return self.envoyer_json({"cultes": lister_cultes(self.stockage)})
            except OSError as e:
                self.log_message("Stockage : %s", e)
                return self.erreur(502, "Stockage injoignable")
            return self.erreur(404)
        return self.get_autre()

    def get_autre(self):
        return self.erreur(404)

    def do_POST(self):
        chemin = self.chemin()
        if chemin == "/api/connexion":
            return self.connexion()
        if not self.autorise():
            return None
        if chemin not in ("/api/cultes", "/api/titres"):
            return self.erreur(404)
        donnees = self.lire_json()
        if donnees is None:
            return None
        try:
            if chemin == "/api/cultes":
                culte = enregistrer_culte(self.stockage, donnees)
                if not culte:
                    return self.erreur(400)
                return self.envoyer_json({"culte": culte, "cultes": lister_cultes(self.stockage)})
            entrees = donnees.get("titres")
            if not isinstance(entrees, list):
                return self.erreur(400)
            return self.envoyer_json({"enregistres": enregistrer_titres(self.stockage, entrees)})
        except OSError as e:
            self.log_message("Stockage : %s", e)
            return self.erreur(500, "Écriture impossible")

    def do_PATCH(self):
        m = ROUTE_CULTE.match(self.chemin())
        if not m:
            return self.erreur(404)
        if not self.autorise():
            return None
        donnees = self.lire_json()
        if donnees is None:
            return None
        try:
            culte = modifier_culte(self.stockage, m.group(1), donnees)
        except OSError as e:
            self.log_message("Stockage : %s", e)
            return self.erreur(500, "Écriture impossible")
        if culte is None:
            return self.erreur(404)
        if culte == "invalide":
            return self.erreur(400)
        if culte == "conflit":
            return self.erreur(409, "Nom déjà utilisé")
        return self.envoyer_json({"culte": culte, "cultes": lister_cultes(self.stockage)})

    def do_DELETE(self):
        m = ROUTE_CULTE.match(self.chemin())
        if not m:
            return self.erreur(404)
        if not self.autorise():
            return None
        try:
            if not supprimer_culte(self.stockage, m.group(1)):
                return self.erreur(404)
        except OSError as e:
            self.log_message("Stockage : %s", e)
            return self.erreur(500, "Écriture impossible")
        return self.envoyer_json({"cultes": lister_cultes(self.stockage)})

    def connexion(self):
        code = code_acces()
        donnees = self.lire_json()
        if donnees is None:
            return None
        if not code:
            return self.envoyer_json({"connecte": True})
        propose = texte_court(donnees.get("code"), 200)
        if not hmac.compare_digest(jeton_attendu(propose), jeton_attendu(code)):
            time.sleep(1)  # freine les essais en rafale
            return self.erreur(403, "Code incorrect")
        cookie = f"{COOKIE}={jeton_attendu(code)}; Path=/; Max-Age={DUREE_COOKIE}; HttpOnly; SameSite=Lax"
        if self.https:
            cookie += "; Secure"
        return self.envoyer_json({"connecte": True}, entetes=[("Set-Cookie", cookie)])

    def ouvrir_pdf(self, livre, numero):
        return self.stockage.ouvrir_pdf(livre, numero)

    def envoyer_pdf(self, livre, numero):
        if livre not in LIVRES:
            return self.erreur(404)
        pdf = self.ouvrir_pdf(livre, int(numero))
        if pdf is None:
            return self.erreur(404, "PDF introuvable")
        taille, morceaux = pdf
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(taille))
        # Le service worker garde les PDF ouverts : le navigateur, lui, revalide toujours.
        self.send_header("Cache-Control", "private, no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        for bloc in morceaux:
            self.wfile.write(bloc)
