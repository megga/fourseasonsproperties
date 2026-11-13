#!/usr/bin/env python3
"""Le site Marbella : un site public qui ne montre que les biens de Marbella.

Décision de Julien et Grégory, 13.11.2026 : les biens de Marbella ont leur
propre site, public, sur fspmarbella.com. Sa page d'accueil est la grille
retenue parmi les concepts (« 5 Grille ») : une carte par bien, encadrée,
photo, nom, lieu, prix, puis chambres, salles de bain, m² habitables et m² de
terrain. Chaque fiche est refaite au design retenu le 13.11.2026 (« Fiche
Villa Olie ») par scripts/myproperties_marbella_fiche.py.

Le script travaille sur une COPIE du site (le dossier de déploiement), jamais
sur templates/myproperties : le site principal n'en est pas touché. Il passe
après le retrait des pages mises de côté et avant
scripts/myproperties-mise-en-ligne.py, qui nettoie ensuite la copie comme
celle du site principal (.github/workflows/deploy-marbella.yml).

Sur la copie :
1. ne restent que les fiches de Marbella (français et anglais), l'accueil et
   les pages 401 et 404 ;
2. l'accueil, dans les deux langues, devient la grille des biens de Marbella,
   et chaque fiche prend le design du site Marbella (en-tête, mesure
   d'audience et adresses gardés ; corps, feuilles et scripts du gabarit
   remplacés) ;
3. plus de « Login » ni de fenêtre de connexion, et plus de gestion : ses
   pages s'en vont, ses modules restent (le worker les importe) mais le
   worker ne la sert plus ;
4. le worker ouvre le site au public (SITE_PUBLIC) et ferme la gestion
   (GESTION_ACTIVE). Les mandats confidentiels gardent leur mot de passe ;
5. les adresses absolues (canonical, hreflang, plan du site, robots.txt)
   passent au domaine du site Marbella.
Puis il vérifie qu'il ne reste rien d'autre, et s'arrête en erreur sinon.

Le même script fabrique le site Dubaï (--destination dubai, 13.11.2026) :
mêmes grille et fiche, seulement les biens de Dubaï, son domaine (fspdubai.com)
et ses quartiers (config/myproperties-dubai-quartiers.json). Sur la carte d'un
bien de Dubaï, les parkings remplacent le terrain (aucun bien n'en a), et le
récapitulatif ne reprend pas l'accroche, qui nomme l'agence partenaire.

Le même script refait enfin le site principal, fourseasonsproperties.ch
(--destination suisse, Julien, 13.11.2026) : mêmes grille et fiche, les biens
qui ne sont ni de Marbella ni de Dubaï. Ce site-là garde son domaine, sa
porte de préversion et sa gestion : le worker n'est pas touché, les pages de
la gestion restent, mais plus aucun « Login » sur les pages du site (Grégory
se connecte directement par /gestion/). Le lieu d'un bien suisse est sa
commune, jamais une rue, et sa fiche n'a pas de carte. Le mandat confidentiel a une carte verrouillée (sa
commune seule) et une fiche au même design, gardée par son mot de passe.

Usage : python3 scripts/myproperties-site-marbella.py <dossier> [--destination marbella|dubai|suisse] [--domaine …]
"""
import html
import json
import os
import re
import importlib.util
import shutil
import sys

from bs4 import BeautifulSoup

_spec = importlib.util.spec_from_file_location(
    "myproperties_marbella_fiche", os.path.join(os.path.dirname(os.path.abspath(__file__)), "myproperties_marbella_fiche.py"))
FICHE = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(FICHE)

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
if not ARGS:
    sys.exit(__doc__)
DOSSIER = ARGS[0]

# Ce qui distingue un site de destination de l'autre.
DESTINATIONS = {
    "marbella": {"domaine": "fspmarbella.com", "chiffres": ("ch", "sdb", "hab", "ter"), "accroche": True, "mapbox": True,
                 "titre": {"fr": "Marbella - Four Seasons Properties", "en": "Marbella - Four Seasons Properties"},
                 "h1": {"fr": "Les biens de Marbella", "en": "Properties in Marbella"}, "nom": "Marbella"},
    "dubai": {"domaine": "fspdubai.com", "chiffres": ("ch", "sdb", "hab", "park"), "accroche": False,
              "titre": {"fr": "Dubaï - Four Seasons Properties", "en": "Dubai - Four Seasons Properties"},
              "h1": {"fr": "Les biens de Dubaï", "en": "Properties in Dubai"}, "nom": "Dubaï"},
    # Le site principal : il reste fermé, garde sa gestion et son titre.
    "suisse": {"domaine": "fourseasonsproperties.ch", "chiffres": ("ch", "sdb", "hab", "ter"), "accroche": True,
               "titre": None, "h1": {"fr": "Nos biens", "en": "Our properties"}, "nom": "Suisse", "principal": True},
}
DESTINATION = sys.argv[sys.argv.index("--destination") + 1] if "--destination" in sys.argv else "marbella"
if DESTINATION not in DESTINATIONS:
    sys.exit(f"destination inconnue : {DESTINATION!r}")
SITE = DESTINATIONS[DESTINATION]
PRINCIPAL = SITE.get("principal", False)
DOMAINE = SITE["domaine"]
if "--domaine" in sys.argv:
    DOMAINE = sys.argv[sys.argv.index("--domaine") + 1]
if not re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", DOMAINE):
    sys.exit(f"domaine invalide : {DOMAINE!r}")

# Le fond de carte Mapbox (Marbella seulement, Julien, 13.11.2026) : un jeton
# PUBLIC (pk.…), limité aux adresses du site dans le compte Mapbox, passé par
# le workflow depuis le secret de dépôt MAPBOX_TOKEN. Sans lui, la carte
# reste celle d'OpenStreetMap.
MAPBOX = os.environ.get("MAPBOX_TOKEN", "").strip() if SITE.get("mapbox") else ""
if MAPBOX and not re.fullmatch(r"pk\.[A-Za-z0-9._-]+", MAPBOX):
    sys.exit("MAPBOX_TOKEN : il faut un jeton public Mapbox (pk.…), jamais un jeton secret (sk.…)")

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(RACINE, "config")
ANCIEN = "https://fourseasonsproperties.ch"
NOUVEAU = f"https://{DOMAINE}"
FEUILLE = "/css/myproperties-marbella.css"
FEUILLE_FICHE = "/css/myproperties-marbella-fiche.css"
SCRIPT = "/js/myproperties-marbella.js"
LOGO_SOMBRE = "images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg"
ESC = html.escape

TEXTES = {
    "fr": {"titre": (SITE["titre"] or {}).get("fr"), "h1": SITE["h1"]["fr"],
           "ch": "chambres", "sdb": "salles de bain", "hab": "m² habitables", "ter": "m² terrain", "park": "parkings",
           "verrou": "Bien diffusé hors annonce", "mandat": "Mandat confidentiel"},
    "en": {"titre": (SITE["titre"] or {}).get("en"), "h1": SITE["h1"]["en"],
           "ch": "bedrooms", "sdb": "bathrooms", "hab": "m² built", "ter": "m² plot", "park": "parking",
           "verrou": "Off-market property", "mandat": "Confidential mandate"},
}
CLES = {"ch": "Chambres", "sdb": "Salles de bains", "hab": "Surface habitable", "ter": "Surface du terrain",
        "park": "Parkings"}

ICONES = {
    "ch": '<path d="M3 18V8m0 6h18v4M21 14v-2a3 3 0 00-3-3h-7v5M7.5 11.5a1.5 1.5 0 100-.01"/>',
    "sdb": '<path d="M4 12h16v2a5 5 0 01-5 5H9a5 5 0 01-5-5v-2zM6 12V6a2 2 0 014 0M7 19l-1 2m11-2l1 2"/>',
    "hab": '<path d="M4 11l8-6 8 6v8H4v-8zm6 8v-5h4v5"/>',
    "ter": '<path d="M4 5h16v14H4zM4 9h4V5m12 10h-5v4"/>',
    "park": '<path d="M5 16v3m14-3v3M4 16h16v-3l-2-5H6l-2 5z"/><circle cx="8" cy="13" r=".8"/><circle cx="16" cy="13" r=".8"/>',
    "lieu": '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0113 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
    "verrou": '<rect x="4" y="10.5" width="16" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
}


def icone(nom):
    return ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONES[nom]}</svg>')


def lire(relatif):
    return open(os.path.join(DOSSIER, relatif), encoding="utf-8").read()


def ecrire(relatif, texte):
    open(os.path.join(DOSSIER, relatif), "w", encoding="utf-8").write(texte)


# ── Les biens ─────────────────────────────────────────────────────

def biens_du_site():
    annonces = json.load(open(os.path.join(CONFIG, "myproperties-objets.json"), encoding="utf-8"))["annonces"]
    if PRINCIPAL:
        # Les biens suisses (et Chamonix) : ni Marbella ni Dubaï. Le mandat
        # confidentiel en est, sous sa carte verrouillée.
        return [a for a in annonces if a["localite_slug"] not in ("marbella", "dubai") and a.get("photos")]
    return [a for a in annonces if a["localite_slug"] == DESTINATION and a.get("photos") and not a.get("prive")]


def valeur(annonce, cle, langue):
    """La valeur d'un détail (« Chambres »…), en anglais si la traduction en porte une."""
    for i, (k, v) in enumerate(annonce["details"]):
        if k != cle:
            continue
        if langue == "en":
            en = (annonce.get("en", {}).get("details") or [])
            if i < len(en) and en[i]:
                v = en[i]
        v = FICHE.nombre(v).strip()
        return None if v in ("", "\u2014", "\u2013") else v
    return None


def lieu(annonce):
    if PRINCIPAL:
        return annonce["localite"]
    for k, v in annonce["details"]:
        if k == "Quartier" and v:
            return v
    return annonce["adresse"].split(",")[0]


def carte_verrouillee(annonce, langue):
    """Un mandat confidentiel : sa commune seule, rien de ce qui désigne le bien."""
    t = TEXTES[langue]
    return f"""
<a class="mb-carte mb-verrou" href="property/{ESC(annonce['slug'])}">
<div class="mb-visuel">{icone("verrou")}</div>
<div class="mb-corps">
<h2 class="mb-titre">{t['verrou']}</h2>
<div class="mb-ligne"><p class="mb-lieu">{icone("lieu")}<span>{ESC(lieu(annonce))}</span></p><p class="mb-prix">{t['mandat']}</p></div>
</div>
</a>"""


def carte(annonce, langue):
    if annonce.get("prive"):
        return carte_verrouillee(annonce, langue)
    t = TEXTES[langue]
    en = annonce.get("en", {}) if langue == "en" else {}
    titre = en.get("titre") or annonce["titre"]
    prix = en.get("prix") or annonce["prix"]
    image = annonce.get("carte") or annonce["photos"][0][0]
    prefixe = "/" if langue == "en" else ""
    chiffres = "".join(
        f'<li><span class="mb-ic">{icone(k)}</span><span class="mb-n"><b>{ESC(v)}</b><small>{t[k]}</small></span></li>'
        for k in SITE["chiffres"] if (v := valeur(annonce, CLES[k], langue)))
    return f"""
<a class="mb-carte" href="property/{ESC(annonce['slug'])}">
<div class="mb-visuel"><img src="{prefixe}images/{ESC(image)}" alt="{ESC(titre)}" loading="lazy" decoding="async"/></div>
<div class="mb-corps">
<h2 class="mb-titre{' mb-long' if len(titre) > 34 else ''}">{ESC(titre)}</h2>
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


def langues(chemin_fr, langue):
    """La bascule FR EN du pied de page : la langue courante, et un lien vers l'autre."""
    chemin_en = "/en" + chemin_fr
    if langue == "fr":
        return f'<span aria-current="true">FR</span><a href="{chemin_en}" hreflang="en" lang="en">EN</a>'
    return f'<a href="{chemin_fr}" hreflang="fr" lang="fr">FR</a><span aria-current="true">EN</span>'


def pied(chemin_fr, langue):
    return f'<footer class="mb-pied"><p>{DOMAINE}</p><nav class="mb-langue" aria-label="Langue">{langues(chemin_fr, langue)}</nav></footer>'


def habille(soup, script=False):
    """Plus rien du gabarit : ses feuilles s'en vont, la feuille du site Marbella arrive.

    L'en-tête garde le reste : titre, description, canonical, hreflang, mesure
    d'audience. Les scripts du gabarit, eux, étaient dans le corps, déjà vidé
    par l'appelant : on ne touche pas aux scripts du nouveau corps (la liste
    des photos de la visionneuse en est un).
    """
    for lien in soup.find_all("link", rel="stylesheet"):
        lien.decompose()
    soup.head.append(soup.new_tag("link", rel="stylesheet", type="text/css", href=FEUILLE))
    if script:
        soup.head.append(soup.new_tag("link", rel="stylesheet", type="text/css", href=FEUILLE_FICHE))
        soup.body.append(soup.new_tag("script", src=SCRIPT, defer=""))


def accueil(relatif, biens, langue):
    soup = BeautifulSoup(lire(relatif), "html.parser")
    # Le miroir anglais appelle ses fichiers depuis la racine (myproperties-anglais.py).
    prefixe = "/" if langue == "en" else ""
    t = TEXTES[langue]
    if soup.body is None:
        sys.exit(f"{relatif} : pas de <body>")
    soup.body.clear()
    soup.body.append(BeautifulSoup(f"""
<header class="mb-barre"><div class="mb-barre-dedans"><a class="mb-logo" href="./"><img src="{prefixe}{LOGO_SOMBRE}" alt="Four Seasons Properties"/></a><nav class="mb-langue mb-langue-haut" aria-label="Langue">{langues("/", langue)}</nav></div></header>
<main class="mb-page">
<h1 class="mb-h1">{t['h1']}</h1>
<div class="mb-grille">{''.join(carte(a, langue) for a in biens)}
</div>
</main>
{pied("/", langue)}""", "html.parser"))
    habille(soup)
    if t["titre"]:
        if soup.title:
            soup.title.string = t["titre"]
        for meta in soup.select('meta[property="og:title"], meta[property="twitter:title"]'):
            meta["content"] = t["titre"]
    ecrire(relatif, str(soup))


def fiche(relatif, annonce, langue, quartiers):
    """Une fiche au design du site Marbella : l'en-tête de la page reste, le corps est refait."""
    soup = BeautifulSoup(lire(relatif), "html.parser")
    if soup.body is None:
        sys.exit(f"{relatif} : pas de <body>")
    soup.body.clear()
    soup.body.attrs = {}
    chemin = f"/property/{annonce['slug']}"
    corps = FICHE.corps(annonce, langue, quartiers, langues(chemin, langue), accroche=SITE["accroche"],
                        lieu=lieu(annonce) if PRINCIPAL else None, mapbox=MAPBOX or None).replace("{DOMAINE}", DOMAINE)
    soup.body.append(BeautifulSoup(corps, "html.parser"))
    habille(soup, script=True)
    ecrire(relatif, str(soup))


# ── Le reste de la copie ──────────────────────────────────────────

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
    if PRINCIPAL:
        return retirees  # le site principal garde sa gestion
    # La gestion : ses modules restent (le worker les importe), le reste s'en va.
    gestion = os.path.join(DOSSIER, "gestion")
    for f in os.listdir(gestion):
        chemin = os.path.join(gestion, f)
        if f.endswith(".mjs"):
            continue
        shutil.rmtree(chemin) if os.path.isdir(chemin) else os.remove(chemin)
    return retirees


def ouvre_le_worker():
    if PRINCIPAL:
        return  # le site principal garde sa porte et sa gestion
    source = lire("_worker.js")
    for avant, apres in (("const SITE_PUBLIC = false;", "const SITE_PUBLIC = true;"),
                         ("const GESTION_ACTIVE = true;", "const GESTION_ACTIVE = false;")):
        if source.count(avant) != 1:
            sys.exit(f"_worker.js : « {avant} » introuvable, le worker a changé")
        source = source.replace(avant, apres)
    ecrire("_worker.js", source)


# La page du mot de passe du site principal (concept « P5 », Julien,
# 13.11.2026) : la vidéo de Marbella en plein écran, un voile uni, et tout le
# texte aligné sur la marge du logo. Textes du gabarit repris tels quels. Le
# worker (pageAcces) retouche toujours les mêmes ancres : la phrase
# « paragraph-large mg-top-small », l'encart « error-message-wrapper » et le
# champ caché « path ». La vidéo vient du site Marbella, public : le .ch
# n'ouvre rien de plus avant le mot de passe.
ACCES_VIDEO = "https://fsp-marbella.pages.dev/videos/marbella-villa-liora.mp4"
ACCES_AFFICHE = "https://fsp-marbella.pages.dev/images/marbella-villa-liora-01.jpg"
ACCES_STYLE = """
@font-face{font-family:'FSP Poppins';font-weight:400;font-display:swap;src:url(/fonts/poppins-400-latin.woff2) format('woff2')}
@font-face{font-family:'FSP Poppins';font-weight:500;font-display:swap;src:url(/fonts/poppins-500-latin.woff2) format('woff2')}
/* Règle stricte : une seule ligne verticale (la marge du logo), trois tailles :
   40 (titre), 15 (phrase, champ), 12 (tout le reste, un seul style). */
:root{--ac-m:max(16px,4vw);--ac-encre:#0c1836}
html,body{margin:0;height:100%;background:#fff}
body{font-family:'FSP Poppins',system-ui,sans-serif;color:#fff;overflow:hidden}
*{box-sizing:border-box}
.ac-fond{position:fixed;inset:0;width:100%;height:100%;object-fit:cover}
.ac-voile{position:fixed;inset:0;background:rgba(12,24,54,.32)}
.ac-barre{position:fixed;z-index:3;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:center;padding:28px var(--ac-m)}
.ac-barre img{display:block;height:30px;width:auto}
.ac-langue,.ac-langue a,.ac-bas label,.ac-bas [type=submit],.ac-pied,.ac-bas .error-message-wrapper{font-size:12px;font-weight:500;letter-spacing:.04em}
.ac-langue a{color:#fff;margin-left:16px;text-decoration:none}
.ac-bas{position:fixed;z-index:2;left:var(--ac-m);right:var(--ac-m);bottom:84px;display:flex;flex-direction:column;align-items:flex-start}
.ac-bas h1{margin:0;font-size:40px;font-weight:500;letter-spacing:.08em;line-height:1.1;text-transform:uppercase}
.ac-bas p.paragraph-large{margin:16px 0 0;max-width:420px;font-size:15px;line-height:1.6}
.ac-bas .error-message-wrapper{display:none;margin-top:16px}
.ac-bas form{margin-top:32px;width:min(420px,100%);display:grid;grid-template-columns:1fr auto;column-gap:16px;row-gap:8px;align-items:end}
.ac-bas label{grid-column:1/-1}
.ac-bas [type=password]{width:100%;font:inherit;font-size:15px;line-height:1.6;padding:8px 0;border:0;border-bottom:2px solid #fff;border-radius:0;background:transparent;color:#fff;outline:none}
.ac-bas [type=submit]{font-family:inherit;padding:12px 28px;border:0;border-radius:0;background:#fff;color:var(--ac-encre);cursor:pointer}
.ac-pied{position:fixed;z-index:2;left:var(--ac-m);right:var(--ac-m);bottom:28px;margin:0}
@media(max-width:700px){.ac-bas{bottom:112px}.ac-bas h1{font-size:30px}.ac-bas form{grid-template-columns:1fr;row-gap:16px}.ac-bas label{margin-bottom:-8px}.ac-bas [type=submit]{width:100%}}
@media(prefers-reduced-motion:reduce){.ac-fond{display:none}.ac-voile{background:var(--ac-encre)}}
"""


def page_acces(relatif):
    """La page du mot de passe, refaite au concept P5 avec ses propres textes."""
    soup = BeautifulSoup(lire(relatif), "html.parser")
    texte = lambda sel: soup.select_one(sel).get_text(" ", strip=True)
    titre = texte("h1")
    phrase = soup.select_one("p.paragraph-large.mg-top-small").decode_contents()
    libelle = texte('label[for="pass"]')
    bouton = soup.select_one('input[type="submit"]')
    erreur = texte(".error-message-wrapper > div")
    mention = texte(".footer-bottom-v1 p")
    nav = soup.select_one("nav.langue")
    for e in nav.find_all(["span", "a"]):
        e.attrs.pop("class", None)
    langues_html = "".join(str(e) for e in nav.find_all(["span", "a"]) if e.get("aria-hidden") != "true")
    for lien in soup.find_all("link", rel="stylesheet"):
        lien.decompose()
    style = soup.new_tag("style")
    style.string = ACCES_STYLE
    soup.head.append(style)
    soup.body.clear()
    soup.body.attrs = {}
    soup.body.append(BeautifulSoup(f"""
<video class="ac-fond" src="{ACCES_VIDEO}#t=3" poster="{ACCES_AFFICHE}" autoplay muted playsinline aria-hidden="true"></video>
<script>/* La vidéo commence et finit en fondu au noir : la boucle saute ses trois premières et trois dernières secondes. */
(function(v){{v.addEventListener("timeupdate",function(){{if(v.duration&&v.currentTime>v.duration-3){{v.currentTime=3;v.play();}}}});v.addEventListener("ended",function(){{v.currentTime=3;v.play();}});}})(document.currentScript.previousElementSibling);</script>
<div class="ac-voile"></div>
<header class="ac-barre"><a href="/"><img src="/images/charte/logo-dark-mode.svg" alt="Four Seasons Properties"/></a><nav class="ac-langue" aria-label="Langue">{langues_html}</nav></header>
<main class="ac-bas">
<h1>{ESC(titre)}</h1>
<p class="paragraph-large mg-top-small">{phrase}</p>
<div class="error-message-wrapper"><div>{ESC(erreur)}</div></div>
<form action="/__acces" id="acces" method="post" name="acces">
<label for="pass">{ESC(libelle)}</label>
<input autofocus id="pass" maxlength="256" name="pass" type="password" autocomplete="current-password"/>
<input type="submit" value="{ESC(bouton['value'])}"/>
<input name="path" type="hidden" value="__chemin__"/>
</form>
</main>
<p class="ac-pied">{ESC(mention)}</p>""", "html.parser"))
    ecrire(relatif, str(soup))


# L'ancien accueil du site principal (le portefeuille) et sa fenêtre de
# connexion : plus aucune page ne les charge.
ANCIEN_ACCUEIL = ("css/myproperties-portefeuille.css", "js/myproperties-portefeuille.js",
                  "css/myproperties-connexion.css", "js/myproperties-connexion.js")


def retire_l_ancien_accueil():
    for relatif in ANCIEN_ACCUEIL:
        nom = os.path.basename(relatif)
        for page in pages():
            if nom in lire(page):
                sys.exit(f"{page} charge encore {nom}")
        os.remove(os.path.join(DOSSIER, relatif))


def plan_du_site(slugs):
    """Le plan du site : seulement les pages gardées, au nouveau domaine."""
    source = lire("sitemap.xml")
    garde = lambda bloc: (m := re.search(r"<loc>[^<]*/property/([^<]+)</loc>", bloc)) is None or m.group(1) in slugs
    source = re.sub(r"\s*<url>.*?</url>", lambda m: m.group(0) if garde(m.group(0)) else "", source, flags=re.S)
    ecrire("sitemap.xml", source.replace(ANCIEN, NOUVEAU))
    if PRINCIPAL:
        return  # son robots.txt reste celui du dépôt
    ecrire("robots.txt", f"# Four Seasons Properties {SITE['nom']}, {DOMAINE}\n\nUser-agent: *\nDisallow: /__acces\n\n"
                         f"Sitemap: {NOUVEAU}/sitemap.xml\n")


def verifie(slugs):
    erreurs = []
    for relatif in pages():
        if PRINCIPAL and relatif.startswith("gestion/"):
            continue  # la gestion n'est pas une page du site
        texte = lire(relatif)
        if relatif.startswith(("property/", "en/property/")) and relatif.split("/")[-1][:-5] not in slugs:
            erreurs.append(f"{relatif} : un bien hors de {SITE['nom']}")
        if not (relatif in ("index.html", "401.html", "404.html", "en/index.html", "en/401.html", "en/404.html")
                or relatif.split("/")[-1][:-5] in slugs):
            erreurs.append(f"{relatif} : page inattendue")
        for motif in (ANCIEN, "/gestion/", 'id="connexion"', "myproperties-connexion", "Login"):
            if motif in texte and not (PRINCIPAL and motif == ANCIEN):
                erreurs.append(f"{relatif} : reste « {motif} »")
    worker = lire("_worker.js")
    if PRINCIPAL:
        # Fermé, avec sa gestion : le mandat confidentiel et la préversion gardent leur porte.
        if "const SITE_PUBLIC = false;" not in worker or "const GESTION_ACTIVE = true;" not in worker:
            erreurs.append("_worker.js : le site principal doit rester fermé, avec sa gestion")
        for f in ("index.html", "connexion.html", "serveur.mjs"):
            if not os.path.exists(os.path.join(DOSSIER, "gestion", f)):
                erreurs.append(f"gestion/{f} : manquant, Grégory ne pourrait plus se connecter")
    else:
        for relatif in ("sitemap.xml", "robots.txt"):
            if ANCIEN in lire(relatif):
                erreurs.append(f"{relatif} : reste l'ancien domaine")
        if "const SITE_PUBLIC = true;" not in worker:
            erreurs.append("_worker.js : le site n'est pas ouvert")
    if erreurs:
        sys.exit(f"site {SITE['nom']} :\n  " + "\n  ".join(erreurs))


def main():
    biens = biens_du_site()
    slugs = {a["slug"] for a in biens}
    # Le site suisse n'a pas de carte (Julien, 13.11.2026 : elle ne sert à rien).
    quartiers = {} if PRINCIPAL else json.load(open(os.path.join(CONFIG, f"myproperties-{DESTINATION}-quartiers.json"), encoding="utf-8"))["quartiers"]
    retirees = retire_le_reste(slugs)
    accueil("index.html", biens, "fr")
    accueil("en/index.html", biens, "en")
    for annonce in biens:
        fiche(f"property/{annonce['slug']}.html", annonce, "fr", quartiers)
        fiche(f"en/property/{annonce['slug']}.html", annonce, "en", quartiers)
    for relatif in ("401.html", "404.html", "en/401.html", "en/404.html"):
        soup = BeautifulSoup(lire(relatif), "html.parser")
        nettoie_connexion(soup)
        ecrire(relatif, str(soup))
    for relatif in pages():
        ecrire(relatif, lire(relatif).replace(ANCIEN, NOUVEAU))
    plan_du_site(slugs)
    ouvre_le_worker()
    if PRINCIPAL:
        retire_l_ancien_accueil()
        page_acces("401.html")
        page_acces("en/401.html")
    verifie(slugs)
    sans_carte = [] if PRINCIPAL else sorted({FICHE.detail(a, "Quartier", "fr") for a in biens} - set(quartiers))
    print(f"site {SITE['nom']} : {len(biens)} biens, {retirees} fiches d'ailleurs retirées, domaine {DOMAINE}"
          + (", fond de carte Mapbox" if MAPBOX else "")
          + (f" ; sans carte : {', '.join(sans_carte)}" if sans_carte else ""))


if __name__ == "__main__":
    main()
