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
_titres = None  # {"ffpm/12": {"titre": ..., "ton": ..., "sig": "taille-mtime"}}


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
                    a_jour = connu and connu.get("sig") == signature(fichier)
                except OSError:
                    continue
                chants.append({
                    "livre": livre,
                    "numero": numero,
                    "titre": connu.get("titre", "") if a_jour else None,
                    "ton": connu.get("ton", "") if a_jour else "",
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
                "sig": signature(fichier),
            }
            n += 1
        if n:
            sauver_titres()
    return n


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
        if chemin.startswith("/pdf/"):
            return self.send_error(404)
        # Ne jamais servir le script lui-même ni les fichiers cachés.
        # Ni les certificats / clés HTTPS.
        if chemin.endswith((".py", ".pem", ".bat")) or "/." in chemin:
            return self.send_error(404)
        return super().do_GET()

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/api/titres":
            return self.send_error(404)
        try:
            taille = int(self.headers.get("Content-Length", 0))
        except ValueError:
            return self.send_error(400)
        if taille <= 0 or taille > 512 * 1024:
            return self.send_error(413 if taille > 0 else 400)
        try:
            donnees = json.loads(self.rfile.read(taille).decode("utf-8"))
            entrees = donnees["titres"]
            if not isinstance(entrees, list):
                raise ValueError
        except (ValueError, KeyError, TypeError, UnicodeDecodeError):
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
