"""
Envoie les PDF du dossier tiona/ vers Vercel Blob (store privé) et met à jour
l'index en ligne (Redis). À lancer sur le PC, depuis le dossier du repo :

    pip install -r requirements.txt
    python outils/envoyer_pdf.py                    -> ../tiona
    python outils/envoyer_pdf.py "D:\\autre\\tiona"
    python outils/envoyer_pdf.py --essai            -> montre ce qui serait envoyé, sans rien envoyer

Seuls les PDF nouveaux ou modifiés sont envoyés (comparaison par empreinte MD5) :
on peut relancer le script autant de fois qu'on veut.

Plan gratuit Vercel (Hobby) : 2 000 envois (« Advanced Operations ») par mois,
au-delà Blob est bloqué 30 jours. Le script s'arrête donc à --max envois
(1 800 par défaut) ; relancer le mois suivant pour envoyer le reste.

Options :
    --max N        nombre maximum d'envois pour ce lancement (défaut 1800)
    --supprimer    retire aussi en ligne les PDF absents du dossier local
    --essai        n'envoie rien, affiche seulement le bilan

Au premier lancement, les titres déjà extraits (tiona/titres.json) et les cultes
enregistrés (tiona/cultes.json) sont aussi recopiés en ligne.

Identifiants (voir DEPLOIEMENT.md, étape 6), au choix :
    - .env.local créé par `vercel env pull .env.local --environment=production`
      (Vercel CLI, après `vercel link`) : BLOB_STORE_ID, VERCEL_OIDC_TOKEN, KV_REST_API_*
    - .env.vercel écrit à la main : BLOB_READ_WRITE_TOKEN, KV_REST_API_URL, KV_REST_API_TOKEN
Ces fichiers ne sont jamais commités.
"""
import argparse
import hashlib
import json
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
sys.path.insert(0, RACINE)

from stockage_vercel import CLE_CULTES, CLE_PDFS, CLE_TITRES, Redis, chemin_blob  # noqa: E402
from tiona_api import FORMAT_TITRES, LIVRES, StockageLocal, cle_chant  # noqa: E402

# Une fonction Vercel ne peut pas renvoyer plus de 4,5 Mo.
TAILLE_MAX = 4_400_000
QUOTA_STOCKAGE = 1_000_000_000  # 1 Go inclus dans le plan Hobby
MASQUEES = set()


def charger_env():
    for nom in (".env.vercel", ".env.local", ".env"):
        chemin = os.path.join(RACINE, nom)
        if not os.path.isfile(chemin):
            continue
        with open(chemin, encoding="utf-8-sig") as f:
            for ligne in f:
                ligne = ligne.strip()
                if not ligne or ligne.startswith("#") or "=" not in ligne:
                    continue
                k, v = ligne.split("=", 1)
                k = k.strip().removeprefix("export ").strip()
                v = v.strip().strip('"').strip("'")
                if v == "[SENSITIVE]":
                    # `vercel env pull` ne donne pas la valeur des variables sensibles.
                    MASQUEES.add(k)
                    continue
                os.environ.setdefault(k, v)


def md5(chemin):
    h = hashlib.md5()
    with open(chemin, "rb") as f:
        while bloc := f.read(1024 * 1024):
            h.update(bloc)
    return h.hexdigest()


def main():
    p = argparse.ArgumentParser(description="Envoie les PDF de tiona/ vers Vercel Blob.")
    p.add_argument("dossier", nargs="?", default=os.path.normpath(os.path.join(RACINE, "..", "tiona")))
    p.add_argument("--max", type=int, default=1800)
    p.add_argument("--supprimer", action="store_true")
    p.add_argument("--essai", action="store_true")
    args = p.parse_args()

    charger_env()
    if not os.path.isdir(args.dossier):
        sys.exit(f"Dossier introuvable : {args.dossier}")
    oidc = os.environ.get("BLOB_STORE_ID") and os.environ.get("VERCEL_OIDC_TOKEN")
    if not os.environ.get("BLOB_READ_WRITE_TOKEN") and not oidc:
        sys.exit(
            "Identifiants Blob manquants : lancer `vercel env pull .env.local --environment=production`\n"
            "ou mettre BLOB_READ_WRITE_TOKEN dans .env.vercel (voir DEPLOIEMENT.md, étape 6)."
        )
    manquantes = [
        k for k in ("KV_REST_API_URL", "KV_REST_API_TOKEN")
        if not os.environ.get(k) and not os.environ.get(k.replace("KV_REST_API", "UPSTASH_REDIS_REST"))
    ]
    if manquantes:
        raison = " (marquées sensibles : `vercel env pull` n'en donne pas la valeur)" if MASQUEES & set(manquantes) else ""
        sys.exit(
            f"Variables Redis manquantes{raison} : {', '.join(manquantes)}.\n"
            "Les copier depuis Vercel (Storage > base Upstash > .env.local > Show secret)\n"
            "dans un fichier .env.vercel à la racine du repo, une par ligne : NOM=valeur."
        )
    redis = Redis()

    local = StockageLocal(args.dossier, secours=args.dossier)
    print(f"Dossier : {args.dossier}")
    fichiers = {}  # "livre/numéro" -> chemin
    for livre in sorted(LIVRES):
        trouves = local.fichiers_pdf(livre)
        print(f"  {livre:<7} {len(trouves)} PDF")
        for numero, chemin in trouves.items():
            fichiers[cle_chant(livre, numero)] = chemin

    en_ligne = redis.hgetall(CLE_PDFS)
    empreintes = {}
    a_envoyer = []
    trop_gros = []
    total = 0
    for cle in sorted(fichiers, key=lambda c: (c.split("/")[0], int(c.split("/")[1]))):
        chemin = fichiers[cle]
        taille = os.path.getsize(chemin)
        if taille > TAILLE_MAX:
            trop_gros.append((cle, taille))
            continue
        total += taille
        empreintes[cle] = md5(chemin)
        if en_ligne.get(cle) != empreintes[cle]:
            a_envoyer.append(cle)
    a_retirer = sorted(set(en_ligne) - set(fichiers)) if args.supprimer else []

    print()
    print(f"Taille totale : {total / 1e6:.0f} Mo (inclus dans le plan gratuit : {QUOTA_STOCKAGE / 1e9:.0f} Go)")
    if total > QUOTA_STOCKAGE:
        print("  ATTENTION : au-delà du stockage gratuit, Vercel bloquera Blob.")
    for cle, taille in trop_gros:
        print(f"  Ignoré (plus de 4,4 Mo, trop gros pour Vercel) : {cle} ({taille / 1e6:.1f} Mo)")
    print(f"Déjà en ligne et à jour : {len(fichiers) - len(trop_gros) - len(a_envoyer)}")
    print(f"À envoyer : {len(a_envoyer)}" + (f" (ce lancement : {args.max} au plus)" if len(a_envoyer) > args.max else ""))
    if args.supprimer:
        print(f"À retirer en ligne : {len(a_retirer)}")
    if args.essai:
        print("\nEssai : rien n'a été envoyé.")
        return

    from vercel.blob import sync as blob

    envoyes = {}
    erreur = False
    try:
        for i, cle in enumerate(a_envoyer[: args.max], 1):
            livre, numero = cle.split("/")
            with open(fichiers[cle], "rb") as f:
                donnees = f.read()
            blob.put_blob(
                chemin_blob(livre, numero),
                donnees,
                access="private",
                content_type="application/pdf",
                allow_overwrite=True,
            )
            envoyes[cle] = empreintes[cle]
            if len(envoyes) >= 50:
                redis.hset(CLE_PDFS, envoyes)
                envoyes = {}
            print(f"\r  Envoi : {i}/{min(len(a_envoyer), args.max)}  {cle:<14}", end="", flush=True)
    except KeyboardInterrupt:
        print("\nInterrompu.")
    except blob.BlobError as e:
        erreur = True
        print(f"\nErreur Blob sur {cle} : {e}")
        if "OIDC" in str(e):
            print("  -> Dans Vercel : Storage > store Blob > Projects > connexion du projet : cocher aussi")
            print("     l'environnement Development, puis relancer `vercel env pull .env.local`.")
            print("     Ou mettre BLOB_READ_WRITE_TOKEN dans .env.vercel (voir DEPLOIEMENT.md, étape 6).")
    finally:
        redis.hset(CLE_PDFS, envoyes)
    print()

    if a_retirer:
        blob.delete_blob([chemin_blob(*c.split("/")) for c in a_retirer])
        redis("HDEL", CLE_PDFS, *a_retirer)
        print(f"Retirés en ligne : {len(a_retirer)}")

    en_ligne = redis.hgetall(CLE_PDFS)
    restants = sum(1 for c, e in empreintes.items() if en_ligne.get(c) != e)
    conseil = "relancer le mois prochain" if len(a_envoyer) > args.max and not erreur else "relancer le script après correction"
    print(f"En ligne : {len(en_ligne)} PDF." + (f" Reste à envoyer : {restants} ({conseil})." if restants else ""))

    importer_titres(local, fichiers, en_ligne, redis)
    importer_cultes(local, redis)


def importer_titres(local, fichiers, en_ligne, redis):
    """Recopie les titres déjà extraits (titres.json) pour les PDF en ligne inchangés."""
    try:
        with open(local.chemin_titres(), encoding="utf-8") as f:
            titres = json.load(f)
    except (OSError, ValueError):
        return
    connus = redis.hgetall(CLE_TITRES)
    nouveaux = {}
    for cle, entree in titres.items() if isinstance(titres, dict) else []:
        if cle in connus or cle not in en_ligne or cle not in fichiers or not isinstance(entree, dict):
            continue
        try:
            inchange = entree.get("sig") == local.signature_fichier(fichiers[cle])
        except OSError:
            continue
        if inchange and entree.get("format") == FORMAT_TITRES:
            nouveaux[cle] = json.dumps({**entree, "sig": en_ligne[cle]}, ensure_ascii=False)
    for i in range(0, len(nouveaux), 200):
        redis.hset(CLE_TITRES, dict(list(nouveaux.items())[i : i + 200]))
    if nouveaux:
        print(f"Titres recopiés depuis titres.json : {len(nouveaux)}")


def importer_cultes(local, redis):
    """Recopie cultes.json si aucun culte n'est encore enregistré en ligne."""
    if redis("EXISTS", CLE_CULTES):
        return
    cultes = local.cultes()
    if cultes:
        redis("SET", CLE_CULTES, json.dumps(cultes, ensure_ascii=False))
        print(f"Cultes recopiés depuis cultes.json : {len(cultes)}")


if __name__ == "__main__":
    main()
