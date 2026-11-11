#!/usr/bin/env python3
"""Recompose la navigation du site et fait converger les liens périmés.

Cinq choses, une seule matière : les facettes déclarées dans
config/myproperties-objets.json.

1. Les trois listes déroulantes du bloc de recherche, sous le héros — commune,
   bien, type — sont des collections Webflow. Substituer leurs libellés
   suffisait tant que le nombre d'entrées ne bougeait pas ; ajouter une commune
   ou rétablir la location demande de les repeupler.

2. La barre de l'en-tête. Le gabarit la laissait dans son ordre d'origine —
   « Biens » en troisième position, « Tarifs » échoué derrière « Contact » —,
   et son libellé le plus long, « Questions fréquentes », mangeait la place de
   deux autres. Elle est reconstruite dans l'ordre de BARRE, le bouton d'appel
   toujours en queue.

3. Le panneau qui s'ouvre sous « Biens ». Il tenait deux colonnes : trois liens
   génériques à gauche, dans une grille à trois colonnes dont deux restaient
   vides, et les pages utilitaires du gabarit à droite. Il devient ce que le
   bloc de recherche du héros est déjà : les facettes elles-mêmes, rangées en
   trois colonnes titrées, dans le même ordre. Les deux se lisent alors pareil,
   et la même liste les nourrit.

4. Le pied de page, qui répétait la barre dans un découpage 4-3-3 sans logique
   et portait la même colonne utilitaire. Trois colonnes de trois : le site,
   les biens, le contact. Sa mention de propriété est portée à MENTION, et le
   filet blanc qui le coupait en deux est retiré.

5. Un correctif, dans la feuille du site : aucune de ces listes ne s'ouvrait
   au doigt. Voir BLOC_TACTILE.

Ce qui sort de la navigation — les tarifs, le guide de style, l'accès protégé,
le 404, les licences, le journal des modifications — ne quitte pas le disque :
voir RETIRES pour le détail de chaque cas.

Le reste des liens ne vit pas dans une collection : bouton d'appel au pied des
fiches, menu tablette, pied de page, et tout ce que les prototypes transportent.
Ceux-là gardent le nom d'origine des pages du gabarit, et il faut les renvoyer
sur celles qui les ont remplacées.

À jouer après myproperties-listings.py, qui engendre les pages de facettes.

Usage : python3 scripts/myproperties-navigation.py [templates/myproperties] [--dry-run]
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
PROTOTYPE = os.path.join(RACINE, "config", "myproperties-listing-prototype.html")
FEUILLE = os.path.join(ROOT, "css", "myproperties.c23b11dc7.css")

FACETTES = [(f["chemin"], f["nom"]) for f in
            json.load(open(DONNEES, encoding="utf-8"))["facettes"]]
DOSSIERS = ("property-location", "property-category", "property-type")

# Les trois listes déroulantes, dans l'ordre du gabarit.
SELECTEUR_MENUS = "nav.navigation-list-wrapper .w-dyn-items"

# Les pages de listing qui ont disparu, et celle qui a pris leur place. Trois
# viennent du gabarit américain, la quatrième d'un regroupement de catégories
# côté français.
REDIRECTIONS = {
    "property-location/los-angeles":   "property-location/cologny",
    "property-location/san-diego":     "property-location/vandoeuvres",
    "property-location/san-francisco": "property-location/geneve",
    "property-category/houses":        "property-category/villas",
    "property-category/maisons":       "property-category/villas",
    "property-category/apartments":    "property-category/appartements",
    "property-category/offices":       "property-category/attiques",
    "property-type/for-sales":         "property-type/a-vendre",
    "property-type/for-rent":          "property-type/a-louer",
}

CIBLES = {os.path.splitext(c)[0] for c, _ in FACETTES}
TETES = {}
for _chemin, _ in FACETTES:
    TETES.setdefault(os.path.dirname(_chemin), os.path.splitext(_chemin)[0])

SITE = "https://fourseasonsproperties.ch/"
HORS_SITE = ("//", "#", "mailto:", "tel:", "javascript:", "data:")

# --------------------------------------------------------------- l'en-tête --

# La barre principale, dans l'ordre voulu. « Biens » désigne la liste
# déroulante, les autres un lien simple. Le bouton d'appel n'y figure pas : il
# reste en queue quoi qu'il arrive, c'est sa place dans le gabarit.
BARRE = ("Accueil", "Biens", "À propos", "Blog", "FAQ", "Contact")

# Renommages, appliqués avant le classement : c'est le nouveau nom qui sert de
# clé dans BARRE et dans PIED. « Questions fréquentes » tenait à lui seul plus
# de place que « Blog » et « Contact » réunis ; « FAQ » dit la même chose.
RENOMMAGES = {"Questions fréquentes": "FAQ"}

# Ce qui quitte la barre, le panneau et le pied de page. Aucun fichier n'est
# supprimé, aucune page ne devient inatteignable autrement : ces liens n'ont
# simplement rien à faire dans la navigation d'une agence immobilière.
#
#   Tarifs                    la page vend des crédits d'annonce, mais le
#                             panier et la caisse sont partis avec
#                             myproperties-panier.py : ses boutons « Purchase credits »
#                             mènent à des fiches produit sans achat possible.
#                             Une impasse, gardée sur le disque en attendant
#                             qu'une vraie caisse la rouvre.
#   Guide de style            planche du gabarit Webflow, doublée depuis par le
#   Licences                  design system Four Seasons Properties X.
#   Journal des modifications
#   Accès protégé (401)       pages de service : le serveur les sert quand il
#   404 — Page introuvable    faut, personne ne les demande depuis un menu.
RETIRES = ("Tarifs", "Guide de style", "Accès protégé",
           "404 — Page introuvable", "Licences", "Journal des modifications")

# Les trois colonnes du panneau « Biens », dans l'ordre du bloc de recherche du
# héros — commune, bien, type. Le titre de colonne reprend le libellé du lien
# générique qu'elle remplace.
COLONNES = (("Par commune", "property-location"),
            ("Par type de bien", "property-category"),
            ("Par transaction", "property-type"))

# Les trois colonnes du pied de page : le site, les biens, le contact. Elles
# reprennent, à elles trois, toute la barre — bouton d'appel compris.
PIED = (("Accueil", "À propos", "Blog"),
        ("Par commune", "Par type de bien", "Par transaction"),
        ("FAQ", "Contact", "Déposer une annonce"))

# La mention de propriété, en bas à droite. Le gabarit n'avait laissé que
# « © Four Seasons Properties » — myproperties-finitions.py en avait retiré les deux crédits du
# fabricant, et rien ne disait plus ni l'année ni l'étendue des droits.
#
# L'année est écrite en clair, et c'est délibéré : le site est un dossier de
# fichiers statiques, sans rendu au chargement, et la calculer demanderait un
# script que la page devrait exécuter pour afficher une mention légale. Elle se
# met à jour ici, en un mot, et le passage la repose sur les 65 pages.
# Les espaces de « Tous droits réservés » sont insécables : sur un écran
# étroit la mention passe à la ligne, et sans elles c'est « réservés » seul qui
# se retrouvait en bas. Liée, la formule descend d'un bloc.
# Le « t » est minuscule : la virgule rattache la formule à ce qui précède au
# lieu d'ouvrir une phrase, et « Tous » y prendrait une majuscule au milieu de
# rien. Avec le point qu'elle remplace, c'était l'inverse.
MENTION = "© 2026 Four Seasons Properties, tous\u00a0droits\u00a0réservés"

# Sans quoi rien de tout cela ne s'ouvre au doigt. Les listes déroulantes du
# gabarit — le panneau « Biens » et les trois du bloc de recherche — sont
# ouvertes par une interaction Webflow câblée sur le survol : elle lève le
# display:none que le premier état de l'animation a posé en style en ligne.
# Le clic, lui, ne fait que poser la classe d'ouverture. Sur un écran tactile,
# où il n'y a pas de survol, la liste s'ouvre donc en restant invisible ;
# quand la barre est repliée derrière l'hamburger, à 991 px, le panneau
# « Biens » l'est aussi pour une souris, puisqu'il s'y ouvre au clic.
#
# On neutralise ce style en ligne là où le survol n'a pas eu lieu, et là
# seulement : le fondu du gabarit survit intact partout où il fonctionne.
SENTINELLE = "listes déroulantes au toucher"
BLOC_TACTILE = """
/* %s : voir scripts/myproperties-navigation.py */
@media (hover: none), (max-width: 991px) {
  .w-nav-menu .w-dropdown-list.w--nav-dropdown-list-open {
    opacity: 1 !important;
    height: auto !important;
    display: block !important;
    transform: none !important;
  }
}

@media (hover: none) {
  .navigation-list-wrapper.w--open {
    opacity: 1 !important;
    height: auto !important;
    display: block !important;
    transform: none !important;
  }
}
""" % SENTINELLE


def texte(noeud, valeur):
    noeud.clear()
    noeud.append(valeur)


def modeles_de_menu(prototype):
    """Prélève sur le prototype une entrée de menu par famille.

    Le modèle ne peut pas venir de la page qu'on réécrit : elle porte déjà le
    résultat du passage précédent, et une entrée abîmée se recopierait à
    l'identique sur toutes les autres. Le prototype garde la structure
    d'origine — le pictogramme, ses deux enveloppes, et le libellé.
    """
    modeles = {}
    soup = BeautifulSoup(prototype, "html.parser")
    for dossier, conteneur in zip(DOSSIERS, soup.select(SELECTEUR_MENUS)):
        liens = conteneur.select("a[href]")
        if liens:
            modeles[dossier] = (liens[0].find_parent(class_="w-dyn-item")
                                or liens[0].parent)
    return modeles


def refais_menus(soup, prefixe, modeles, page):
    """Repeuple les trois listes déroulantes depuis les facettes."""
    familles = {}
    for chemin, nom in FACETTES:
        familles.setdefault(os.path.dirname(chemin), []).append(
            (os.path.splitext(chemin)[0], nom))

    # Les listes se repèrent à leur rang, pas à ce qu'elles contiennent : une
    # collection qu'un passage précédent aurait vidée n'a plus de lien pour se
    # nommer, et resterait vide à jamais. Leur ordre, lui, est celui du gabarit.
    conteneurs = soup.select(SELECTEUR_MENUS)
    if len(conteneurs) != len(DOSSIERS):
        return 0

    total = 0
    for cible, conteneur in zip(DOSSIERS, conteneurs):
        if cible not in modeles:
            continue
        conteneur.clear()
        for href, nom in familles[cible]:
            item = copy.copy(modeles[cible])
            lien = item if item.name == "a" else item.find("a")
            if lien is None:
                continue
            lien["href"] = prefixe + href
            # Le prototype est une page de sous-dossier : le chemin de son
            # pictogramme part d'un cran trop haut pour l'accueil. Son texte de
            # remplacement, lui, est celui d'avant myproperties-a11y.py — « … - My
            # Properties », que chaque lecteur d'écran répétait quatorze fois
            # par page. Le pictogramme double le libellé juste à côté : il ne
            # s'annonce pas. Sans cette ligne, chaque passage ici défait ce que
            # myproperties-a11y.py venait de réparer, et les deux scripts se relancent
            # l'un l'autre sans fin.
            for icone in lien.find_all("img", src=True):
                icone["src"] = prefixe + icone["src"].lstrip("./")
                icone["alt"] = ""
            # Le libellé est le dernier bloc en ligne du lien ; le premier porte
            # le pictogramme. Écrire dans le lien lui-même effacerait les deux.
            blocs = lien.select(".display-inline-block")
            texte(blocs[-1] if blocs else lien, nom)
            # Le prototype est aussi une page comme les autres : son entrée à
            # elle porte la marque « page courante » de Webflow, que le clone
            # emporterait sur toutes, y compris celles qu'on n'est pas.
            lien.attrs.pop("aria-current", None)
            lien["class"] = [c for c in lien.get("class", []) if c != "w--current"]
            if page is not None and href == os.path.splitext(page)[0]:
                lien["aria-current"] = "page"
                lien["class"] = lien["class"] + ["w--current"]
            conteneur.append(item)
            total += 1
    return total


def libelle(noeud):
    """Le texte d'une entrée, ramené à une ligne d'espaces simples.

    Les libellés du gabarit portent des espaces insécables et des retours à la
    ligne hérités de l'export : « Questions\xa0fréquentes » et « Questions
    fréquentes » désignent la même entrée, et c'est sur ce nom qu'on la range.
    """
    return " ".join(noeud.get_text(" ", strip=True).replace("\xa0", " ").split())


def renomme(lien, nom):
    """Réécrit le libellé d'un lien sans toucher à son enveloppe.

    Deux formes coexistent : le lien de la barre porte son texte à même la
    balise, celui d'un panneau ou du pied de page l'enferme dans un
    « .display-inline-block » puis dans un <div>. On écrit dans le plus profond
    des deux, faute de quoi le renommage emporterait les enveloppes — et avec
    elles le style du lien.
    """
    blocs = lien.select(".display-inline-block")
    cible = blocs[-1] if blocs else lien
    interne = cible.find("div")
    texte(interne if interne is not None else cible, nom)


def modeles_d_entete(prototype):
    """Prélève sur le prototype les briques du panneau « Biens ».

    Même raison que pour modeles_de_menu : le modèle ne peut pas venir de la
    page qu'on réécrit. Trois briques suffisent — une entrée, un titre de
    colonne, une liste vide.
    """
    modeles = {}
    soup = BeautifulSoup(prototype, "html.parser")
    panneau = soup.select_one(".dropdown-pd")
    if panneau is None:
        return modeles
    entree = panneau.select_one("ul.dropdown-wrap > li")
    titre = panneau.select_one(".mg-bottom-40px")
    liste = panneau.select_one("ul.dropdown-wrap")
    if entree is None or titre is None or liste is None:
        return modeles
    modeles["entree"] = entree
    modeles["titre"] = titre
    vide = copy.copy(liste)
    vide.clear()
    modeles["liste"] = vide
    return modeles


def refais_barre(soup, page):
    """Reclasse la barre de l'en-tête dans l'ordre de BARRE.

    On déplace les entrées existantes plutôt que d'en fabriquer : chaque page
    porte l'une des deux variantes de l'en-tête — liens clairs sur le héros
    transparent, liens sombres ailleurs —, et un lien recréé perdrait la sienne.

    Renvoie les libellés qu'on n'a pas su classer : ils sont laissés en fin de
    barre, et signalés pour être portés dans BARRE ou dans RETIRES.
    """
    barre = soup.select_one("ul.list-nav-menu")
    if barre is None:
        return 0, []

    entrees, bouton, inconnues = {}, None, []
    for li in barre.find_all("li", recursive=False):
        # Le bouton d'appel garde sa place en queue : c'est la sienne dans le
        # gabarit, et sur tablette il ferme le menu déplié.
        if "header-buttons" in (li.get("class") or []):
            bouton = li
            continue
        bascule = li.select_one(".dropdown-toogle")
        nom = libelle(bascule.find("div") if bascule else li)
        nouveau = RENOMMAGES.get(nom, nom)
        if nouveau in RETIRES:
            continue
        if nouveau != nom:
            # Sur une liste déroulante, le libellé est celui de la bascule :
            # « li.find("a") » attraperait la première entrée du panneau, que
            # refais_panneau vient d'y poser.
            renomme(bascule.find("div") if bascule else li.find("a"), nouveau)
        if nouveau not in BARRE:
            inconnues.append(nouveau)
        entrees[nouveau] = li

    barre.clear()
    for nom in BARRE:
        if nom in entrees:
            barre.append(entrees[nom])
    for nom in inconnues:
        barre.append(entrees[nom])
    if bouton is not None:
        barre.append(bouton)
    return 1, inconnues


def refais_panneau(soup, prefixe, modeles, page):
    """Reconstruit le panneau « Biens » en trois colonnes de facettes.

    La grille remplacée est reprise entière : les identifiants « w-node » de ses
    deux colonnes ne portaient que le placement automatique de Webflow
    (grid-area: span 1 …), que la grille à trois colonnes donne d'elle-même.
    """
    grille = soup.select_one(".dropdown-pd > .w-layout-grid")
    if grille is None or not modeles:
        return 0

    familles = {}
    for chemin, nom in FACETTES:
        familles.setdefault(os.path.dirname(chemin), []).append(
            (os.path.splitext(chemin)[0], nom))

    neuve = soup.new_tag("div")
    neuve["class"] = ["w-layout-grid", "grid-3-columns",
                      "dropdown-menu-grid-3-col"]
    total = 0
    for intitule, dossier in COLONNES:
        colonne = soup.new_tag("div")
        titre = copy.copy(modeles["titre"])
        # Le titre du gabarit disait « Biens », soit le libellé de la bascule
        # juste au-dessus : le cacher sur tablette se comprenait. Les trois
        # nouveaux ne répètent rien et sont ce qui distingue les colonnes une
        # fois le menu déplié en liste — ils restent visibles, de plus près.
        titre["class"] = ["mg-bottom-24px"]
        renomme(titre, intitule)
        colonne.append(titre)

        liste = copy.copy(modeles["liste"])
        for href, nom in familles.get(dossier, []):
            item = copy.copy(modeles["entree"])
            lien = item if item.name == "a" else item.find("a")
            if lien is None:
                continue
            lien["href"] = prefixe + href
            renomme(lien, nom)
            # Même précaution que dans refais_menus : l'entrée du prototype
            # porte la marque « page courante », que le clone emporterait
            # partout.
            lien.attrs.pop("aria-current", None)
            lien["class"] = [c for c in lien.get("class", []) if c != "w--current"]
            if page is not None and href == os.path.splitext(page)[0]:
                lien["aria-current"] = "page"
                lien["class"] = lien["class"] + ["w--current"]
            liste.append(item)
            total += 1
        colonne.append(liste)
        neuve.append(colonne)

    grille.replace_with(neuve)
    return total


def refais_pied(soup):
    """Range le pied de page en trois colonnes, et le débarrasse des mêmes liens.

    Retire aussi le filet blanc que le gabarit tirait entre les colonnes de
    liens et la ligne du logo. Sur le bleu nuit du pied, ce trait à 20 %
    d'opacité coupait la seule zone du site qui n'a rien à séparer : deux
    blocs déjà distincts, l'un fait de liens, l'autre d'un logo et d'une
    mention de propriété. Cette mention, enfin, est portée à MENTION.

    Renvoie les libellés qu'on n'a pas su classer, laissés en dernière colonne.
    """
    for filet in soup.select(".footer-wrapper .divider"):
        filet.decompose()

    # Comparaison sur le texte brut, pas sur libelle() : celui-ci ramène les
    # espaces insécables à des espaces ordinaires, et la mention ne serait
    # jamais reconnue comme déjà posée.
    mention = soup.select_one(".footer-bottom-v1 p")
    if mention is not None and mention.get_text() != MENTION:
        texte(mention, MENTION)

    grand = soup.select_one(".footer-middle .menu-grid-2-col")
    if grand is None:
        return 0, []
    listes = soup.select(".footer-middle .menu-grid-3-col > ul")
    if len(listes) != len(PIED):
        return 0, []

    entrees = {}
    for item in [li for liste in listes for li in liste.find_all("li")]:
        lien = item.find("a")
        if lien is None:
            continue
        nom = RENOMMAGES.get(libelle(lien), libelle(lien))
        if nom in RETIRES:
            continue
        renomme(lien, nom)
        entrees[nom] = item

    # La colonne utilitaire est la seconde du grand découpage : ses liens ne
    # sont pas dans les trois listes, ils partent avec elle. Au deuxième
    # passage il n'y a plus qu'une colonne, et la boucle ne fait rien.
    for colonne in grand.find_all("div", recursive=False)[1:]:
        colonne.decompose()

    place = {nom for colonne in PIED for nom in colonne}
    inconnues = [nom for nom in entrees if nom not in place]
    for liste, colonne in zip(listes, PIED):
        liste.clear()
        for nom in colonne:
            if nom in entrees:
                liste.append(entrees[nom])
    for nom in inconnues:
        listes[-1].append(entrees[nom])
    return 1, inconnues


def chemin_de_lien(href):
    """Ramène un href au chemin qu'il désigne dans le site, sans extension.

    Un même bien s'atteint par « ../property/x », « /property/x » ou l'URL
    absolue : c'est la cible qu'on compare, pas la façon de l'écrire. None
    pour ce qui sort du site.
    """
    if not href:
        return None
    if href.startswith(SITE):
        href = href[len(SITE):]
    elif "://" in href or href.startswith(HORS_SITE):
        return None
    chemin = re.split(r"[#?]", href, maxsplit=1)[0]
    chemin = re.sub(r"^(?:\.{1,2}/)+", "", chemin).lstrip("/")
    if chemin.endswith(".html"):
        chemin = chemin[:-len(".html")]
    return chemin.rstrip("/") or None


def recable_liens(soup, prefixe):
    """Fait converger les liens de listing retirés sur ceux qui les remplacent.

    Renvoie les chemins qu'on ne sait pas remplacer : ils sont renvoyés sur la
    tête de leur famille pour ne pas pendre, et signalés pour être portés dans
    REDIRECTIONS.
    """
    familles = tuple(d + "/" for d in DOSSIERS)
    orphelins = []
    for lien in soup.find_all("a", href=True):
        chemin = chemin_de_lien(lien["href"])
        if not chemin or not chemin.startswith(familles) or chemin in CIBLES:
            continue
        cible = REDIRECTIONS.get(chemin)
        if cible is None:
            cible = TETES.get(os.path.dirname(chemin))
            orphelins.append(chemin)
            if cible is None:
                # Un lien plus profond que les trois familles : on ne sait pas
                # où l'envoyer, et deviner vaut moins que le laisser tel quel.
                continue
        # On garde la forme du lien : une URL absolue le reste, un lien relatif
        # reprend le préfixe de sa page.
        lien["href"] = (SITE + cible if lien["href"].startswith(SITE)
                        else prefixe + cible)
    return orphelins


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


def main():
    if not os.path.exists(PROTOTYPE):
        sys.exit(f"Prototype de listing introuvable : {PROTOTYPE}")
    gabarit = open(PROTOTYPE, encoding="utf-8").read()
    modeles = modeles_de_menu(gabarit)
    if len(modeles) != len(DOSSIERS):
        sys.exit("Le prototype ne porte pas les trois listes de navigation : "
                 f"{sorted(modeles)}")
    briques = modeles_d_entete(gabarit)
    if not briques:
        sys.exit("Le prototype ne porte pas le panneau « Biens » de l'en-tête.")

    touchees, entrees, facettes = 0, 0, 0
    barres, pieds, orphelins, inclassables = 0, 0, set(), set()
    for dossier, sous, fichiers in os.walk(ROOT):
        if autonome(dossier):
            sous[:] = []
            continue
        for f in sorted(fichiers):
            if not f.endswith(".html"):
                continue
            chemin = os.path.join(dossier, f)
            relatif = os.path.relpath(chemin, ROOT)
            html = open(chemin, encoding="utf-8").read()
            soup = BeautifulSoup(html, "html.parser")
            prefixe = "../" if os.path.dirname(relatif) else ""

            entrees += refais_menus(soup, prefixe, modeles, relatif)
            facettes += refais_panneau(soup, prefixe, briques, relatif)
            faite, restees = refais_barre(soup, relatif)
            barres += faite
            inclassables.update(restees)
            fait, restes = refais_pied(soup)
            pieds += fait
            inclassables.update(restes)
            orphelins.update(recable_liens(soup, prefixe))

            produit = str(soup)
            if produit != html:
                touchees += 1
                if not DRY:
                    open(chemin, "w", encoding="utf-8").write(produit)

    # Le correctif tactile, dans la feuille du site — même convention que
    # myproperties-a11y.py : on n'écrit qu'une fois, la sentinelle en témoigne.
    feuille = "déjà posé"
    if not os.path.exists(FEUILLE):
        feuille = f"ABSENTE ({FEUILLE})"
    elif SENTINELLE not in open(FEUILLE, encoding="utf-8").read():
        feuille = "posé"
        if not DRY:
            with open(FEUILLE, "a", encoding="utf-8") as fh:
                fh.write("\n" + BLOC_TACTILE)

    print(f"{'[dry-run] ' if DRY else ''}{touchees} pages recâblées, "
          f"{entrees} entrées de menu sur {len(FACETTES)} facettes.")
    print(f"  {barres} barres reclassées, {pieds} pieds de page rangés, "
          f"{facettes} entrées dans les panneaux « Biens ».")
    print(f"  correctif des listes déroulantes au toucher : {feuille}.")
    for chemin in sorted(orphelins):
        tete = TETES.get(os.path.dirname(chemin))
        print(f"  ATTENTION  {chemin} n'existe plus et n'a pas de successeur "
              + (f"déclaré : renvoyé sur {tete}." if tete else
                 "connu : laissé tel quel."))
    for nom in sorted(inclassables):
        print(f"  ATTENTION  « {nom} » n'est ni dans BARRE, ni dans PIED, ni "
              "dans RETIRES : laissé en fin de liste.")


if __name__ == "__main__":
    main()
