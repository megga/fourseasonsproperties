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
et ses quartiers (config/myproperties-dubai-quartiers.json). Comme Marbella,
Greg peut le fermer sous mot de passe (15.11.2026). Sur la carte d'un
bien de Dubaï, les parkings remplacent le terrain (aucun bien n'en a), et le
récapitulatif ne reprend pas l'accroche, qui nomme l'agence partenaire.

Le même script refait enfin le site principal, fourseasonsproperties.ch
(--destination suisse, Julien, 13.11.2026) : mêmes grille et fiche, les biens
qui ne sont ni de Marbella ni de Dubaï. Ce site-là garde son domaine, sa
porte de préversion et sa gestion : le worker n'est pas touché, les pages de
la gestion restent, mais plus aucun « Login » sur les pages du site (Grégory
se connecte directement par /gestion/). Le lieu d'un bien suisse est sa
commune, jamais une rue, et sa fiche n'a pas de carte. Un mandat confidentiel
n'a plus de carte dans la grille (Greg, 14.11.2026) ; sa fiche, au même
design, reste gardée par son mot de passe.

Usage : python3 scripts/myproperties-site-marbella.py <dossier> [--destination marbella|dubai|suisse] [--domaine …]
"""
import hashlib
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
_spec = importlib.util.spec_from_file_location(
    "myproperties_page_acces", os.path.join(os.path.dirname(os.path.abspath(__file__)), "myproperties_page_acces.py"))
ACCES = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ACCES)
_spec = importlib.util.spec_from_file_location(
    "myproperties_tri", os.path.join(os.path.dirname(os.path.abspath(__file__)), "myproperties_tri.py"))
TRI = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(TRI)
_spec = importlib.util.spec_from_file_location(
    "myproperties_devises", os.path.join(os.path.dirname(os.path.abspath(__file__)), "myproperties_devises.py"))
DEVISES = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(DEVISES)

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
if not ARGS:
    sys.exit(__doc__)
DOSSIER = ARGS[0]

# Ce qui distingue un site de destination de l'autre.
DESTINATIONS = {
    # La phrase de l'accueil, une par site (Greg, 16.11.2026), exactement ces majuscules.
    "marbella": {"domaine": "fspmarbella.com", "devise": "EUR", "phrase": "Where Spanish Elegance Meets Luxury Real Estate", "chiffres": ("ch", "sdb", "hab", "ter"), "accroche": True, "mapbox": True, "porte": True,
                 # L'écran de bienvenue : ses deux lignes et son bouton, en anglais pour les deux langues (Greg, 15.11.2026).
                 "bienvenue": {"video": "marbella-bienvenue-1080.mp4", "video_mobile": "marbella-bienvenue-720.mp4", "affiche": "marbella-villa-sienna-01.jpg"},
                 "apercu": "apercu-marbella.jpg",
                 "titre": {"fr": "Marbella - Four Seasons Properties", "en": "Marbella - Four Seasons Properties"},
                 "h1": {"fr": "Les biens de Marbella", "en": "Properties in Marbella"}, "nom": "Marbella"},
    # La porte et l'écran de bienvenue de Dubaï (Greg, 15 et 17.11.2026) : une vidéo, comme Marbella. Elle montre l'intérieur de
    # l'Alba Residence (Marbella), recoupée de sa terrasse et de sa fin (19.11.2026, Julien : « une vidéo de Marbella, si possible à l'intérieur »).
    # Si elle manque, la photo de la tour et de Burj Khalifa (R2) sert de repli.
    "dubai": {"domaine": "fspdubai.com", "devise": "AED", "phrase": "Where Dubai’s Grandeur Meets Luxury Real Estate", "chiffres": ("ch", "sdb", "hab", "park"), "accroche": False, "porte": True,
              "fond_porte": "dubai-op-price-burj-khalifa-view-elegant-2br-01.jpg",
              "bienvenue": {"video": "dubai-bienvenue-1080.mp4", "video_mobile": "dubai-bienvenue-720.mp4", "affiche": "dubai-bienvenue-affiche.jpg"},
              "apercu": "apercu-dubai.jpg",
              "titre": {"fr": "Dubaï - Four Seasons Properties", "en": "Dubai - Four Seasons Properties"},
              "h1": {"fr": "Les biens de Dubaï", "en": "Properties in Dubai"}, "nom": "Dubaï"},
    # Le site principal : il reste fermé, garde sa gestion et son titre.
    # fspgeneva.com depuis le 16.11.2026 (Greg) ; l'ancien domaine y renvoie (_worker.js).
    "suisse": {"domaine": "fspgeneva.com", "devise": "CHF", "phrase": "Where Swiss Elegance Meets Luxury Real Estate", "chiffres": ("ch", "sdb", "hab", "ter"), "accroche": True,
               "apercu": "apercu-geneve.jpg",
               "titre": None, "h1": {"fr": "Nos biens", "en": "Our properties"}, "nom": "Suisse", "principal": True},
}
DESTINATION = sys.argv[sys.argv.index("--destination") + 1] if "--destination" in sys.argv else "marbella"
if DESTINATION not in DESTINATIONS:
    sys.exit(f"destination inconnue : {DESTINATION!r}")
SITE = DESTINATIONS[DESTINATION]
# Les prix en francs suisses, sur demande, pour Marbella et Dubaï (Greg, 16.11.2026) : le taux du jour de la BCE
# (--hors-ligne : le dernier gardé). Rien pour le site suisse.
TAUX = DEVISES.attributs(SITE["devise"], DEVISES.taux(en_ligne="--hors-ligne" not in sys.argv)) if SITE["devise"] != "CHF" else {}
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
# Les animations des trois sites (Julien, 13.11.2026) : Motion, la version sans
# React de Framer Motion, servi depuis le site, puis notre script.
MOTION = "/js/motion.js"
SCRIPT_MOTION = "/js/myproperties-motion.js"
# Le bouton « Revenir en haut », sur toutes les pages des trois sites (Greg, 16.11.2026).
SCRIPT_HAUT = "/js/myproperties-haut.js"
SCRIPT_DEVISE = "/js/myproperties-devise.js"
# La déconnexion et les 5 minutes d'un site fermé (Greg, 16.11.2026).
SCRIPT_SESSION = "/js/myproperties-session.js"
# Les photos ne s'enregistrent plus d'un clic droit, d'un appui long ni d'un glisser (Greg, 26.11.2026), sur la
# grille comme sur les fiches ; la partie CSS est dans la feuille du site.
SCRIPT_PHOTOS = "/js/myproperties-photos.js"
GRILLE = "/js/myproperties-grille.js"
# Le cadenas des cartes (Greg, 15.11.2026) : js/myproperties-cadenas.js, et pour Greg
# les cartes des biens déjà masqués, que le worker ne sert qu'à sa session (gestion/cadenas.mjs).
CADENAS = "/js/myproperties-cadenas.js"
CARTES_CACHEES = "cadenas/cartes.json"
# Les biens par accès (Greg, 9.12.2026) : à quel bien appartient chaque photo, lu par le worker.
BIENS_PAR_PHOTO = "cadenas/biens.json"
# Posé dans l'en-tête : masque ce qui va apparaître jusqu'à l'arrivée du script,
# et se retire seul au bout de 3 secondes s'il n'arrive pas.
ATTENTE_MOTION = ('(function(r){if(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches)return;'
                  'r.classList.add("fsp-mo");setTimeout(function(){r.classList.remove("fsp-mo");},3000);})(document.documentElement);')
LOGO_SOMBRE = "images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg"
ESC = html.escape

TEXTES = {
    "fr": {"titre": (SITE["titre"] or {}).get("fr"), "h1": SITE["h1"]["fr"],
           "ch": "chambres", "sdb": "salles de bain", "hab": "m² habitables", "ter": "m² terrain", "park": "parkings"},
    "en": {"titre": (SITE["titre"] or {}).get("en"), "h1": SITE["h1"]["en"],
           "ch": "bedrooms", "sdb": "bathrooms", "hab": "m² built", "ter": "m² plot", "park": "parking"},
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
}


def icone(nom):
    return ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONES[nom]}</svg>')


def lire(relatif):
    return open(os.path.join(DOSSIER, relatif), encoding="utf-8").read()


def ecrire(relatif, texte):
    open(os.path.join(DOSSIER, relatif), "w", encoding="utf-8").write(texte)


# ── Les biens ─────────────────────────────────────────────────────

def objets():
    """La donnée des biens, chaque annonce avec son rang d'ajout (_recent, lu par « Les plus récents ») : comme dans
    la gestion (app/vues.js), la date d'ajout d'abord, sinon la place dans la donnée ; les biens masqués, rangés à
    part, passent avant tous les autres."""
    d = json.load(open(os.path.join(CONFIG, "myproperties-objets.json"), encoding="utf-8"))
    annonces, masquees = d.get("annonces") or [], d.get("masquees") or []
    places = [(a.get("ajoutee") or "", i - len(masquees), a) for i, a in enumerate(masquees)] + [(a.get("ajoutee") or "", i, a) for i, a in enumerate(annonces)]
    for rang, (_, _, a) in enumerate(sorted(places, key=lambda x: (x[0], x[1]))):
        a["_recent"] = rang
    return d


def biens_du_site():
    annonces = objets()["annonces"]
    if PRINCIPAL:
        # Les biens suisses (et Chamonix) : ni Marbella ni Dubaï. Le mandat
        # confidentiel en est pour sa fiche, mais n'a pas de carte dans la grille.
        return [a for a in annonces if a["localite_slug"] not in ("marbella", "dubai") and a.get("photos")]
    return [a for a in annonces if a["localite_slug"] == DESTINATION and a.get("photos") and not a.get("prive")]


def biens_caches():
    """Les biens masqués de ce site (pas les mandats hors marché, qui n'ont jamais de carte, ni les archivés)."""
    masquees = objets().get("masquees") or []
    du_site = (lambda a: a["localite_slug"] not in ("marbella", "dubai")) if PRINCIPAL else (lambda a: a["localite_slug"] == DESTINATION)
    return [a for a in masquees if du_site(a) and a.get("photos") and not a.get("prive") and not a.get("archivee")]


def par_prix(biens):
    """(rang de la sélection, bien), du plus cher au moins cher (Greg, 16.11.2026) : la grille arrive déjà dans
    l'ordre du tri par défaut, sans se réordonner au chargement ; le rang garde l'ordre « Sélection ». Sans prix
    comparable (sur demande, location, confidentiel), à la fin, comme le fait le tri du navigateur."""
    def prix(a):
        n = TRI.attributs(a, 0)
        m = re.search(r'data-prix="(\d+)"', n)
        return int(m.group(1)) if m else None
    rangs = list(enumerate(biens))
    return sorted(rangs, key=lambda x: (prix(x[1]) is None, -(prix(x[1]) or 0), x[0]))


def cartes_cachees():
    """Les cartes des biens masqués, par langue, pour la session du cadenas : jamais dans une page."""
    biens = biens_caches()
    cartes = {langue: {a["slug"]: carte(a, langue, 1000 + i).strip() for i, a in enumerate(biens)} for langue in ("fr", "en")}
    os.makedirs(os.path.join(DOSSIER, os.path.dirname(CARTES_CACHEES)), exist_ok=True)
    ecrire(CARTES_CACHEES, json.dumps(cartes, ensure_ascii=False))
    return len(biens)


def biens_par_photo():
    """Les biens par accès (Greg, 9.12.2026) : chaque photo d'un bien du site, affiché ou masqué, l'image de sa
    carte, ses vidéos et ses documents, pour que le worker sache à quel bien appartient un fichier (_worker.js, par
    env.ASSETS.fetch ; le verrou des fiches s'en sert aussi pour les documents). Jamais servi
    tel quel : le worker refuse /cadenas/. Ni les mandats hors marché, ni les archivés. Clés triées : le fichier
    ne change que si les biens changent."""
    biens = [a for a in biens_du_site() + biens_caches() if not a.get("prive") and not a.get("archivee")]
    photos, cartes, videos, documents = {}, {}, {}, {}
    # Les vidéos et les documents d'un bien (PDF de la gestion : « <slug>-<nom>-<4 signes>.pdf ») : un fichier
    # rangé dans R2, jamais un lien externe. Deux biens peuvent partager une vidéo (marbella-casa-blanche.mp4).
    fichier = lambda nom: isinstance(nom, str) and nom and "/" not in nom and not nom.startswith("http")
    for a in biens:
        image = a.get("carte") or a["photos"][0][0]
        cartes[a["slug"]] = image
        for nom in {p[0] for p in a["photos"]} | {image}:
            photos.setdefault(nom, set()).add(a["slug"])
        for table, cle in ((videos, "videos"), (documents, "documents")):
            for entree in a.get(cle) or []:
                if entree and fichier(entree[0]):
                    table.setdefault(entree[0], set()).add(a["slug"])
    triee = lambda table: {nom: sorted(s) for nom, s in table.items()}
    manifeste = {"photos": triee(photos), "cartes": cartes, "videos": triee(videos), "documents": triee(documents)}
    os.makedirs(os.path.join(DOSSIER, os.path.dirname(BIENS_PAR_PHOTO)), exist_ok=True)
    ecrire(BIENS_PAR_PHOTO, json.dumps(manifeste, ensure_ascii=False, sort_keys=True))
    return len(cartes)


# Les chiffres d'une carte (Julien, 14.12.2026 : des cartes presque vides). Le détail au nom exact d'abord ; sinon son
# autre nom (« Surface de la parcelle » pour le terrain) ; sinon le chiffre clé que la gestion pose pour la fiche
# (annonce["cles"] : surface, chambres, salles de bains, parkings). Un nombre de pièces ne garde que son chiffre
# (« 4 chambres et un bureau » → « 4 »).
AUTRES_NOMS = {"Surface du terrain": ("Surface de la parcelle",)}
RANG_CLE = {"Surface habitable": 0, "Chambres": 1, "Salles de bains": 2, "Parkings": 3}
VIDE = ("", "0", "\u2014", "\u2013")


def valeur(annonce, cle, langue):
    """La valeur d'un chiffre de la carte (« Chambres »…), en anglais si la traduction en porte une, ou None."""
    def propre(v):
        v = FICHE.nombre(str(v or "")).strip()
        if cle != "Surface habitable" and cle != "Surface du terrain":
            m = re.match(r"\d+", v)
            v = m.group(0) if m else v
        return None if v in VIDE else v

    en = annonce.get("en", {}) if langue == "en" else {}
    for nom in (cle, *AUTRES_NOMS.get(cle, ())):
        for i, (k, v) in enumerate(annonce["details"]):
            if k != nom:
                continue
            traduits = en.get("details") or []
            if i < len(traduits) and traduits[i]:
                v = traduits[i]
            if (v := propre(v)) is not None:
                return v
    rang = RANG_CLE.get(cle)
    cles = en.get("cles") or annonce.get("cles") or []
    return propre(cles[rang]) if rang is not None and rang < len(cles) else None


def lieu(annonce):
    """Le quartier d'un bien de Marbella ou de Dubaï, sinon sa commune : jamais une adresse."""
    if PRINCIPAL:
        return annonce["localite"]
    for k, v in annonce["details"]:
        if k == "Quartier" and v:
            return v
    return annonce["localite"]


# Les photos de la première rangée se chargent tout de suite, la première en priorité (Julien, 15.12.2026) : en
# « lazy », le navigateur attend la mise en page pour les demander, et la grille arrivait sans ses photos.
PREMIERES = 4


def carte(annonce, langue, rang=0, place=PREMIERES):
    t = TEXTES[langue]
    en = annonce.get("en", {}) if langue == "en" else {}
    titre = en.get("titre") or annonce["titre"]
    prix = en.get("prix") or annonce["prix"]
    image = annonce.get("carte") or annonce["photos"][0][0]
    prefixe = "/" if langue == "en" else ""
    chiffres = "".join(
        f'<li><span class="mb-ic">{icone(k)}</span><span class="mb-n"><b>{ESC(v)}</b><small>{t[k]}</small></span></li>'
        for k in SITE["chiffres"] if (v := valeur(annonce, CLES[k], langue)))
    chargement = 'loading="lazy"' if place >= PREMIERES else ('fetchpriority="high"' if place == 0 else 'loading="eager"')
    return f"""
<a class="mb-carte" href="property/{ESC(annonce['slug'])}" {TRI.attributs(annonce, rang)} data-cherche="{ESC(TRI.cherche(annonce["titre"], annonce.get("en", {}).get("titre"), lieu(annonce)))}">
<div class="mb-visuel"><img src="{prefixe}images/{ESC(image)}" alt="{ESC(titre)}" {chargement} decoding="async"/></div>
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


def pied():
    """Le pied de l'accueil. Le choix de langue est en haut (Greg, 14.11.2026)."""
    return f'<footer class="mb-pied"><p>{DOMAINE}</p></footer>'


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
    attente = soup.new_tag("script")
    attente.string = ATTENTE_MOTION
    soup.head.append(attente)
    if script:
        soup.head.append(soup.new_tag("link", rel="stylesheet", type="text/css", href=FEUILLE_FICHE))
        soup.body.append(soup.new_tag("script", src=SCRIPT, defer=""))
    soup.body.append(soup.new_tag("script", src=MOTION, defer=""))
    soup.body.append(soup.new_tag("script", src=SCRIPT_MOTION, defer=""))
    soup.body.append(soup.new_tag("script", src=SCRIPT_SESSION, defer=""))
    soup.body.append(soup.new_tag("script", src=SCRIPT_HAUT, defer=""))
    soup.body.append(soup.new_tag("script", src=SCRIPT_PHOTOS, defer=""))
    if TAUX and soup.html is not None:
        soup.html.attrs.update(TAUX)
        soup.body.append(soup.new_tag("script", src=SCRIPT_DEVISE, defer=""))


def accueil(relatif, biens, langue):
    soup = BeautifulSoup(lire(relatif), "html.parser")
    # Le miroir anglais appelle ses fichiers depuis la racine (myproperties-anglais.py).
    prefixe = "/" if langue == "en" else ""
    t = TEXTES[langue]
    if soup.body is None:
        sys.exit(f"{relatif} : pas de <body>")
    soup.body.clear()
    # La barre (logo, FR EN) et, dessous, le prix et le tri restent en haut quand on fait
    # défiler la grille (Greg, 15.11.2026) : un seul bloc collant.
    soup.body.append(BeautifulSoup(f"""
<div class="mb-haut">
<header class="mb-barre"><div class="mb-barre-dedans"><a class="mb-logo" href="./"><img src="{prefixe}{LOGO_SOMBRE}" alt="Four Seasons Properties"/></a><nav class="mb-langue mb-langue-haut" aria-label="Langue">{langues("/", langue)}</nav></div></header>
{TRI.barre(langue, SITE["devise"], TRI.types_de(a for a in biens if not a.get("prive")), TRI.transactions_de(a for a in biens if not a.get("prive")))}
</div>{bienvenue(langue, prefixe)}
<main class="mb-page">
<h1 class="mb-h1">{t['h1']}</h1>
<div class="mb-grille">{''.join(carte(a, langue, i, place) for place, (i, a) in enumerate(par_prix(a for a in biens if not a.get("prive"))))}
</div>
</main>
{pied()}""", "html.parser"))
    habille(soup)
    soup.body.append(soup.new_tag("script", src=GRILLE, defer=""))
    soup.body.append(soup.new_tag("script", src=CADENAS, defer=""))
    if t["titre"]:
        if soup.title:
            soup.title.string = t["titre"]
        for meta in soup.select('meta[property="og:title"], meta[property="twitter:title"]'):
            meta["content"] = t["titre"]
    ecrire(relatif, str(soup))


def apercu():
    """L'image d'aperçu du lien (WhatsApp, messageries), propre à chaque site (Greg, 19.11.2026) : le château de Choully
    sortait pour Marbella et Dubaï. 1200 x 630, rangée sous images/charte/ (que le worker sert avant le mot de passe),
    et appelée par une adresse complète, comme l'exigent les messageries. Changer l'image change le suffixe ?v=."""
    src = os.path.join(RACINE, "templates", "myproperties", "images", SITE["apercu"])
    cible = os.path.join(DOSSIER, "images", "charte", "apercu.jpg")
    os.makedirs(os.path.dirname(cible), exist_ok=True)
    shutil.copyfile(src, cible)
    version = hashlib.sha1(open(src, "rb").read()).hexdigest()[:8]
    lien = f"https://{DOMAINE}/images/charte/apercu.jpg?v={version}"
    for relatif in ("index.html", "en/index.html", "401.html", "en/401.html"):
        if not os.path.exists(os.path.join(DOSSIER, relatif)):
            continue
        soup = BeautifulSoup(lire(relatif), "html.parser")
        for m in soup.select('meta[property="og:image"], meta[name="twitter:image"], meta[property="twitter:image"]'):
            m["content"] = lien
        for nom, valeur in (("og:image:width", "1200"), ("og:image:height", "630")):
            if soup.head is not None and not soup.select(f'meta[property="{nom}"]'):
                soup.head.append(soup.new_tag("meta", property=nom, content=valeur))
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
                        lieu=lieu(annonce), mapbox=MAPBOX or None).replace("{DOMAINE}", DOMAINE)
    soup.body.append(BeautifulSoup(corps, "html.parser"))
    habille(soup, script=True)
    ecrire(relatif, str(soup))


def bienvenue(langue, prefixe):
    """L'écran de bienvenue (Julien, 13.11.2026), au style de la page du mot de passe du .ch.

    La vidéo en plein écran, la phrase de la page du mot de passe (sans titre :
    le nom est déjà dans le logo, Julien, 15.11.2026),
    en anglais quelle que soit la langue (Greg, 15.11.2026), un bouton « Enter ». Une fois par
    visite : le script qui suit le montre si la visite ne l'a pas encore vu,
    sans quoi (ou sans JavaScript) l'accueil s'affiche directement. La vidéo
    est recoupée sans ses fondus au noir, sans son, et boucle d'elle-même
    (marbella-bienvenue-1080 et -720, 13.11.2026 : l'ancienne boucle revenait
    en arrière à la main et faisait recharger les téléphones). Sans vidéo
    (Dubaï, 17.11.2026), une photo ; si elle manque, le fond bleu.

    Le bouton n'est plus sélectionné d'office : la sélection l'entourait d'un
    trait bleu (Greg, 17.11.2026). Au clavier, Tab y mène.
    """
    b = SITE.get("bienvenue")
    if not b:
        return ""
    phrase, bouton = SITE.get("phrase", ACCES.PHRASE), ACCES.BOUTON
    fond = (f'<video poster="/images/{b["affiche"]}" autoplay muted loop playsinline preload="auto" aria-hidden="true">'
            f'<source src="/videos/{b["video_mobile"]}" media="(max-width: 820px)" type="video/mp4">'
            f'<source src="/videos/{b["video"]}" type="video/mp4"></video>') if b.get("video") else (
            f'<img src="/images/{b["photo"]}" alt="" aria-hidden="true" onerror="this.remove()"/>')
    return f"""
<div class="mb-bienvenue" lang="en" role="dialog" aria-modal="true" aria-labelledby="mb-bienvenue-titre" hidden>
{fond}
<div class="mb-bienvenue-bas">
<h2 id="mb-bienvenue-titre">{ESC(phrase)}</h2>
<button type="button">{ESC(bouton)}</button>
</div>
</div>
<script>(function(e){{try{{if(sessionStorage.getItem("fsp-bienvenue"))return;}}catch(x){{}}
e.hidden=false;document.documentElement.classList.add("mb-accueilli");
var v=e.querySelector("video"),b=e.querySelector("button");
var p=v&&v.play&&v.play();if(p&&p.catch)p.catch(function(){{}});
b.addEventListener("click",function(){{try{{sessionStorage.setItem("fsp-bienvenue","1");}}catch(x){{}}
var fin=function(){{e.hidden=true;if(v)v.pause();document.documentElement.classList.remove("mb-accueilli");}};
if(window.fspSortie)window.fspSortie(e,fin);else fin();}});
}})(document.currentScript.previousElementSibling);</script>"""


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
    remplacements = [("const SITE_PUBLIC = false;", "const SITE_PUBLIC = true;"),
                     ("const GESTION_ACTIVE = true;", "const GESTION_ACTIVE = false;")]
    # La porte que Greg ferme ou ouvre (14.11.2026), avec ce que sa page montre avant le mot de passe.
    if SITE.get("porte"):
        b = SITE.get("bienvenue")
        libres = ([f"/videos/{b['video']}", f"/videos/{b['video_mobile']}", f"/images/{b['affiche']}"] if b and b.get("video")
                  else [f"/images/{SITE['fond_porte']}"])
        remplacements += [('const PORTE_SITE = "";', f'const PORTE_SITE = "{DESTINATION}";'),
                          ("const LIBRES_PORTE = [];", f"const LIBRES_PORTE = {json.dumps(libres)};")]
    for avant, apres in remplacements:
        if source.count(avant) != 1:
            sys.exit(f"_worker.js : « {avant} » introuvable, le worker a changé")
        source = source.replace(avant, apres)
    ecrire("_worker.js", source)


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
        # Son robots.txt reste celui du dépôt, au nouveau domaine (fspgeneva.com, 16.11.2026).
        ecrire("robots.txt", lire("robots.txt").replace(ANCIEN, NOUVEAU).replace("fourseasonsproperties.ch", DOMAINE))
        return
    ecrire("robots.txt", f"# Four Seasons Properties {SITE['nom']}, {DOMAINE}\n\nUser-agent: *\nDisallow: /__acces\n\n"
                         f"Sitemap: {NOUVEAU}/sitemap.xml\n")


def versionne():
    """Chaque page appelle la feuille et les scripts du site avec leur empreinte (« ?v=… »).

    Cloudflare les garde quatre heures dans le navigateur : sans empreinte, une
    mise à jour (le menu « Trier », Julien, 14.11.2026) n'arrivait pas tout de
    suite chez ceux qui avaient déjà ouvert le site.
    """
    fichiers = (FEUILLE, FEUILLE_FICHE, SCRIPT, MOTION, SCRIPT_MOTION, SCRIPT_HAUT, SCRIPT_DEVISE, SCRIPT_SESSION, SCRIPT_PHOTOS, GRILLE, CADENAS)
    empreintes = {}
    for f in fichiers:
        chemin = os.path.join(DOSSIER, f.lstrip("/"))
        if os.path.exists(chemin):
            empreintes[f] = hashlib.sha256(open(chemin, "rb").read()).hexdigest()[:10]
    for relatif in pages():
        if relatif.startswith("gestion/"):
            continue
        texte = lire(relatif)
        neuf = texte
        for f, e in empreintes.items():
            neuf = neuf.replace(f'"{f}"', f'"{f}?v={e}"')
        if neuf != texte:
            ecrire(relatif, neuf)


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
        if relatif.split("/")[-1] not in ("401.html", "404.html") and os.path.basename(SCRIPT_PHOTOS) not in texte:
            erreurs.append(f"{relatif} : les photos n'y sont pas protégées ({os.path.basename(SCRIPT_PHOTOS)})")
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
        if SITE.get("porte") and f'const PORTE_SITE = "{DESTINATION}";' not in worker:
            erreurs.append("_worker.js : la porte du site n'est pas posée")
    if erreurs:
        sys.exit(f"site {SITE['nom']} :\n  " + "\n  ".join(erreurs))


VILLE_LOGO = {"marbella": "marbella", "dubai": "dubai", "suisse": "geneve"}


def logos_de_ville():
    """Le logo de la ville à la place du logo commun (Julien, 14.11.2026 : « à droite
    de l'icône, Geneva, Dubai, Marbella »). La gestion garde le nom entier."""
    v = VILLE_LOGO[DESTINATION]
    n = 0
    for racine, dossiers, fichiers in os.walk(DOSSIER):
        if os.path.relpath(racine, DOSSIER).split(os.sep)[0] == "gestion":
            continue
        for f in fichiers:
            if not f.endswith(".html"):
                continue
            chemin = os.path.join(racine, f)
            t = open(chemin, encoding="utf-8").read()
            neuf = re.sub(r"(logo-(?:light|dark)-mode)\.svg", rf"\1-{v}.svg", t)
            if neuf != t:
                open(chemin, "w", encoding="utf-8").write(neuf)
                n += 1
    return n


def main():
    biens = biens_du_site()
    slugs = {a["slug"] for a in biens}
    # Le site suisse n'a pas de carte (Julien, 13.11.2026 : elle ne sert à rien).
    quartiers = {} if PRINCIPAL else json.load(open(os.path.join(CONFIG, f"myproperties-{DESTINATION}-quartiers.json"), encoding="utf-8"))["quartiers"]
    retirees = retire_le_reste(slugs)
    accueil("index.html", biens, "fr")
    accueil("en/index.html", biens, "en")
    caches = cartes_cachees()
    rattaches = biens_par_photo()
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
    if SITE.get("porte"):
        # La page du mot de passe, le jour où Greg ferme le site (14.11.2026) : celle du .ch, sur la
        # vidéo de bienvenue (Marbella) ou sur sa photo (Dubaï, 15.11.2026).
        b = SITE.get("bienvenue")
        fond = (ACCES.fond_video(f"/videos/{b['video']}", f"/videos/{b['video_mobile']}", f"/images/{b['affiche']}") if b and b.get("video")
                else ACCES.fond_photo(f"images/{SITE['fond_porte']}"))
        for relatif in ("401.html", "en/401.html"):
            ecrire(relatif, ACCES.refait(lire(relatif), fond=fond, phrase=SITE.get("phrase", ACCES.PHRASE)))
    if PRINCIPAL:
        retire_l_ancien_accueil()
        # La page du mot de passe, en anglais seulement (Greg, 14.11.2026).
        ACCES.copie_photo(DOSSIER, os.path.join(RACINE, "templates", "myproperties", "images"))
        # La vidéo d'un intérieur de villa (Greg, 16.11.2026), servie avant le mot de passe (_worker.js, LIBRES_PORTE).
        fond = ACCES.fond_video(*ACCES.VIDEO_GENEVE, f"/{ACCES.PHOTO}")
        for relatif in ("401.html", "en/401.html"):
            ecrire(relatif, ACCES.refait(lire(relatif), fond=fond, phrase=SITE.get("phrase", ACCES.PHRASE)))
        worker = lire("_worker.js")
        if worker.count("const LIBRES_PORTE = [];") != 1:
            sys.exit("_worker.js : « const LIBRES_PORTE = []; » introuvable, le worker a changé")
        ecrire("_worker.js", worker.replace("const LIBRES_PORTE = [];", f"const LIBRES_PORTE = {json.dumps(list(ACCES.VIDEO_GENEVE))};"))
    apercu()
    logos_de_ville()
    versionne()
    verifie(slugs)
    sans_carte = [] if PRINCIPAL else sorted({FICHE.detail(a, "Quartier", "fr") for a in biens} - set(quartiers))
    print(f"site {SITE['nom']} : {len(biens)} biens, {caches} masqués, {rattaches} dans cadenas/biens.json, {retirees} fiches d'ailleurs retirées, domaine {DOMAINE}"
          + (", fond de carte Mapbox" if MAPBOX else "")
          + (f" ; sans carte : {', '.join(sans_carte)}" if sans_carte else ""))


if __name__ == "__main__":
    main()
