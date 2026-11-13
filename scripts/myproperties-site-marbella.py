#!/usr/bin/env python3
"""Le site Marbella : un site public qui ne montre que les biens de Marbella.

Décision de Julien et Grégory, 13.11.2026 : les biens de Marbella ont leur
propre site, public, sur fspmarbella.com. Sa page d'accueil est la grille
retenue parmi les concepts (« 5 Grille ») : une carte par bien, encadrée,
photo, nom, lieu, prix, puis chambres, salles de bain, m² habitables et m² de
terrain. Les fiches restent celles du site principal ; leur design viendra
après.

Le script travaille sur une COPIE du site (le dossier de déploiement), jamais
sur templates/myproperties : le site principal n'en est pas touché. Il passe
après le retrait des pages mises de côté et avant
scripts/myproperties-mise-en-ligne.py, qui nettoie ensuite la copie comme
celle du site principal (.github/workflows/deploy-marbella.yml).

Sur la copie :
1. ne restent que les fiches de Marbella (français et anglais), l'accueil et
   les pages 401 et 404 ;
2. l'accueil, dans les deux langues, devient la grille des biens de Marbella ;
3. plus de « Login » ni de fenêtre de connexion, et plus de gestion : ses
   pages s'en vont, ses modules restent (le worker les importe) mais le
   worker ne la sert plus ;
4. le worker ouvre le site au public (SITE_PUBLIC) et ferme la gestion
   (GESTION_ACTIVE). Les mandats confidentiels gardent leur mot de passe ;
5. les adresses absolues (canonical, hreflang, plan du site, robots.txt)
   passent au domaine du site Marbella.
Puis il vérifie qu'il ne reste rien d'autre, et s'arrête en erreur sinon.

Usage : python3 scripts/myproperties-site-marbella.py <dossier> [--domaine fspmarbella.com]
"""
import html
import json
import os
import re
import shutil
import sys

from bs4 import BeautifulSoup

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
if not ARGS:
    sys.exit(__doc__)
DOSSIER = ARGS[0]
DOMAINE = "fspmarbella.com"
if "--domaine" in sys.argv:
    DOMAINE = sys.argv[sys.argv.index("--domaine") + 1]
if not re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", DOMAINE):
    sys.exit(f"domaine invalide : {DOMAINE!r}")

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(RACINE, "config")
ANCIEN = "https://fourseasonsproperties.ch"
NOUVEAU = f"https://{DOMAINE}"
FEUILLE = "css/myproperties-marbella.css"
LOGO_SOMBRE = "images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg"
ESC = html.escape

TEXTES = {
    "fr": {"titre": "Marbella - Four Seasons Properties", "h1": "Les biens de Marbella",
           "ch": "chambres", "sdb": "salles de bain", "hab": "m² habitables", "ter": "m² terrain"},
    "en": {"titre": "Marbella - Four Seasons Properties", "h1": "Properties in Marbella",
           "ch": "bedrooms", "sdb": "bathrooms", "hab": "m² built", "ter": "m² plot"},
}
CLES = {"ch": "Chambres", "sdb": "Salles de bains", "hab": "Surface habitable", "ter": "Surface du terrain"}

ICONES = {
    "ch": '<path d="M3 18V8m0 6h18v4M21 14v-2a3 3 0 00-3-3h-7v5M7.5 11.5a1.5 1.5 0 100-.01"/>',
    "sdb": '<path d="M4 12h16v2a5 5 0 01-5 5H9a5 5 0 01-5-5v-2zM6 12V6a2 2 0 014 0M7 19l-1 2m11-2l1 2"/>',
    "hab": '<path d="M4 11l8-6 8 6v8H4v-8zm6 8v-5h4v5"/>',
    "ter": '<path d="M4 5h16v14H4zM4 9h4V5m12 10h-5v4"/>',
    "lieu": '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0113 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
}


def icone(nom):
    return ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONES[nom]}</svg>')


def lire(relatif):
    return open(os.path.join(DOSSIER, relatif), encoding="utf-8").read()


def ecrire(relatif, texte):
    open(os.path.join(DOSSIER, relatif), "w", encoding="utf-8").write(texte)


# ── Les biens ─────────────────────────────────────────────────────

def biens_de_marbella():
    annonces = json.load(open(os.path.join(CONFIG, "myproperties-objets.json"), encoding="utf-8"))["annonces"]
    return [a for a in annonces if a["localite_slug"] == "marbella" and a.get("photos") and not a.get("prive")]


def valeur(annonce, cle, langue):
    """La valeur d'un détail (« Chambres »…), en anglais si la traduction en porte une."""
    for i, (k, v) in enumerate(annonce["details"]):
        if k != cle:
            continue
        if langue == "en":
            en = (annonce.get("en", {}).get("details") or [])
            if i < len(en) and en[i]:
                v = en[i]
        v = v.replace(" m²", "").strip()
        return None if v in ("", "\u2014", "\u2013") else v
    return None


def lieu(annonce):
    for k, v in annonce["details"]:
        if k == "Quartier" and v:
            return v
    return annonce["adresse"].split(",")[0]


def carte(annonce, langue):
    t = TEXTES[langue]
    en = annonce.get("en", {}) if langue == "en" else {}
    titre = en.get("titre") or annonce["titre"]
    prix = en.get("prix") or annonce["prix"]
    image = annonce.get("carte") or annonce["photos"][0][0]
    prefixe = "/" if langue == "en" else ""
    chiffres = "".join(
        f'<li><span class="mb-ic">{icone(k)}</span><span class="mb-n"><b>{ESC(v)}</b><small>{t[k]}</small></span></li>'
        for k in ("ch", "sdb", "hab", "ter") if (v := valeur(annonce, CLES[k], langue)))
    return f"""
<a class="mb-carte" href="property/{ESC(annonce['slug'])}">
<div class="mb-visuel"><img src="{prefixe}images/{ESC(image)}" alt="{ESC(titre)}" loading="lazy" decoding="async"/></div>
<div class="mb-corps">
<h2 class="mb-titre">{ESC(titre)}</h2>
<div class="mb-ligne"><p class="mb-lieu">{icone("lieu")}<span>{ESC(lieu(annonce))}</span></p><p class="mb-prix">{ESC(prix)}</p></div>
<ul class="mb-chiffres">{chiffres}</ul>
</div>
</a>"""


# ── L'accueil ─────────────────────────────────────────────────────

def retire_fichiers(soup, *noms):
    """Les <link> et <script> qui chargent ces fichiers, quel que soit leur chemin.

    L'arbre français les appelle en relatif (« ../css/… »), le miroir anglais
    en absolu (« /css/… »).
    """
    for el in soup.find_all(["link", "script"]):
        chemin = el.get("href") or el.get("src") or ""
        if chemin.endswith(noms):
            el.decompose()


def nettoie_connexion(soup):
    """Plus de « Login », de fenêtre de connexion ni de gestion."""
    for el in soup.select('dialog#connexion, .header-wrapper .nav-menu-right-side, a[href="/gestion/"]'):
        el.decompose()
    retire_fichiers(soup, "css/myproperties-connexion.css", "js/myproperties-connexion.js")


def accueil(relatif, biens, langue):
    soup = BeautifulSoup(lire(relatif), "html.parser")
    # Le miroir anglais appelle ses fichiers depuis la racine (myproperties-anglais.py).
    prefixe = "/" if langue == "en" else ""
    t = TEXTES[langue]
    enveloppe = soup.select_one(".page-wrapper")
    pied = soup.select_one("footer.footer-wrapper")
    if enveloppe is None or pied is None:
        sys.exit(f"{relatif} : .page-wrapper ou pied de page introuvable, le portefeuille a changé")
    pied = pied.extract()
    enveloppe.clear()
    enveloppe.append(BeautifulSoup(f"""
<header class="mb-barre"><div class="mb-barre-dedans"><a class="mb-logo" href="./"><img src="{prefixe}{LOGO_SOMBRE}" alt="Four Seasons Properties"/></a></div></header>
<main class="mb-page">
<h1 class="mb-h1">{t['h1']}</h1>
<div class="mb-grille">{''.join(carte(a, langue) for a in biens)}
</div>
</main>""", "html.parser"))
    enveloppe.append(pied)
    nettoie_connexion(soup)
    retire_fichiers(soup, "css/myproperties-portefeuille.css", "js/myproperties-portefeuille.js")
    if not soup.find("link", href=prefixe + FEUILLE):
        soup.head.append(soup.new_tag("link", rel="stylesheet", type="text/css", href=prefixe + FEUILLE))
    if soup.title:
        soup.title.string = t["titre"]
    for meta in soup.select('meta[property="og:title"], meta[property="twitter:title"]'):
        meta["content"] = t["titre"]
    ecrire(relatif, str(soup))


# ── Le reste de la copie ──────────────────────────────────────────

def retire_biens_ailleurs(soup, slugs):
    """Les « autres biens » au bas d'une fiche menaient à des biens suisses.

    Chaque carte qui mène hors de Marbella s'en va ; une liste vidée emporte
    sa section. Le design des fiches viendra après (Julien, 13.11.2026).
    """
    for lien in soup.find_all("a", href=True):
        m = re.search(r"property/([^/#?]+)$", lien["href"])
        if not m or m.group(1) in slugs:
            continue
        carte = lien.find_parent(class_="w-dyn-item")
        if carte is None:
            sys.exit(f"un lien vers {m.group(1)} hors d'une liste de biens : la fiche a changé")
        carte.decompose()
    for liste in soup.select(".w-dyn-items"):
        if not liste.select(".w-dyn-item"):
            section = liste.find_parent("section") or liste
            section.decompose()


def pages():
    for base, _, fichiers in os.walk(DOSSIER):
        for f in fichiers:
            if f.endswith(".html"):
                yield os.path.relpath(os.path.join(base, f), DOSSIER).replace(os.sep, "/")


def retire_le_reste(slugs):
    retirees = 0
    for langue in ("", "en/"):
        dossier = os.path.join(DOSSIER, langue + "property")
        for f in os.listdir(dossier):
            if f.endswith(".html") and f[:-5] not in slugs:
                os.remove(os.path.join(dossier, f))
                retirees += 1
    # La gestion : ses modules restent (le worker les importe), le reste s'en va.
    gestion = os.path.join(DOSSIER, "gestion")
    for f in os.listdir(gestion):
        chemin = os.path.join(gestion, f)
        if f.endswith(".mjs"):
            continue
        shutil.rmtree(chemin) if os.path.isdir(chemin) else os.remove(chemin)
    return retirees


def ouvre_le_worker():
    source = lire("_worker.js")
    for avant, apres in (("const SITE_PUBLIC = false;", "const SITE_PUBLIC = true;"),
                         ("const GESTION_ACTIVE = true;", "const GESTION_ACTIVE = false;")):
        if source.count(avant) != 1:
            sys.exit(f"_worker.js : « {avant} » introuvable, le worker a changé")
        source = source.replace(avant, apres)
    ecrire("_worker.js", source)


def plan_du_site(slugs):
    """Le plan du site : seulement les pages gardées, au nouveau domaine."""
    source = lire("sitemap.xml")
    garde = lambda bloc: (m := re.search(r"<loc>[^<]*/property/([^<]+)</loc>", bloc)) is None or m.group(1) in slugs
    source = re.sub(r"\s*<url>.*?</url>", lambda m: m.group(0) if garde(m.group(0)) else "", source, flags=re.S)
    ecrire("sitemap.xml", source.replace(ANCIEN, NOUVEAU))
    ecrire("robots.txt", f"# Four Seasons Properties Marbella, {DOMAINE}\n\nUser-agent: *\nDisallow: /__acces\n\n"
                         f"Sitemap: {NOUVEAU}/sitemap.xml\n")


def verifie(slugs):
    erreurs = []
    for relatif in pages():
        texte = lire(relatif)
        if relatif.startswith(("property/", "en/property/")) and relatif.split("/")[-1][:-5] not in slugs:
            erreurs.append(f"{relatif} : un bien hors de Marbella")
        if not (relatif in ("index.html", "401.html", "404.html", "en/index.html", "en/401.html", "en/404.html")
                or relatif.startswith(("property/marbella-", "en/property/marbella-"))):
            erreurs.append(f"{relatif} : page inattendue")
        for motif in (ANCIEN, "/gestion/", 'id="connexion"', "myproperties-connexion"):
            if motif in texte:
                erreurs.append(f"{relatif} : reste « {motif} »")
    for relatif in ("sitemap.xml", "robots.txt"):
        if ANCIEN in lire(relatif):
            erreurs.append(f"{relatif} : reste l'ancien domaine")
    if "const SITE_PUBLIC = true;" not in lire("_worker.js"):
        erreurs.append("_worker.js : le site n'est pas ouvert")
    if erreurs:
        sys.exit("site Marbella :\n  " + "\n  ".join(erreurs))


def main():
    biens = biens_de_marbella()
    slugs = {a["slug"] for a in biens}
    retirees = retire_le_reste(slugs)
    accueil("index.html", biens, "fr")
    accueil("en/index.html", biens, "en")
    for relatif in pages():
        if relatif.endswith("index.html") and relatif.count("/") <= 1:
            continue
        soup = BeautifulSoup(lire(relatif), "html.parser")
        nettoie_connexion(soup)
        retire_biens_ailleurs(soup, slugs)
        ecrire(relatif, str(soup))
    for relatif in pages():
        ecrire(relatif, lire(relatif).replace(ANCIEN, NOUVEAU))
    plan_du_site(slugs)
    ouvre_le_worker()
    verifie(slugs)
    print(f"site Marbella : {len(biens)} biens, {retirees} fiches d'ailleurs retirées, domaine {DOMAINE}")


if __name__ == "__main__":
    main()
