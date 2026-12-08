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
import os
import re
import socket
import ssl
import sys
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
        if chemin.startswith("/pdf/"):
            return self.send_error(404)
        # Ne jamais servir le script lui-même ni les fichiers cachés.
        # Ni les certificats / clés HTTPS.
        if chemin.endswith((".py", ".pem", ".bat")) or "/." in chemin:
            return self.send_error(404)
        return super().do_GET()

    def envoyer_pdf(self, livre, numero):
        if livre not in LIVRES:
            return self.send_error(404)
        numero = str(int(numero))  # "007" -> "7"
        fichier = os.path.join(TIONA, livre, f"{numero}.pdf")
        if not os.path.isfile(fichier):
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
            n = len([f for f in os.listdir(d) if f.lower().endswith(".pdf")]) if os.path.isdir(d) else 0
            print(f"  {livre:<7} {n} PDF" + ("" if os.path.isdir(d) else "  (dossier absent)"))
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
