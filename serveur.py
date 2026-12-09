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

La même API tourne en ligne sur Vercel (api/index.py) : voir DEPLOIEMENT.md.
"""
import os
import socket
import ssl
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from tiona_api import LIVRES, GestionnaireApi, StockageLocal, construire_index

ICI = os.path.dirname(os.path.abspath(__file__))
# Interface React compilée (cd web && npm run build).
APP = os.path.join(ICI, "web", "dist")
# Par défaut : le dossier "tiona" à côté du repo (SZM_Nice/tiona).
DOSSIER_PAR_DEFAUT = os.path.normpath(os.path.join(ICI, "..", "tiona"))
CERT = os.path.join(ICI, "cert.pem")
CLE = os.path.join(ICI, "cle.pem")


class Gestionnaire(GestionnaireApi, SimpleHTTPRequestHandler):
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

    def get_autre(self):
        """Fichiers de l'interface (web/dist)."""
        chemin = self.chemin()
        # Ne jamais servir les fichiers cachés, ni les certificats / clés HTTPS.
        if chemin.endswith((".py", ".pem", ".bat")) or "/." in chemin:
            return self.send_error(404)
        return SimpleHTTPRequestHandler.do_GET(self)

    def end_headers(self):
        if not self.path.startswith(("/pdf/", "/api/")):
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


def main():
    tiona = sys.argv[1] if len(sys.argv) > 1 else DOSSIER_PAR_DEFAUT
    port = int(sys.argv[2]) if len(sys.argv) > 2 else 8000
    stockage = StockageLocal(tiona, secours=ICI)
    Gestionnaire.stockage = stockage

    if not os.path.isfile(os.path.join(APP, "index.html")):
        print(f"ATTENTION : interface introuvable -> {APP}")
        print("  La compiler avec :  cd web && npm install && npm run build")
    if not os.path.isdir(tiona):
        print(f"ATTENTION : dossier introuvable -> {tiona}")
    else:
        for livre in sorted(LIVRES):
            d = os.path.join(tiona, livre)
            n = len(stockage.fichiers_pdf(livre))
            print(f"  {livre:<7} {n} PDF" + ("" if os.path.isdir(d) else "  (dossier absent)"))
        index = construire_index(stockage)
        manquants = sum(1 for c in index if c["titre"] is None)
        print(f"  Titres : {len(index) - manquants}/{len(index)} indexés ({stockage.chemin_titres()})")
        if manquants:
            print("  Les titres manquants seront extraits par la webapp à la première ouverture.")

    serveur = ThreadingHTTPServer(("0.0.0.0", port), Gestionnaire)
    schema = "http"
    if os.path.isfile(CERT) and os.path.isfile(CLE):
        contexte = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        contexte.load_cert_chain(CERT, CLE)
        serveur.socket = contexte.wrap_socket(serveur.socket, server_side=True)
        schema = "https"
        Gestionnaire.https = True
    print()
    print("  Webapp prête. Sur le téléphone / la tablette (même Wi-Fi), ouvrir :")
    print(f"     {schema}://{ip_locale()}:{port}")
    if schema == "http":
        print("  (http : pas de mode hors ligne ni d'installation, voir README)")
    print()
    print("  Laisser cette fenêtre ouverte. Ctrl+C pour arrêter.")
    try:
        serveur.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
