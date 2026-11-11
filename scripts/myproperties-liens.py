#!/usr/bin/env python3
"""Réécrit les liens internes du clone sans l'extension .html.

Cloudflare Pages sert « /about » et redirige « /about.html » vers lui en 308.
Nos liens pointant tous vers le fichier, chaque navigation payait un aller-retour
de redirection. On enlève donc l'extension à la source.

Contrepartie : le dossier ne se sert plus tel quel. Un hébergeur qui ne résout
pas les URL sans extension (python -m http.server, nginx sans try_files) renverra
404 sur « /about ». Le template devient dépendant de ce comportement, que
Cloudflare Pages, Netlify et Vercel ont par défaut.

Seuls les liens <a> vers une page du site sont touchés : les assets gardent leur
extension, et un lien dont la cible n'existe pas sur le disque est laissé tel
quel plutôt que réécrit à l'aveugle.

Usage : python3 scripts/myproperties-liens.py templates/myproperties [--dry-run]
"""
import os, sys, urllib.parse
from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv
SKIP = ("http://", "https://", "//", "#", "mailto:", "tel:", "javascript:", "data:")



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

def rewrite(href, page):
    """Renvoie le href sans extension, ou None s'il n'y a rien à faire."""
    if not href or href.startswith(SKIP):
        return None
    # on met de côté ancre et query, pour les recoller ensuite
    path, sep, tail = href.partition("#")
    if not sep:
        path, sep, tail = href.partition("?")
    if not path.endswith(".html"):
        return None
    # la cible doit exister : sinon on ne touche à rien
    target = os.path.normpath(os.path.join(os.path.dirname(page),
                                           urllib.parse.unquote(path)))
    if not os.path.exists(target):
        return None
    base = path[:-len(".html")]
    # « ../index.html » devient « ../ », « index.html » devient « ./ » : la page
    # d'accueil est servie à la racine, pas sous /index.
    if os.path.basename(base) == "index":
        new = os.path.dirname(base)
        new = (new + "/") if new else "./"
    else:
        new = base
    return new + sep + tail if sep else new


def main():
    os.chdir(ROOT)
    pages = pages_du_site()
    total = touched = 0
    for p in pages:
        soup = BeautifulSoup(open(p, encoding="utf-8"), "html.parser")
        n = 0
        for a in soup.find_all("a", href=True):
            new = rewrite(a["href"].strip(), p)
            if new is not None and new != a["href"]:
                a["href"] = new
                n += 1
        if n:
            touched += 1
            total += n
            if not DRY:
                open(p, "w", encoding="utf-8").write(str(soup))
    print(f"Liens réécrits : {total} sur {touched} pages (/{len(pages)})")


if __name__ == "__main__":
    main()
