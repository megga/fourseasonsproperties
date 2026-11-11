#!/usr/bin/env python3
"""Écrit les cinq pages que le gabarit avait laissées en faux latin : accueil,
à propos, questions fréquentes, dépôt d'annonce et contact.

Ce sont les dernières pages du site à parler anglais et lorem ipsum. Le blog a
été traité par myproperties-blog.py, les annonces par myproperties-listings.py, le pied de page
par myproperties-finitions.py ; restaient celles-là, qui portent pourtant tout ce
qu'un visiteur lit avant de regarder un seul bien, ce qu'un propriétaire lit
avant de confier le sien, et ce qu'on relit avant d'écrire.

Le principe est celui des scripts voisins : on ne réécrit pas le gabarit, on
remplit chaque champ par son RÔLE. Un bloc se reconnaît à son marqueur Webflow
— .stat-grid, .stats-block, .values-card, .process-grid-3-col, .accordion-item-v2
— jamais à sa position ni à son texte anglais, sans quoi le script ne pourrait
être rejoué qu'une fois. Le câblage Webflow (data-w-id, id w-node-*, IX2) reste
intact : il n'est jamais recopié, seulement conservé.

Quatre choses méritent une explication.

1. Les chiffres. Le gabarit affichait « 5,000 + » clients heureux et « 200 + »
   agents : des nombres inventés, que rien ne soutient. Les trois chiffres posés
   ici se recalculent depuis config/myproperties-objets.json à chaque exécution — biens
   au portefeuille, communes couvertes, mandats sans prix affiché. Comme ils sont
   exacts et non arrondis, le « + » du gabarit s'en va : trente-trois biens, ce
   n'est pas trente-trois et plus.

2. Les bureaux. Le gabarit vendait deux adresses californiennes, avec numéros de
   téléphone et adresses e-mail assortis. L'agence en a une, rue du Rhône. Le
   diaporama tombe donc à une diapositive — ses flèches et sa pagination étaient
   déjà masquées par le gabarit, il n'y a rien à démonter. La ligne téléphone
   part avec les diapositives : mieux vaut pas de numéro qu'un faux. La page de
   contact sert la même adresse dans une autre variante du diaporama — trois
   diapositives, et des flèches que le gabarit laisse visibles : voir
   bureau_contact().

3. Les photographies. Voir photos() : le gabarit illustrait ces deux pages de
   banque d'images, dont une équipe de quatre courtiers qui contredisait le
   texte. Elles cèdent la place aux biens du portefeuille.

4. La barre verticale. Le gabarit coupe ses titres avec un <span
   class="text-no-wrap"> qui empêche les deux ou trois derniers mots de se
   séparer en fin de ligne. Le JSON éditorial marque cet endroit d'un « | » :
   c'est une décision typographique, elle appartient au texte, pas au script.

Usage : python3 scripts/myproperties-pages.py [templates/myproperties] [--dry-run]
"""
import json
import os
import sys

from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEXTES = os.path.join(RACINE, "config", "myproperties-pages.json")
OBJETS = os.path.join(RACINE, "config", "myproperties-objets.json")


# ── Écriture -----------------------------------------------------------------

def texte(el, valeur):
    """Repose le contenu d'un élément, en respectant la césure insécable.

    « Un courtier, | pas une vitrine » donne le texte suivi d'un span
    text-no-wrap, exactement comme le gabarit l'écrit lui-même. Sans barre, le
    texte est posé tel quel. Les attributs de l'élément ne sont jamais touchés :
    c'est là que vivent data-w-id et les identifiants w-node-*.
    """
    el.clear()
    avant, sep, apres = valeur.partition(" | ")
    el.append(avant + (" " if sep else ""))
    if sep:
        span = BeautifulSoup("", "html.parser").new_tag(
            "span", attrs={"class": "text-no-wrap"})
        span.append(apres)
        el.append(span)


def un(racine, selecteur):
    """Le seul élément attendu, ou une erreur qui dit où le gabarit a bougé."""
    trouves = racine.select(selecteur)
    if len(trouves) != 1:
        raise LookupError(f"{selecteur} : {len(trouves)} élément(s), 1 attendu")
    return trouves[0]


def section_de(el):
    return el.find_parent("section")


def bouton(racine, classe, libelle):
    """Le libellé d'un bouton du gabarit, dans sa div .text-block."""
    texte(un(racine, f"a.{classe} .text-block"), libelle)


def titre_et_chapo(section, titre, chapo):
    """Le titre d'un bloc de section, et le paragraphe qui l'accompagne.

    Le gabarit centre les deux dans un même encart, mais pas à la même
    profondeur d'un bloc à l'autre. On remonte donc du titre jusqu'au premier
    ancêtre qui ne tient qu'un seul paragraphe : viser la section entière
    ramasserait aussi ceux des cartes et des diapositives, qui en portent trois.
    """
    h2 = un(section, "h2.display-9")
    texte(h2, titre)
    for encart in h2.parents:
        if encart is section:
            break
        if len(encart.select("p.paragraph-large")) == 1:
            paragraphe = un(encart, "p.paragraph-large")
            # Le chapô est facultatif : absent de la copie, son paragraphe s'en
            # va plutôt que de rester vide, et le retrait est rejouable — au
            # passage suivant l'encart n'en porte plus et la boucle passe outre.
            if chapo:
                texte(paragraphe, chapo)
            else:
                paragraphe.decompose()
            return
    if chapo:
        raise LookupError(f"chapô introuvable sous « {titre} »")


def photos(racine, selecteur, choix, prefixe="images/"):
    """Repose les photographies d'un bloc, dans l'ordre du DOM.

    Le gabarit illustre ses sections de photographies d'agence achetées sur
    catalogue — une famille sur un canapé, un couple qui danse dans une cuisine,
    une équipe de quatre courtiers alignés devant une baie vitrée. La dernière
    contredit le texte qu'elle accompagne, qui promet un interlocuteur unique.
    On leur substitue les biens du portefeuille, photographiés sur place, comme
    myproperties-blog.py le fait déjà pour les articles. Les photos du mandat off-market
    en restent exclues : elles ne sortent pas de la passerelle qui les protège.
    """
    trouvees = racine.select(selecteur)
    if len(trouvees) != len(choix):
        raise LookupError(f"{selecteur} : {len(trouvees)} photo(s), "
                          f"{len(choix)} attendue(s)")
    for img, (fichier, alt) in zip(trouvees, choix):
        img["src"], img["alt"] = prefixe + fichier, alt
        for attribut in ("srcset", "sizes"):
            img.attrs.pop(attribut, None)


def entete(soup, description, image):
    """La description de la page, pour les moteurs et pour les partages.

    Le gabarit servait la même phrase anglaise sur toutes ses pages — « Transform
    your property listings… » — et une vignette de partage générique. Chacune des
    trois pages dit maintenant ce qu'elle contient, et se partage avec sa propre
    photographie.
    """
    for m in soup.find_all("meta"):
        nom = m.get("name") or m.get("property")
        if nom in ("description", "og:description", "twitter:description"):
            m["content"] = description
        elif nom in ("og:image", "twitter:image"):
            m["content"] = f"images/{image}"


# ── Les chiffres du portefeuille ---------------------------------------------

def chiffres():
    """Trois nombres tirés des annonces, jamais saisis à la main.

    Ils suivent le portefeuille : ajouter un bien à config/myproperties-objets.json et
    relancer suffit à les mettre à jour partout où ils s'affichent.
    """
    annonces = json.load(open(OBJETS, encoding="utf-8"))["annonces"]
    return {
        "biens": len(annonces),
        "communes": len({a["localite"] for a in annonces}),
        "confidentiels": sum(1 for a in annonces if "demande" in a["prix"]),
    }


def nombre(el, valeur):
    """Pose un chiffre exact : le « + » du gabarit ne lui convient pas."""
    el.clear()
    el.append(str(valeur))


# ── Accueil ------------------------------------------------------------------

def accueil(soup, t, n, blocs):
    entete(soup, t["description"], t["images"][0][0])
    hero = un(soup, "section.hero.v1 .v1-main-content")
    texte(un(hero, "h1.display-10"), t["titre"])
    texte(un(hero, "p.paragraph-large"), t["chapo"])
    photos(soup, ".figure.hero-v1 img", t["images"])

    # ── « Un courtier, pas une vitrine » : deux colonnes de texte encadrant
    # deux photographies, et la bande de chiffres sous la colonne de droite.
    p = t["presentation"]
    grille = un(soup, ".layout-grid-v1")
    gauche = un(grille, ".layout-grid-v1---main-content")
    texte(un(gauche, "h2.display-9"), p["titre"])
    texte(un(gauche, "p.paragraph-large"), p["chapo"])
    bouton(gauche, "primary-button", p["lien"])
    photos(grille, ".figure.v3 img", p["images"])

    chiffres_ = un(grille, ".stat-grid")
    texte(un(chiffres_.parent.parent, ":scope > p.paragraph-large"), p["corps"])
    for bloc, case in zip(blocs, chiffres_.select(":scope > div")):
        nombre(un(case, "div.display-9"), n[bloc["cle"]])
        texte(un(case, "p.paragraph-large"), bloc["bref"])

    appel = section_de(un(soup, ".cta-01-inner-section"))
    texte(un(appel, "h2.display-9"), t["appel"]["titre"])
    texte(un(appel, "p.paragraph-large"), t["appel"]["chapo"])
    photos(appel, ".cta-01-picture-wrapper .picture img", t["appel"]["images"])

    etapes = un(soup, ".process-grid-3-col")
    texte(un(section_de(etapes), "h2.display-9"), t["etapes"]["titre"])
    for (titre, corps), case in zip(t["etapes"]["liste"],
                                    etapes.select(":scope > .inner-container")):
        texte(un(case, "h3.display-6"), titre)
        texte(un(case, "p.paragraph-large"), corps)

    # ── La bande du blog. Son titre appartient à myproperties-blog.py, qui le repose à
    # chaque publication : on ne touche qu'au chapô et au bouton.
    articles = section_de(soup.select('.w-dyn-item a[href^="blog/"]')[0])
    texte(un(articles, ".text-center > .mg-top-extra-small > p.paragraph-large"),
          t["articles"]["chapo"])
    bouton(articles, "secondary-button", t["articles"]["lien"])


# ── À propos -----------------------------------------------------------------

def apropos(soup, t, n, agence):
    entete(soup, t["description"], t["images"][0][0])
    hero = un(soup, "section.hero.v4")
    texte(un(hero, "h1.display-10"), t["titre"])
    # Le chapeau est facultatif : sans « chapo » dans la copie, le paragraphe du
    # gabarit s'en va plutôt que de rester vide. Le retrait est rejouable — au
    # second passage il n'y a plus rien, et un(), qui exige un élément unique,
    # ferait échouer le script.
    if t.get("chapo"):
        texte(un(hero, "p.paragraph-large"), t["chapo"])
    else:
        for element in hero.select("p.paragraph-large"):
            element.decompose()
    photos(hero, ".hero-v4-grid---01 .picture img", t["images"])

    c = t["chiffres"]
    grille = un(soup, ".stats-grid---main")
    texte(un(grille, "h2.display-9"), c["titre"])
    texte(un(grille, ".position-sticky p.paragraph-large"), c["chapo"])
    for bloc, case in zip(c["blocs"], grille.select(".stats-block")):
        texte(un(case, "h3.display-6"), bloc["titre"])
        texte(un(case, "p.paragraph-large"), bloc["corps"])
        nombre(un(case, "div.display-9"), n[bloc["cle"]])

    but = section_de(un(soup, ".layout-images-left"))
    texte(un(but, "h2.display-9"), t["but"]["titre"])
    texte(un(but, "p.paragraph-large"), t["but"]["corps"])
    photos(but, ".layout-images-left .figure.v2 img", t["but"]["images"])

    valeurs = un(soup, ".values-grid-2-col")
    texte(un(section_de(valeurs), "h2.display-9"), t["valeurs"]["titre"])
    for (titre, corps), case in zip(t["valeurs"]["liste"],
                                    valeurs.select(".values-card")):
        texte(un(case, "h3.display-6"), titre)
        texte(un(case, "p.paragraph-large"), corps)

    # ── Le bloc de l'équipe : son titre seulement. Les cartes appartiennent à
    # myproperties-equipe.py, qui les tire de la liste des courtiers — nom, fonction,
    # territoire, portrait et adresse. Ce script y écrivait autrefois l'adresse
    # de l'agence et supprimait les lignes suivantes, du temps où l'agence
    # n'avait qu'un courtier ; il effacerait aujourd'hui deux cartes sur trois.
    equipe = section_de(un(soup, ".team-grid"))
    texte(un(equipe, "h2.display-9"), t["equipe"]["titre"])

    bureau(soup, t["bureau"], agence)


def bureau(soup, t, agence):
    """Une seule adresse, donc une seule diapositive.

    Les flèches et la pagination du diaporama portent déjà la classe hidden
    dans le gabarit : rien à démonter de ce côté. L'autoplay tourne sur une
    diapositive unique, ce qui ne produit aucune animation.
    """
    diaporama = un(soup, ".slider-wrapper.w-slider")
    texte(un(section_de(diaporama), "h2.display-9"), t["titre"])
    diapositives = diaporama.select(".w-slide")
    for surplus in diapositives[1:]:
        surplus.decompose()

    carte = un(diapositives[0], ".office-slide---card")
    photo = un(diapositives[0], ".office-slide-image-wrapper img")
    photo["src"] = f"images/{t['image']}"
    photo["alt"] = t["image_alt"]
    texte(un(carte, "h3.display-8"), t["ville"])
    texte(un(carte, "p.paragraph-large"), t["corps"])

    lignes = un(carte, ".grid-1-column.gap-row-32px").select(":scope > *")
    texte(un(lignes[0], ".paragraph-large.mid"), agence["adresse"])
    lignes[1]["href"] = f"mailto:{agence['email']}"
    texte(un(lignes[1], ".paragraph-large.mid"), agence["email"])
    for ligne in lignes[2:]:
        ligne.decompose()


# ── Questions fréquentes -----------------------------------------------------

def faq(soup, t):
    entete(soup, t["description"], t["image"])
    # Le gabarit range les onglets dans la même section que le hero : on vise
    # donc l'encart du hero, pas la section, sinon les douze réponses seraient
    # du lot.
    hero = un(soup, ".faqs-inner-section")
    texte(un(hero, "h1.display-10"), t["titre"])
    texte(un(hero, "p.paragraph-large"), t["chapo"])

    # ── Trois onglets de quatre questions. Webflow apparie l'onglet et son
    # volet par la valeur de data-w-tab, des deux côtés : elle sert d'identifiant
    # et doit rester identique. On la réécrit donc en même temps que le libellé.
    onglets = soup.select("a.w-tab-link")
    volets = soup.select(".w-tab-pane")
    for rubrique, onglet, volet in zip(t["rubriques"], onglets, volets):
        texte(un(onglet, "div"), rubrique["onglet"])
        onglet["data-w-tab"] = volet["data-w-tab"] = rubrique["onglet"]
        for (question, reponse), item in zip(rubrique["questions"],
                                             volet.select(".accordion-item-v2")):
            texte(un(item, "h2.display-8"), question)
            texte(un(item, "p.paragraph-large"), reponse)

    # ── L'onglet actif au chargement est nommé par le conteneur.
    un(soup, ".tabs-wrapper")["data-current"] = t["rubriques"][0]["onglet"]


def depot(soup, t):
    """submit-property.html : le chapeau de la page de dépôt.

    La quatrième page restée en faux latin, et la seule que le gabarit n'avait
    même pas traduite : « Post a property for sale or rent » sur un lorem ipsum.
    Elle demande pourtant vingt-sept champs à un propriétaire qui, jusque-là,
    ne sait ni ce qu'on en fera ni quand on le rappellera.

    Le chapeau répond donc aux trois questions qui retiennent la main : combien
    de temps, qui rappelle, et ce qui est publié. Les deux promesses qu'il porte
    sont celles que la FAQ tient déjà — l'estimation sur les transactions
    comparables, et le mandat off-market présenté à des acquéreurs identifiés :
    voir config/myproperties-pages.json, rubrique « faq ».

    Le corps du formulaire n'est pas touché ici. Ses intitulés d'étapes, ses
    neuf commodités et son message de confirmation sont encore en anglais ;
    ils appartiennent au même chantier, mais pas au chapeau.
    """
    entete(soup, t["description"], t["image"])
    # L'encart du chapeau, et non sa section : depuis que le formulaire est
    # remonté hors du composant Onglets (voir myproperties-panier.py), il partage la
    # section du titre, et ses propres paragraphes seraient du lot.
    hero = un(soup, "h1.display-10").parent
    texte(un(hero, "h1.display-10"), t["titre"])
    texte(un(hero, "p.paragraph-large"), t["chapo"])


# ── Contact ------------------------------------------------------------------

def contact(soup, t, agence):
    """contact.html : la cinquième page restée en faux latin.

    Les quatre autres ont été écrites en leur temps ; celle-ci ne l'avait pas
    été, et c'est pourtant la seule qu'on ouvre avec une question déjà en tête.
    Elle portait le gabarit entier : un titre anglais, un chapô latin, un numéro
    de téléphone californien, un bouton de messagerie instantanée qui ne menait
    nulle part, trois bureaux à San Francisco, Los Angeles et San Diego, et
    quatre questions fréquentes sans réponse. Seul son formulaire avait été
    traduit, par myproperties-francais.py.

    Quatre décisions méritent une explication.

    1. Aucun numéro de téléphone. L'agence n'en publie pas — la page à propos
       avait déjà perdu le sien pour cette raison. Les deux cartes qui en
       vivaient changent donc de métier : « Give us a call » devient le dépôt
       d'annonce, et « Chat with us » — une messagerie instantanée que personne
       ne tient, dont le lien pointait sur « # » — devient la page des trois
       courtiers. Restent trois portes qui mènent quelque part.

    2. Les quatre questions ne reprennent pas celles de la FAQ. Elles répondent
       à ce qui retient la main au-dessus du formulaire : qui répondra, ce qu'il
       faut fournir pour visiter, ce que devient l'adresse e-mail. Le bouton
       renvoie à la FAQ pour le reste. Recopier quatre réponses aurait donné
       deux textes à tenir à jour et deux pages en concurrence sur les mêmes
       questions.

    3. Le message de confirmation. Sa première ligne avait été traduite, sa
       seconde était restée anglaise — « We have received your message… ». Les
       deux viennent maintenant du même endroit.

    4. La photographie. Le gabarit illustrait ses trois bureaux de vignettes de
       villes américaines. Celle qui reste montre les toits du centre de Genève,
       comme photos() le fait ailleurs : les images du site sont les biens du
       portefeuille, pas des cartes postales.
    """
    entete(soup, t["description"], t["image"])

    # ── Le hero, et les deux lignes du message de confirmation.
    hero = un(soup, ".contact-v1-hero-grid---content")
    texte(un(hero, "h1.display-10"), t["titre"])
    # Le chapeau est facultatif : sans lui, le paragraphe s'en va, et la
    # photographie qui le suit — posée dans un conteneur « grow » — remonte
    # d'autant. Le retrait est rejouable.
    if t.get("chapo"):
        texte(un(hero, "p.paragraph-large"), t["chapo"])
    else:
        for element in hero.select("p.paragraph-large"):
            element.decompose()
    # Le pied de page porte le même bloc de confirmation pour son infolettre :
    # on vise donc celui de la section du formulaire, pas celui de la page.
    succes = un(section_de(hero), ".success-message-wrapp")
    texte(un(succes, "div.display-5"), t["confirmation"]["titre"])
    texte(un(succes, "p.paragraph-medium"), t["confirmation"]["corps"])

    # ── Les trois cartes. Leur lien porte la classe du gabarit, qui l'avait
    # dessiné pour une adresse e-mail ; deux d'entre eux mènent maintenant à une
    # page du site, ce que rien dans la classe n'empêche.
    c = t["cartes"]
    cartes = soup.select(".card-contact")
    titre_et_chapo(section_de(cartes[0]), c["titre"], c.get("chapo"))
    for item, carte in zip(c["liste"], cartes):
        texte(un(carte, "h3.display-7"), item["titre"])
        texte(un(carte, "p.paragraph-large"), item["corps"])
        lien = un(carte, "a.contact-link")
        lien["href"] = item["href"]
        texte(lien, item["lien"])

    bureau_contact(soup, t["bureau"], agence)

    # ── Les quatre questions, et le renvoi vers la FAQ. Le bouton du gabarit
    # remontait au formulaire de la même page : un aller-retour pour rien.
    q = t["questions"]
    accordeons = soup.select(".accordion-item")
    section = section_de(accordeons[0])
    titre_et_chapo(section, q["titre"], q.get("chapo"))
    for (question, reponse), item in zip(q["liste"], accordeons):
        texte(un(item, "h3.display-6"), question)
        texte(un(item, "p.paragraph-large"), reponse)
    renvoi = un(section, "a.primary-button.large")
    renvoi["href"] = q["href"]
    texte(un(renvoi, ".text-block"), q["lien"])


def bureau_contact(soup, t, agence):
    """Le bureau sur la page de contact : trois diapositives ramenées à une.

    Le gabarit sert ici une autre variante que celle de la page à propos —
    .slide-location, et ses coordonnées dans une grille à deux colonnes — donc
    bureau() ne s'y applique pas, sélecteur pour sélecteur. Deux différences
    comptent. Les diapositives sont trois, pas deux. Et leurs flèches, à la
    différence de là-bas, ne portent pas la classe hidden : sur une diapositive
    unique elles ne feraient défiler rien du tout, on la leur pose.

    Des trois coordonnées d'une diapositive — e-mail, adresse, téléphone — la
    dernière part avec le numéro qu'elle portait.
    """
    diaporama = un(soup, ".slider-wrapper.w-slider")
    titre_et_chapo(section_de(diaporama), t["titre"], t["chapo"])

    diapositives = diaporama.select(".w-slide")
    for surplus in diapositives[1:]:
        surplus.decompose()
    diapo = diapositives[0]

    photo = un(diapo, ".image-bg img")
    photo["src"], photo["alt"] = f"images/{t['image']}", t["image_alt"]
    for attribut in ("srcset", "sizes"):
        photo.attrs.pop(attribut, None)

    carte = un(diapo, ".card.slide-location")
    texte(un(carte, "h3.display-8"), t["ville"])
    # .mg-top-small distingue le corps de la diapositive de l'adresse qui la
    # suit : les deux sont des paragraphes larges, dans la même carte. Sans
    # cette classe, retirer le premier ferait viser l'adresse au passage
    # suivant.
    #
    # Le corps est facultatif : absent de la copie, son paragraphe s'en va
    # plutôt que de rester vide, et le retrait est rejouable — on passe par
    # select(), qui rend une liste, là où un() exige un élément unique.
    for paragraphe in carte.select("p.paragraph-large.mg-top-small"):
        if t.get("corps"):
            texte(paragraphe, t["corps"])
        else:
            paragraphe.decompose()

    lignes = un(carte, ".location-grid---links").select(":scope > *")
    courriel = un(lignes[0], "a")
    courriel["href"] = f"mailto:{agence['email']}"
    texte(courriel, agence["email"])
    texte(un(lignes[1], "p.paragraph-large"), agence["adresse"])
    for ligne in lignes[2:]:
        ligne.decompose()

    for fleche in diaporama.select(".w-slider-arrow-left, .w-slider-arrow-right"):
        fleche["class"] = list(dict.fromkeys(fleche.get("class", []) + ["hidden"]))


# ── Exécution ----------------------------------------------------------------

CONTENU = json.load(open(TEXTES, encoding="utf-8"))

PAGES = {
    "index.html": lambda s, n: accueil(s, CONTENU["accueil"], n,
                                       CONTENU["apropos"]["chiffres"]["blocs"]),
    "about.html": lambda s, n: apropos(s, CONTENU["apropos"], n,
                                       CONTENU["agence"]),
    "faqs.html": lambda s, n: faq(s, CONTENU["faq"]),
    "submit-property.html": lambda s, n: depot(s, CONTENU["depot"]),
    "contact.html": lambda s, n: contact(s, CONTENU["contact"],
                                         CONTENU["agence"]),
}


def main():
    n = chiffres()
    print(f"portefeuille : {n['biens']} biens, {n['communes']} communes, "
          f"{n['confidentiels']} à prix confidentiel")
    for nom, remplir in PAGES.items():
        chemin = os.path.join(ROOT, nom)
        soup = BeautifulSoup(open(chemin, encoding="utf-8").read(), "html.parser")
        remplir(soup, n)
        rendu = str(soup)
        if not DRY:
            open(chemin, "w", encoding="utf-8").write(rendu)
        print(f"  {'(à blanc) ' if DRY else ''}{nom}")


if __name__ == "__main__":
    main()
