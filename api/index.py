"""
Fonction Vercel de Tiona : toutes les routes /api/... et /pdf/... y arrivent
(voir vercel.json). L'interface (web/dist) est servie directement par Vercel.
"""
import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from stockage_vercel import StockageVercel  # noqa: E402
from tiona_api import GestionnaireApi  # noqa: E402

_stockage = None


class handler(GestionnaireApi, BaseHTTPRequestHandler):
    https = True

    def ouvrir_pdf(self, livre, numero):
        return self.stockage.ouvrir_pdf(livre, numero, entetes={k.lower(): v for k, v in self.headers.items()})

    @property
    def stockage(self):
        global _stockage
        if _stockage is None:
            _stockage = StockageVercel()
        return _stockage
