#!/usr/bin/env python3
"""Génère la fiche de chaque courtier, et relie l'équipe de l'à-propos.

Le gabarit livrait trois courtiers de démonstration ; myproperties-courtiers.py les
avait ramenés à un seul, le temps que l'agence n'en compte qu'un. Elle en
compte trois : ce script remplace celui-là et fait l'inverse — une fiche par
courtier de config/myproperties-objets.json, et les trois cartes de l'à-propos qui y
mènent.

Le modèle est config/myproperties-fiche-courtier-prototype.html, mis à l'abri hors du
site servi comme les autres prototypes. Les fiches n'ont rien en propre :
elles en sortent toutes, et chaque courtier reçoit les biens des communes que
lui donne la donnée.

Un seul courtier signe les articles du blog — celui que nomme
config/myproperties-articles.json. La bande « Articles de » disparaît des fiches des
autres : mieux vaut pas de bande qu'une bande vide.

À jouer après myproperties-annonces.py, qui écrit les fiches de biens dont les cartes
sont reprises ici.

Usage : python3 scripts/myproperties-equipe.py [templates/myproperties] [--dry-run]
"""
import importlib.util
import json
import os
import sys

from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OBJETS = os.path.join(RACINE, "config", "myproperties-objets.json")
ARTICLES = os.path.join(RACINE, "config", "myproperties-articles.json")
PROTOTYPE = os.path.join(RACINE, "config",
                         "myproperties-fiche-courtier-prototype.html")

SITE = "https://fourseasonsproperties.ch"

# Le gabarit sépare l'amorce du nom par une espace insécable placée dans le
# texte : les deux titres sont deux éléments d'un conteneur flex sans
# gouttière, et l'espace ordinaire entre deux balises y est ignorée. C'est la
# convention de myproperties-listings.py, reprise telle quelle.
SEPARATEUR = "  "
AMORCE_BIENS = "Biens suivis par" + SEPARATEUR
AMORCE_ARTICLES = "Articles de" + SEPARATEUR


def module_listings():
    """Emprunte remplis_carte à myproperties-listings.py, dont le nom de fichier n'est
    pas un identifiant Python.

    Une carte de bien se remplit d'une seule façon ; la redire ici la ferait
    dériver au premier changement de gabarit.
    """
    chemin = os.path.join(RACINE, "scripts", "myproperties-listings.py")
    spec = importlib.util.spec_from_file_location("myproperties_listings", chemin)
    module = importlib.util.module_from_spec(spec)
    argv = sys.argv
    sys.argv = argv[:1]  # le module lit sys.argv au chargement
    try:
        spec.loader.exec_module(module)
    finally:
        sys.argv = argv
    return module


def texte(noeud, valeur):
    noeud.clear()
    noeud.append(valeur)


def entete(soup, courtier):
    """Titre, canonical, description et cartes sociales de la fiche."""
    titre = f"{courtier['nom']} - Four Seasons Properties"
    if soup.title:
        texte(soup.title, titre)
    for lien in soup.find_all("link", rel="canonical"):
        lien["href"] = f"{SITE}/agent/{courtier['slug']}"
    for cle in ("og:title", "twitter:title"):
        for meta in (soup.find_all("meta", property=cle)
                     + soup.find_all("meta", attrs={"name": cle})):
            meta["content"] = titre
    for cle in ("description", "og:description", "twitter:description"):
        for meta in (soup.find_all("meta", property=cle)
                     + soup.find_all("meta", attrs={"name": cle})):
            meta["content"] = courtier["biographie"]
    for attrs in ({"property": "og:image"}, {"name": "twitter:image"}):
        for meta in soup.find_all("meta", attrs=attrs):
            meta["content"] = f"../images/{courtier['avatar']}"


def hero(soup, courtier):
    """Portrait, fonction, nom, biographie et adresse."""
    bloc = soup.select_one("section.hero")
    if not bloc:
        sys.exit("prototype : section hero introuvable")

    cadre = bloc.select_one(".hero-v11---image-wrapper")
    image = cadre.find("img") if cadre else None
    if image is None:
        sys.exit("prototype : le cadre du portrait ne contient pas d'image")
    image["src"] = f"../images/{courtier['avatar']}"
    image["alt"] = (f"{courtier['nom']}, {courtier['fonction'].lower()} "
                    "de Four Seasons Properties")

    texte(bloc.select_one(".display-5.primary-font.mid"), courtier["fonction"])
    texte(bloc.select_one("h1"), courtier["nom"])
    texte(bloc.select_one("p.paragraph-large"), courtier["biographie"])

    for lien in bloc.select("a.link.paragraph-large"):
        if lien.get("href", "").startswith("mailto:"):
            lien["href"] = "mailto:" + courtier["email"]
            texte(lien, courtier["email"])


def bande(soup, amorce, nom):
    """Renvoie la section dont le titre porte cette amorce, nom réécrit."""
    for titre in soup.select("h2.display-9.strong"):
        if titre.get_text().strip() == amorce.strip():
            voisin = titre.find_next_sibling("h2")
            if voisin is not None:
                texte(voisin, nom)
            return titre.find_parent("section")
    return None


def biens(soup, courtier, annonces, listings):
    """Remplit la bande des biens : une carte par annonce du courtier.

    Une bande sans carte disparaît — le gabarit n'a rien à afficher à sa
    place, et un titre suivi d'un blanc se remarque plus que son absence.

    SON TITRE PART À LA FIN. « Biens suivis par Camille Mermoud » redisait le
    nom que la bannière porte déjà en h1, deux écrans plus haut ; c'est le même
    doublon que sur les pages de facettes, et il s'enlève de la même façon —
    par bloc_du_titre(), qui reconnaît l'enveloppe quelle qu'elle soit, puis
    resserre(), qui reprend l'espacement dessiné pour un titre absent.

    L'ordre compte : bande() retrouve la section par son titre. Le retirer
    avant remplirait une bande introuvable. Comme chaque fiche repart du
    prototype à chaque exécution, le titre est toujours là au départ, et le
    retrait est rejouable sans dérive.
    """
    section = bande(soup, AMORCE_BIENS, courtier["nom"])
    if section is None:
        sys.exit("prototype : bande des biens introuvable")
    grille = section.select_one(".w-dyn-items")
    modeles = grille.select(".w-dyn-item")
    if not modeles:
        sys.exit("prototype : la bande des biens n'a aucune carte à copier")
    modele = str(modeles[0])
    for item in modeles:
        item.decompose()

    # Les mandats off-market ne paraissent pas ici non plus. myproperties-listings.py
    # les écarte de l'accueil et des facettes ; les oublier sur la fiche du
    # courtier publiait l'adresse exacte du bien, sa surface et sa
    # photographie de carte — laquelle, protégée par _worker.js, ne s'affichait
    # même pas. Une adresse lisible sous une image cassée : l'inverse exact de
    # ce qu'un mandat confidentiel demande.
    siens = [a for a in annonces
             if a["courtier"] == courtier["slug"]
             and a["photos"] and not a.get("prive")]
    if not siens:
        section.decompose()
        return 0
    for annonce in siens:
        item = BeautifulSoup(modele, "html.parser").find(class_="w-dyn-item")
        listings.remplis_carte(item.select_one("a.card"), annonce, "../")
        grille.append(item)

    titre = next((h for h in section.select("h2.display-9.strong")
                  if h.get_text().strip() == AMORCE_BIENS.strip()), None)
    if titre is not None:
        listings.bloc_du_titre(titre).decompose()
        listings.resserre(section)
    return len(siens)


def articles(soup, courtier, signataire):
    """Retire la bande des articles au courtier qui n'en signe aucun."""
    section = bande(soup, AMORCE_ARTICLES, courtier["nom"])
    if section is None:
        return False
    if courtier["nom"] != signataire:
        section.decompose()
        return False
    return True


def cartes_a_propos(soup, courtiers, prefixe):
    """Accorde les cartes de l'équipe sur la donnée, et les rend cliquables.

    Les cartes étaient inertes tant que deux des trois fiches n'existaient
    pas : lier la seule qui existait aurait donné trois cartes d'apparence
    différente. Elles existent, la carte redevient un lien — sur le portrait
    comme sur le nom, ce que faisait le gabarit.

    Fonction, territoire, portrait et adresse viennent de la même donnée que
    la fiche : les deux ne peuvent plus se contredire.
    """
    par_nom = {c["nom"]: c for c in courtiers}
    for carte in soup.select(".card-team-wrapper"):
        titre = carte.select_one("h3.card-heading")
        courtier = par_nom.get(titre.get_text().strip() if titre else "")
        if not courtier:
            # Un courtier qui n'est plus dans la donnée : sa carte s'en va (Julien,
            # 14.11.2026 : Camille Mermoud et Léa Frossard retirées).
            (carte.find_parent(attrs={"role": "listitem"}) or carte).decompose()
            continue
        cible = f"{prefixe}agent/{courtier['slug']}"

        image = carte.select_one("img.card-image")
        if image is not None:
            image["src"] = f"{prefixe}images/{courtier['avatar']}"
            image["alt"] = (f"{courtier['nom']}, "
                            f"{courtier['fonction'].lower()} de Four Seasons Properties")

        texte(carte.select_one(".display-5.primary-font.mid"),
              courtier["fonction"])
        texte(carte.select_one("p.paragraph-medium"), courtier["carte"])
        for lien in carte.select("a.link.paragraph-large"):
            if lien.get("href", "").startswith("mailto:"):
                lien["href"] = "mailto:" + courtier["email"]
                texte(lien, courtier["email"])

        cadre = carte.select_one(".team-image")
        if cadre is not None and cadre.name != "a":
            lien = soup.new_tag("a", href=cible)
            lien["class"] = cadre.get("class", []) + ["w-inline-block"]
            for enfant in list(cadre.contents):
                lien.append(enfant.extract())
            cadre.replace_with(lien)
        else:
            cadre["href"] = cible

        bloc = titre.parent
        if bloc.name != "a":
            lien = soup.new_tag("a", href=cible)
            lien["class"] = ["link---block", "w-inline-block"]
            bloc.wrap(lien)
            bloc.unwrap()
        else:
            bloc["href"] = cible
    return True


def main():
    donnees = json.load(open(OBJETS, encoding="utf-8"))
    courtiers, annonces = donnees["courtiers"], donnees["annonces"]
    signataire = json.load(open(ARTICLES, encoding="utf-8"))["auteur"]["nom"]

    if not os.path.exists(PROTOTYPE):
        sys.exit(f"Prototype introuvable : {PROTOTYPE}")
    prototype_html = open(PROTOTYPE, encoding="utf-8").read()
    listings = module_listings()

    for courtier in courtiers:
        soup = BeautifulSoup(prototype_html, "html.parser")
        entete(soup, courtier)
        hero(soup, courtier)
        combien = biens(soup, courtier, annonces, listings)
        signe = articles(soup, courtier, signataire)
        cible = os.path.join(ROOT, "agent", courtier["slug"] + ".html")
        if not DRY:
            open(cible, "w", encoding="utf-8").write(str(soup))
        print(f"{'[dry-run] ' if DRY else ''}écrit  {cible}  "
              f"({combien} biens, articles : {'oui' if signe else 'non'})")

    chemin = os.path.join(ROOT, "about.html")
    soup = BeautifulSoup(open(chemin, encoding="utf-8").read(), "html.parser")
    if cartes_a_propos(soup, courtiers, ""):
        if not DRY:
            open(chemin, "w", encoding="utf-8").write(str(soup))
        print(f"{'[dry-run] ' if DRY else ''}écrit  {chemin}  "
              "(cartes de l'équipe reliées aux fiches)")


if __name__ == "__main__":
    main()
