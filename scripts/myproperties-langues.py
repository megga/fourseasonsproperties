#!/usr/bin/env python3
"""Pose la bascule de langue et les liens alternate sur les pages françaises.

Le miroir anglais existe depuis myproperties-anglais.py, mais rien ne le désigne : aucun
lien depuis le site français, aucun signal pour les moteurs. Cette passe le
rend visible, des deux côtés à la fois — le miroir héritant du balisage qu'elle
pose, myproperties-anglais.py n'a plus qu'à retourner la bascule.

LES LIENS ALTERNATE. Ils sont identiques sur les deux pages jumelles : « voici
la version française, voici l'anglaise », dit dans les deux sens. C'est ce qui
les rend réciproques — et un hreflang non réciproque est purement ignoré, donc
invisible à l'œil et sans effet. Le miroir les recopie tels quels.

Le x-default désigne le français. Il ne dit pas « la meilleure version » mais
« celle qu'on sert à qui n'a pas demandé » : le site est genevois, ses annonces
sont à Genève, et la version française est l'originale.

Les pages d'erreur en sont exclues, comme elles le sont du canonical : déclarer
des versions alternatives d'une page qui n'existe pas n'a pas de sens.

LA BASCULE. Deux lettres dans la barre du bas du pied de page, à côté de la
mention de propriété et dans la même couleur atténuée. Pas de drapeau : un
drapeau désigne un pays, pas une langue, et le site s'adresse autant à un
Britannique qu'à un Américain ou à un Genevois anglophone.

Elle est posée après la mention, et c'est voulu : myproperties-navigation.py retrouve
cette mention par select_one(".footer-bottom-v1 p"), le premier paragraphe du
bloc. La bascule est un <nav>, pas un <p> — l'ordre ne peut donc pas la
désigner par erreur, quoi qu'il advienne du gabarit.

Chaque lien pointe la page jumelle, calculée ici. Depuis une fiche de bien,
« EN » ouvre la même fiche en anglais, jamais l'accueil.

CE QU'ELLE NE FAIT PAS, ET POURQUOI. Aucune redirection automatique sur
Accept-Language : un robot d'indexation explore depuis les États-Unis, il ne
verrait jamais que l'anglais, et la moitié française du site disparaîtrait de
la recherche. Aucun cookie, aucun localStorage : le choix se lit dans l'URL,
qui est partageable et réversible — une préférence mémorisée ferait qu'un lien
envoyé par un client n'ouvre pas la même page chez son destinataire.

Usage : python3 scripts/myproperties-langues.py [templates/myproperties] [--dry-run]
"""
import os
import sys

from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv
DOMAINE = "https://fourseasonsproperties.ch"
MIROIR = "en"
SANS_ALTERNATE = {"401.html", "404.html"}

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


# design-system/ ne fait pas partie du site : le design system a son propre
# outil, et les trois pages de styleguide du gabarit qui l'accompagnent ont été
# sorties de la navigation sans être effacées du disque. Aucune n'a de jumelle
# anglaise — myproperties-anglais.py les écarte pour la même raison.
EXCLUS = ("design-system",)


def pages_du_site(racine="."):
    """Les pages du site, la descendance des dossiers autonomes exceptée."""
    trouvees = []
    for dossier, sous, fichiers in os.walk(racine):
        if autonome(dossier) or os.path.basename(dossier) in EXCLUS:
            sous[:] = []
            continue
        trouvees += [
            os.path.relpath(os.path.join(dossier, f), racine).replace("\\", "/")
            for f in fichiers if f.endswith(".html")]
    return trouvees


# ── Les deux adresses d'une même page --------------------------------------

def servie(relatif):
    """L'URL servie pour cette page : sans extension, « » pour l'accueil.

    Même règle que myproperties-canonical.py et que myproperties-liens.py, qui ont retiré les
    extensions de tous les liens du site.
    """
    return "" if relatif == "index.html" else relatif[:-len(".html")]


def adresses(relatif):
    """Les URL absolues des deux versions d'une page."""
    chemin = servie(relatif)
    return (f"{DOMAINE}/{chemin}", f"{DOMAINE}/{MIROIR}/{chemin}")


def vers_le_miroir(relatif):
    """Le chemin relatif de la page anglaise, depuis la page française.

    Une page à la racine écrit « en/about » ; une fiche de bien, un cran plus
    bas, écrit « ../en/property/… ». Le nombre de crans est celui de la page
    elle-même — les deux arbres ont la même forme.
    """
    remontee = "../" * relatif.count("/")
    return f"{remontee}{MIROIR}/{servie(relatif)}" or f"{remontee}{MIROIR}/"


# ── Les liens alternate ----------------------------------------------------

def alternate(soup, relatif):
    """Les trois liens alternate, identiques sur les deux pages jumelles."""
    if relatif in SANS_ALTERNATE:
        return 0
    fr, en = adresses(relatif)
    voulus = (("fr", fr), ("en", en), ("x-default", fr))

    existants = {lien.get("hreflang"): lien
                 for lien in soup.find_all("link", rel="alternate")
                 if lien.get("hreflang")}
    ancre = soup.find("link", rel="canonical") or soup.find("title")
    n = 0
    for langue, url in voulus:
        lien = existants.pop(langue, None)
        if lien is None:
            lien = soup.new_tag("link", rel="alternate", href=url)
            lien["hreflang"] = langue
            ancre.insert_after(lien) if ancre else soup.head.append(lien)
            ancre = lien
            n += 1
        elif lien.get("href") != url:
            lien["href"] = url
            n += 1
        else:
            ancre = lien
    # Une langue retirée du site ne doit pas rester annoncée.
    for reste in existants.values():
        reste.decompose()
        n += 1
    return n


# ── La bascule -------------------------------------------------------------

def bascule(soup, courante, autre, lien, libelle_autre, intitule="Langue"):
    """Le sélecteur, rejouable : on le refait plutôt que de le retrouver.

    Deux lettres, la courante non cliquable. Les classes sont celles de la
    mention voisine — la bascule doit se lire comme elle, pas au-dessus.

    L'intitulé est un paramètre parce que le miroir refait la bascule après
    avoir traduit la page : laissé en dur, il y reviendrait en français.
    """
    barre = soup.select_one(".footer-bottom-v1")
    if barre is None:
        return 0
    for ancien in barre.select("nav.langue"):
        ancien.decompose()

    # text-no-wrap : la barre du pied de page est un flex, et « FR EN » s'y
    # repliait sur trois lignes dans une colonne de vingt-neuf pixels. La classe
    # est celle du gabarit, celle-là même dont se sert le contenu éditorial.
    nav = soup.new_tag("nav")
    nav["class"] = "paragraph-large text-neutral-200 text-no-wrap langue"
    nav["aria-label"] = intitule

    ici = soup.new_tag("span")
    ici["aria-current"] = "true"
    ici.string = courante
    nav.append(ici)

    # Un espace cadratin, pas de point médian (Julien, 12.11.2026 : ni point
    # médian ni tiret long, nulle part sur le site).
    separateur = soup.new_tag("span")
    separateur["aria-hidden"] = "true"
    separateur.string = "\u2003"
    nav.append(separateur)

    # menu-link text-neutral-200 : les classes des autres liens du pied de page.
    # La classe « link » du gabarit pose un texte sombre, invisible sur ce fond.
    ailleurs = soup.new_tag("a", href=lien)
    ailleurs["class"] = "menu-link text-neutral-200"
    ailleurs["hreflang"] = autre
    ailleurs["lang"] = autre
    ailleurs.string = libelle_autre
    nav.append(ailleurs)

    barre.append(nav)
    return 1


def main():
    os.chdir(ROOT)
    liens = bascules = 0
    pages = pages_du_site()
    for relatif in pages:
        brut = open(relatif, encoding="utf-8").read()
        soup = BeautifulSoup(brut, "html.parser")
        liens += alternate(soup, relatif)
        bascules += bascule(soup, "FR", "en", vers_le_miroir(relatif), "EN")
        produit = str(soup)
        if produit != brut and not DRY:
            open(relatif, "w", encoding="utf-8").write(produit)
    print(f"{'[à blanc] ' if DRY else ''}{len(pages)} pages : "
          f"{bascules} bascule(s), {liens} lien(s) alternate posé(s) ou repris.")


if __name__ == "__main__":
    main()
