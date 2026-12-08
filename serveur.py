"""
Serveur local de la webapp Tiona.

Lance-le sur le PC, puis ouvre l'adresse affichée sur le téléphone ou la
tablette (ils doivent être sur le même Wi-Fi que le PC).

Usage :
    python serveur.py                  -> ../tiona (à côté du repo), port 8000
    python serveur.py "D:\\autre\\tiona" -> autre dossier
    python serveur.py "C:\\...\\tiona" 8080

HTTPS (nécessaire pour le mode hors ligne, voir README) : si cert.pem et
cle.pem sont présents à côté de ce script, le serveur passe en https://.
"""
import json
import os
import re
import socket
import ssl
import sys
import tempfile
import threading
import uuid
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

LIVRES = {"antema", "ff", "ffpm", "tsanta"}
ICI = os.path.dirname(os.path.abspath(__file__))
# Interface React compilée (cd web && npm run build).
APP = os.path.join(ICI, "web", "dist")
# Par défaut : le dossier "tiona" à côté du repo (SZM_Nice/tiona).
DOSSIER_PAR_DEFAUT = os.path.normpath(os.path.join(ICI, "..", "tiona"))
TIONA = sys.argv[1] if len(sys.argv) > 1 else DOSSIER_PAR_DEFAUT
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8000
CERT = os.path.join(ICI, "cert.pem")
CLE = os.path.join(ICI, "cle.pem")

ROUTE_PDF = re.compile(r"^/pdf/([a-z]+)/(\d{1,5})\.pdf$")
NOM_PDF = re.compile(r"^0*(\d{1,5})\.pdf$", re.IGNORECASE)

# ---------- Index des chants ----------
# Les titres sont extraits des PDF par le navigateur (PDF.js, déjà fourni) puis
# renvoyés ici et mis en cache dans un fichier JSON, pour que la recherche soit
# instantanée sur tous les appareils. Le cache est invalidé si un PDF change.
FICHIER_TITRES = "titres.json"
VERROU = threading.Lock()
_titres = None  # {"ffpm/12": {"titre": ..., "ton": ..., "tons": [...], "sig": "taille-mtime"}}
# Version du format d'extraction : une entrée d'une version plus ancienne est relue
# par la webapp (2 : tonalité de chaque version « (1) », « (2) » du chant).
FORMAT_TITRES = 2


def chemin_cache():
    """titres.json dans le dossier tiona, ou à côté du serveur si impossible."""
    if os.path.isdir(TIONA) and os.access(TIONA, os.W_OK):
        return os.path.join(TIONA, FICHIER_TITRES)
    return os.path.join(ICI, FICHIER_TITRES)


def charger_titres():
    global _titres
    if _titres is None:
        try:
            with open(chemin_cache(), encoding="utf-8") as f:
                donnees = json.load(f)
            _titres = donnees if isinstance(donnees, dict) else {}
        except (OSError, ValueError):
            _titres = {}
    return _titres


def sauver_titres():
    cible = chemin_cache()
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(cible), prefix=".titres-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(_titres, f, ensure_ascii=False, indent=0, sort_keys=True)
        os.replace(tmp, cible)
    except OSError:
        try:
            os.remove(tmp)
        except OSError:
            pass


def signature(fichier):
    st = os.stat(fichier)
    return f"{st.st_size}-{int(st.st_mtime)}"


def lister_pdf(livre):
    """{numéro: chemin} des PDF présents dans tiona/<livre>/."""
    d = os.path.join(TIONA, livre)
    trouves = {}
    if not os.path.isdir(d):
        return trouves
    for nom in os.listdir(d):
        m = NOM_PDF.match(nom)
        if m:
            trouves.setdefault(int(m.group(1)), os.path.join(d, nom))
    return trouves


def construire_index():
    """[{"livre", "numero", "titre", "ton"}] pour tous les PDF disponibles.
    titre vaut null tant que le PDF n'a pas encore été indexé (ou a changé)."""
    chants = []
    with VERROU:
        titres = charger_titres()
        for livre in sorted(LIVRES):
            for numero, fichier in sorted(lister_pdf(livre).items()):
                connu = titres.get(f"{livre}/{numero}")
                try:
                    a_jour = (
                        connu
                        and connu.get("sig") == signature(fichier)
                        and connu.get("format") == FORMAT_TITRES
                    )
                except OSError:
                    continue
                chants.append({
                    "livre": livre,
                    "numero": numero,
                    "titre": connu.get("titre", "") if a_jour else None,
                    "ton": connu.get("ton", "") if a_jour else "",
                    "tons": connu.get("tons", []) if a_jour else [],
                })
    return chants


def texte_court(valeur, maxi):
    if not isinstance(valeur, str):
        return ""
    return " ".join(valeur.split())[:maxi]


def enregistrer_titres(entrees):
    """Enregistre [{"livre", "numero", "titre", "ton"}] envoyés par le navigateur."""
    n = 0
    listes = {}
    with VERROU:
        titres = charger_titres()
        for e in entrees[:500]:
            if not isinstance(e, dict):
                continue
            livre = e.get("livre")
            try:
                numero = int(e.get("numero"))
            except (TypeError, ValueError):
                continue
            if livre not in LIVRES:
                continue
            if livre not in listes:
                listes[livre] = lister_pdf(livre)
            fichier = listes[livre].get(numero)
            if not fichier:
                continue
            titres[f"{livre}/{numero}"] = {
                "titre": texte_court(e.get("titre"), 200),
                "ton": texte_court(e.get("ton"), 12),
                "tons": [texte_court(t, 12) for t in (e.get("tons") or [])[:9] if isinstance(t, str)]
                if isinstance(e.get("tons"), list) else [],
                "format": FORMAT_TITRES,
                "sig": signature(fichier),
            }
            n += 1
        if n:
            sauver_titres()
    return n


# ---------- Cultes enregistrés ----------
# Programmes de culte nommés, partagés entre tous les appareils, dans tiona/cultes.json.
FICHIER_CULTES = "cultes.json"
ROUTE_CULTE = re.compile(r"^/api/cultes/([a-z0-9-]{1,40})$")
MAX_CULTES = 500


def chemin_cultes():
    return os.path.join(os.path.dirname(chemin_cache()), FICHIER_CULTES)


def lire_cultes():
    try:
        with open(chemin_cultes(), encoding="utf-8") as f:
            donnees = json.load(f)
        return donnees if isinstance(donnees, list) else []
    except (OSError, ValueError):
        return []


def ecrire_json(cible, objet):
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(cible), prefix=".cultes-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(objet, f, ensure_ascii=False, indent=1)
        os.replace(tmp, cible)
    except OSError:
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise


def lister_cultes():
    with VERROU:
        cultes = lire_cultes()
    return sorted(cultes, key=lambda c: c.get("date", ""), reverse=True)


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


def enregistrer_culte(donnees):
    """Enregistre {"nom", "chants": [{"livre", "numero"}]} ; remplace un culte du même nom."""
    nom = texte_court(donnees.get("nom"), 80)
    chants = lire_chants(donnees.get("chants"))
    if not nom or not chants:
        return None
    culte = {
        "id": uuid.uuid4().hex[:12],
        "nom": nom,
        "date": datetime.now().isoformat(timespec="seconds"),
        "chants": chants,
    }
    with VERROU:
        cultes = [c for c in lire_cultes() if c.get("nom", "").casefold() != nom.casefold()]
        cultes.append(culte)
        ecrire_json(chemin_cultes(), cultes[-MAX_CULTES:])
    return culte


def modifier_culte(ident, donnees):
    """Renomme un culte ({"nom"}) et/ou remplace ses chants ({"chants"}).
    Renvoie le culte, None s'il n'existe pas, ou "conflit" si le nom est déjà pris."""
    nom = texte_court(donnees.get("nom"), 80) if "nom" in donnees else None
    chants = lire_chants(donnees.get("chants")) if "chants" in donnees else None
    if nom == "" or chants == []:
        return "invalide"
    with VERROU:
        cultes = lire_cultes()
        culte = next((c for c in cultes if c.get("id") == ident), None)
        if not culte:
            return None
        if nom is not None:
            if any(c is not culte and c.get("nom", "").casefold() == nom.casefold() for c in cultes):
                return "conflit"
            culte["nom"] = nom
        if chants is not None:
            culte["chants"] = chants
            culte["date"] = datetime.now().isoformat(timespec="seconds")
        ecrire_json(chemin_cultes(), cultes)
    return culte


def supprimer_culte(ident):
    with VERROU:
        cultes = lire_cultes()
        restants = [c for c in cultes if c.get("id") != ident]
        if len(restants) == len(cultes):
            return False
        ecrire_json(chemin_cultes(), restants)
    return True


class Gestionnaire(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".js": "text/javascript",
        ".html": "text/html; charset=utf-8",
        ".webmanifest": "application/manifest+json",
        ".pdf": "application/pdf",
        ".bcmap": "application/octet-stream",
        ".pfb": "application/octet-stream",
        ".ttf": "font/ttf",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=APP, **kwargs)

    def do_GET(self):
        chemin = self.path.split("?", 1)[0]
        m = ROUTE_PDF.match(chemin)
        if m:
            return self.envoyer_pdf(m.group(1), m.group(2))
        if chemin == "/api/chants":
            return self.envoyer_json({"chants": construire_index()})
        if chemin == "/api/cultes":
            return self.envoyer_json({"cultes": lister_cultes()})
        if chemin.startswith("/pdf/"):
            return self.send_error(404)
        # Ne jamais servir le script lui-même ni les fichiers cachés.
        # Ni les certificats / clés HTTPS.
        if chemin.endswith((".py", ".pem", ".bat")) or "/." in chemin:
            return self.send_error(404)
        return super().do_GET()

    def lire_json(self):
        """Corps JSON de la requête, ou None (erreur déjà envoyée)."""
        try:
            taille = int(self.headers.get("Content-Length", 0))
        except ValueError:
            self.send_error(400)
            return None
        if taille <= 0 or taille > 512 * 1024:
            self.send_error(413 if taille > 0 else 400)
            return None
        try:
            donnees = json.loads(self.rfile.read(taille).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self.send_error(400)
            return None
        if not isinstance(donnees, dict):
            self.send_error(400)
            return None
        return donnees

    def do_PATCH(self):
        m = ROUTE_CULTE.match(self.path.split("?", 1)[0])
        if not m:
            return self.send_error(404)
        donnees = self.lire_json()
        if donnees is None:
            return None
        try:
            culte = modifier_culte(m.group(1), donnees)
        except OSError:
            return self.send_error(500, "Écriture impossible")
        if culte is None:
            return self.send_error(404)
        if culte == "invalide":
            return self.send_error(400)
        if culte == "conflit":
            return self.send_error(409, "Nom déjà utilisé")
        return self.envoyer_json({"culte": culte, "cultes": lister_cultes()})

    def do_DELETE(self):
        m = ROUTE_CULTE.match(self.path.split("?", 1)[0])
        if not m:
            return self.send_error(404)
        try:
            if not supprimer_culte(m.group(1)):
                return self.send_error(404)
        except OSError:
            return self.send_error(500, "Écriture impossible")
        return self.envoyer_json({"cultes": lister_cultes()})

    def do_POST(self):
        chemin = self.path.split("?", 1)[0]
        if chemin == "/api/cultes":
            donnees = self.lire_json()
            if donnees is None:
                return None
            try:
                culte = enregistrer_culte(donnees)
            except OSError:
                return self.send_error(500, "Écriture impossible")
            if not culte:
                return self.send_error(400)
            return self.envoyer_json({"culte": culte, "cultes": lister_cultes()})
        if chemin != "/api/titres":
            return self.send_error(404)
        donnees = self.lire_json()
        if donnees is None:
            return None
        try:
            entrees = donnees["titres"]
            if not isinstance(entrees, list):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        return self.envoyer_json({"enregistres": enregistrer_titres(entrees)})

    def envoyer_json(self, objet):
        corps = json.dumps(objet, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def envoyer_pdf(self, livre, numero):
        if livre not in LIVRES:
            return self.send_error(404)
        fichier = lister_pdf(livre).get(int(numero))  # "007" -> 7, accepte aussi "007.pdf"
        if not fichier or not os.path.isfile(fichier):
            return self.send_error(404, "PDF introuvable")
        taille = os.path.getsize(fichier)
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(taille))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        with open(fichier, "rb") as f:
            while bloc := f.read(256 * 1024):
                self.wfile.write(bloc)

    def end_headers(self):
        if not self.path.startswith("/pdf/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("  %s\n" % (fmt % args))


def ip_locale():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))  # aucun paquet envoyé, sert juste à choisir l'interface
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


if __name__ == "__main__":
    if not os.path.isfile(os.path.join(APP, "index.html")):
        print(f"ATTENTION : interface introuvable -> {APP}")
        print("  La compiler avec :  cd web && npm install && npm run build")
    if not os.path.isdir(TIONA):
        print(f"ATTENTION : dossier introuvable -> {TIONA}")
    else:
        for livre in sorted(LIVRES):
            d = os.path.join(TIONA, livre)
            n = len(lister_pdf(livre))
            print(f"  {livre:<7} {n} PDF" + ("" if os.path.isdir(d) else "  (dossier absent)"))
        index = construire_index()
        manquants = sum(1 for c in index if c["titre"] is None)
        print(f"  Titres : {len(index) - manquants}/{len(index)} indexés ({chemin_cache()})")
        if manquants:
            print("  Les titres manquants seront extraits par la webapp à la première ouverture.")
    serveur = ThreadingHTTPServer(("0.0.0.0", PORT), Gestionnaire)
    schema = "http"
    if os.path.isfile(CERT) and os.path.isfile(CLE):
        contexte = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        contexte.load_cert_chain(CERT, CLE)
        serveur.socket = contexte.wrap_socket(serveur.socket, server_side=True)
        schema = "https"
    print()
    print("  Webapp prête. Sur le téléphone / la tablette (même Wi-Fi), ouvrir :")
    print(f"     {schema}://{ip_locale()}:{PORT}")
    if schema == "http":
        print("  (http : pas de mode hors ligne ni d'installation, voir README)")
    print()
    print("  Laisser cette fenêtre ouverte. Ctrl+C pour arrêter.")
    try:
        serveur.serve_forever()
    except KeyboardInterrupt:
        pass
