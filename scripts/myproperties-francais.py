#!/usr/bin/env python3
"""Passe l'interface du site en français.

Le gabarit est livré en anglais. On traduit ce qui relève du châssis — menu,
pied de page, panier, formulaires, boutons, messages d'état, intitulés de
section — et on laisse le contenu éditorial (articles du blog, argumentaires
de la page d'accueil, FAQ) : celui-là, c'est au client de le réécrire, et une
traduction automatique y ferait plus de mal que de bien.

La traduction est une table de correspondances exactes. Deux garde-fous :
- on ne touche ni aux <script> ni aux <style> — le JavaScript de Webflow
  compare des chaînes littérales pour piloter panier et formulaires ;
- la table ne touche pas non plus à `name`, `data-name`, `id` ni `for` : ce sont
  les clés d'envoi des formulaires et l'appariement label/champ, invisibles à
  l'écran mais structurants. Le formulaire de dépôt y échappe, et pas par la
  table : sa passe à lui renomme ses champs en bougeant les quatre attributs
  d'un seul tenant — ce que la règle protège, l'appariement et l'envoi, en sort
  entier. Voir CHAMPS.

Seuls le texte visible et les attributs qui s'affichent (placeholder, value
d'un bouton, data-wait, alt, aria-label, title) sont réécrits.

Une passe s'occupe à part des textes d'exemple en gris dans les champs. Le
gabarit y avait codé en dur les siens, restés américains parce que la table ne
traduit pas des exemples : « ex. Los Angeles » sous l'étiquette « Commune »,
« ex. $10,000 » sous « Prix », « ex. 4795 sqft » sous « Surface habitable
(m²) », un numéro de téléphone au format américain, une adresse de la vallée de
San Fernando, et le nom du courtier de l'agence en guise d'exemple de nom. Ils
partent — mais seulement là où l'étiquette au-dessus nomme déjà le champ. Voir
vide_les_exemples.

Une dernière passe reprend les cinq listes déroulantes du formulaire de dépôt.
Deux avaient leurs intitulés intervertis : celle qui ouvre sur « à louer ou à
vendre » s'appelait « type de bien », et celle qui ouvre sur « villa, maison ou
appartement », « type de transaction ». Les cinq envoyaient les valeurs de
démonstration du gabarit, où choisir « 3 » sous « Chambres » transmet
« Fourth ». La table n'y pouvait rien : elle ne voit que du texte visible, et
ces deux erreurs sont l'une dans l'appariement, l'autre dans un attribut qui ne
s'affiche jamais. Voir LISTES.

La même passe renomme les champs. Le formulaire est en français depuis
l'étiquette jusqu'à la valeur envoyée, mais ses clés étaient restées celles du
gabarit : un destinataire aurait lu « Construction-sqft : 960 » sous
« Listing-title ». Elles passent au français, sans accent — une clé voyage dans
une URL, un en-tête, un tableur —, et leur nom lisible devient l'étiquette
elle-même, seul mot que le propriétaire aura vu.

Deux d'entre elles ne font pas que changer de langue : « listing type » et
« property type » sont deux mots anglais quasi interchangeables pour deux
données qui ne le sont pas, et le gabarit avait fini par les intervertir. Le
portefeuille les distingue depuis toujours — chaque annonce a une « categorie »
et une « transaction » dans config/myproperties-objets.json —, ce sont ces deux mots-là
que le formulaire reprend.

Les neuf commodités gardent les leurs. « garden », « pool »,
« security-cameras » ne sont pas de l'anglais oublié : ce sont les identifiants
des pictogrammes et les valeurs d'« equipements », le seul lien lisible par une
machine entre ce qu'un propriétaire coche et ce que l'annonce affichera.

Elle repose enfin les choix eux-mêmes, restés ceux de la démonstration : cinq
chambres au plus pour un portefeuille qui monte à quatorze, deux salles de bains
pour treize, trois places de stationnement pour quatorze, et trois genres de
biens au pluriel dont aucun n'était l'attique. Voir NOMBRES et GENRES.

Usage : python3 scripts/myproperties-francais.py [templates/myproperties] [--dry-run]
"""
import os
import sys

from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv

TRADUCTIONS = {
    # ── Navigation et pied de page
    "Home": "Accueil",
    "About": "À propos",
    "Properties": "Biens",
    "Property": "Bien",
    "Blog": "Blog",
    "FAQs": "Questions fréquentes",
    "Contact": "Contact",
    "Pricing": "Tarifs",
    "Post a property": "Déposer une annonce",
    "By location": "Par commune",
    "By type of property": "Par type de bien",
    "By type": "Par transaction",
    "Utility pages": "Pages utilitaires",
    "Style guide": "Guide de style",
    "Password protected": "Accès protégé",
    "404 Not found": "404 — Page introuvable",
    "Licenses": "Licences",
    "Changelog": "Journal des modifications",
    "Pages": "Pages",
    "Location": "Commune",
    "Type": "Type",
    "Copyright © Four Seasons Properties": "© Four Seasons Properties",

    # ── Panier et commande
    "Cart (": "Panier (",
    "Your Cart": "Votre panier",
    "Subtotal": "Sous-total",
    "Remove": "Retirer",
    "Continue to Checkout": "Passer à la commande",
    "Pay with browser.": "Payer avec le navigateur.",
    "No items found.": "Aucun article.",
    "Go to pricing": "Voir les tarifs",
    "Add to cart": "Ajouter au panier",
    "Quantity": "Quantité",
    "Product is not available in this quantity.":
        "Ce produit n'est pas disponible dans cette quantité.",

    # ── Formulaires : intitulés et champs
    "Name": "Nom",
    "Full name": "Nom et prénom",
    "Full Name *": "Nom et prénom *",
    "Email": "E-mail",
    "Email address": "Adresse e-mail",
    "Phone": "Téléphone",
    "Phone number": "Numéro de téléphone",
    "Street Address *": "Adresse *",
    "City *": "Localité *",
    "State/Province": "Canton",
    "Zip/Postal Code *": "Code postal *",
    "Country *": "Pays *",
    "Enter your email": "Votre adresse e-mail",
    # ── Page d'accès protégé (401)
    "Password": "Mot de passe",
    "Enter your password": "Mot de passe",
    "Enter now": "Accéder",
    "Incorrect password. Please try again.":
        "Mot de passe incorrect. Merci de réessayer.",
    "Search for properties...": "Rechercher un bien…",
    "Select": "Choisir",
    "Message": "Message",
    "Subject": "Sujet",

    # ── Formulaire de dépôt d'annonce
    # Les deux listes déroulantes ne sont pas ici : le gabarit avait interverti
    # leurs intitulés, et les rendre à leur contenu demande de partir du champ
    # plutôt que du mot. Voir LISTES et nomme_les_listes().
    "1. Client information": "1. Vos coordonnées",
    "2. Property information": "2. Le bien",
    "Listing title": "Titre de l'annonce",
    "For Rent": "À louer",
    "For Sales": "À vendre",
    "Address": "Adresse",
    "Listing price": "Prix",
    "Bedrooms": "Chambres",
    "Bathrooms": "Salles de bains",
    "Parking lots": "Places de stationnement",
    "Construction sqft.": "Surface habitable (m²)",
    "Land sqft.": "Surface du terrain (m²)",
    "Listing short description": "Description courte",
    "Listing long description": "Description détaillée",

    # Les neuf commodités du formulaire portent les identifiants des vingt-quatre
    # pictogrammes du gabarit ; on reprend mot pour mot le vocabulaire que les
    # fiches de biens affichent déjà — voir ICONES dans myproperties-annonces.py — pour
    # que le propriétaire coche « Vidéosurveillance » et lise « Vidéosurveillance »
    # sur l'annonce publiée. Garage, Jacuzzi et Internet s'écrivent pareil dans
    # les deux langues : rien à traduire, donc rien à inscrire ici.
    "Garden": "Jardin",
    "Pool": "Piscine",
    "Elevator": "Ascenseur",
    "Security cameras": "Vidéosurveillance",
    "Dish washer": "Lave-vaisselle",
    "Laundry": "Buanderie",

    # Le gabarit renvoyait vers Imgur, hébergeur public d'images. Les
    # photographies d'un bien qu'on envisage de garder off-market n'y ont rien
    # à faire ; l'exemple du champ dit déjà Google Drive, la phrase suit.
    "Listing images": "Photographies du bien",
    "Please share a Google Drive or Imgur link of your":
        "Partagez un lien Google Drive ou WeTransfer vers les",
    "listing images": "photographies du bien.",
    "We have received your post and will get back to you as soon as possible. "
    "Our team is dedicated to providing the best support and we appreciate "
    "your patience.":
        "Nous avons bien reçu votre demande. Nous vous rappelons pour "
        "l'estimation, et pour décider ensemble de ce qui sera publié.",

    # ── Boutons et messages d'état
    "Subscribe": "S'inscrire",
    "Search": "Rechercher",
    "Submit": "Envoyer",
    "Send message": "Envoyer le message",
    "Request info": "Demander des informations",
    "Submit for approval": "Soumettre pour validation",
    "Please wait...": "Un instant…",
    "Oops! Something went wrong.": "Une erreur est survenue.",
    "Oops! Something went wrong while submitting the form.":
        "Une erreur est survenue lors de l'envoi du formulaire.",
    "Thank you! Your submission has been received!":
        "Merci ! Votre message nous est bien parvenu.",
    "Thanks for joining our newsletter.":
        "Merci, votre inscription est enregistrée.",
    "Thank you! We’ll get back to you soon":
        "Merci ! Nous revenons vers vous rapidement",

    # ── Intitulés de section et appels à l'action
    "Featured properties": "Biens en vedette",
    "All properties": "Tous les biens",
    "Browse all properties": "Voir tous les biens",
    "Browse": "Voir",
    "more properties": "d'autres biens",
    "Previous page": "Page précédente",
    "Property gallery": "Galerie",
    "Property amenities": "Prestations",
    "About the property": "Le bien",
    "Get in touch with": "Contacter",
    "the agent": "le courtier",
    "Get in touch to receive": "Contactez-nous pour",
    "more info": "en savoir plus",
    "Discover exclusive real estate": "Découvrez des biens d'exception",
    "opportunities!": "à Genève",
    "Read more": "Lire la suite",
    "Learn more": "En savoir plus",
    "View all": "Tout voir",
    "for sale or rent": "à vendre",
    "for saleor rent": "à vendre",
    "All": "Tous",
    "Start exploring": "Commencer la recherche",
    "Browse all posts": "Voir tous les articles",
    "Related articles": "Articles liés",
    "Go to home page": "Retour à l'accueil",
    # La 404 : son titre et son chapô étaient restés, l'un en anglais, l'autre
    # en faux latin. Le gabarit les coupe tous les deux d'un text-no-wrap, d'où
    # deux entrées par phrase — la seconde moitié est celle qui ne se coupe pas.
    "Oops! Page": "Cette page",
    "not found": "n'existe pas",
    "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore":
        "Le lien est peut-être ancien, ou l'adresse mal recopiée. Les biens au portefeuille sont tous accessibles depuis",
    "et dolore.": "la page d'accueil.",
    "Properties in": "Biens à",
    "Read our": "Nos",
    "latest articles": "derniers articles",

    # ── Page des tarifs : le gabarit vend des crédits de dépôt d'annonce.
    "1 property credit": "1 crédit d'annonce",
    "2 property credits": "2 crédits d'annonce",
    "5 property credits": "5 crédits d'annonce",
    "property credit": "crédit d'annonce",
    "property credits": "crédits d'annonce",
    "Featured for 1 week": "Mise en avant 1 semaine",
    "Published for 2 months": "Publiée 2 mois",
    "1 day approval": "Validation sous 24 h",
    "Pay your": "Réglez votre",

    # ── Noms de page, tels qu'ils apparaissent dans « X - Four Seasons Properties »
    "Home": "Accueil",
    "Not Found": "Page introuvable",
    "Protected Page": "Accès protégé",
    "Checkout": "Commande",
    "Submit Property": "Déposer une annonce",
    "Style Guide": "Guide de style",
}

# Le gabarit compose ses titres « <nom de page> - Four Seasons Properties ». Le nom seul
# est dans la table ; c'est le suffixe qui empêchait la correspondance.
SUFFIXE_TITRE = " - Four Seasons Properties"

# Attributs qui s'affichent à l'écran. `name`, `data-name`, `id` et `for` en
# sont volontairement absents : les réécrire casserait l'envoi des formulaires
# et l'appariement des libellés.
ATTRIBUTS = ("placeholder", "alt", "aria-label", "title", "data-wait")


def traduis_chaine(valeur):
    """Traduit en préservant les espaces de bordure, porteurs de sens ici."""
    noyau = valeur.strip()
    if noyau not in TRADUCTIONS:
        return None
    gauche = valeur[:len(valeur) - len(valeur.lstrip())]
    droite = valeur[len(valeur.rstrip()):]
    return gauche + TRADUCTIONS[noyau] + droite


def traduis_titre(valeur):
    """Traduit « Home - Four Seasons Properties » en « Accueil - Four Seasons Properties ».

    Le nom de la marque reste tel quel ; seul le nom de page est repris dans la
    table. Un titre déjà traduit ou propre à un bien passe sans changement.
    """
    if not valeur or not valeur.endswith(SUFFIXE_TITRE):
        return None
    nom = valeur[:-len(SUFFIXE_TITRE)]
    if nom not in TRADUCTIONS:
        return None
    return TRADUCTIONS[nom] + SUFFIXE_TITRE


# Les exemples qui restent bien que leur champ porte une étiquette : ceux qui
# montrent une forme attendue plutôt que de répéter le nom du champ. Un seul à
# ce jour — l'étiquette « Listing images » dit quoi donner, l'exemple dit sous
# quelle forme, et les deux ensemble valent mieux que l'un des deux. La règle
# générale ne sait pas faire cette différence : elle est sémantique, pas
# structurelle, et une liste nommée vaut mieux qu'une devinette.
EXEMPLES_GARDES = frozenset({"ex. drive.google.com/..."})


# Les deux listes déroulantes du formulaire de dépôt, nommées par leur contenu.
# Le gabarit avait interverti leurs intitulés : « Property type » ouvre sur
# À louer / À vendre, « Listing type » sur Villas / Maisons / Appartements.
# Traduire le mot aurait recopié l'erreur — et le site tranche dans l'autre
# sens, sa facette property-type étant bien la transaction (voir COLONNES dans
# myproperties-navigation.py). On repart donc du champ, pas de l'anglais : la table ne
# saurait pas le faire, elle ne voit que des chaînes, et surtout elle ne
# rattraperait plus une page déjà traduite une fois.
# Les noms de champ du formulaire de dépôt, seul endroit du script où les
# attributs de structure bougent. La règle posée plus haut tient à une
# condition, respectée ici : les quatre attributs d'un champ se déplacent d'un
# seul tenant, de sorte que l'appariement de l'étiquette et la clé d'envoi
# sortent entiers.
#
# Le nom court reste sans accent — c'est une clé, elle voyage dans une URL,
# dans un en-tête, dans un tableur — et data-name reprend l'étiquette affichée,
# accents compris : c'est lui qu'un destinataire lira en face de la valeur.
#
# Deux champs ne font pas que changer de langue. Le gabarit appelait « listing
# type » celui qui porte le genre du bien, et « property type » celui qui porte
# la transaction : deux mots anglais quasi interchangeables pour deux données
# qui ne le sont pas. Le portefeuille, lui, les distingue depuis toujours —
# config/myproperties-objets.json donne à chaque annonce une « categorie » et une
# « transaction ». Ce sont ces deux mots-là que le formulaire reprend, et non
# les noms de dossier hérités de Webflow.
#
# Les neuf commodités n'y sont pas, et c'est délibéré : « garden », « pool »,
# « security-cameras » ne sont pas de l'anglais oublié, ce sont les
# identifiants des pictogrammes du gabarit et les valeurs d'« equipements »
# dans config/myproperties-objets.json. Voir ICONES dans myproperties-annonces.py. Les
# traduire couperait le seul lien lisible par une machine entre ce qu'un
# propriétaire coche et ce que l'annonce affichera.
CHAMPS = {
    "name": "nom",
    "email": "email",
    "phone": "telephone",
    "listing-title": "titre",
    "property-type": "transaction",
    "property-category": "categorie",
    "location": "localite",
    "address": "adresse",
    "listing-price": "prix",
    "bedrooms": "chambres",
    "bathrooms": "salles-de-bains",
    "parking-lots": "stationnement",
    "construction-sqft": "surface-habitable",
    "land-sqft": "surface-terrain",
    "listing-short-description": "description-courte",
    "listing-long-description": "description-detaillee",
    "listing-images": "photographies",
}

# Les deux autres formulaires qui reçoivent quelqu'un : celui du contact et
# celui qu'on trouve au bas de chaque fiche de bien. Mêmes noms courts que le
# dépôt, même traitement.
CONTACT = {
    "name": "nom",
    "email": "email",
    "phone": "telephone",
    "subject": "sujet",
    "message": "message",
}
DEMANDE = {"name": "nom", "email": "email", "phone": "telephone"}

# Les formulaires du site, par l'identifiant que Webflow leur a donné et que
# rien ici ne touche : c'est l'ancre. Sans elle, renommer « name » ou « email »
# dans le dépôt les renommerait dans les cent douze autres formulaires, et
# laisserait le contact à moitié traduit — « subject » et « message » restés en
# place faute de figurer dans la table du dépôt.
#
# Chaque entrée donne le nom lisible du formulaire, celui qui coiffe l'envoi, et
# ses champs à renommer. Les deux infolettres n'en ont pas : leur unique champ
# s'appelle déjà « Email », qui se lit dans les deux langues. Les noms du
# gabarit portaient ses numéros de variante — « Contact Form 01 », « Footer V1
# Form », « Newsletter V3 Form » —, la même marque de fabrique que
# myproperties-finitions.py avait retirée des titres de page.
DEPOT = "wf-form-Submit-Property"
FORMULAIRES = {
    DEPOT: ("Dépôt d'annonce", CHAMPS),
    "wf-form-Contact-Form-01": ("Contact", CONTACT),
    "wf-form-Property-Form": ("Demande d'information", DEMANDE),
    "wf-form-Footer-V1-Form": ("Infolettre", {}),
    "wf-form-Newsletter-V3-Form": ("Infolettre du blog", {}),
}

# Deux formulaires restent hors de cette table, et pour la même raison : leurs
# noms de champ ne sont pas de l'anglais, ce sont des protocoles.
#
# Celui de la page 401 envoie « pass » et « path » — _worker.js les lit sous ces
# noms-là pour ouvrir un mandat, et le renommer fermerait toutes les pages
# protégées du site. Celui de la barre du héros envoie « query », le paramètre
# que la recherche attend.

# Les cinq listes déroulantes du formulaire de dépôt, sous leur identifiant
# définitif. La valeur associée est l'intitulé à rétablir, ou None quand celui
# du gabarit était déjà juste : seules les deux premières avaient été
# interverties. Les cinq, en revanche, envoyaient les valeurs de démonstration
# du gabarit — voir valeurs_parlantes().
LISTES = {
    "transaction": "Type de transaction",
    "categorie": "Type de bien",
    "chambres": None,
    "salles-de-bains": None,
    "stationnement": None,
}

# Les listes de nombres du gabarit s'arrêtaient à cinq chambres, deux salles de
# bains, trois places. Le portefeuille va jusqu'à quatorze chambres, treize
# salles de bains et quatorze places : un propriétaire sur trois n'aurait pas
# trouvé son bien dans la liste. On monte à huit, ce qui couvre vingt-neuf des
# trente biens renseignés, et la dernière option recueille le reste plutôt que
# d'allonger la liste pour un cas.
NOMBRES = tuple(str(i) for i in range(1, 9)) + ("9 et plus",)

# Les genres de biens que le site sait classer. Ce sont ses propres mots, ceux
# que la fiche imprime en face de « Type » et que les trois pages de facettes
# regroupent : villas rassemble villa, maison individuelle et château ;
# appartements, appartement, appartement terrasse, duplex et studio ; attiques,
# attique et duplex en attique. Le gabarit, lui, proposait « Villas / Maisons /
# Appartements » — au pluriel, comme une page de listing plutôt qu'un bien, et
# sans l'attique, que le site distingue pourtant.
GENRES = ("Villa", "Maison individuelle", "Château",
          "Appartement", "Appartement terrasse", "Duplex",
          "Attique", "Duplex en attique", "Studio")

# Les listes dont les choix du gabarit ne tenaient pas. Celle de la transaction
# n'y est pas : « à louer » et « à vendre » sont exactement les deux
# transactions du site.
CHOIX = {
    "categorie": GENRES,
    "chambres": NOMBRES,
    "salles-de-bains": NOMBRES,
    "stationnement": NOMBRES,
}


def choix_justes(soup, champ, choix):
    """Repose les choix d'une liste, l'option d'invite gardée en tête.

    L'invite est reconnue à sa valeur vide, et non à sa position ni à son
    texte : c'est elle qui laisse le champ « non renseigné » pour la validation
    du navigateur, et la reconstruire lui ferait perdre son rôle.
    """
    if [o.get_text(strip=True) for o in champ.find_all("option")
            if o.get("value")] == list(choix):
        return 0
    for option in champ.find_all("option"):
        if option.get("value"):
            option.decompose()
    for valeur in choix:
        option = soup.new_tag("option", value=valeur)
        option.string = valeur
        champ.append(option)
    return 1


def renomme_le_champ(form, ancien, nouveau):
    """Renomme un champ et l'étiquette qui le désigne, d'un seul tenant.

    La clé d'envoi suit la casse du gabarit — « Salles-de-bains » sous
    « salles-de-bains », comme il écrivait « Parking-lots » sous
    « parking-lots ». Le nom lisible, lui, est l'étiquette elle-même : c'est le
    seul mot que le propriétaire aura vu, autant que ce soit celui que le
    courtier retrouve. Un champ sans étiquette retombe sur son nom court.

    Les étiquettes se cherchent avant que l'identifiant ne change, sans quoi
    elles ne pointeraient plus rien. Une page déjà renommée n'a plus l'ancien
    identifiant : elle passe, et une page qui garde son nom court ne compte que
    si un attribut bouge vraiment.
    """
    champ = form.find(["input", "select", "textarea"], id=ancien)
    if champ is None:
        return 0
    etiquettes = form.find_all("label", attrs={"for": ancien})
    lisible = (etiquettes[0].get_text(" ", strip=True) if etiquettes
               else nouveau.replace("-", " ").capitalize())
    avant = (champ.get("id"), champ.get("name"), champ.get("data-name"))
    champ["id"] = nouveau
    champ["name"] = nouveau.capitalize()
    champ["data-name"] = lisible
    for etiquette in etiquettes:
        etiquette["for"] = nouveau
    return int(avant != (nouveau, champ["name"], lisible))


def renomme_le_formulaire(form, nom):
    """Traduit le nom lisible d'un formulaire, celui qui coiffe l'envoi."""
    if form.get("data-name") == nom:
        return 0
    form["data-name"] = nom
    return 1


def intitule_juste(form, identifiant, intitule):
    """Rend à une liste déroulante l'intitulé de son contenu."""
    if intitule is None:
        return 0
    etiquette = form.find("label", attrs={"for": identifiant})
    if etiquette is None or etiquette.get_text(strip=True) == intitule:
        return 0
    etiquette.clear()
    etiquette.append(intitule)
    return 1


def valeurs_parlantes(champ):
    """Fait dire à chaque option ce qu'elle montre.

    Le gabarit numérotait ses options — First, Second, Third — et n'avait
    jamais remplacé ces valeurs par le contenu posé au-dessus. Choisir « 3 »
    sous « Chambres » envoyait donc « Fourth », et « À vendre », « Third ».
    Tant que le formulaire n'a pas de destinataire, cela ne se voit pas ; le
    jour où il en a un, c'est cela qui arrive dans la boîte.

    L'option d'invite garde sa valeur vide : c'est elle qui laisse le champ
    « non renseigné » pour la validation du navigateur.
    """
    n = 0
    for option in champ.find_all("option"):
        if not option.get("value"):
            continue
        vu = option.get_text(strip=True)
        if option["value"] != vu:
            option["value"] = vu
            n += 1
    return n


def repare_les_formulaires(soup):
    """Rend aux formulaires leurs noms, et au dépôt ses intitulés et ses choix.

    Se règle sur l'identifiant du formulaire puis sur celui du champ, ce qui la
    rend rejouable : une page déjà corrigée ne bouge plus, et une page
    reconstruite depuis le gabarit se corrige au premier passage.
    """
    n = 0
    for ancre, (nom, champs) in FORMULAIRES.items():
        form = soup.find("form", id=ancre)
        if form is None:
            continue
        n += renomme_le_formulaire(form, nom)
        for ancien, nouveau in champs.items():
            n += renomme_le_champ(form, ancien, nouveau)
        if ancre == DEPOT:
            n += repare_les_listes(soup, form)
    return n


def repare_les_listes(soup, form):
    """Les cinq listes déroulantes du dépôt : intitulé, choix, valeurs.

    LISTES et CHOIX désignent les champs par leur nom d'arrivée : le renommage
    est passé avant.
    """
    n = 0
    for identifiant, intitule in LISTES.items():
        champ = form.find("select", id=identifiant)
        if champ is None:
            continue
        n += intitule_juste(form, identifiant, intitule)
        if identifiant in CHOIX:
            n += choix_justes(soup, champ, CHOIX[identifiant])
        n += valeurs_parlantes(champ)
    return n


def nomme_ailleurs(soup, champ):
    """Le champ porte-t-il un nom visible autre que son texte d'exemple ?

    Deux formes d'appariement, les deux du gabarit : une étiquette qui pointe
    l'identifiant du champ, ou une étiquette qui l'enveloppe. On cherche par
    attribut plutôt que par sélecteur CSS : un identifiant du gabarit peut
    porter des caractères qu'un sélecteur devrait échapper.
    """
    identifiant = champ.get("id")
    if identifiant and soup.find("label", attrs={"for": identifiant}):
        return True
    return champ.find_parent("label") is not None


def vide_les_exemples(soup):
    """Retire le texte d'exemple des champs qui portent déjà une étiquette.

    Un champ étiqueté n'a pas besoin de son exemple : l'étiquette le nomme, et
    l'exemple ne fait que répéter — quand il ne contredit pas, comme « ex. 4795
    sqft » sous « Surface habitable (m²) ».

    Un champ sans étiquette, lui, n'a que cet exemple pour se nommer : le
    vider laisserait une case anonyme, muette au lecteur d'écran. Ceux-là sont
    gardés — la case de l'infolettre au pied de chaque page, la recherche du
    héros, et les champs de démonstration du guide de style, dont l'exemple est
    justement le sujet — plus ceux d'EXEMPLES_GARDES, qui montrent une forme au
    lieu de répéter un nom.
    """
    n = 0
    for champ in soup.select("input[placeholder], textarea[placeholder]"):
        if champ["placeholder"].strip() in EXEMPLES_GARDES:
            continue
        if nomme_ailleurs(soup, champ):
            del champ["placeholder"]
            n += 1
    return n


def traduis(soup):
    """Applique la table à une page. Renvoie le nombre de remplacements."""
    n = 0

    # Les titres d'abord : leur suffixe de marque les rendrait introuvables
    # dans la passe générale.
    if soup.title and soup.title.string:
        remplacement = traduis_titre(str(soup.title.string))
        if remplacement is not None:
            soup.title.string = remplacement
            n += 1
    for cle in ("og:title", "twitter:title"):
        for meta in (soup.find_all("meta", property=cle)
                     + soup.find_all("meta", attrs={"name": cle})):
            remplacement = traduis_titre(meta.get("content", ""))
            if remplacement is not None:
                meta["content"] = remplacement
                n += 1

    for balise in soup.find_all(string=True):
        parent = balise.parent.name if balise.parent else ""
        if parent in ("script", "style"):
            continue
        remplacement = traduis_chaine(str(balise))
        if remplacement is not None:
            balise.replace_with(remplacement)
            n += 1

    for element in soup.find_all(True):
        for attribut in ATTRIBUTS:
            valeur = element.get(attribut)
            if isinstance(valeur, str):
                remplacement = traduis_chaine(valeur)
                if remplacement is not None:
                    element[attribut] = remplacement
                    n += 1
        # Le libellé d'un bouton passe par `value`, mais celui d'un champ de
        # saisie est sa donnée : on ne touche qu'aux boutons.
        if element.name == "input" and element.get("type") in ("submit", "button"):
            remplacement = traduis_chaine(element.get("value", ""))
            if remplacement is not None:
                element["value"] = remplacement
                n += 1

    html = soup.find("html")
    if html and html.get("lang") == "en":
        html["lang"] = "fr"
        n += 1
    return n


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
    total, touchees, vides, listes = 0, 0, 0, 0
    for dossier, sous, fichiers in os.walk(ROOT):
        if autonome(dossier):
            sous[:] = []
            continue
        for fichier in sorted(fichiers):
            if not fichier.endswith(".html"):
                continue
            chemin = os.path.join(dossier, fichier)
            html = open(chemin, encoding="utf-8").read()
            soup = BeautifulSoup(html, "html.parser")
            # Avant la table : ce qu'on retire n'a pas à être traduit.
            vides += vide_les_exemples(soup)
            n = traduis(soup)
            # Après la table, et non avant : le nom lisible d'un champ est son
            # étiquette, autant la recopier une fois traduite. « Subject »
            # était la dernière à ne pas l'être.
            listes += repare_les_formulaires(soup)
            produit = str(soup)
            if produit != html:
                touchees += 1
                total += n
                if not DRY:
                    open(chemin, "w", encoding="utf-8").write(produit)

    print(f"{'[dry-run] ' if DRY else ''}{touchees} pages traduites, "
          f"{total} remplacements.")
    print(f"  {vides} texte(s) d'exemple retiré(s) de champs déjà étiquetés.")
    print(f"  {listes} correction(s) sur les formulaires.")


if __name__ == "__main__":
    main()
