#!/usr/bin/env python3
"""Écrit les fichiers que l'hébergeur lit, et que le visiteur ne voit pas.

Deux seulement : sitemap.xml et robots.txt. Le premier dit aux moteurs quelles
pages existent et laquelle est la version française de laquelle ; le second dit
ce qu'ils n'ont pas à visiter.

PAS DE _redirects. Le plan en prévoyait un ; il n'a rien à contenir. Cloudflare
Pages sert déjà « /about.html » en redirigeant sur « /about », et « /en » sur
« /en/ » : ses règles par défaut couvrent exactement les deux cas qu'on aurait
écrits. Un fichier qui redit ce que l'hébergeur fait déjà est une ligne de plus
à maintenir et un endroit de plus où se tromper. Attention : le serveur de
relecture locale n'imitait pas cette redirection et laissait croire le
contraire — voir myproperties-serve.py, qui le fait désormais.

CE QUI N'EST PAS DANS LE PLAN DU SITE. Les deux pages d'erreur, qui n'ont pas
d'URL de référence. Le design system, qui n'est pas le site. Et les mandats
off-market : leur fiche répond 401, l'annoncer aux moteurs serait les envoyer
sur une porte fermée — et publierait leur adresse dans un fichier que tout le
monde peut lire. robots.txt n'en parle donc pas non plus, pour la même raison :
une ligne « Disallow » est une adresse publiée.

Ni les pages retirées le 12.11.2026 (config/myproperties-pages-retirees.json) :
le site tient en une page, le portefeuille, plus la fiche de chaque bien. Les
autres pages sont toujours fabriquées mais ne sont plus déployées — les
annoncer enverrait les moteurs sur des 404.

Le plan du site ne connaît pas non plus le design system : il n'existe plus en
production, et pages_francaises() l'écartait déjà.

PAS DE lastmod, PAS DE priority, PAS DE changefreq. Les deux derniers sont
ignorés depuis longtemps. Le premier demanderait une date de dernière
modification que rien ici ne mesure : la date d'un article est sa date de
publication, ce n'est pas la même chose, et une date fausse vaut moins que pas
de date.

Usage : python3 scripts/myproperties-hebergement.py [templates/myproperties] [--dry-run]
"""
import json
import os
import sys
from xml.sax.saxutils import escape

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOMAINE = "https://fourseasonsproperties.ch"
MIROIR = "en"
EXCLUS_DOSSIERS = ("design-system", MIROIR)
SANS_URL = {"401.html", "404.html"}

MARQUEURS_AUTONOMES = (".design-sync", ".autonome")


def autonome(dossier):
    return any(os.path.exists(os.path.join(dossier, marqueur))
               for marqueur in MARQUEURS_AUTONOMES)


def pages_francaises(racine):
    """Les pages du site en français — le miroir en est la copie exacte."""
    trouvees = []
    for dossier, sous, fichiers in os.walk(racine):
        if autonome(dossier) or os.path.basename(dossier) in EXCLUS_DOSSIERS:
            sous[:] = []
            continue
        trouvees += [
            os.path.relpath(os.path.join(dossier, f), racine).replace(os.sep, "/")
            for f in fichiers if f.endswith(".html")]
    return sorted(trouvees)


def confidentielles():
    """Les fiches des mandats qu'aucun moteur n'a à connaître."""
    annonces = json.load(open(os.path.join(RACINE, "config", "myproperties-objets.json"),
                              encoding="utf-8"))["annonces"]
    return {f"property/{a['slug']}.html" for a in annonces if a.get("prive")}


def retiree(relatif):
    """Une page mise de côté : fabriquée, mais plus publiée."""
    r = json.load(open(os.path.join(RACINE, "config", "myproperties-pages-retirees.json"),
                       encoding="utf-8"))
    dossiers = tuple(d.rstrip("/") + "/" for d in r["dossiers"])
    return relatif in r["pages"] or relatif.startswith(dossiers)


def servie(relatif):
    """L'URL servie : sans extension, vide pour l'accueil."""
    return "" if relatif == "index.html" else relatif[:-len(".html")]


def sitemap(pages):
    """Le plan du site, chaque page annonçant ses deux versions.

    Les liens alternate sont répétés dans les deux entrées d'une même paire :
    c'est ce que demande la spécification, et c'est la même réciprocité que
    celle des balises <link> dans l'en-tête des pages.
    """
    lignes = ['<?xml version="1.0" encoding="UTF-8"?>',
              '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
              '        xmlns:xhtml="http://www.w3.org/1999/xhtml">']
    for relatif in pages:
        chemin = servie(relatif)
        fr = f"{DOMAINE}/{chemin}"
        en = f"{DOMAINE}/{MIROIR}/{chemin}"
        for adresse in (fr, en):
            lignes.append("  <url>")
            lignes.append(f"    <loc>{escape(adresse)}</loc>")
            for langue, cible in (("fr", fr), ("en", en), ("x-default", fr)):
                lignes.append(f'    <xhtml:link rel="alternate" '
                              f'hreflang="{langue}" href="{escape(cible)}"/>')
            lignes.append("  </url>")
    lignes.append("</urlset>")
    return "\n".join(lignes) + "\n"


ROBOTS = f"""# Four Seasons Properties — fourseasonsproperties.ch
#
# Ce fichier est court, et c'est voulu : ce qui n'a pas à être public ne part
# pas en production. Le design system n'y figure plus — il n'est plus déployé
# du tout, voir .github/workflows/deploy-myproperties.yml, qui fabrique un dossier de
# déploiement et l'en retire. Interdire une adresse qui n'existe pas ne
# protège rien.
#
# Les mandats confidentiels n'y figurent pas non plus, et pour une autre
# raison : une ligne Disallow est une adresse publiée. Ces fiches se protègent
# par le mot de passe de _worker.js, qui répond 401 et pose un X-Robots-Tag.

User-agent: *
Disallow: /__acces

Sitemap: {DOMAINE}/sitemap.xml
"""


def ecris(chemin, contenu):
    ancien = open(chemin, encoding="utf-8").read() if os.path.exists(chemin) else None
    if ancien == contenu:
        return "inchangé"
    if not DRY:
        open(chemin, "w", encoding="utf-8").write(contenu)
    return "écrit"


def main():
    pages = [p for p in pages_francaises(ROOT)
             if p not in SANS_URL and p not in confidentielles() and not retiree(p)]
    plan = sitemap(pages)
    marque = "[à blanc] " if DRY else ""
    print(f"{marque}sitemap.xml : {len(pages)} pages × 2 langues = "
          f"{len(pages) * 2} URL — {ecris(os.path.join(ROOT, 'sitemap.xml'), plan)}")
    print(f"{marque}robots.txt  : {ecris(os.path.join(ROOT, 'robots.txt'), ROBOTS)}")
    ecartees = sorted(SANS_URL | confidentielles())
    print(f"{marque}écartées    : {', '.join(ecartees)}, et les pages retirées")


if __name__ == "__main__":
    main()
