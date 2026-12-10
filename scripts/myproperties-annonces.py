#!/usr/bin/env python3
"""Construit les fiches d'annonce Four Seasons Properties à partir des objets du client.

Le gabarit Houz livre sept biens de démonstration américains (Los Angeles, San
Diego, San Francisco) en dollars et en pieds carrés. On les remplace par les
vrais objets genevois, en francs et en mètres carrés.

Les données viennent de config/myproperties-objets.json, transcrit des PDF déposés sur
le Drive : chaque page « DÉTAILS DE LA PROPRIÉTÉ » y fournit une fiche technique
(référence, pièces, surfaces, chauffage…) plus riche que ce que le gabarit sait
afficher — le surplus est rendu en tableau sous la description. Ajouter un bien
ne demande donc pas de toucher à ce script.

Chirurgical : on ne touche ni aux <script>/<style>, ni aux classes, ni aux
data-* — chaque bloc est cloné depuis un prototype pris dans la page elle-même,
donc le câblage Webflow (IX2, lightbox de galerie, formulaire) reste intact.

Usage : python3 scripts/myproperties-annonces.py [templates/myproperties] [--dry-run]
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

# La fiche de référence : c'est elle qu'on clone. C'était une page de démo du
# gabarit, mise à l'abri dans config/ — myproperties-listings.py supprime la démo, et
# le prototype ne doit ni disparaître avec elle ni être servi au public.
PROTOTYPE = os.path.join(RACINE, "config", "myproperties-fiche-prototype.html")

# L'utilitaire d'espacement du gabarit — 32 px, 24 px sous tablette. Il sert
# 117 fois dans le site : la fiche technique respire de la même mesure que le
# reste, plutôt que d'une valeur inventée pour elle.
ESPACEMENT_DETAILS = "mg-top-medium"

# Les 24 pictogrammes d'équipement livrés par le gabarit, par nom de fichier.
# Une annonce ne coche que ceux que son PDF mentionne — pas de case à vide.
ICONES = {
    "air-conditioner": "Climatisation", "cable-tv": "Télévision",
    "chimney": "Cheminée", "dish-washer": "Lave-vaisselle",
    "elevator": "Ascenseur", "fire-extinguisher": "Extincteur",
    "garage": "Garage", "garden": "Jardin", "grill": "Barbecue",
    "gym": "Salle de sport", "heater": "Chauffage", "internet": "Internet",
    "iron": "Buanderie", "kids-zone": "Espace enfants", "kitchen": "Cuisine",
    "laundry": "Buanderie", "lockpad": "Portail sécurisé",
    "microwave": "Micro-ondes", "pet-friendly": "Animaux acceptés",
    "pool": "Piscine", "refrigerator": "Réfrigérateur",
    "security-cameras": "Vidéosurveillance", "smoking-area": "Espace fumeurs",
    "sports-fields": "Terrain de sport",
}


def charge():
    """Lit les objets et l'équipe depuis config/myproperties-objets.json.

    Les courtiers reviennent indexés par leur slug : chaque annonce nomme le
    sien, et la fiche doit pouvoir le retrouver sans parcourir la liste.
    """
    with open(DONNEES, encoding="utf-8") as f:
        donnees = json.load(f)
    courtiers = {c["slug"]: c for c in donnees["courtiers"]}
    return courtiers, donnees["annonces"]


def texte(noeud, valeur):
    """Remplace le contenu textuel d'un nœud sans toucher à ses attributs."""
    noeud.clear()
    noeud.append(valeur)


def applique_agent(soup, agent):
    """Remplace le courtier de démonstration par celui qui suit le bien.

    Un téléphone ou un portrait absent fait retirer sa ligne, plutôt que de
    laisser le numéro ou le visage du gabarit.
    """
    avatar = soup.select_one(".avatar-wrapper")
    if not avatar:
        return
    bloc = avatar.parent

    nom = bloc.select_one(".display-4.strong.text-neutral-800")
    if nom:
        texte(nom, agent["nom"])

    for lien in bloc.select("a.link.default"):
        href = lien.get("href", "")
        if href.startswith("mailto:"):
            lien["href"] = "mailto:" + agent["email"]
            texte(lien, agent["email"])
        elif href.startswith("tel:"):
            if agent.get("telephone"):
                lien["href"] = "tel:" + agent["telephone"].replace(" ", "")
                texte(lien, agent["telephone"])
            else:
                ligne = lien.find_parent("div", class_="pd-bottom-tiny")
                if ligne:
                    ligne.decompose()

    if agent.get("avatar"):
        image = avatar.find("img")
        if image:
            image["src"] = f"../images/{agent['avatar']}"
            image["alt"] = agent["nom"]
    else:
        # Sans portrait, le médaillon afficherait le visage d'un inconnu : la
        # grille `auto 1fr` se referme proprement sur sa seule colonne restante.
        avatar.decompose()


def rend_description(soup, richtext, description):
    """Rend une description dans le bloc rich-text.

    Un élément est soit une chaîne — un paragraphe —, soit un couple
    ["titre", texte] ou ["liste", [éléments]] : les PDF récents structurent
    leur argumentaire en rubriques et en listes à puces, pas en prose continue.
    """
    for element in description:
        if isinstance(element, str):
            p = soup.new_tag("p")
            p.string = element
            richtext.append(p)
            continue
        genre, contenu = element
        if genre == "titre":
            h3 = soup.new_tag("h3")
            h3.string = contenu
            richtext.append(h3)
        elif genre == "liste":
            ul = soup.new_tag("ul", role="list")
            for ligne in contenu:
                li = soup.new_tag("li")
                li.string = ligne
                ul.append(li)
            richtext.append(ul)


def bloc_details(soup, prototype_richtext, annonce):
    """Rend la fiche technique du PDF en tableau, cloné sur le bloc rich-text.

    Le gabarit n'a pas de zone pour ces champs : plutôt que d'inventer des
    classes, on reprend le conteneur rich-text de la description — Webflow y
    stylise déjà <h2>, <ul> et <li>.
    """
    bloc = copy.copy(prototype_richtext)
    bloc.clear()
    # Le data-w-id porte une animation d'apparition propre au bloc d'origine ;
    # le clone la rejouerait au même instant. On la retire, le style inline aussi.
    for attr in ("data-w-id", "style"):
        bloc.attrs.pop(attr, None)
    # Le gabarit ne donne de marge haute qu'aux titres de niveau 3 et au-delà :
    # un <h2> ouvre un bloc rich-text, il n'a personne au-dessus de lui. Ici il
    # en a un — la description — et venait s'y coller. On écarte le bloc de la
    # valeur que le gabarit emploie lui-même entre un texte et le titre suivant.
    bloc["class"] = list(bloc.get("class", [])) + [ESPACEMENT_DETAILS]

    h2 = soup.new_tag("h2")
    h2.string = "Détails de la propriété"
    bloc.append(h2)

    # Le libellé n'est pas mis en gras : sur neuf lignes de fiche technique, la
    # graisse ne hiérarchise plus rien, elle alourdit. Le deux-points suffit à
    # séparer ce qu'on cherche de ce qu'on lit.
    ul = soup.new_tag("ul", role="list")
    for label, valeur in annonce["details"]:
        li = soup.new_tag("li")
        li.string = f"{label} : {valeur}"
        ul.append(li)
    bloc.append(ul)
    return bloc


EXTENSIONS_OFFICE = {"doc", "docx", "xls", "xlsx", "ppt", "pptx"}


def bloc_documents(soup, prototype_richtext, annonce):
    """Les documents du bien (plaquette, plans, PDF, photos, Office), en liste de liens sous la fiche technique.

    Ils vivent dans R2 et se servent sous /documents/<fichier>, derrière les
    mêmes portes que la fiche — d'où un chemin absolu : le miroir anglais
    garde ainsi le même lien sans réécriture. Sans document, pas de bloc.
    """
    documents = annonce.get("documents") or []
    if not documents:
        return None
    bloc = bloc_details(soup, prototype_richtext, {"details": []})
    bloc.h2.string = "Documents"
    ul = bloc.ul
    for fichier, titre in documents:
        li = soup.new_tag("li")
        a = soup.new_tag("a", href=f"/documents/{fichier}", target="_blank", rel="noopener")
        # Un fichier Word, Excel ou PowerPoint se télécharge (Greg, 10.12.2026) : le navigateur ne l'affiche pas.
        if fichier.lower().rsplit(".", 1)[-1] in EXTENSIONS_OFFICE:
            a["download"] = ""
        a.string = titre
        li.append(a)
        ul.append(li)
    return bloc


def tuile_video(soup, modele, ref, titre):
    """Une vidéo du bien, en tuile de la galerie, sur toute sa largeur : son
    image et un seul bouton rond au centre, rien d'autre (Julien, 12.11.2026).

    La tuile est un lien de la galerie (data-galerie, le groupe des photos) :
    notre visionneuse (js/myproperties-site.js) l'ouvre avec les photos et la
    lit aussitôt. Un fichier (data-video) se sert sous /videos/<fichier>, par
    morceaux ; « #t=0.1 » montre sa première image, que Safari laisse noire.
    YouTube et Vimeo (data-integre) ne chargent leur lecteur qu'au moment de
    lire, YouTube par son domaine sans cookie. Tout autre lien (une visite
    virtuelle) s'ouvre à part. L'allure est dans css/myproperties-images.css.
    """
    tuile = soup.new_tag("div")
    tuile["class"] = list(modele.get("class", [])) + ["fs-video"]
    youtube = re.search(r"(?:youtube\.com/(?:watch\?v=|embed/|shorts/)|youtu\.be/)([\w-]{6,})", ref)
    vimeo = re.search(r"vimeo\.com/(?:video/)?(\d+)", ref)
    lien = soup.new_tag("a", href=f"/videos/{ref}" if not ref.startswith("https://") else ref)
    lien["aria-label"] = titre
    lien["title"] = titre
    if not ref.startswith("https://"):
        lien["data-galerie"] = "property-gallery"
        lien["data-video"] = ""
        lien.append(soup.new_tag("video", preload="metadata", playsinline="", muted="",
                                 src=f"/videos/{ref}#t=0.1", tabindex="-1"))
    elif youtube or vimeo:
        lien["data-galerie"] = "property-gallery"
        lien["data-integre"] = (
            f"https://www.youtube-nocookie.com/embed/{youtube.group(1)}?autoplay=1&rel=0&playsinline=1" if youtube
            else f"https://player.vimeo.com/video/{vimeo.group(1)}?autoplay=1&title=0&byline=0&portrait=0")
        if youtube:
            lien.append(soup.new_tag("img", src=f"https://i.ytimg.com/vi/{youtube.group(1)}/hqdefault.jpg",
                                     alt=titre, loading="lazy", decoding="async"))
    else:
        lien["target"] = "_blank"
        lien["rel"] = "noopener"
    bouton = soup.new_tag("span")
    bouton["class"] = ["fs-video-lire"]
    bouton["aria-hidden"] = "true"
    lien.append(bouton)
    tuile.append(lien)
    return tuile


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


def construis(annonce, courtiers, prototype_html):
    """Produit le HTML d'une fiche à partir du prototype et d'une annonce."""
    agent = courtiers[annonce["courtier"]]
    soup = BeautifulSoup(prototype_html, "html.parser")
    titre_complet = f"{annonce['titre']}, {annonce['localite']}"

    # ── En-tête du document : titre, slug Webflow, canonical et cartes sociales.
    if soup.title:
        texte(soup.title, f"{titre_complet} - Four Seasons Properties")
    html = soup.find("html")
    if html and html.has_attr("data-wf-item-slug"):
        html["data-wf-item-slug"] = annonce["slug"]
    for lien in soup.find_all("link", rel="canonical"):
        lien["href"] = f"https://fourseasonsproperties.ch/property/{annonce['slug']}"
    lie_feuille_images(soup, "../")
    # L'image de partage : celle du bien, en adresse absolue. Le gabarit y
    # laissait sa maison de démonstration de Los Angeles, et une adresse
    # relative n'est de toute façon pas résolue par les robots des réseaux.
    partage = f"https://fourseasonsproperties.ch/images/{annonce['photos'][0][0]}"
    for prop, valeur in (("og:title", titre_complet),
                         ("og:description", annonce["accroche"]),
                         ("og:image", partage),
                         ("twitter:title", titre_complet),
                         ("twitter:description", annonce["accroche"]),
                         ("twitter:image", partage)):
        for meta in (soup.find_all("meta", property=prop)
                     + soup.find_all("meta", attrs={"name": prop})):
            meta["content"] = valeur
    for meta in soup.find_all("meta", attrs={"name": "description"}):
        meta["content"] = annonce["accroche"]

    # Une fiche privée ne doit pas être indexée. _worker.js la rend déjà
    # inatteignable sans mot de passe ; le noindex couvre le cas où la
    # passerelle serait retirée du déploiement.
    if annonce.get("prive") and soup.head:
        robots = soup.new_tag("meta")
        robots["name"] = "robots"
        robots["content"] = "noindex, nofollow, noarchive"
        soup.head.append(robots)

    # ── Image d'en-tête.
    hero = soup.select_one(".figure.v1.property-image img")
    if hero and annonce["photos"]:
        fichier, alt = annonce["photos"][0]
        hero["src"] = f"../images/{fichier}"
        hero["alt"] = alt
        hero.attrs.pop("srcset", None)
        hero.attrs.pop("sizes", None)

    # ── Adresse, titre, accroche.
    entete = soup.select_one("h1.display-9.strong")
    adresse = entete.find_previous("div", class_="paragraph-large") if entete else None
    if adresse:
        texte(adresse, annonce["adresse"])
    if entete:
        texte(entete, annonce["titre"])
    chapeau = entete.find_next("p", class_="paragraph-large") if entete else None
    if chapeau:
        texte(chapeau, annonce["accroche"])

    # ── Les quatre chiffres clés (surface, chambres, sdb, stationnement).
    # Repérés par leur place, pas par leur classe de couleur : celle-ci est du
    # ressort de myproperties-a11y.py, qui la change pour le contraste. Voir la même
    # correction dans myproperties-listings.py.
    # Le premier bloc seulement : les trois suivants appartiennent aux cartes
    # « biens similaires » du bas de page, que myproperties-listings.py remplit.
    bloc_cles = soup.select_one(".property-info")
    cellules = bloc_cles.select(":scope > div > div") if bloc_cles else []
    if cellules and len(cellules) != len(annonce["cles"]):
        sys.exit(f"{annonce['slug']} : {len(cellules)} cellules dans "
                 f".property-info pour {len(annonce['cles'])} chiffres clés — "
                 "le prototype de fiche a changé de structure")
    for valeur, cellule in zip(annonce["cles"], cellules):
        texte(cellule, valeur)

    # ── Description : on garde le <h2>, on remplace le corps.
    richtext = soup.select_one(".rich-text.w-richtext")
    if richtext:
        prototype_richtext = copy.copy(richtext)
        richtext.clear()
        h2 = soup.new_tag("h2")
        h2.string = "Le bien"
        richtext.append(h2)
        rend_description(soup, richtext, annonce["description"])
        details = bloc_details(soup, prototype_richtext, annonce)
        richtext.insert_after(details)
        documents = bloc_documents(soup, prototype_richtext, annonce)
        if documents:
            details.insert_after(documents)

    # ── Équipements : on ne garde que les pictogrammes que le PDF justifie.
    grille = soup.select_one(".amenities-grid-4-col")
    if grille:
        par_icone = {}
        for case in grille.find_all("div", recursive=False):
            img = case.find("img")
            if not img:
                continue
            trouve = re.search(r"_([a-z-]+)-bg-grey-icon\.svg", img.get("src", ""))
            if trouve:
                par_icone[trouve.group(1)] = case
        grille.clear()
        for cle in annonce["equipements"]:
            case = par_icone.get(cle)
            if not case:
                continue
            case = copy.copy(case)
            libelle = case.find("p")
            if libelle:
                texte(libelle, ICONES[cle])
            img = case.find("img")
            if img:
                img["alt"] = f"{ICONES[cle]} - Four Seasons Properties"
            grille.append(case)
        titre = grille.find_previous("h2")
        if titre:
            texte(titre, "Prestations")

    # ── Encadré : prix, catégorie, transaction.
    prix = soup.select_one(".sidebar-form-wrapper .display-8.strong.text-neutral-800")
    if prix:
        texte(prix, annonce["prix"])
        etiquettes = prix.find_next("div", class_="flex-horizontal")
        if etiquettes:
            valeurs = etiquettes.find_all("div", class_="paragraph-large")
            if len(valeurs) >= 2:
                # Les deux libellés sont des items d'un conteneur flex, qui ignore
                # l'espace entre ses enfants — le gabarit d'origine collait donc
                # déjà « PropertyFor rent ». Une espace insécable, elle, tient.
                texte(valeurs[0], annonce["categorie"])
                texte(valeurs[1], " à louer"
                      if annonce.get("transaction") == "location"
                      else " à vendre")

    applique_agent(soup, agent)

    # ── Galerie : la lightbox Webflow lit le JSON du <script class="w-json">,
    # il faut donc réécrire les deux — l'attribut src et le JSON — de pair.
    galerie = soup.select_one(".w-lightbox")
    videos = annonce.get("videos") or []
    if galerie and (len(annonce["photos"]) > 1 or videos):
        conteneur = galerie.parent.parent
        modele = galerie.parent
        conteneur.clear()
        # Les vidéos ouvrent la galerie, chacune sur toute sa largeur.
        for ref, titre in videos:
            conteneur.append(tuile_video(soup, modele, ref, titre))
        for fichier, alt in annonce["photos"][1:]:
            figure = copy.copy(modele)
            figure.attrs.pop("id", None)
            img = figure.find("img")
            img["src"] = f"../images/{fichier}"
            img["alt"] = alt
            # Trente photos sous la ligne de flottaison : les charger d'avance
            # coûte plusieurs mégaoctets avant le premier écran.
            img["loading"] = "lazy"
            img["decoding"] = "async"
            script = figure.find("script", class_="w-json")
            if script:
                script.string = (
                    '{\n  "items": [\n    {\n'
                    f'      "url": "../images/{fichier}",\n'
                    '      "type": "image"\n    }\n  ],\n'
                    '  "group": "property-gallery"\n}'
                )
            lien = figure.find("a")
            if lien:
                lien.attrs.pop("data-w-id", None)
            conteneur.append(figure)
        titre = conteneur.find_previous("h2")
        if titre:
            texte(titre, "Galerie")
    elif galerie and galerie.find_parent("section"):
        # Une seule photo, sans vidéo (l'immeuble de Porrentruy, 22.11.2026) : la galerie n'aurait que les images
        # d'exemple du gabarit et son « Aucun article. », sans traduction anglaise, ce qui arrêtait le déploiement.
        # La section entière (titre, grille, pagination) s'en va ; la photo reste en tête de la fiche.
        galerie.find_parent("section").decompose()

    return str(soup)


def cable_page_acces():
    """Branche le 401.html du gabarit sur la passerelle.

    Son formulaire poste vers /.wf_auth — l'endpoint de l'hébergement Webflow,
    absent de Cloudflare Pages — et porte deux jetons `<%WF_FORM_VALUE_*%>`
    jamais substitués hors de chez eux. On garde `path`, que _worker.js remplit
    au moment de servir la page ; `page`, inutilisé, s'en va.

    Fait ici plutôt qu'à la main : la page est régénérée à chaque reprise du
    gabarit, et un câblage manuel se perdrait au premier merge.
    """
    chemin = os.path.join(ROOT, "401.html")
    if not os.path.exists(chemin):
        return False
    source = open(chemin, encoding="utf-8").read()
    produit = source.replace('action="/.wf_auth"', 'action="/__acces"')
    produit = produit.replace(
        '<input name="page" type="hidden" value="&lt;%WF_FORM_VALUE_PAGE%&gt;"/>', "")
    # Le chemin demandé, que _worker.js remplit : un repère neutre.
    produit = produit.replace('value="&lt;%WF_FORM_VALUE_PATH%&gt;"', 'value="__chemin__"')
    # Le gabarit met du faux latin sous le cadenas ; on dit ce que le visiteur
    # doit faire.
    produit = produit.replace(
        "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod "
        'tempor incididunt ut labore <span class="text-no-wrap">et dolore.</span>',
        "Ce bien est diffusé de manière confidentielle. Saisissez le mot de passe "
        'communiqué par votre <span class="text-no-wrap">interlocuteur.</span>')

    if produit != source and not DRY:
        open(chemin, "w", encoding="utf-8").write(produit)
    return produit != source


def regenere_passerelle(annonces):
    """Réécrit dans _worker.js la liste des biens à protéger.

    Elle est déduite des annonces marquées « prive » : un bien ne peut donc pas
    être publié off-market en oubliant de le protéger. Les photos sont listées
    une à une plutôt que par préfixe — deviner un nom de fichier ne suffit pas
    à contourner la porte, et deux biens ne peuvent pas se recouvrir.
    """
    chemin = os.path.join(ROOT, "_worker.js")
    if not os.path.exists(chemin):
        return None
    source = open(chemin, encoding="utf-8").read()

    biens = [{
        "chemin": f"/property/{a['slug']}",
        "cle": a["cle_acces"],
        "photos": [f"/images/{f}" for f, _ in a["photos"]]
                  + ([f"/images/{a['carte']}"] if a.get("carte") else [])
                  + [f"/documents/{f}" for f, _ in a.get("documents") or []]
                  + [f"/videos/{f}" for f, _ in a.get("videos") or [] if not f.startswith("https://")],
    } for a in annonces if a.get("prive")]

    bloc = "const BIENS_PROTEGES = " + json.dumps(biens, ensure_ascii=False, indent=2) + ";"
    produit, n = re.subn(r"const BIENS_PROTEGES = .*?\];",
                         bloc.replace("\\", "\\\\"), source, count=1, flags=re.S)
    if n != 1:
        sys.exit("Bloc BIENS_PROTEGES introuvable dans _worker.js")
    if not DRY and produit != source:
        open(chemin, "w", encoding="utf-8").write(produit)
    return biens


def main():
    courtiers, annonces = charge()
    if not os.path.exists(PROTOTYPE):
        sys.exit(f"Prototype introuvable : {PROTOTYPE}")
    prototype_html = open(PROTOTYPE, encoding="utf-8").read()

    ecrits, reportes = [], []
    for annonce in annonces:
        if not annonce["photos"]:
            # Sans photo, la fiche afficherait l'image d'un autre bien : on la
            # laisse en attente plutôt que de publier un visuel mensonger.
            reportes.append(annonce)
            continue
        cible = os.path.join(ROOT, "property", annonce["slug"] + ".html")
        html = construis(annonce, courtiers, prototype_html)
        if not DRY:
            open(cible, "w", encoding="utf-8").write(html)
        ecrits.append((cible, len(html)))

    # Une annonce retirée de la donnée (ou restée sans photo) ne garde pas sa
    # fiche : sans cette purge, la page resterait servie et le contrôle du
    # nombre de pages arrêterait le déploiement.
    dossier = os.path.join(ROOT, "property")
    gardees = {os.path.basename(c) for c, _ in ecrits}
    for nom in sorted(os.listdir(dossier)) if os.path.isdir(dossier) else []:
        if nom.endswith(".html") and nom not in gardees:
            print(f"{'[dry-run] ' if DRY else ''}purgé  property/{nom}")
            if not DRY:
                os.remove(os.path.join(dossier, nom))

    for cible, taille in ecrits:
        print(f"{'[dry-run] ' if DRY else ''}écrit  {cible}  ({taille // 1024} Ko)")
    for annonce in reportes:
        print(f"reporté  {annonce['slug']}  — aucune photo extraite du PDF")
    if not ecrits:
        print("Aucune fiche générée.")

    if cable_page_acces():
        print(f"{'[dry-run] ' if DRY else ''}câblé    401.html → /__acces")

    for bien in regenere_passerelle(annonces) or []:
        print(f"{'[dry-run] ' if DRY else ''}protégé  {bien['chemin']}  "
              f"+ {len(bien['photos'])} images  "
              f"→ MYPROPERTIES_OFFMARKET_{bien['cle']}")


if __name__ == "__main__":
    main()
