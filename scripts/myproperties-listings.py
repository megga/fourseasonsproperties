#!/usr/bin/env python3
"""Remplace les listings de démonstration par les objets genevois.

Le gabarit range ses sept biens américains dans trois familles de pages —
localité (Los Angeles, San Diego, San Francisco), catégorie (houses,
apartments, offices) et transaction (for-sales, for-rent) — plus les cartes de
l'accueil, celles des pages courtier et le « Browse more properties » au pied
de chaque fiche. Tout cela pointe vers des fiches qui n'existent plus.

Ces pages n'ont pas d'identité propre : leur nom de fichier, leur titre et
leurs cartes se déduisent tous de FACETTES. On les engendre donc depuis un
prototype plutôt que de les renommer — passer de « maisons » à « attiques »
revenait sinon à échanger deux fichiers entre eux. Chaque page ne montre que
ses biens, les menus se recomposent, les liens vers les pages retirées
convergent sur celles qui les remplacent, et la démo s'en va. Les courtiers du
gabarit sont l'affaire de myproperties-equipe.py, la navigation celle de
myproperties-navigation.py.

Les cartes existent en trois variantes (property-item---v2 sur les listings,
property-item et property-slide sur l'accueil). Plutôt que de les traiter une
à une, on remplit chaque champ par son rôle — l'image porte .card-image, le
titre .card-heading, l'adresse suit une puce .icon-left-v1 — ce qui couvre les
trois sans présumer de leur structure.

Un bien privé (off-market) n'entre dans aucune grille : sa fiche existe, mais
rien n'y mène.

Usage : python3 scripts/myproperties-listings.py [templates/myproperties] [--dry-run]
"""
import copy
import json
import os
import re
import sys

from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DONNEES = os.path.join(RACINE, "config", "myproperties-objets.json")

# Les fiches de démonstration du gabarit, et la rubrique qu'elles peuplaient.
SUPPRESSIONS = [
    "property/apartment-in-downtown-sd.html",
    "property/executive-office-sd.html",
    "property/home-in-downtown-la.html",
    "property/home-in-downtown-la-copy.html",
    "property/home-in-los-angeles-heart.html",
    "property/luxury-loft-in-san-francisco.html",
    "property/modern-loft-in-san-francisco.html",
    "property-type/for-rent.html",
]

# Les pages de listing, et le filtre qui les peuple. Ajouter une commune ou une
# catégorie, c'est ajouter une ligne ici : la page est générée depuis le
# prototype, son menu se recompose, et les biens s'y rangent tout seuls.
# Les facettes vivent dans config/myproperties-objets.json : ajouter une commune est
# une question de contenu, pas de code. Chaque entrée dit sa page, le champ qui
# la filtre, sa valeur, son libellé et l'amorce de son titre — « Biens à »
# Cologny, « Toutes les » villas, parce que le français ne se déduit pas.
FACETTES = [(f["chemin"], f["champ"], f["valeur"], f["nom"], f["amorce"])
            for f in json.load(open(DONNEES, encoding="utf-8"))["facettes"]]

# Les dossiers dont le contenu est entièrement dérivé de FACETTES : tout fichier
# qui n'y figure plus est un vestige et s'en va.
DOSSIERS_FACETTES = ("property-location", "property-category", "property-type")


# Combien de cartes dans une bande d'amorce — « Biens en vedette » en tête d'une
# page de listing, « Voir d'autres biens » au pied d'une fiche. C'est le compte
# du gabarit : une rangée pleine, et le bouton à côté pour le reste.
APERCU = 6

# Où une page de listing annonce le nom de sa facette.
# Le libellé mis en valeur, et l'amorce qui le précède. La classe « lowercase »
# est un parti pris du gabarit : elle convient à « à vendre », pas à un nom de
# commune, qu'on ne va pas écrire « cologny ».
SELECTEUR_FACETTE = ("h1.display-10.strong.lowercase.inline, "
                     "h2.display-9.strong.lowercase")
# L'espacement de la section des annonces, une fois son titre retiré. Les deux
# classes sont celles du gabarit — la seconde a ses propres variantes en petit
# format, ce qu'une valeur écrite à la main n'aurait pas eu.
ESPACEMENT_GRILLE = ("top-bottom-150px", "top-80px---bottom-150px")

# Le visuel d'en-tête des pages de facettes, commun aux quatorze.
ALT_ENTETE = "Illustration d'une maison et de son panneau de vente en francs suisses"

TITRE_VEDETTE = "Biens en vedette"
TITRE_TOUS = "Tous les biens"
ACCUEIL = "index.html"

# Le gabarit sépare l'amorce du libellé par une espace insécable placée dans le
# texte, pas par une règle CSS : les deux titres sont des éléments d'un conteneur
# flex sans gouttière, et l'espace ordinaire entre deux balises y est ignorée.
# L'écrire nous-mêmes est la seule façon que « Biens à » et « Cologny » ne se
# collent pas.
SEPARATEUR = "\u00a0 "

# Où se lit le prix, selon la variante de carte : listing, grille de l'accueil,
# carrousel de l'accueil. Chacune le range ailleurs, mais toujours sous une
# classe stable — c'est ce qui rend le script rejouable sans dériver.
SELECTEUR_PRIX = ", ".join((
    ".property-description---v2---bottom .display-5.strong",
    ".badge-position-absolute .badge.secondary",
    ".flex-horizontal.space-between .display-5.strong.text-neutral-800",
))
# Le nom du courtier, sur la carte du carrousel uniquement. Le gabarit le posait
# en tête de carte, à gauche du prix. Il en est retiré : les trente-deux cartes
# affichaient le même nom, celui de l'unique courtier de l'agence, qui
# n'apprenait rien et volait la première ligne au prix. Il reste où il se
# justifie — sur la fiche de chaque bien, et sur sa propre page.
SELECTEUR_COURTIER = ".flex-horizontal.space-between .display-5.strong.text-neutral-700"

# La page de listing de référence, mise à l'abri hors du site servi. Les pages
# de facettes n'ont rien en propre : elles en sortent toutes.
PROTOTYPE_LISTING = os.path.join(RACINE, "config", "myproperties-listing-prototype.html")


def charge():
    with open(DONNEES, encoding="utf-8") as f:
        d = json.load(f)
    publiques = [a for a in d["annonces"] if not a.get("prive") and a.get("photos")]
    return publiques


def texte(noeud, valeur):
    noeud.clear()
    noeud.append(valeur)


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


def prefixe_de(chemin):
    """« ../ » pour une page en sous-dossier, « » pour une page de la racine."""
    return "../" if os.path.dirname(chemin) else ""


# ─── Les cartes ──────────────────────────────────────────────────

# La feuille de cadrage des visuels, écrite à la main à côté de celle du
# gabarit. Sans elle, `.card-image { height: 100% }` se résout en `auto` faute
# de cadre dimensionné et chaque photo impose son propre format : la grille
# part en dents de scie. Le détail est en tête du fichier.
FEUILLE_IMAGES = "myproperties-images.css"
# Les titres des annonces en Instrument Serif (voir l'en-tête du fichier).
FEUILLE_TITRES = "myproperties-titres.css"
GABARIT_CSS = re.compile(r"css/myproperties\.[0-9a-f]+\.css$")


def lie_feuille_images(soup, prefixe):
    """Ajoute css/myproperties-images.css juste après la feuille du gabarit,
    puis css/myproperties-titres.css juste après elle.

    Ancrée sur cette feuille plutôt qu'en fin de <head> : si le gabarit est
    ré-exporté sans elle, le lien ne part pas dans le vide. Idempotent.
    """
    gabarit = soup.find("link", rel="stylesheet", href=GABARIT_CSS)
    if not gabarit:
        return False
    # Les feuilles écrites à la main, dans l'ordre, chacune après la précédente :
    # les visuels, puis les titres des annonces (Instrument Serif).
    ajoute = False
    precedente = gabarit
    for feuille in (FEUILLE_IMAGES, FEUILLE_TITRES):
        href = f"{prefixe}css/{feuille}"
        lien = soup.find("link", href=href)
        if not lien:
            lien = soup.new_tag("link", rel="stylesheet", type="text/css", href=href)
            precedente.insert_after(lien)
            ajoute = True
        precedente = lien
    return ajoute


def remplis_carte(carte, annonce, prefixe):
    """Réécrit une carte, quelle que soit sa variante.

    Chaque champ est repéré par son rôle plutôt que par la structure : les
    trois gabarits de carte partagent ces classes-là.
    """
    carte["href"] = f"{prefixe}property/{annonce['slug']}"

    image = carte.select_one("img.card-image")
    if image:
        image["src"] = f"{prefixe}images/{annonce['carte']}"
        image["alt"] = f"{annonce['titre']}, {annonce['localite']}"
        image.attrs.pop("srcset", None)
        image.attrs.pop("sizes", None)
        # Une grille de cartes est toujours sous la ligne de flottaison : la
        # charger d'avance, c'est plusieurs mégaoctets avant le premier écran.
        image["loading"] = "lazy"
        image["decoding"] = "async"

    titre = carte.select_one(".card-heading")
    if titre:
        texte(titre, annonce["titre"])

    # L'adresse est le paragraphe qui suit la puce ronde.
    for puce in carte.select(".icon-left-v1"):
        voisin = puce.find_next("div", class_="paragraph-large")
        if voisin:
            texte(voisin, annonce["adresse"])

    # Le descriptif court n'existe que sur la carte du carrousel.
    chapeau = carte.select_one("p.paragraph-large")
    if chapeau:
        texte(chapeau, annonce["accroche"])

    # Les quatre chiffres clés, repérés par leur place — chaque cellule est le
    # div qui suit son pictogramme — et non par leur classe de couleur.
    # myproperties-a11y.py renomme text-neutral-400 en text-neutral-600 pour le
    # contraste : un sélecteur de couleur cessait alors de trouver les cellules,
    # sans rien signaler, et la carte gardait les chiffres de l'annonce
    # précédente. Trente-six cartes fausses sur l'accueil au premier passage.
    cellules = carte.select(".property-info > div > div")
    if cellules and len(cellules) != len(annonce["cles"]):
        sys.exit(f"{annonce['slug']} : {len(cellules)} cellules dans "
                 f".property-info pour {len(annonce['cles'])} chiffres clés — "
                 "le gabarit de carte a changé de structure")
    for cellule, valeur in zip(cellules, annonce["cles"]):
        texte(cellule, valeur)

    for badge in carte.select(".property-badge"):
        texte(badge, "À louer" if annonce.get("transaction") == "location"
              else "À vendre")

    # Prix et courtier sont repérés par leur classe, une par variante. Les
    # chercher au motif — « $8,495,000 USD » — ne marchait qu'une fois : au
    # second passage la valeur est en francs et chaque carte gardait le prix
    # de la première annonce.
    for noeud in carte.select(SELECTEUR_PRIX):
        texte(noeud, annonce["prix"])
    # Le retrait a lieu ici, carte par carte, et non une fois sur le gabarit :
    # refais_carrousel prend son modèle sur la première diapositive de la page,
    # qui porte l'état du passage précédent. Retiré là, le nom reviendrait dès
    # qu'une régénération repartirait d'une page d'avant ce commit.
    for noeud in carte.select(SELECTEUR_COURTIER):
        noeud.decompose()


def refais_carrousel(soup, annonces, prefixe):
    """Repeuple le carrousel, une carte par diapositive.

    Chaque diapositive porte sa propre collection à un seul item : traitée
    comme une grille, elle recevrait toutes les annonces empilées et le
    carrousel montrerait N cartes par vue. L'unité répétée, c'est la diapo.
    """
    total = 0
    for masque in soup.select(".w-slider-mask"):
        diapos = masque.find_all("div", class_="w-slide", recursive=False)
        if not diapos or not diapos[0].select_one("a.property-slide"):
            continue
        modele = diapos[0]
        masque.clear()
        for annonce in annonces:
            diapo = copy.copy(modele)
            carte = diapo.select_one("a.property-slide")
            if carte is None:
                continue
            remplis_carte(carte, annonce, prefixe)
            masque.append(diapo)
            total += 1
    return total


def section_a_cartes(soup, avec_slider):
    """Les sections de la page qui portent des cartes de biens.

    `avec_slider` distingue le carrousel des grilles : sur l'accueil, les deux
    coexistent, et c'est la seule chose qui les sépare de façon stable — les
    titres, eux, sont justement ce qu'on vient corriger.
    """
    trouvees = []
    for section in soup.find_all("section"):
        if not section.select("a.property-item---v2, a.property-item, "
                              "a.property-slide"):
            continue
        if bool(section.select_one(".w-slider-mask")) is avec_slider:
            trouvees.append(section)
    return trouvees


def titre_de(section):
    return section.find(["h1", "h2", "h3"])


def retire_amorce(soup):
    """Retire la bande « Biens en vedette » des pages de listing.

    Elle n'a jamais été une sélection : c'est la tête de la grille du dessous,
    dans le même ordre, et sur huit des quatorze pages elle en montrait la
    totalité — « À louer » imprimait le même bien deux fois, l'un au-dessus de
    l'autre. Une page titrée « Biens à vendre » montre les biens à vendre, une
    fois.

    Le carrousel de l'accueil porte le même titre et reste : lui n'a pas de
    grille en dessous qui le répète, et il est le seul endroit du site où
    trente-deux cartes se parcourent sans dérouler la page. D'où le test sur le
    slider plutôt que sur le seul titre.

    Le jour où un fanion « coup de cœur » entre dans config/myproperties-objets.json,
    la bande peut revenir — avec un critère, cette fois.
    """
    for section in section_a_cartes(soup, avec_slider=False):
        titre = titre_de(section)
        if titre is None:
            continue
        if " ".join(titre.get_text(" ", strip=True).split()).startswith(
                TITRE_VEDETTE):
            section.decompose()
            return 1
    return 0


def nomme_bandes_accueil(soup):
    """Titre la bande du carrousel, celle qui suit le hero.

    Elle avait porté « Tous les biens » le temps qu'une grille de six la
    double plus bas sous le titre « Biens en vedette » — l'inverse de ce que
    chacune montrait. Cette grille partie (retire_amorce), il ne reste qu'une
    bande de biens sur l'accueil : c'est la vitrine, et elle se nomme comme
    telle. Le bouton « Voir tous les biens » posé à côté mène au catalogue,
    sans redire le titre.

    Le titre se pose d'après la structure — la présence du slider — et non
    d'après le titre courant : un second passage ne peut donc pas le changer.
    """
    n = 0
    for s in section_a_cartes(soup, avec_slider=True):
        titre = titre_de(s)
        if titre is not None and titre.get_text(strip=True) != TITRE_VEDETTE:
            texte(titre, TITRE_VEDETTE)
            n += 1
    return n


def refais_grilles(soup, annonces, prefixe, apercu=None):
    """Repeuple chaque grille de cartes avec les objets publics.

    La première grille d'une page est une amorce — « Biens en vedette » en haut
    d'une page de listing, « Voir d'autres biens » au pied d'une fiche — et elle
    est suivie d'un bouton qui mène au catalogue. Y déverser les trente et un
    objets vide ce bouton de son sens et rejoue la grille du dessous à
    l'identique. Elle est donc bornée ; la grille principale, non.
    """
    total = refais_carrousel(soup, annonces, prefixe)

    conteneurs = []
    for carte in soup.select("a.property-item---v2, a.property-item, a.property-slide"):
        # Le carrousel a déjà été traité ; sa collection interne n'est pas une
        # grille, la reprendre ici rétablirait l'empilement.
        if carte.find_parent(class_="w-slide") is not None:
            continue
        item = carte.find_parent(class_="w-dyn-item") or carte
        conteneur = item.parent
        if conteneur is not None and conteneur not in conteneurs:
            conteneurs.append(conteneur)

    for rang, conteneur in enumerate(conteneurs):
        modeles = [e for e in conteneur.find_all(recursive=False)]
        if not modeles:
            continue
        modele = modeles[0]
        conteneur.clear()
        montrees = annonces[:apercu] if (rang == 0 and apercu) else annonces
        for annonce in montrees:
            item = copy.copy(modele)
            # On garde les identifiants w-node-* : Webflow les répète lui-même
            # d'un item de collection à l'autre, et le CSS externe s'y accroche
            # (align-self sur la carte). Les retirer casse la mise en page.
            carte = item if item.name == "a" else item.find("a")
            if carte is None:
                continue
            remplis_carte(carte, annonce, prefixe)
            conteneur.append(item)
            total += 1
    return total


# ─── Les liens ───────────────────────────────────────────────────

def bloc_du_titre(titre):
    """L'enveloppe qui ne contient que ce titre — sa marge comprise.

    Retirer le titre seul laisserait son conteneur, et l'espace que celui-ci
    réserve : un blanc là où il y avait un titre. On remonte donc tant que
    l'ancêtre ne contient rien d'autre que lui.

    Le gabarit ne l'enveloppe pas de la même façon d'une page à l'autre — une
    div mg-bottom-32px sur les pages de facettes, une div sans classe sur les
    fiches de courtiers. Chercher par le contenu plutôt que par la classe vaut
    pour les deux, et vaudra pour la prochaine.
    """
    bloc = titre
    # Le gabarit coupe ses titres en deux : « Biens à » puis « Cologny ». Si le
    # parent ne tient que des titres, c'est la rangée, et c'est elle le titre.
    freres = bloc.parent.find_all(recursive=False) if bloc.parent else []
    if freres and all(e.name in ("h1", "h2", "h3") for e in freres):
        bloc = bloc.parent
    attendu = bloc.get_text(strip=True)
    while bloc.parent is not None and bloc.parent.name not in ("section", "body"):
        if bloc.parent.get_text(strip=True) != attendu:
            break
        bloc = bloc.parent
    return bloc


def resserre(section, espacement=None):
    """Reprend l'espacement d'une section dont le titre vient d'être retiré.

    Cent cinquante pixels de blanc étaient une respiration dessinée pour un
    titre ; sans lui, c'est un trou. La classe de remplacement est celle du
    gabarit, avec ses variantes en petit format — une valeur écrite à la main
    n'en aurait pas.
    """
    if section is None:
        return
    ancien, nouveau = espacement or ESPACEMENT_GRILLE
    classes = [c for c in (section.get("class") or []) if c != ancien]
    if nouveau not in classes:
        classes.append(nouveau)
    section["class"] = classes


def applique_facette(soup, nom, amorce, propre):
    """Écrit le nom de la facette là où la page l'annonce — une fois.

    Le gabarit l'annonce trois fois : la bannière, la section des biens en
    vedette et la grille. Aucune des trois ne survit telle quelle.

    Celui des biens en vedette ne se lit pas — « Biens en vedette toutes les
    villas » ne se dit pas. Il reste seul, et son libellé s'en va, comme le
    faisaient les pages écrites avant le prototype.

    Celui de la grille se lisait, lui, mais il répétait mot pour mot la
    bannière deux écrans plus haut : « Biens à Vandœuvres », puis « Biens à
    Vandœuvres ». Un titre qui redit le titre n'annonce rien. Son bloc s'en va
    entier, marge comprise, sans quoi il resterait un blanc là où il était.

    Reste la bannière, qui porte le nom de la page.

    Le titre parti, la section s'ouvrait sur cent cinquante pixels de blanc :
    une respiration dessinée pour un titre qui n'est plus là. Elle passe à
    quatre-vingts, ce qui ramène l'écart entre la bannière et la première
    annonce de 182 à 112 pixels. La classe est celle du gabarit, avec ses
    variantes : 80 sur tablette, 60 sur mobile.
    """
    for noeud in soup.select(SELECTEUR_FACETTE):
        precedent = noeud.find_previous_sibling()
        vedette = (precedent is not None
                   and precedent.get_text(strip=True) == TITRE_VEDETTE)
        if vedette:
            noeud.decompose()
            continue
        # On part du libellé pour atteindre son amorce, plutôt que de cueillir
        # toutes les balises qui lui ressemblent : le pied de page en porte une
        # qui n'a rien à voir avec la facette, et une passe par classe l'écrasait.
        # La bannière est un h1 ; la grille, un h2. C'est ce qui les sépare une
        # fois le titre des biens en vedette écarté.
        if noeud.name == "h2":
            section = noeud.find_parent("section")
            bloc_du_titre(noeud).decompose()
            resserre(section)
            continue
        if precedent is not None:
            texte(precedent, amorce + SEPARATEUR)
        texte(noeud, nom)
        # Un libellé garde ses majuscules ; le parti pris typographique du
        # gabarit valait pour « à vendre », pas pour « Cologny » ni « Villas ».
        if propre and noeud.get("class"):
            noeud["class"] = [c for c in noeud["class"] if c != "lowercase"]
    # Le visuel d'en-tête est le même sur les quatorze facettes : une
    # illustration, pas une photographie de la commune. Lui donner le nom de la
    # facette pour texte de remplacement décrirait une image qui n'existe pas —
    # « Cologny » sur un dessin de maison au panneau « CHF ». Il porte donc ce
    # qu'il montre, et c'est le même partout. Les cartes de biens, elles,
    # reçoivent le leur de refais_grilles(), qui passe après.
    entete = soup.select_one(".figure.v3.hero-v8-image img")
    if entete is not None:
        entete["alt"] = ALT_ENTETE
    for image in soup.select("img.fit-cover"):
        if image is entete:
            continue
        if image.get("alt", "").strip() and "Discover" not in image.get("alt", ""):
            image["alt"] = nom


def corrige_slug(soup, nouveau):
    """Remet le slug Webflow en accord avec le nom de fichier après renommage."""
    html = soup.find("html")
    if html and html.has_attr("data-wf-item-slug"):
        html["data-wf-item-slug"] = nouveau


NOMBRES = ("aucun", "un", "deux", "trois", "quatre", "cinq", "six", "sept",
           "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze",
           "quinze", "seize")


def resume(champ, nom, visibles):
    """Une phrase qui dit ce que la page contient, plutôt que du faux latin.

    Les trois familles de facettes ne se disent pas de la même façon, et
    l'amorce du titre ne peut pas servir ici : elle est écrite pour la ligne
    « Toutes les » + « Villas », où le libellé garde sa majuscule et sa place.
    La reprendre dans une phrase donnait « présente quinze biens toutes les
    villas » — et, pour les deux pages de transaction dont l'amorce est déjà
    « Biens », « présente 31 biens biens à vendre ».

    Une commune se complète, une catégorie se substitue, une transaction se
    qualifie :

        présente neuf biens à Cologny.
        présente quinze villas.
        présente trente et un biens à vendre.

    Le singulier d'une catégorie s'obtient en retirant la marque du pluriel :
    les trois libellés du portefeuille — villas, appartements, attiques — s'y
    prêtent, et c'est le seul cas où le compte peut descendre à un sans que la
    phrase le dise déjà.
    """
    n = len(visibles)
    compte = NOMBRES[n] if n < len(NOMBRES) else str(n)
    bien = "bien" if n <= 1 else "biens"
    if champ == "categorie_slug":
        categorie = nom.lower()
        objet = categorie if n > 1 else categorie.rstrip("s")
        quoi = f"{compte} {objet}"
    elif champ == "transaction":
        quoi = f"{compte} {bien} {nom.lower()}"
    else:
        quoi = f"{compte} {bien} à {nom}"
    return (f"Four Seasons Properties présente {quoi}. "
            "Ventes et locations d'exception à Genève et sur l'arc lémanique, "
            "par Grégory Lyonnet.")


def applique_titre(soup, relatif, titre, phrase):
    """Réaccorde en-tête, cartes sociales et chapeau d'une page de facette.

    Le prototype porte le lorem ipsum du gabarit dans sa description, ses cartes
    sociales et le paragraphe sous le titre. Recopié tel quel sur quatorze pages,
    il donnait à Google et aux aperçus de lien quatorze fois le même latin coupé
    au milieu d'un mot. Une phrase qui compte les biens dit au moins ce que la
    page contient, et diffère d'une facette à l'autre.
    """
    if soup.title:
        texte(soup.title, f"{titre} - Four Seasons Properties")
    url = "https://fourseasonsproperties.ch/" + os.path.splitext(relatif)[0]
    for lien in soup.find_all("link", rel="canonical"):
        lien["href"] = url
    for cle, valeur in (("og:title", titre), ("twitter:title", titre),
                        ("og:description", phrase),
                        ("twitter:description", phrase),
                        ("description", phrase)):
        for meta in (soup.find_all("meta", property=cle)
                     + soup.find_all("meta", attrs={"name": cle})):
            meta["content"] = valeur
    chapeau = soup.select_one(".inner-container.hero-v8-title")
    chapeau = chapeau.find_next("p") if chapeau else None
    if chapeau:
        texte(chapeau, phrase)


# ─── Exécution ───────────────────────────────────────────────────

def pages(root):
    for dossier, sous, fichiers in os.walk(root):
        if autonome(dossier):
            sous[:] = []
            continue
        for f in sorted(fichiers):
            if f.endswith(".html"):
                yield os.path.relpath(os.path.join(dossier, f), root)


def genere_pages_facettes(prototype_html):
    """Crée une page par facette, et purge les vestiges."""
    attendues = {chemin for chemin, *_ in FACETTES}
    for dossier in DOSSIERS_FACETTES:
        chemin_dossier = os.path.join(ROOT, dossier)
        if not os.path.isdir(chemin_dossier):
            os.makedirs(chemin_dossier, exist_ok=True)
            continue
        for f in sorted(os.listdir(chemin_dossier)):
            relatif = f"{dossier}/{f}"
            if f.endswith(".html") and relatif not in attendues:
                print(f"{'[dry-run] ' if DRY else ''}purgé     {relatif}")
                if not DRY:
                    os.remove(os.path.join(ROOT, relatif))

    # Toutes les pages sont réécrites, pas seulement les manquantes : elles
    # n'ont rien en propre, et laisser vivre celles d'avant le prototype, c'est
    # entretenir deux mises en page pour un même objet — c'est ainsi que la
    # moitié des pages annonçaient encore « for sale or rent » en anglais.
    for chemin, _, _, nom, _ in FACETTES:
        cible = os.path.join(ROOT, chemin)
        etat = "créé" if not os.path.exists(cible) else "refait"
        if not DRY:
            open(cible, "w", encoding="utf-8").write(prototype_html)
        print(f"{'[dry-run] ' if DRY else ''}{etat:9} {chemin}  « {nom} »")


def main():
    annonces = charge()
    if not annonces:
        sys.exit("Aucune annonce publique : rien à câbler.")
    if not os.path.exists(PROTOTYPE_LISTING):
        sys.exit(f"Prototype de listing introuvable : {PROTOTYPE_LISTING}")
    prototype_html = open(PROTOTYPE_LISTING, encoding="utf-8").read()

    for relatif in SUPPRESSIONS:
        chemin = os.path.join(ROOT, relatif)
        if os.path.exists(chemin):
            print(f"{'[dry-run] ' if DRY else ''}supprimé  {relatif}")
            if not DRY:
                os.remove(chemin)

    genere_pages_facettes(prototype_html)

    facettes = {chemin: (champ, valeur, nom, amorce)
                for chemin, champ, valeur, nom, amorce in FACETTES}
    cartes, touchees, liees = 0, 0, 0
    retires = renommes = 0
    for relatif in pages(ROOT):
        chemin = os.path.join(ROOT, relatif)
        html = open(chemin, encoding="utf-8").read()
        soup = BeautifulSoup(html, "html.parser")
        prefixe = prefixe_de(relatif)
        slug = os.path.splitext(os.path.basename(relatif))[0]
        if lie_feuille_images(soup, prefixe):
            liees += 1

        if relatif in facettes:
            champ, valeur, nom, amorce = facettes[relatif]
            # Une page de commune ne montre que ses biens, une page de catégorie
            # que les siens : sur quatorze objets, tout afficher partout ne
            # renseigne plus personne.
            visibles = [a for a in annonces if a.get(champ) == valeur]
            retires += retire_amorce(soup)
            applique_facette(soup, nom, amorce, champ != "transaction")
            applique_titre(soup, relatif, nom, resume(champ, nom, visibles))
            corrige_slug(soup, slug)
            # La bande d'amorce partie, il ne reste qu'une grille sur la page,
            # et c'est la grille complète : la borner à six la tronquerait.
            n = refais_grilles(soup, visibles, prefixe)
        else:
            # Ailleurs — accueil, fiches, page courtier — on montre tout, sauf
            # l'objet dont c'est la fiche : il n'a pas à se proposer lui-même.
            visibles = [a for a in annonces if a["slug"] != slug]
            if relatif == ACCUEIL:
                # La grille de six de l'accueil est la tête du carrousel qui la
                # précède, dans le même ordre : les six mêmes biens paraissaient
                # deux fois sur la page. Elle s'en va comme sur les listings, et
                # pour la même raison. retire_amorce ne vise que les sections
                # sans slider : le carrousel, qui portera ce titre juste après,
                # ne risque rien au passage suivant.
                retires += retire_amorce(soup)
                renommes += nomme_bandes_accueil(soup)
            n = refais_grilles(soup, visibles, prefixe, apercu=APERCU)

        produit = str(soup)
        if produit != html:
            touchees += 1
            cartes += n
            if not DRY:
                open(chemin, "w", encoding="utf-8").write(produit)

    print(f"\n{'[dry-run] ' if DRY else ''}{liees} pages liées à "
          f"css/{FEUILLE_IMAGES}.")
    print(f"{'[dry-run] ' if DRY else ''}{retires} bande(s) « {TITRE_VEDETTE} » "
          f"retirée(s) des pages de listing, {renommes} titre(s) rendu(s) à "
          "leur bande sur l'accueil.")
    print(f"\n{'[dry-run] ' if DRY else ''}{touchees} pages retouchées, "
          f"{cartes} cartes réécrites sur {len(annonces)} objets publics "
          f"et {len(FACETTES)} pages de listing.")


if __name__ == "__main__":
    main()
