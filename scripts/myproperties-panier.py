#!/usr/bin/env python3
"""Retire le panier, l'achat et l'offre de crédits d'annonce du clone Houz.

Le panier était le dernier marqueur Webflow observable au réseau : sa seule
présence dans le DOM fait démarrer le module « commerce » du runtime, qui émet
un POST vers /.wf_graphql/csrf à chaque page — un chemin propre à Webflow, pour
une transaction qui ne peut de toute façon pas aboutir faute de serveur.

Vérifié avant d'écrire ce script : la seule page dépourvue du bloc panier
(design-system/styles-and-components) ne fait AUCUNE requête wf_graphql. Retirer
le balisage suffit donc, il n'y a pas à toucher au runtime.

Ce qui part :
  - le bloc .w-commerce-commercecartwrapper du menu, sur 40 pages (21 Ko pièce),
    et son parent, qui ne sert qu'à l'espacer et se retrouverait vide ;
  - sur les trois fiches produit, le bloc .add-cart — le formulaire d'ajout, le
    bouton « Buy now », l'état de rupture et le message d'erreur — et son
    parent, vide à son tour. Le prix, lui, est en clair dans la page et reste ;
  - checkout.html, qui n'aurait plus aucun point d'entrée : 40 des 44 liens qui
    y menaient étaient DANS le bloc panier, les 3 autres sont les « Buy now » ;
  - window.__WEBFLOW_CURRENCY_SETTINGS, le dernier global __WEBFLOW_ des pages.
    Le runtime ne s'en sert que pour formater un prix rendu par le CMS ; or les
    prix du site sont en clair dans le HTML. Vérifié au navigateur sur pricing
    et les trois fiches : mêmes prix affichés, aucune erreur JS, avec ou sans.

Les pages de l'offre, elles, avaient d'abord été gardées comme présentation,
sans achat possible. Elles partent à leur tour :

  - pricing.html et les trois fiches produit. Une page qui affiche trois prix
    sous un bouton « Purchase credits » menant à une fiche où l'on ne peut rien
    acheter promet une transaction que le site ne sait pas tenir. Elles ne
    valent qu'avec une caisse : le jour où il y en a une, elles se retrouvent
    dans l'historique, à ce commit, avec leurs images ;
  - les sept images qu'elles étaient seules à porter — les trois vignettes de
    crédits, les deux tailles de la forme de fond des fiches, les deux
    pictogrammes de coche des listes d'offres.

Après quoi la vitrine ne parle plus que de biens, et plus une seule page ne
mène à un achat. Aucun lien ne pend : les cinq pages ne se citaient qu'entre
elles, vérifié par la passe des liens restants ci-dessous.

Reste, sur submit-property.html, le second formulaire « Featured publication »
et son étape 3, qui réclame le numéro de commande d'un crédit d'annonce. Ce
n'est pas un lien mort — il n'a jamais porté de lien —, c'est du texte du
gabarit, en anglais comme le reste de cette page. Il tombera avec la traduction
du corps des pages, ou avec le formulaire lui-même si l'offre ne revient pas.
Le dépôt gratuit, lui, ne dépendait d'aucune de ces pages.

Usage : python3 scripts/myproperties-panier.py templates/myproperties [--dry-run]

À jouer après myproperties-finitions.py et avant myproperties-liens.py : les liens portent
encore leur extension .html à ce moment-là, et supprimer checkout.html plus tôt
évite que myproperties-canonical.py ne lui pose un canonical.
"""
import os, re, sys
from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv

CART = ".w-commerce-commercecartwrapper"
BUY = ".add-cart"
CHECKOUT = "checkout.html"

# Les pages de l'achat, chemins relatifs à ROOT. La caisse en tête : c'est elle
# que la première version du script retirait, les quatre autres l'ont rejointe.
SUPPRIMEES = (
    CHECKOUT,
    "pricing.html",
    "product/1-property-credit.html",
    "product/2-property-credits.html",
    "product/5-property-credits.html",
)

# Le dernier reste de l'achat : sur submit-property.html, deux onglets — dépôt
# gratuit, dépôt en vedette — dont le second réclamait à son étape 3 le numéro
# de commande d'un crédit. On garde le volet nommé ici, et l'on jette le
# commutateur avec l'autre.
FORMULAIRE = "submit-property.html"
ONGLET = "Free publication"

# Les images que ces pages étaient seules à porter. Établi en relevant chaque
# « images/… » du site, page, feuille et script compris, et en ne gardant que
# celles dont tous les porteurs sont dans SUPPRIMEES. À refaire de la même
# façon si la liste ci-dessus bouge.
IMAGES = (
    "images/65c6807e9367aacda7e44280_1-property-credit-image.png",
    "images/65c6801863e9c14fbcf86131_2-property-credits-image.png",
    "images/65c67f4a76f1fb39593f2cbd_5-property-credits-image.png",
    "images/65cd1d4f94086f79201bd343_bg-shape-v22-image-p-500.png",
    "images/65cd1d4f94086f79201bd343_bg-shape-v22-image-p-800.png",
    "images/65cf85ee498fc1e07a3f5ab2_check-icon-v1.svg",
    "images/65cf85ee971a36cf75a779fd_check-icon-v2.svg",
)
CURRENCY = re.compile(
    r'<script type="text/javascript">\s*window\.__WEBFLOW_CURRENCY_SETTINGS\s*=.*?</script>',
    re.S)


def drop(el):
    """Retire `el`, puis son parent s'il ne contenait que lui.

    Les deux parents concernés — .mg-left-auto-tablet dans le menu, .mg-top-medium
    sur les fiches — ne portent que des classes d'espacement : laissés vides, ils
    garderaient leur marge et décaleraient ce qui suit.
    """
    parent = el.parent
    el.decompose()
    n = 1
    while parent is not None and not parent.find_all(True) and not parent.get_text(strip=True):
        cls = " ".join(parent.get("class") or [])
        if not cls.startswith("mg-"):        # on ne remonte que dans les cales
            break
        grand = parent.parent
        parent.decompose()
        parent = grand
        n += 1
    return n


def un_seul_formulaire(html):
    """Ramène le dépôt d'annonce à son seul formulaire gratuit.

    Les deux volets sont un composant Onglets de Webflow : un menu de deux
    liens, une enveloppe, deux panneaux, et chaque panneau ne contient qu'une
    carte. On remonte la carte du volet gratuit à la place du composant entier
    — menu et volet payant partent ensemble.

    L'enveloppe des panneaux, elle, est conservée : elle porte l'écart du
    gabarit entre le chapeau et la carte (mg-top-longer). Sans elle, la carte
    remonte coller au paragraphe — 24 px au lieu de 74.

    Le composant emporte son data-w-id et son « opacity:0 » : c'est
    l'apparition en fondu du gabarit, que la carte n'hérite pas. Mieux vaut ça
    que l'inverse — une carte restée à opacity:0 serait un formulaire
    invisible, et l'animation ne se rejoue pas sur un élément que
    l'interaction ne connaît plus.
    """
    soup = BeautifulSoup(html, "html.parser")
    onglets = soup.select_one(".tabs-wrapper.w-tabs")
    if onglets is None:
        return html, 0                        # déjà passé
    volet = onglets.select_one('.w-tab-pane[data-w-tab="%s"]' % ONGLET)
    enveloppe = onglets.select_one(".w-tab-content")
    garde = volet.find_all(recursive=False) if volet else []
    if not garde or enveloppe is None:
        # Ni le volet, ni son contenu, ni l'enveloppe : on préfère ne rien
        # faire que rendre la page sans son formulaire.
        return html, 0
    enveloppe.extract()
    enveloppe["class"] = [c for c in enveloppe.get("class", [])
                          if c != "w-tab-content"]
    enveloppe.clear()
    for element in garde:
        enveloppe.append(element)
    onglets.replace_with(enveloppe)
    return str(soup), 1


def liens_pendants(page, html):
    """Les liens de `page` qui mènent à une page de SUPPRIMEES.

    Le canonical d'une page vers elle-même ne compte pas : il part avec elle.
    On compare le chemin visé, pas la façon de l'écrire — relatif, absolu ou
    porté par le domaine.
    """
    trouves = []
    for a in BeautifulSoup(html, "html.parser").find_all("a", href=True):
        cible = re.sub(r"^(?:\.{1,2}/)+|^https://fourseasonsproperties\.ch/|^/", "",
                       a["href"].split("#")[0].split("?")[0])
        if cible and not cible.endswith(".html"):
            cible += ".html"
        if cible in SUPPRIMEES and cible != page:
            trouves.append((page, a["href"], a.get_text(strip=True)[:30]))
    return trouves


def main():
    os.chdir(ROOT)
    pages = sorted(os.path.relpath(os.path.join(d, f), ".").replace("\\", "/")
                   for d, _, fs in os.walk(".") for f in fs if f.endswith(".html"))

    carts = buys = wrappers = devises = onglets = 0
    restants = []
    for p in pages:
        if p in SUPPRIMEES:
            continue                          # supprimée plus bas
        html = open(p, encoding="utf-8").read()
        out = html
        if p == FORMULAIRE:
            out, k = un_seul_formulaire(out)
            onglets += k
        n = len(CURRENCY.findall(out))
        if n:
            out = CURRENCY.sub("", out)
            devises += n
        if CART.strip(".") not in out and BUY.strip(".") not in out:
            if out != html and not DRY:
                open(p, "w", encoding="utf-8").write(out)
            continue
        soup = BeautifulSoup(out, "html.parser")
        for el in soup.select(CART):
            wrappers += drop(el); carts += 1
        for el in soup.select(BUY):
            wrappers += drop(el); buys += 1
        out = str(soup)
        restants += liens_pendants(p, out)
        if not DRY:
            open(p, "w", encoding="utf-8").write(out)

    print(f"Blocs panier retirés : {carts} | zones d'achat retirées : {buys} | "
          f"cales vidées supprimées : {wrappers - carts - buys}")
    print(f"Réglages de devise retirés : {devises}")
    print("Dépôt d'annonce : " + ("volet payant et commutateur retirés, "
          "le formulaire gratuit reste seul" if onglets else
          "déjà un seul formulaire"))

    # Les pages restées en place — celles qu'on ne réécrit pas parce qu'elles
    # n'avaient ni panier ni bouton d'achat — n'ont pas été relues plus haut.
    for p in pages:
        if p not in SUPPRIMEES and not any(r[0] == p for r in restants):
            restants += liens_pendants(p, open(p, encoding="utf-8").read())

    octets = retirees = 0
    for p in SUPPRIMEES + IMAGES:
        if not os.path.exists(p):
            print(f"  déjà absent : {p}")
            continue
        octets += os.path.getsize(p)
        retirees += 1
        print(f"  {'à supprimer' if DRY else 'supprimé'} : {p}")
        if DRY:
            continue
        os.remove(p)
        # Le dossier des fiches ne contenait qu'elles : os.remove ne retire pas
        # le répertoire qu'il vide (même écueil que dans myproperties-finitions.py).
        reste = os.path.dirname(p)
        if reste and os.path.isdir(reste) and not os.listdir(reste):
            os.rmdir(reste)
            print(f"  dossier vidé retiré : {reste}/")
    print(f"{'[dry-run] ' if DRY else ''}{retirees} fichier(s) de l'achat "
          f"retirés sur {len(SUPPRIMEES) + len(IMAGES)} ({octets // 1024} Ko)")

    if restants:
        print(f"!! {len(restants)} lien(s) pointent encore vers une page retirée :")
        for p, h, t in restants[:10]:
            print(f"     {p} -> {h}  « {t} »")
    else:
        print("Plus aucun lien vers l'achat.")


if __name__ == "__main__":
    main()
