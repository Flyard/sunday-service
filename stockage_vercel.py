"""
Stockage de Tiona en ligne : PDF dans Vercel Blob (store privé), index des PDF,
titres et cultes dans Redis (Upstash, via l'API REST, bibliothèque standard).

Clés Redis :
    tiona:pdfs    hash  "livre/numéro" -> empreinte MD5 du PDF (écrit par outils/envoyer_pdf.py)
    tiona:titres  hash  "livre/numéro" -> JSON {"titre", "ton", "tons", "format", "sig"}
    tiona:cultes  texte JSON [culte, ...]

PDF dans Blob : pdf/<livre>/<numéro>.pdf (numéro sans zéros devant).

Variables d'environnement :
    KV_REST_API_URL / KV_REST_API_TOKEN (ou UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN)
    Blob : ajoutées par Vercel en connectant le store au projet (BLOB_STORE_ID + OIDC),
           ou BLOB_READ_WRITE_TOKEN (script d'envoi des PDF, sur le PC).
"""
import contextvars
import json
import os
import threading
from concurrent.futures import ThreadPoolExecutor
import urllib.error
import urllib.request

CLE_PDFS = "tiona:pdfs"
CLE_TITRES = "tiona:titres"
CLE_CULTES = "tiona:cultes"


def chemin_blob(livre, numero):
    return f"pdf/{livre}/{int(numero)}.pdf"


class ErreurRedis(OSError):
    pass


class Redis:
    """Client minimal pour l'API REST d'Upstash Redis."""

    def __init__(self, url=None, jeton=None):
        self.url = (url or os.environ.get("KV_REST_API_URL") or os.environ.get("UPSTASH_REDIS_REST_URL") or "").rstrip("/")
        self.jeton = jeton or os.environ.get("KV_REST_API_TOKEN") or os.environ.get("UPSTASH_REDIS_REST_TOKEN") or ""
        if not self.url or not self.jeton:
            raise ErreurRedis(
                "Base Redis non configurée : KV_REST_API_URL et KV_REST_API_TOKEN manquants "
                "(connecter la base Upstash au projet Vercel)"
            )

    def __call__(self, *commande):
        corps = json.dumps([str(x) for x in commande]).encode("utf-8")
        req = urllib.request.Request(
            self.url,
            data=corps,
            headers={"Authorization": f"Bearer {self.jeton}", "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as rep:
                donnees = json.loads(rep.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            try:
                detail = json.loads(e.read().decode("utf-8")).get("error", "")
            except ValueError:
                detail = ""
            raise ErreurRedis(f"Redis {e.code} {detail}".strip()) from None
        except (urllib.error.URLError, TimeoutError, ValueError) as e:
            raise ErreurRedis(f"Redis injoignable : {e}") from None
        if "error" in donnees:
            raise ErreurRedis(f"Redis : {donnees['error']}")
        return donnees.get("result")

    def hgetall(self, cle):
        plat = self("HGETALL", cle) or []
        return dict(zip(plat[0::2], plat[1::2]))

    def hset(self, cle, valeurs):
        if not valeurs:
            return 0
        args = []
        for k, v in valeurs.items():
            args += [k, v]
        return self("HSET", cle, *args)


class StockageVercel:
    def __init__(self, redis=None):
        self.redis = redis or Redis()
        # Une instance de fonction traite une requête à la fois ; le verrou ne
        # protège que ce cas (les écritures sont rares : quelques cultes par semaine).
        self.verrou = threading.Lock()

    def pdfs(self):
        return self.redis.hgetall(CLE_PDFS)

    def ouvrir_pdf(self, livre, numero, entetes=None):
        """entetes : en-têtes de la requête, dont le jeton OIDC (x-vercel-oidc-token)
        que Vercel fournit à la fonction pour lire le store Blob connecté au projet."""
        from vercel.blob import sync as blob
        from vercel.headers import set_headers

        def lire():
            set_headers(entetes)
            return blob.get_blob(chemin_blob(livre, numero), access="private")

        try:
            # API synchrone du SDK dans un fil à part : elle refuse de tourner
            # dans une boucle asyncio, que l'environnement Vercel peut utiliser.
            with ThreadPoolExecutor(1) as fil:
                res = fil.submit(contextvars.copy_context().run, lire).result()
        except blob.BlobNotFoundError:
            return None
        except Exception as e:  # identifiants, réseau, store suspendu...
            raise OSError(f"Blob : {e}") from None
        return len(res.body), [res.body]

    def titres(self):
        res = {}
        for cle, valeur in self.redis.hgetall(CLE_TITRES).items():
            try:
                res[cle] = json.loads(valeur)
            except ValueError:
                pass
        return res

    def ajouter_titres(self, entrees):
        self.redis.hset(CLE_TITRES, {k: json.dumps(v, ensure_ascii=False) for k, v in entrees.items()})

    def cultes(self):
        valeur = self.redis("GET", CLE_CULTES)
        if not valeur:
            return []
        try:
            donnees = json.loads(valeur)
        except ValueError:
            return []
        return donnees if isinstance(donnees, list) else []

    def ecrire_cultes(self, cultes):
        self.redis("SET", CLE_CULTES, json.dumps(cultes, ensure_ascii=False))
