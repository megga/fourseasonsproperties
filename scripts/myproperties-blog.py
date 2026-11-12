#!/usr/bin/env python3
"""Remplace les sept articles de démonstration du gabarit par le blog genevois.

Le gabarit livre sept pages d'article — dont deux fois la même, « Ikea announces
new furniture », en double — toutes remplies du même lorem ipsum de 3'179
caractères, et un index qui les distribue dans trois familles de cartes (deux à
la une, une en vedette, six en grille). Rien n'y est du contenu : c'est un
squelette qui attend le sien.

Ce script pose le contenu réel, écrit pour Four Seasons Properties. Le principe est celui
de myproperties-listings.py : on ne réécrit pas le gabarit, on remplit chaque champ par
son RÔLE. Un article se reconnaît à ses marqueurs — .card-heading pour le titre,
.badge pour la rubrique, .card-image pour l'image, le voisin .paragraph-large
pour la date — et les trois variantes de carte se remplissent donc sans que le
script ait à connaître leur structure. Le câblage Webflow (data-w-id, id
w-node-*, IX2) reste intact : il n'est jamais recopié, seulement conservé.

Les pages d'article sont engendrées depuis config/myproperties-article-prototype.html,
copie conforme d'une page du gabarit. Aucun texte du prototype ne survit : tout
champ éditorial est réécrit, ce qui rend impossible qu'un reste de lorem passe
en production. Rejouable : relancer le script deux fois donne le même site.

Les cartes d'article vivent en quatre endroits, tous traités ici :
  - blog.html          : 2 à la une, 1 en vedette, 6 en grille ;
  - blog/<slug>.html   : 2 articles liés au pied de chaque page ;
  - index.html         : 2 cartes dans la bande « Actualités » ;
  - agent/<courtier>   : 1 carte sur la fiche du courtier.

Le blog est aussi le dernier endroit du site où l'anglais du gabarit subsiste —
« Latest articles », « Subscribe to our newsletter today! », et les rubriques
News et Resources. myproperties-francais.py ne les traduit pas : il s'arrête au châssis
et laisse l'éditorial, qui n'existait pas encore. Il existe maintenant, donc on
le traduit ici.

Le prototype est tenu à jour avec le reste du site : son pied de page porte
déjà le texte que myproperties-finitions.py a substitué au faux latin. Sans cela,
chaque publication d'article réinstallerait ce que ce script-là venait de
retirer, sur les vingt pages à la fois.

Les photos d'illustration viennent des annonces elles-mêmes : ce sont les biens
de l'agence, photographiés à Genève. Un article sur la rive gauche illustré par
un rendu de salon suédois se verrait. Les photos du mandat off-market en sont
exclues — elles ne sortent pas de la passerelle qui les protège.

Usage : python3 scripts/myproperties-blog.py [templates/myproperties] [--dry-run]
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
DONNEES = os.path.join(RACINE, "config", "myproperties-articles.json")
PROTOTYPE = os.path.join(RACINE, "config", "myproperties-article-prototype.html")

# Les pages du gabarit : toutes remplacées, celles qui ne correspondent à aucun
# article s'en vont. Le doublon « -copy » du gabarit en fait partie.
DOSSIER = "blog"

# Le lorem ipsum du gabarit comptait 3'179 signes, identique sur les sept pages :
# c'est la longueur pour laquelle la colonne de texte est dessinée. Un article
# plus long casserait l'équilibre de la page — et se lirait moins bien.
PLAFOND = 3179

MOIS = ("janvier", "février", "mars", "avril", "mai", "juin",
        "juillet", "août", "septembre", "octobre", "novembre", "décembre")

# Les trois rubriques du gabarit, traduites. L'ordre est celui des pastilles de
# l'index — il ne suit pas les articles, sans quoi il changerait à chaque
# publication.
RUBRIQUES = ("Articles", "Actualités", "Ressources")

# Les trois cartes du chapeau de blog.html : le plus récent en vedette, à droite
# et en grand, les deux suivants à la une, sous le titre. La grille commence
# après elles.
EN_TETE = 3

# Le châssis anglais que myproperties-francais.py laisse au blog, faute d'éditorial.
CHASSIS = {
    "Latest articles": "Derniers articles",
    "Subscribe to our newsletter today!": "Recevez nos nouvelles adresses",
    "News": "Actualités",
    "Resources": "Ressources",
}

# ── Les sélecteurs de rôle. Un champ = un rôle, pas une position.
R_TITRE_CARTE = ".card-heading"
R_IMAGE_CARTE = "img.card-image"
R_RUBRIQUE = ".badge"
# La date est le paragraphe qui suit la rubrique dans le même bandeau : le
# gabarit lui donne text-neutral-800 sur les cartes, text-neutral-200 sur le
# fond sombre du hero d'article.
R_DATE = ".paragraph-large.text-neutral-800, .paragraph-large.text-neutral-200"
# Le bandeau « rubrique | date » des cartes larges, où les deux champs portent
# la même classe et ne se distinguent que par leur rang.
R_BANDEAU = ".blog-info"


def date_fr(iso):
    """« 2026-06-12 » → « 12 juin 2026 »."""
    a, m, j = (int(x) for x in iso.split("-"))
    return f"{j} {MOIS[m - 1]} {a}"


def texte(el, valeur):
    """Remplace le contenu textuel d'un élément sans toucher à ses attributs."""
    el.clear()
    el.append(valeur)


def facultatif(racine, selecteur, valeur):
    """Pose un texte, ou retire son élément quand la copie n'en a pas.

    Rejouable : au second passage l'élément a disparu et il n'y a plus rien à
    faire, là où un select_one non gardé aurait levé une exception.
    """
    element = racine.select_one(selecteur)
    if valeur:
        texte(element, valeur)
    elif element is not None:
        element.decompose()


def remplir_carte(a, art, prefixe):
    """Remplit une carte d'article, quelle que soit sa variante.

    Les trois variantes du gabarit (hero sans image, vedette, grille) n'ont ni
    la même structure ni les mêmes classes de titre — d'où le remplissage par
    rôle. Le résumé n'existe que sur les cartes du hero : on ne le pose que s'il
    y a une place pour lui.
    """
    a["href"] = f"{prefixe}blog/{art['slug']}"
    for el in a.select(R_TITRE_CARTE):
        texte(el, art["titre"])
    for img in a.select(R_IMAGE_CARTE):
        img["src"] = f"{prefixe}images/{art['image']}"
        img["alt"] = art["image_alt"]
    for el in a.select(R_RUBRIQUE):
        texte(el, art["rubrique"])
    for el in a.select(R_DATE):
        texte(el, date_fr(art["date"]))
    # Le bandeau .blog-info des cartes larges porte deux champs séparés d'un
    # filet vertical. Ils ont la même classe, donc R_DATE les date tous les
    # deux et la carte affiche la date en double : le premier revient à la
    # rubrique, comme sur les pastilles des autres variantes.
    for info in a.select(R_BANDEAU):
        texte(info.select(".paragraph-large")[0], art["rubrique"])
    for p in a.select("p.paragraph-large"):
        texte(p, art["extrait"])


def bloc(soup, b):
    """Un bloc du corps de l'article, du JSON vers le HTML du gabarit.

    Le gabarit habille h2→h6, p, ol, ul, blockquote et figure ; on s'en tient à
    ce qu'il sait rendre. La figure porte deux classes Webflow qui décident de
    sa largeur, et un style dont le gabarit a écrit l'unité deux fois
    (« 1524pxpx ») — on le repose proprement.
    """
    (nom, valeur), = b.items()
    if nom in ("h2", "h3", "h4", "p", "citation"):
        el = soup.new_tag("blockquote" if nom == "citation" else nom)
        el.append(valeur)
        return el
    if nom in ("ol", "ul"):
        el = soup.new_tag(nom, role="list")
        if nom == "ol":
            el["start"] = ""
        for item in valeur:
            li = soup.new_tag("li")
            li.append(item)
            el.append(li)
        return el
    if nom == "figure":
        fig = soup.new_tag("figure", attrs={
            "class": "w-richtext-align-fullwidth w-richtext-figure-type-image",
            "style": "max-width:1524px"})
        div = soup.new_tag("div")
        img = soup.new_tag("img", src=f"../images/{valeur['image']}",
                           alt=valeur["alt"], loading="lazy")
        div.append(img)
        fig.append(div)
        cap = soup.new_tag("figcaption")
        cap.append(valeur["legende"])
        fig.append(cap)
        return fig
    raise ValueError(f"bloc inconnu : {nom}")


def meta(soup, valeur, **attrs):
    """Pose la valeur sur toutes les balises meta qui portent ces attributs."""
    (cle, nom), = attrs.items()
    for m in soup.find_all("meta", attrs={cle: nom}):
        m["content"] = valeur


def rendre(proto, art, lies, auteur):
    """Une page d'article complète, engendrée depuis le prototype."""
    soup = BeautifulSoup(copy.copy(proto), "html.parser")
    titre_page = f"{art['titre']} — Four Seasons Properties"
    image = f"../images/{art['image']}"

    soup.html["data-wf-item-slug"] = art["slug"]
    texte(soup.title, titre_page)
    soup.head.find("link", rel="canonical")["href"] = \
        f"https://fourseasonsproperties.ch/blog/{art['slug']}"
    meta(soup, art["chapo"], name="description")
    meta(soup, titre_page, property="og:title")
    meta(soup, art["chapo"], property="og:description")
    meta(soup, image, property="og:image")
    meta(soup, titre_page, name="twitter:title")
    meta(soup, art["chapo"], name="twitter:description")
    meta(soup, image, name="twitter:image")

    # ── Le hero : rubrique, date, titre, chapô, photo d'ouverture.
    hero = soup.select_one("section.hero")
    texte(hero.select_one(".badge"), art["rubrique"])
    texte(hero.select_one(R_DATE), date_fr(art["date"]))
    texte(hero.select_one("h1"), art["titre"])
    texte(hero.select_one("p.paragraph-large"), art["chapo"])
    ouverture = hero.select_one(".blog-post-image img")
    ouverture["src"], ouverture["alt"] = image, art["image_alt"]

    # ── La carte du courtier, en colonne de gauche.
    carte = soup.select_one(".position-sticky .card")
    texte(carte.select_one(".card-heading"), auteur["nom"])
    texte(carte.select_one("p.paragraph-large"), auteur["bio"])

    # ── Le corps.
    corps = soup.select_one(".rich-text.w-richtext")
    corps.clear()
    for b in art["corps"]:
        corps.append(bloc(soup, b))

    # ── Les deux articles liés, au pied de page.
    for a, lie in zip(soup.select("a.blog-post-v1"), lies):
        remplir_carte(a, lie, "../")

    return soup


def ecrire(chemin, soup):
    if DRY:
        print(f"  [dry-run] {chemin}")
        return
    with open(chemin, "w", encoding="utf-8") as f:
        f.write(str(soup))


def index_blog(articles, presentation):
    """blog.html : le titre de la page, les trois familles de cartes, le châssis.

    Répartition : le plus récent en vedette, les deux suivants à la une, tout le
    reste en grille. Chaque article a exactement une carte.

    La grille portait d'abord tout sauf l'article en vedette, ce qui rejouait en
    tête de liste les deux articles à la une juste au-dessus — mêmes titres,
    même ordre, à une hauteur d'écran d'intervalle. Elle commence donc après les
    trois du chapeau : « Derniers articles » reprend là où le chapeau s'arrête,
    et plus un article ne paraît deux fois.
    """
    soup = BeautifulSoup(open("blog.html", encoding="utf-8"), "html.parser")
    texte(soup.title, "Blog — Four Seasons Properties")
    meta(soup, presentation["description"], name="description")
    meta(soup, "Blog — Four Seasons Properties", property="og:title")
    meta(soup, presentation["description"], property="og:description")
    meta(soup, "Blog — Four Seasons Properties", name="twitter:title")
    meta(soup, presentation["description"], name="twitter:description")

    hero = soup.select_one("section.hero")
    texte(hero.select_one("h1"), presentation["titre"])
    # Chapeau et corps du bloc d'inscription sont facultatifs : absents de la
    # copie, leurs paragraphes s'en vont plutôt que de rester vides, et le
    # retrait est rejouable.
    #
    # Les deux sélecteurs portent leur classe de marge, qui les rend uniques.
    # Le hero compte trois p.paragraph-large — le chapeau, puis les résumés des
    # deux articles mis en avant. Un select_one sans la marge visait le premier :
    # le chapeau tant qu'il existait, le résumé du premier article dès sa
    # disparition. Le texte de l'article s'y serait écrasé en silence.
    facultatif(hero, "p.paragraph-large.mg-top-extra-small",
               presentation.get("chapo"))

    # Le bloc d'inscription. Son titre est traduit avec le reste du châssis ; son
    # corps, lui, est resté au faux latin du gabarit — et il ne commence pas par
    # « Lorem », ce qui l'a fait passer sous les radars le temps de deux passes.
    facultatif(soup, "p.paragraph-large.mg-top-default",
               presentation.get("newsletter"))

    for a, art in zip(soup.select("a.text-decoration-none._w-h-100"), articles[1:3]):
        remplir_carte(a, art, "")
    for a in soup.select("a.blog-post-featured-v3"):
        remplir_carte(a, articles[0], "")

    # La grille : le gabarit en pose six, parce que sa démo comptait six billets.
    # Elle doit porter tous les articles que le chapeau ne montre pas, sans quoi
    # publier le septième ferait disparaître le premier de l'index. On clone donc
    # l'élément de collection autant de fois qu'il le faut — c'est ce que le
    # runtime Webflow fait lui-même, et les six cartes livrées partagent déjà le
    # même data-w-id : les dupliquer ne casse aucune animation.
    grille = soup.select("a.blog-post-v3")
    items, conteneur = grille[0].parent, grille[0].parent.parent
    restants = max(0, len(articles) - EN_TETE)
    for _ in range(restants - len(grille)):
        conteneur.append(copy.copy(items))
    for surplus in soup.select("a.blog-post-v3")[restants:]:
        surplus.parent.decompose()
    for a, art in zip(soup.select("a.blog-post-v3"), articles[EN_TETE:]):
        remplir_carte(a, art, "")

    # La grille montre tout : le « Next » du gabarit ne mène nulle part.
    for p in soup.select(".w-pagination-wrapper"):
        p.decompose()

    # Les pastilles de rubrique. Le gabarit en pose trois, dans un ordre qui lui
    # vient de sa collection ; on le fixe, pour qu'il ne dépende pas de la date
    # du dernier article publié.
    pastilles = [b for b in soup.select("a.category-badge") if not b.get("href")]
    for b, nom in zip(pastilles, RUBRIQUES):
        texte(b, nom)

    traduire_chassis(soup)
    ecrire("blog.html", soup)


def cartes_ailleurs(articles, auteur):
    """Les cartes d'article posées hors du blog : accueil et fiche courtier.

    La fiche du courtier reçoit en plus sa biographie : c'est la même que celle
    de la colonne de gauche des articles, et deux versions du même homme sur le
    même site se remarqueraient.
    """
    for page, combien in (("index.html", 2), ("agent", 1)):
        chemins = ([page] if page.endswith(".html")
                   else [os.path.join(page, f) for f in sorted(os.listdir(page))])
        for chemin in chemins:
            soup = BeautifulSoup(open(chemin, encoding="utf-8"), "html.parser")
            cartes = soup.select("a.blog-post-v1")
            if not cartes:
                continue
            prefixe = "" if "/" not in chemin else "../"
            for a, art in zip(cartes, articles[:combien]):
                remplir_carte(a, art, prefixe)
            if chemin.startswith("agent/"):
                texte(soup.select_one(".hero-v11-grid p.paragraph-large"),
                      auteur["bio"])
            ecrire(chemin, soup)
            print(f"  {chemin} : {min(len(cartes), combien)} carte(s)")


def traduire_chassis(soup):
    """Les derniers mots anglais du gabarit, laissés au blog par myproperties-francais.py."""
    for noeud in soup.find_all(string=True):
        if noeud.parent.name in ("script", "style"):
            continue
        mot = CHASSIS.get(noeud.strip())
        if mot:
            noeud.replace_with(noeud.replace(noeud.strip(), mot))


def signes(art):
    """Le compte de caractères du corps — la mesure que le gabarit impose.

    Ses sept pages de démonstration portaient toutes le même lorem ipsum de
    3'179 signes : c'est la longueur pour laquelle la mise en page est dessinée,
    et le plafond que les articles ne dépassent pas.
    """
    total = 0
    for b in art["corps"]:
        (nom, valeur), = b.items()
        if isinstance(valeur, str):
            total += len(valeur)
        elif isinstance(valeur, list):
            total += sum(len(x) for x in valeur)
        else:
            total += len(valeur["legende"])
    return total


def main():
    donnees = json.load(open(DONNEES, encoding="utf-8"))
    auteur, articles = donnees["auteur"], donnees["articles"]
    presentation = donnees["presentation"]
    articles.sort(key=lambda a: a["date"], reverse=True)

    proto = open(PROTOTYPE, encoding="utf-8").read()
    os.chdir(ROOT)

    attendues = {f"{a['slug']}.html" for a in articles}
    for f in sorted(os.listdir(DOSSIER)):
        if f.endswith(".html") and f not in attendues:
            print(f"  – {DOSSIER}/{f} (page de démonstration)")
            if not DRY:
                os.remove(os.path.join(DOSSIER, f))

    manquantes = [a["image"] for a in articles
                  if not os.path.exists(os.path.join("images", a["image"]))]
    for b in (v for a in articles for x in a["corps"]
              for k, v in x.items() if k == "figure"):
        if not os.path.exists(os.path.join("images", b["image"])):
            manquantes.append(b["image"])
    if manquantes:
        sys.exit(f"  !! photos introuvables : {', '.join(manquantes)}")

    for i, art in enumerate(articles):
        lies = [articles[(i + 1) % len(articles)], articles[(i + 2) % len(articles)]]
        soup = rendre(proto, art, lies, auteur)
        traduire_chassis(soup)
        chemin = os.path.join(DOSSIER, f"{art['slug']}.html")
        n = signes(art)
        alerte = "  !! dépasse le gabarit" if n > PLAFOND else ""
        print(f"  {chemin} — {n} signes{alerte}")
        ecrire(chemin, soup)

    index_blog(articles, presentation)
    cartes_ailleurs(articles, auteur)
    print(f"\n  {len(articles)} articles, {DOSSIER}/, blog.html, index.html, agent/")


if __name__ == "__main__":
    main()
