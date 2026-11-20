#!/usr/bin/env python3
"""Relit le site produit, dans les deux langues, avant de le mettre en ligne.

Ce que la chaîne fabrique, personne ne le relit page par page : cent
cinquante-six pages, c'est trop. Ces contrôles disent ce qu'un relecteur
vérifierait s'il en avait le temps — et surtout ce qu'il ne verrait pas à
l'œil : un hreflang non réciproque, une clé de formulaire qui diverge d'une
langue à l'autre, une adresse confidentielle réapparue sur une page publique.

Chaque contrôle est écrit pour échouer bruyamment. Un site bilingue se dégrade
en silence : la page s'affiche, tout va bien, sauf qu'elle annonce la version
française comme sa propre référence, ou que le formulaire anglais poste dans
d'autres colonnes.

La passerelle mot de passe a ses propres tests, plus fins, dans
tests/myproperties-worker.test.mjs : ce script ne la rejoue pas, il vérifie seulement
que rien n'a republié ailleurs ce qu'elle protège.

Usage : python3 scripts/myproperties-verifie.py [templates/myproperties]
"""
import json
import os
import re
import sys
from collections import Counter

from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIROIR = "en"
DOMAINE = "https://fourseasonsproperties.ch"
EXCLUS = ("design-system", "gestion")  # la gestion n’est pas une page du site
SANS_CANONICAL = {"401.html", "404.html"}
MARQUEURS_AUTONOMES = (".design-sync", ".autonome")
ASSETS = ("css", "images", "js", "fonts")

reussis, echecs = 0, []


def controle(nom, fautes, detail=None):
    """Un contrôle passe, ou dit exactement ce qui cloche et combien de fois."""
    global reussis
    if not fautes:
        reussis += 1
        print(f"  ok   {nom}")
        return
    echecs.append(nom)
    print(f"  KO   {nom} — {len(fautes)} cas")
    for faute in list(fautes)[:6]:
        print(f"         {detail(faute) if detail else faute}")
    if len(fautes) > 6:
        print(f"         … et {len(fautes) - 6} autre(s)")


# ── L'arbre ------------------------------------------------------------------

def pages(racine, avec_miroir=True):
    trouvees = []
    for dossier, sous, fichiers in os.walk(racine):
        nom = os.path.basename(dossier)
        if nom in EXCLUS or (not avec_miroir and nom == MIROIR):
            sous[:] = []
            continue
        if not avec_miroir and any(os.path.exists(os.path.join(dossier, m))
                                   for m in MARQUEURS_AUTONOMES):
            sous[:] = []
            continue
        trouvees += [os.path.relpath(os.path.join(dossier, f), racine).replace(os.sep, "/")
                     for f in fichiers if f.endswith(".html")]
    return sorted(trouvees)


TOUTES = pages(ROOT)
FR = [p for p in TOUTES if not p.startswith(MIROIR + "/")]
EN = [p for p in TOUTES if p.startswith(MIROIR + "/")]
SOUPES = {p: BeautifulSoup(open(os.path.join(ROOT, p), encoding="utf-8").read(),
                           "html.parser") for p in TOUTES}
BRUTS = {p: open(os.path.join(ROOT, p), encoding="utf-8").read() for p in TOUTES}


_RETIREES = json.load(open(os.path.join(RACINE, "config", "myproperties-pages-retirees.json"),
                           encoding="utf-8"))
_DOSSIERS_RETIRES = tuple(d.rstrip("/") + "/" for d in _RETIREES["dossiers"])


def retiree(chemin):
    """Une page mise de côté (config/myproperties-pages-retirees.json), dans
    l'une ou l'autre langue, qu'on la nomme par son fichier ou par son URL."""
    nu = chemin[len(MIROIR) + 1:] if chemin.startswith(MIROIR + "/") else chemin
    nu = nu.rstrip("/")
    page = nu if nu.endswith(".html") else nu + ".html"
    return (page in _RETIREES["pages"] or (nu + "/").startswith(_DOSSIERS_RETIRES))


PUBLIEES = [p for p in TOUTES if not retiree(p)]


def jumelle(relatif):
    return (relatif[len(MIROIR) + 1:] if relatif.startswith(MIROIR + "/")
            else MIROIR + "/" + relatif)


def servie(relatif):
    """L'URL servie, relative à la racine du site.

    « index.html » devient « », mais « en/index.html » devient « en/ » : c'est
    le nom du fichier qui disparaît, pas son dossier.
    """
    if os.path.basename(relatif) == "index.html":
        return relatif[:-len("index.html")]
    return relatif[:-len(".html")]


def vise(relatif, href):
    """L'URL servie que désigne un lien, sous la même forme que servie()."""
    c = cible(relatif, href)
    if c is None:
        return None
    c = c.rstrip("/")
    if c in ("", "."):
        return ""
    if c.endswith("/index.html"):
        return c[:-len("index.html")]
    return c[:-len(".html")] if c.endswith(".html") else c


def cible(relatif, href):
    """Le fichier qu'un lien désigne, ou None s'il sort du site."""
    if href.startswith(("http", "//", "mailto:", "tel:", "#", "data:", "javascript:")):
        return None
    href = href.split("#")[0].split("?")[0]
    if not href:
        return None
    chemin = (href.lstrip("/") if href.startswith("/")
              else os.path.normpath(os.path.join(os.path.dirname(relatif), href)))
    return str(chemin).replace(os.sep, "/")


# Les photos des catalogues partenaires vivent dans R2, pas dans le dépôt :
# config/myproperties-photos-r2.txt les liste, et le worker les sert sous
# /images/. Une image listée là est présente, même absente du disque. Les PDF
# déposés depuis la gestion y figurent sous « documents/<fichier> », servis
# sous /documents/.
PHOTOS_R2 = {
    (ligne.strip() if ligne.startswith(("documents/", "videos/")) else "images/" + ligne.strip())
    for ligne in open(os.path.join(RACINE, "config", "myproperties-photos-r2.txt"),
                      encoding="utf-8")
    if ligne.strip() and not ligne.startswith("#")
}


def existe(chemin):
    plein = os.path.join(ROOT, chemin)
    return (chemin in PHOTOS_R2 or os.path.isfile(plein) or os.path.isfile(plein + ".html")
            or os.path.isfile(os.path.join(plein, "index.html")))


# ── Les contrôles ------------------------------------------------------------

print("— l'arbre —")
# Le compte attendu suit la donnée : une fiche par annonce photographiée, une
# page par facette, plus les 31 pages fixes (accueil, à-propos, blog et ses
# vingt articles, FAQ, contact, courtiers…). Un total figé échouait au premier
# bien ajouté, depuis la gestion comme à l'import.
_objets = json.load(open(os.path.join(RACINE, "config", "myproperties-objets.json"),
                         encoding="utf-8"))
# 28 pages fixes, plus une fiche par courtier (trois jusqu'au 14.11.2026, Grégory seul depuis).
ATTENDU = (28 + len(_objets["courtiers"]) + sum(1 for a in _objets["annonces"] if a.get("photos"))
           + len(_objets["facettes"]))
controle(f"{ATTENDU} pages françaises",
         [] if len(FR) == ATTENDU else [f"{len(FR)} trouvées"])
controle(f"{ATTENDU} pages anglaises",
         [] if len(EN) == ATTENDU else [f"{len(EN)} trouvées"])
controle("chaque page a sa jumelle",
         [p for p in TOUTES if jumelle(p) not in SOUPES])

print("\n— les liens et les images —")
morts, images = [], []
for p in TOUTES:
    soup = SOUPES[p]
    for balise, attribut in (("a", "href"), ("link", "href"),
                             ("img", "src"), ("script", "src")):
        for el in soup.find_all(balise):
            c = cible(p, el.get(attribut) or "")
            if c and not existe(c):
                (images if attribut == "src" else morts).append(f"{p} → {c}")
controle("aucun lien mort", morts)
controle("aucune image manquante", images)

print("\n— le balisage —")
VIDES = {"br", "img", "hr", "input", "link", "meta", "source", "area", "base",
         "col", "embed", "param", "track", "wbr"}
desequilibres = []
for p in TOUTES:
    corps = re.sub(r"<(script|style)\b.*?</\1>", " ", BRUTS[p], flags=re.S | re.I)
    corps = re.sub(r"<!--.*?-->", " ", corps, flags=re.S)
    compte = Counter()
    for m in re.finditer(r"<(/?)([a-zA-Z][a-zA-Z0-9]*)[^>]*?(/?)>", corps):
        fermante, nom, auto = m.group(1), m.group(2).lower(), m.group(3)
        if nom in VIDES or auto or nom == "!doctype":
            continue
        compte[nom] += -1 if fermante else 1
    reste = {k: v for k, v in compte.items() if v}
    if reste:
        desequilibres.append(f"{p} : {reste}")
controle("balises équilibrées", desequilibres)

print("\n— les deux langues —")
langues = [f"{p} : lang={SOUPES[p].html.get('lang')}" for p in TOUTES
           if SOUPES[p].html.get("lang") != ("en" if p.startswith(MIROIR + "/") else "fr")]
controle("attribut lang juste sur chaque page", langues)

canoniques = []
for p in TOUTES:
    lien = SOUPES[p].find("link", rel="canonical")
    attendu = None if os.path.basename(p) in SANS_CANONICAL else f"{DOMAINE}/{servie(p)}"
    obtenu = lien.get("href") if lien else None
    if obtenu != attendu:
        canoniques.append(f"{p} : {obtenu} au lieu de {attendu}")
controle("canonical propre à chaque page", canoniques)

alternates = []
for p in FR:
    if os.path.basename(p) in SANS_CANONICAL:
        continue
    voulu = {"fr": f"{DOMAINE}/{servie(p)}",
             "en": f"{DOMAINE}/{MIROIR}/{servie(p)}",
             "x-default": f"{DOMAINE}/{servie(p)}"}
    for page in (p, jumelle(p)):
        obtenu = {l.get("hreflang"): l.get("href")
                  for l in SOUPES[page].find_all("link", rel="alternate")}
        if obtenu != voulu:
            alternates.append(f"{page} : {obtenu}")
controle("hreflang réciproques", alternates)

bascules = []
for p in TOUTES:
    nav = SOUPES[p].select_one("nav.langue")
    if nav is None:
        bascules.append(f"{p} : pas de bascule")
        continue
    lien = nav.find("a")
    c = cible(p, lien.get("href"))
    if not c or not existe(c) or vise(p, lien.get("href")) != servie(jumelle(p)).rstrip("/"):
        bascules.append(f"{p} → {lien.get('href')}")
controle("la bascule mène à la jumelle", bascules)

print("\n— les formulaires —")
divergents = []
for p in FR:
    for attribut in ("name", "data-name", "id", "for"):
        a = sorted(re.findall(f'{attribut}="([^"]+)"', BRUTS[p]))
        b = sorted(re.findall(f'{attribut}="([^"]+)"', BRUTS[jumelle(p)]))
        if a != b:
            divergents.append(f"{p} : {attribut}")
controle("les clés de formulaire ne changent pas de langue", divergents)

print("\n— la confidentialité —")
objets = json.load(open(os.path.join(RACINE, "config", "myproperties-objets.json"),
                        encoding="utf-8"))
prives = [a for a in objets["annonces"] if a.get("prive")]
# Une trace que porte aussi une annonce publique ne trahit rien : « La Zagaleta,
# Espagne » est l'adresse de plusieurs villas publiques de Marbella (20.11.2026).
publiques = {a.get(c) for a in objets["annonces"] if not a.get("prive")
             for c in ("adresse", "carte", "titre")}
fuites = []
for annonce in prives:
    fiches = {f"property/{annonce['slug']}.html",
              f"{MIROIR}/property/{annonce['slug']}.html"}
    tracas = [t for t in (annonce["adresse"], annonce["carte"], annonce["titre"])
              if t not in publiques]
    for p in TOUTES:
        if p in fiches:
            continue
        for trace in tracas:
            if trace and trace in BRUTS[p]:
                fuites.append(f"{p} porte « {trace[:40]} »")
controle("un mandat confidentiel ne paraît que sur sa fiche"
         if len(prives) == 1 else
         f"les {len(prives)} mandats confidentiels ne paraissent que sur leur fiche",
         fuites)

plan = os.path.join(ROOT, "sitemap.xml")
annoncees = set(re.findall(r"<loc>([^<]+)</loc>", open(plan, encoding="utf-8").read()))
interdites = {f"{DOMAINE}/{servie(f)}" for a in prives
              for f in (f"property/{a['slug']}.html", f"{MIROIR}/property/{a['slug']}.html")}
controle("le plan du site n'annonce aucun mandat confidentiel",
         sorted(annoncees & interdites))
attendues = {f"{DOMAINE}/{servie(p)}" for p in PUBLIEES
             if os.path.basename(p) not in SANS_CANONICAL} - interdites
controle("le plan du site annonce toutes les autres pages publiées",
         sorted(attendues ^ annoncees))

print("\n— les pages retirées —")
# Le site tient en une page depuis le 12.11.2026 : le portefeuille, plus la
# fiche de chaque bien. Les autres pages sont toujours fabriquées, mais le
# déploiement les écarte ; un lien qui y mènerait depuis une page publiée
# finirait en 404.
vers_retirees = []
for p in PUBLIEES:
    for el in SOUPES[p].find_all("a"):
        c = cible(p, el.get("href") or "")
        if c and retiree(c):
            vers_retirees.append(f"{p} → {el.get('href')}")
controle("aucune page publiée ne mène à une page retirée", vers_retirees)

print(f"\n{reussis} contrôles passés, {len(echecs)} en échec")
if echecs:
    print("Échecs : " + ", ".join(echecs))
    sys.exit(1)
