#!/usr/bin/env python3
"""Remplace « Déposer une annonce » par « Login », qui mène à la gestion.

Le site ne prend plus d'annonces de visiteurs : les courtiers publient les
leurs depuis la gestion (/gestion/). Chaque lien « Déposer une annonce »
— le bouton de l'en-tête, celui du héros de l'accueil, la ligne du pied de
page — devient « Login » et pointe sur /gestion/.

Le lien est absolu exprès : le miroir anglais le garde tel quel, et la
gestion n'existe qu'une fois, sans préfixe de langue.

Place dans la chaîne : après myproperties-logo.py, avant
myproperties-langues.py. myproperties-anglais.py refait ensuite le miroir à
partir de l'arbre français, avec le libellé « Login » inchangé
(config/myproperties-chassis.json).

Rejouable : une page déjà retouchée ne change plus.

Usage :
    python3 scripts/myproperties-login.py [racine] [--dry-run]
"""
import os
import sys

from bs4 import BeautifulSoup

RACINE = next((a for a in sys.argv[1:] if not a.startswith("-")),
              "templates/myproperties")
ESSAI = "--dry-run" in sys.argv

ANCIEN = "Déposer une annonce"
NOUVEAU = "Login"
CIBLE = "/gestion/"

MARQUEURS_AUTONOMES = (".design-sync", ".autonome")


def autonome(dossier):
    return any(os.path.exists(os.path.join(dossier, m))
               for m in MARQUEURS_AUTONOMES)


def pages(racine):
    for dossier, sous, fichiers in os.walk(racine):
        if autonome(dossier):
            sous[:] = []
            continue
        for f in sorted(fichiers):
            if f.endswith(".html"):
                yield os.path.join(dossier, f)


def retoucher(html):
    soup = BeautifulSoup(html, "html.parser")
    n = 0
    for a in soup.find_all("a"):
        if a.get_text(strip=True) != ANCIEN:
            continue
        a["href"] = CIBLE
        for texte in a.find_all(string=lambda s: s.strip() == ANCIEN):
            texte.replace_with(texte.replace(ANCIEN, NOUVEAU))
        n += 1
    return (str(soup), n) if n else (html, 0)


def main():
    if not os.path.isdir(RACINE):
        sys.exit(f"{RACINE} introuvable")
    total = touchees = 0
    for chemin in pages(RACINE):
        with open(chemin, encoding="utf-8") as f:
            html = f.read()
        nouveau, n = retoucher(html)
        if not n:
            continue
        total += n
        touchees += 1
        if not ESSAI:
            with open(chemin, "w", encoding="utf-8") as f:
                f.write(nouveau)
    print(f"« {ANCIEN} » → « {NOUVEAU} » : {total} lien(s) sur {touchees} page(s)"
          + (" (essai)" if ESSAI else ""))


if __name__ == "__main__":
    main()
