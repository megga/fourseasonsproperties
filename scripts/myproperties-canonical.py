#!/usr/bin/env python3
"""Pose un <link rel="canonical"> absolu sur chaque page du clone.

Le site répond sur trois adresses : le domaine, son www, et l'alias
myproperties-preview.pages.dev. Une règle de redirection règle le www, mais rien
au niveau de la zone ne peut atteindre l'alias .pages.dev, qui n'est pas notre
zone. Le canonical, lui, voyage avec la page : il désigne le domaine de
référence quelle que soit l'adresse par laquelle un moteur arrive.

L'URL canonique est l'URL servie, sans extension (myproperties-liens.py) : « /about »
et non « /about.html », « / » pour l'accueil.

Les pages d'erreur en sont exclues : un canonical sur un 404 désignerait comme
référence une page qui n'existe pas.

Usage : python3 scripts/myproperties-canonical.py templates/myproperties [--dry-run]
        [--domain https://fourseasonsproperties.ch]
"""
import os, sys
from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv
DOMAIN = (sys.argv[sys.argv.index("--domain") + 1].rstrip("/")
          if "--domain" in sys.argv else "https://fourseasonsproperties.ch")
SKIP = {"401.html", "404.html"}



# Un dossier qui porte l'un de ces marqueurs se construit lui-même, et la chaîne
# du gabarit le laisse tranquille : sans quoi les deux se disputeraient les
# mêmes fichiers à chaque passage. Deux dossiers sont dans ce cas — le design
# system, qui a son propre outil, et le miroir anglais, que myproperties-anglais.py
# refait entièrement à partir de l'arbre français. Passer la chaîne sur ce
# dernier serait pire qu'inutile : myproperties-francais.py le retraduirait en français.
MARQUEURS_AUTONOMES = (".design-sync", ".autonome")


def autonome(dossier):
    return any(os.path.exists(os.path.join(dossier, marqueur))
               for marqueur in MARQUEURS_AUTONOMES)


def pages_du_site(racine="."):
    """Les pages du site, la descendance des dossiers autonomes exceptée."""
    trouvees = []
    for dossier, sous, fichiers in os.walk(racine):
        if autonome(dossier):
            sous[:] = []
            continue
        trouvees += [
            os.path.relpath(os.path.join(dossier, f), racine).replace("\\", "/")
            for f in fichiers if f.endswith(".html")]
    return trouvees

def canonical_url(page):
    """L'URL servie pour cette page : sans extension, « / » pour l'accueil."""
    p = page.lstrip("./")
    return DOMAIN + "/" + ("" if p == "index.html" else p[:-len(".html")])


def main():
    os.chdir(ROOT)
    pages = sorted(pages_du_site())
    posed = updated = skipped = 0
    for p in pages:
        if p.lstrip("./") in SKIP:
            skipped += 1
            continue
        soup = BeautifulSoup(open(p, encoding="utf-8"), "html.parser")
        head = soup.head
        if head is None:
            print(f"  !! {p} : pas de <head>, ignoré")
            continue
        url = canonical_url(p)
        tag = head.find("link", rel="canonical")
        if tag is not None:                     # rejouable : on met à jour
            if tag.get("href") == url:
                continue
            tag["href"] = url
            updated += 1
        else:
            tag = soup.new_tag("link", rel="canonical", href=url)
            # juste après le <title>, là où le mettent les générateurs
            title = head.find("title")
            title.insert_after(tag) if title else head.append(tag)
            posed += 1
        if not DRY:
            open(p, "w", encoding="utf-8").write(str(soup))
    print(f"Canonical posés : {posed} | mis à jour : {updated} | "
          f"pages d'erreur écartées : {skipped} (sur {len(pages)})")


if __name__ == "__main__":
    main()
