#!/usr/bin/env python3
"""Fabrique le miroir anglais du site, dans templates/myproperties/en.

Trois opérations, et rien d'autre : substituer les chaînes du châssis,
substituer le contenu depuis les clés « en » de config/, réécrire les chemins
d'assets en absolus. Le miroir est un produit, jamais une source — il se refait
entièrement à chaque exécution, et rien ne s'y édite à la main.

Les assets ne sont pas dupliqués. Une page du miroir vit un cran plus bas que
son original : ses « ../css/… » désigneraient un /en/css/ qui n'existe pas. Ils
deviennent donc absolus depuis la racine, ce qui évite de recopier 125 Mo de
photographies. Les liens entre pages, eux, ne bougent pas — c'est ce qui fait
que l'arbre anglais se lie à lui-même sans qu'on réécrive un seul href.

Le dossier produit porte un marqueur .autonome, et c'est indispensable : passer
la chaîne du gabarit dessus serait pire qu'inutile, myproperties-francais.py
retraduirait le miroir en français.

Le châssis, c'est ce qui se répète : navigation, pied de page, boutons,
intitulés de formulaire, messages d'état, clés du tableau des détails, noms de
mois. Sa table est dans config/myproperties-chassis.json, à côté du reste du contenu
éditorial — l'anglais du site ne vit pas dans le HTML produit, sinon la
première régénération l'effacerait.

C'est la symétrie de myproperties-francais.py, et il en reprend les garde-fous, parce
que ce sont les mêmes pièges dans l'autre sens :

- on ne touche ni aux <script> ni aux <style> — le JavaScript de Webflow compare
  des chaînes littérales pour piloter ses formulaires ;
- on ne touche ni à `name`, ni à `data-name`, ni à `id`, ni à `for` : ce sont
  les clés d'envoi des formulaires et l'appariement étiquette/champ. Les deux
  langues doivent les partager, sans quoi un même formulaire remplirait deux
  colonnes différentes selon la langue du visiteur ;
- seuls le texte visible et les attributs qui s'affichent sont réécrits ;
- un dossier marqué .design-sync se construit lui-même : on le laisse.

Deux choses que myproperties-francais.py n'avait pas à faire.

1. Les dates. Le blog écrit « 31 août 2026 » ; la table ne voit que des chaînes
   entières, et « 31 août 2026 » n'y sera jamais. Une passe à part reprend le
   seul mot qui change. Voir traduis_dates.

2. L'attribut lang de <html>. Il vaut « fr » sur les 78 pages produites ; sur
   le miroir il doit valoir « en », sans quoi un lecteur d'écran lira l'anglais
   avec la prononciation française.

Le mode --audit ne modifie rien. Il lit l'arbre français et liste ce qu'un
passage à l'anglais laisserait derrière : les chaînes qui ne sont ni dans la
table du châssis, ni dans le contenu de config/. Une liste vide veut dire que
la table couvre le châssis ; ce qui reste après elle est du contenu, et se
traduit à côté de son original.

Le mode --contenu mesure l'autre moitié : il apparie les clés « en » de
config/ avec leurs originaux et dit ce qui, à l'écran, n'a pas encore de
traduction. C'est le compteur du chantier de traduction.

Usage : python3 scripts/myproperties-anglais.py [templates/myproperties] [--dry-run]
        python3 scripts/myproperties-anglais.py --audit [templates/myproperties]
        python3 scripts/myproperties-anglais.py --contenu [templates/myproperties]
"""
import json
import os
import re
import sys

import importlib.util

from bs4 import BeautifulSoup, NavigableString


def _module(nom):
    """Un script voisin, chargé pour ses fonctions plutôt que recopié."""
    chemin = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                          "scripts", nom)
    spec = importlib.util.spec_from_file_location(nom[:-3].replace("-", "_"), chemin)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

AUDIT = "--audit" in sys.argv
CONTENU_ETAT = "--contenu" in sys.argv
DRY = "--dry-run" in sys.argv
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
MIROIR = "en"
DOMAINE = "https://fourseasonsproperties.ch"
# Une page d'erreur n'a pas d'URL de référence : un canonical y désignerait
# comme telle une page qui n'existe pas. Même règle que myproperties-canonical.py.
SANS_CANONICAL = {"401.html", "404.html"}
CHASSIS = os.path.join(RACINE, "config", "myproperties-chassis.json")
CONTENU = ("myproperties-objets.json", "myproperties-articles.json", "myproperties-pages.json")


# ── La table -----------------------------------------------------------------

def charge_chassis():
    """Aplatit les rubriques de config/myproperties-chassis.json en une seule table.

    Les rubriques sont une commodité de lecture, pas une portée : « Ascenseur »
    est rangé sous les prestations et sous les détails, et vaut « Lift » des
    deux côtés. Une même clé qui recevrait deux traductions différentes serait
    en revanche une erreur silencieuse — le rendu dépendrait de l'ordre des
    rubriques dans le fichier. On s'arrête plutôt.
    """
    rubriques = json.load(open(CHASSIS, encoding="utf-8"))
    table, origine = {}, {}
    for nom, paires in rubriques.items():
        if not isinstance(paires, dict):
            continue
        for fr, en in paires.items():
            if fr in table and table[fr] != en:
                raise ValueError(
                    f"« {fr} » vaut « {table[fr]} » sous {origine[fr]} et "
                    f"« {en} » sous {nom} — une chaîne, une traduction")
            table[fr], origine[fr] = en, nom
    return table, rubriques


TRADUCTIONS, RUBRIQUES = charge_chassis()

# La bascule de langue est posée par myproperties-langues.py sur l'arbre français ; le
# miroir la refait à l'envers avec la même fonction, plutôt qu'avec une copie.
langues = _module("myproperties-langues.py")
MOIS = RUBRIQUES["mois"]

# Le gabarit compose ses titres « <nom de page> - Four Seasons Properties ». La marque ne
# se traduit pas : c'est le suffixe qui empêche la correspondance. Le blog, lui,
# emploie un tiret cadratin — deux suffixes, donc, et non un.
SUFFIXES_TITRE = (" - Four Seasons Properties", " — Four Seasons Properties")

# Attributs qui s'affichent à l'écran. `name`, `data-name`, `id` et `for` en
# sont absents, et pour la même raison que dans myproperties-francais.py : les deux
# langues doivent poster les mêmes clés. La `value` d'une <option> obéit à la
# même règle — c'est elle qui part dans le formulaire, pas l'étiquette —, tout
# comme `data-w-tab`, qui apparie un onglet et son volet à l'intérieur d'une
# même page.
ATTRIBUTS = ("placeholder", "alt", "aria-label", "title", "data-wait")

# Les balises meta ne s'affichent pas sur la page, mais partout ailleurs : dans
# un résultat de recherche, dans un aperçu de lien, dans un partage. Elles se
# traduisent donc, et celles-là seulement — nommer la liste évite de toucher au
# viewport ou au jeu de caractères.
METAS = ("description", "og:description", "twitter:description",
         "og:title", "twitter:title", "og:site_name")

DATE = re.compile(r"\b(\d{1,2})\s+(" + "|".join(MOIS) + r")\s+(\d{4})\b")


def traduis_chaine(valeur):
    """Traduit en préservant les espaces de bordure, porteurs de sens ici."""
    noyau = valeur.strip()
    if noyau not in TRADUCTIONS:
        return None
    gauche = valeur[:len(valeur) - len(valeur.lstrip())]
    droite = valeur[len(valeur.rstrip()):]
    return gauche + TRADUCTIONS[noyau] + droite


def traduis_titre(valeur):
    """« Accueil - Four Seasons Properties » devient « Home - Four Seasons Properties »."""
    if not valeur:
        return None
    for suffixe in SUFFIXES_TITRE:
        if valeur.endswith(suffixe):
            nom = valeur[:-len(suffixe)]
            if nom in TRADUCTIONS:
                return TRADUCTIONS[nom] + suffixe
            return None
    return None


def traduis_dates(valeur):
    """« 31 août 2026 » devient « 31 August 2026 ».

    L'ordre jour-mois-année est conservé : il se lit sans ambiguïté en anglais,
    là où « 08/31 » et « 31/08 » se confondent d'un continent à l'autre.
    """
    nouveau = DATE.sub(lambda m: f"{m.group(1)} {MOIS[m.group(2)]} {m.group(3)}",
                       valeur)
    return nouveau if nouveau != valeur else None


# ── L'application ------------------------------------------------------------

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
    for cle in METAS:
        for meta in (soup.find_all("meta", property=cle)
                     + soup.find_all("meta", attrs={"name": cle})):
            valeur = meta.get("content", "")
            # Le titre d'abord, la table ensuite : une carte sociale porte
            # tantôt le titre suffixé de la marque, tantôt la phrase seule.
            remplacement = traduis_titre(valeur) or traduis_chaine(valeur)
            if remplacement is not None:
                meta["content"] = remplacement
                n += 1

    for balise in soup.find_all(string=True):
        # find_all(string=True) ramasse aussi les commentaires de l'éditeur
        # Webflow — « Default », « List item », « Google tag (gtag.js) ». Ils
        # ne s'affichent pas, et le gabarit s'en sert pour se relire.
        if type(balise) is not NavigableString:
            continue
        parent = balise.parent.name if balise.parent else ""
        if parent in ("script", "style"):
            continue
        texte = str(balise)
        remplacement = traduis_chaine(texte)
        if remplacement is None:
            remplacement = traduis_dates(texte)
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
    if html and html.get("lang") != "en":
        html["lang"] = "en"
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


# Le dossier design-system/ ne fait pas partie du site. Il tient deux choses,
# et aucune n'a de version anglaise à produire : myproperties/, le design system
# construit par son propre outil (marqueur .design-sync), et les trois pages de
# styleguide du gabarit — licensing, changelog, styles-and-components — que
# myproperties-navigation.py a sorties de la navigation sans les effacer du disque.
EXCLUS = ("design-system",)


def pages(racine):
    for dossier, sous, fichiers in os.walk(racine):
        if autonome(dossier) or os.path.basename(dossier) in EXCLUS:
            sous[:] = []
            continue
        for fichier in sorted(fichiers):
            if fichier.endswith(".html"):
                yield os.path.join(dossier, fichier)


# ── Le contenu ---------------------------------------------------------------

# Deux champs sont faits de paires, et leur clé « en » ne reprend que la moitié
# qui se lit : « photos » est une liste de [fichier, texte de remplacement],
# « details » une liste de [intitulé, valeur]. Le fichier ne se traduit pas, et
# l'intitulé est du châssis. La clé « en » de ces deux-là est donc une liste
# plate, dans l'ordre, où null veut dire « le châssis s'en occupe déjà ».
DEMI_PAIRES = {"photos": 1, "details": 1, "images": 1, "documents": 1, "videos": 1}


def paires_de(francais, anglais, champ=None):
    """Apparie deux arbres de même forme et rend les couples de chaînes.

    La clé « en » d'un objet reprend la forme de son original : une chaîne pour
    une chaîne, une liste de même longueur pour une liste, un dictionnaire de
    mêmes clés pour un dictionnaire. Une différence de forme est une erreur de
    saisie, pas un cas à traiter — la traduction aurait glissé d'un cran et se
    poserait sur le mauvais paragraphe.
    """
    if anglais is None:
        return
    if isinstance(francais, str):
        if not isinstance(anglais, str):
            raise TypeError(f"{champ} : « {francais[:40]} » attend une chaîne")
        # Une chaîne identique dans les deux langues — un nom de commune, une
        # surface — est bien une traduction : elle dit que la question s'est
        # posée et qu'on a répondu « rien à changer ». Sans elle, --contenu la
        # signalerait indéfiniment comme du travail à faire.
        if not francais.strip():
            return
        yield francais, anglais
        # La barre verticale marque l'endroit où le gabarit ouvre un span
        # insécable : à l'écran, la chaîne arrive coupée en deux nœuds, et c'est
        # sous cette forme-là qu'il faut la reconnaître. La chaîne entière ne
        # paraît jamais telle quelle — on la garde tout de même, elle sert aux
        # attributs et aux balises meta, où la césure n'a pas lieu.
        if " | " in francais and " | " in anglais:
            fr_gauche, fr_droite = francais.split(" | ", 1)
            en_gauche, en_droite = anglais.split(" | ", 1)
            yield fr_gauche, en_gauche
            yield fr_droite, en_droite
            yield francais.replace(" | ", " "), anglais.replace(" | ", " ")
        return
    if isinstance(francais, list):
        if not isinstance(anglais, list) or len(francais) != len(anglais):
            raise ValueError(
                f"{champ} : {len(francais)} entrée(s) en français, "
                f"{len(anglais) if isinstance(anglais, list) else 'autre chose'} "
                f"en anglais — la traduction se poserait de travers")
        moitie = DEMI_PAIRES.get(champ)
        for fr, en in zip(francais, anglais):
            if moitie is not None and isinstance(fr, list):
                fr = fr[moitie]
            yield from paires_de(fr, en, champ)
        return
    if isinstance(francais, dict):
        for cle, valeur in francais.items():
            if cle in ("en", "slug"):
                continue
            yield from paires_de(valeur, anglais.get(cle), cle)


def paires_generees():
    """Les chaînes qu'aucun fichier ne contient : elles se composent au montage.

    Deux familles, et elles échappent toutes deux à l'appariement des clés
    « en », qui ne sait rapprocher que ce qui est écrit des deux côtés.

    Le titre d'une fiche de bien réunit deux champs — « <titre>, <commune> » —
    et se retrouve tel quel dans <title> et dans les cartes sociales. Ses deux
    moitiés sont traduites ; leur assemblage ne l'est pas, faute d'exister
    ailleurs que dans la page produite.

    Le chapô d'une page de facette est une phrase que myproperties-listings.py fabrique
    à partir du nombre de biens. Le français vient donc de là — on importe la
    fonction plutôt que de la recopier, sans quoi les deux versions dériveraient
    à la première commune ajoutée. L'anglais, lui, est écrit dans la facette :
    une phrase entière, et non un gabarit, parce que l'accord d'un nombre ne se
    transpose pas d'une langue à l'autre.

    Un décalage entre le compte du portefeuille et la phrase anglaise saisie ne
    passe pas inaperçu : --contenu signale alors le français resté à l'écran.
    """
    chemin = os.path.join(RACINE, "scripts", "myproperties-listings.py")
    listings = _module("myproperties-listings.py")

    objets = json.load(open(os.path.join(RACINE, "config", "myproperties-objets.json"),
                            encoding="utf-8"))
    table = {}

    # Les communes se traduisent dans les facettes : « Genève » devient
    # « Geneva », les autres ne bougent pas.
    communes = {f["nom"]: f.get("en", {}).get("nom", f["nom"])
                for f in objets["facettes"]}

    for annonce in objets["annonces"]:
        en = annonce.get("en")
        if not en:
            continue
        localite = annonce["localite"]
        table[f"{annonce['titre']}, {localite}"] = (
            f"{en['titre']}, {communes.get(localite, localite)}")

    # Le tableau des détails d'une fiche s'écrit « <intitulé> : <valeur> », et
    # d'un seul tenant : myproperties-annonces.py compose la ligne avant de la poser
    # (voir son bloc_details). L'intitulé et la valeur ont chacun leur
    # traduction — l'un dans le châssis, l'autre dans le châssis ou dans
    # l'annonce — mais leur assemblage n'existe nulle part, et c'est lui que la
    # page affiche. Sans ces paires, les dix-sept lignes d'une fiche restent en
    # français au milieu d'une page anglaise.
    for annonce in objets["annonces"]:
        en = annonce.get("en")
        if not en:
            continue
        valeurs_en = en.get("details") or [None] * len(annonce["details"])
        for (intitule, valeur), valeur_en in zip(annonce["details"], valeurs_en):
            table[f"{intitule} : {valeur}"] = "{} : {}".format(
                TRADUCTIONS.get(intitule, intitule),
                valeur_en or TRADUCTIONS.get(valeur, valeur))

    publiques = [a for a in objets["annonces"]
                 if not a.get("prive") and a.get("photos")]
    for facette in objets["facettes"]:
        resume = facette.get("en", {}).get("resume")
        if not resume:
            continue
        visibles = [a for a in publiques
                    if a.get(facette["champ"]) == facette["valeur"]]
        table[listings.resume(facette["champ"], facette["nom"], visibles)] = resume

    return table


def paires_du_contenu():
    """Toutes les traductions écrites dans config/, à plat.

    Un objet sans clé « en » n'est pas une erreur : c'est du travail qui reste,
    et --contenu le dit. Une clé « en » mal formée en est une, et s'arrête ici.
    """
    table, sans = {}, []

    def objet(o, nom):
        if not isinstance(o, dict):
            return
        if "en" in o:
            # La description anglaise d'une annonce peut avoir son propre
            # découpage (Greg, 13.12.2026) : elle ne s'apparie alors pas, et
            # produis() la pose telle quelle sur la page de l'annonce.
            if (nom.startswith("myproperties-objets.json:annonces[")
                    and forme(o.get("description")) != forme(o["en"].get("description"))):
                o = {k: v for k, v in o.items() if k != "description"}
            for fr, en in paires_de(o, o["en"], nom):
                table[fr] = en
        else:
            sans.append(nom)

    for fichier in CONTENU:
        d = json.load(open(os.path.join(RACINE, "config", fichier),
                           encoding="utf-8"))
        for cle, valeur in d.items():
            if cle.startswith("_"):
                continue
            if isinstance(valeur, list):
                for i, element in enumerate(valeur):
                    objet(element, f"{fichier}:{cle}[{element.get('slug', i)}]")
            else:
                objet(valeur, f"{fichier}:{cle}")
    table.update(paires_generees())
    return table, sans


# ── Le miroir ----------------------------------------------------------------

# Les quatre dossiers d'assets, à la racine du site. Tout ce qui pointe ailleurs
# est un lien vers une page, et doit rester relatif.
RACINES_ASSETS = ("css", "images", "js", "fonts")


def absolutise(soup, relatif):
    """Les chemins d'assets deviennent absolus ; les liens entre pages, non.

    Une page du miroir est servie un cran plus bas que son original. Ses liens
    vers d'autres pages continuent de tomber juste — les deux ont bougé
    ensemble —, mais ses chemins d'assets désigneraient un /en/css/ et un
    /en/images/ qui n'existent pas, et n'existeront pas : on ne recopie pas le
    dossier d'images pour changer la langue des légendes.
    """
    dossier = os.path.dirname(relatif)
    n = 0

    def absolu(valeur):
        if not isinstance(valeur, str) or not valeur.strip():
            return None
        if valeur.startswith(("http", "//", "/", "#", "data:", "mailto:", "tel:")):
            return None
        cible = os.path.normpath(os.path.join(dossier, valeur)).replace(os.sep, "/")
        if cible.split("/")[0] not in RACINES_ASSETS:
            return None
        return "/" + cible

    for element in soup.find_all(True):
        for attribut in ("src", "href", "poster"):
            remplacement = absolu(element.get(attribut))
            if remplacement:
                element[attribut] = remplacement
                n += 1
        # « fichier 1x, autre 2x » : chaque candidat porte son propre chemin.
        srcset = element.get("srcset")
        if isinstance(srcset, str):
            candidats, change = [], False
            for candidat in srcset.split(","):
                morceaux = candidat.strip().split(" ", 1)
                remplacement = absolu(morceaux[0])
                if remplacement:
                    morceaux[0], change = remplacement, True
                candidats.append(" ".join(morceaux))
            if change:
                element["srcset"] = ", ".join(candidats)
                n += 1

    # La vignette de partage voyage seule, dans un fil d'actualité ou une
    # conversation : elle ne peut pas être relative à la page qui la porte.
    for meta in soup.find_all("meta"):
        if (meta.get("name") or meta.get("property")) in ("og:image", "twitter:image"):
            remplacement = absolu(meta.get("content"))
            if remplacement:
                meta["content"] = remplacement
                n += 1
    return n


def retourne_la_bascule(soup, relatif):
    """La bascule héritée pointe vers l'anglais : dans le miroir, elle l'est.

    myproperties-langues.py a posé sur la page française un sélecteur qui dit « FR ·
    EN », l'anglais cliquable. Recopié tel quel, il proposerait au lecteur
    anglais d'aller vers l'anglais, où il est déjà. On le refait donc à
    l'envers, avec la même fonction — deux versions du même balisage
    finiraient par diverger.

    Le chemin de retour compte un cran de plus que l'aller : la page du miroir
    est un niveau plus bas que son original.

    Les trois liens alternate, eux, ne bougent pas. Ils sont identiques sur les
    deux pages jumelles — c'est justement ce qui les rend réciproques.
    """
    remontee = "../" * (relatif.count("/") + 1)
    vers_le_francais = remontee + langues.servie(relatif)
    return langues.bascule(soup, "EN", "fr", vers_le_francais, "FR",
                           TRADUCTIONS.get("Langue", "Language"))


def canonique(soup, relatif):
    """Le canonical d'une page du miroir désigne la page du miroir.

    Recopié tel quel, il désignerait l'original français — et un moteur, prenant
    l'anglaise pour un doublon, n'indexerait pas une seule page du miroir. La
    règle d'écriture est celle de myproperties-canonical.py : l'URL servie, sans
    extension, « / » pour l'accueil.
    """
    if os.path.basename(relatif) in SANS_CANONICAL and os.path.dirname(relatif) == "":
        return 0
    chemin = f"{MIROIR}/" + ("" if relatif == "index.html" else relatif[:-len(".html")])
    url = f"{DOMAINE}/{chemin}"
    lien = soup.find("link", rel="canonical")
    if lien is None:
        titre = soup.find("title")
        lien = soup.new_tag("link", rel="canonical", href=url)
        titre.insert_after(lien) if titre else soup.head.append(lien)
    elif lien.get("href") == url:
        return 0
    lien["href"] = url
    return 1


MARQUEUR = """Ce dossier est produit par scripts/myproperties-anglais.py, à partir de l'arbre
français. Il se refait entièrement à chaque exécution : rien ne s'y édite à la
main, tout s'y perdrait au passage suivant.

Le marqueur dit à la chaîne du gabarit de passer son chemin. Sans lui,
myproperties-francais.py retraduirait ces pages en français.
"""


_ANNONCES = None


def forme(description):
    """« p », « t », « l3 »… : le découpage d'une description, comme la gestion."""
    return ",".join("p" if isinstance(b, str) else "t" if b[0] == "titre"
                    else f"l{len(b[1])}" for b in (description or []))


def descriptions_anglaises():
    """La description anglaise de chaque annonce, par page : property/<slug>.html."""
    objets = json.load(open(os.path.join(RACINE, "config", "myproperties-objets.json"),
                            encoding="utf-8"))
    return {f"property/{a['slug']}.html": a["en"]["description"]
            for a in objets["annonces"]
            if (a.get("en") or {}).get("description")}


def descriptions_posees():
    """Les passages français d'une description que produis() remplace en bloc.

    Quand la description anglaise a son propre découpage, ses passages ne
    s'apparient pas : la page anglaise reçoit l'anglaise entière. L'audit du
    contenu ne doit donc pas compter le français comme laissé à l'écran.
    """
    objets = json.load(open(os.path.join(RACINE, "config", "myproperties-objets.json"),
                            encoding="utf-8"))
    sortie = set()
    for a in objets["annonces"]:
        en = (a.get("en") or {}).get("description")
        if not en or forme(a.get("description")) == forme(en):
            continue
        for b in a.get("description") or []:
            if isinstance(b, str):
                sortie.add(b.strip())
            elif b[0] == "titre":
                sortie.add(str(b[1]).strip())
            else:
                sortie.update(str(x).strip() for x in b[1])
    return sortie


def pose_description(soup, description):
    """Remplace le corps de la description française par l'anglaise.

    Le bloc rich-text garde son <h2> (déjà traduit par la table) ; ce qui suit
    est la description, rendue comme le fait myproperties-annonces.py.
    """
    richtext = soup.select_one(".rich-text.w-richtext")
    if not richtext:
        return
    for enfant in list(richtext.find_all(recursive=False))[1:]:
        enfant.decompose()
    global _ANNONCES
    _ANNONCES = _ANNONCES or _module("myproperties-annonces.py")
    _ANNONCES.rend_description(soup, richtext, description)


def produis():
    """Refait le miroir à partir de l'arbre français. Renvoie ce qui a bougé."""
    table = dict(TRADUCTIONS)
    contenu, _ = paires_du_contenu()
    table.update(contenu)
    globals()["TRADUCTIONS"] = table

    descriptions = descriptions_anglaises()
    racine = os.path.join(ROOT, MIROIR)
    attendues, ecrites, inchangees = set(), 0, 0
    for chemin in pages(ROOT):
        relatif = os.path.relpath(chemin, ROOT).replace(os.sep, "/")
        attendues.add(relatif)
        soup = BeautifulSoup(open(chemin, encoding="utf-8").read(), "html.parser")
        traduis(soup)
        if relatif in descriptions:
            pose_description(soup, descriptions[relatif])
        absolutise(soup, relatif)
        canonique(soup, relatif)
        retourne_la_bascule(soup, relatif)
        produit = str(soup)
        destination = os.path.join(racine, relatif)
        ancien = (open(destination, encoding="utf-8").read()
                  if os.path.exists(destination) else None)
        if ancien == produit:
            inchangees += 1
            continue
        ecrites += 1
        if not DRY:
            os.makedirs(os.path.dirname(destination), exist_ok=True)
            open(destination, "w", encoding="utf-8").write(produit)

    # Une page retirée du site français ne doit pas survivre en anglais.
    vestiges = []
    for dossier, _, fichiers in os.walk(racine) if os.path.isdir(racine) else ():
        for fichier in fichiers:
            if not fichier.endswith(".html"):
                continue
            relatif = os.path.relpath(os.path.join(dossier, fichier),
                                      racine).replace(os.sep, "/")
            if relatif not in attendues:
                vestiges.append(os.path.join(dossier, fichier))
    if not DRY:
        os.makedirs(racine, exist_ok=True)
        open(os.path.join(racine, ".autonome"), "w", encoding="utf-8").write(MARQUEUR)
        for vestige in vestiges:
            os.remove(vestige)
    return len(attendues), ecrites, inchangees, vestiges


# ── L'audit ------------------------------------------------------------------

def contenu_editorial():
    """Toutes les chaînes que config/ écrit, sous leurs deux formes.

    Le contenu éditorial marque d'un « | » l'endroit où le gabarit ouvre un
    span insécable : à l'écran, la chaîne arrive donc coupée en deux morceaux,
    qu'il faut reconnaître aussi bien que l'entière.
    """
    vues = set()

    def moissonne(objet):
        if isinstance(objet, str):
            valeur = objet.strip()
            if not valeur:
                return
            vues.add(valeur)
            if " | " in valeur:
                gauche, droite = valeur.split(" | ", 1)
                vues.update({gauche, droite, valeur.replace(" | ", " ")})
        elif isinstance(objet, dict):
            for x in objet.values():
                moissonne(x)
        elif isinstance(objet, list):
            for x in objet:
                moissonne(x)

    for nom in CONTENU:
        moissonne(json.load(open(os.path.join(RACINE, "config", nom),
                                 encoding="utf-8")))
    return vues


COMPOSE = re.compile(
    r" : "                                   # « Chambres : 5 »
    r"|^\d{1,2} (?:" + "|".join(MOIS) + r") \d{4}$"   # une date seule
    r"|Four Seasons Properties|fourseasonsproperties\.ch"        # la marque
    r"|^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$")   # une adresse e-mail ne se traduit pas


def audit(racine, contenu=None):
    """Ce qu'un passage à l'anglais laisserait derrière lui.

    Sans table de contenu, la mesure porte sur le seul châssis : ce qui reste
    est du contenu, et c'est normal. Avec, elle porte sur les deux, et ce qui
    reste est du travail.
    """
    editorial = contenu_editorial() if contenu is None else set(contenu)
    restes = {}
    for chemin in pages(racine):
        brut = open(chemin, encoding="utf-8").read()
        soup = BeautifulSoup(brut, "html.parser")
        for balise in soup.find_all(string=True):
            if type(balise) is not NavigableString:
                continue
            parent = balise.parent.name if balise.parent else ""
            if parent in ("script", "style"):
                continue
            valeur = str(balise).strip()
            if (not valeur or re.fullmatch(r"[\s\W\d]+", valeur)
                    or valeur in TRADUCTIONS or valeur in editorial
                    or COMPOSE.search(valeur)):
                continue
            restes[valeur] = restes.get(valeur, 0) + 1
    return restes


def main():
    if CONTENU_ETAT:
        table, sans = paires_du_contenu()
        restes = audit(ROOT, set(table) | descriptions_posees())
        traduits = sum(1 for _ in table)
        print(f"{len(TRADUCTIONS)} correspondances de châssis, "
              f"{traduits} de contenu.")
        if sans:
            print(f"\n{len(sans)} objet(s) sans clé « en » :")
            for nom in sans[:40]:
                print(f"  {nom}")
            if len(sans) > 40:
                print(f"  … et {len(sans) - 40} autre(s)")
        if restes:
            mots = sum(len(v.split()) * n for v, n in restes.items())
            print(f"\n{len(restes)} chaîne(s) encore en français à l'écran, "
                  f"{mots} mot(s) :")
            for valeur, n in sorted(restes.items(), key=lambda x: -x[1])[:25]:
                print(f"  {n:4}×  {valeur[:92]}")
            if len(restes) > 25:
                print(f"  … et {len(restes) - 25} autre(s)")
        else:
            print("\nRien ne reste : tout ce qui s'affiche a sa traduction.")
        return

    if AUDIT:
        restes = audit(ROOT)
        print(f"{len(TRADUCTIONS)} correspondances dans le châssis.")
        if not restes:
            print("Rien ne reste : le châssis et le contenu couvrent l'arbre.")
            return
        print(f"{len(restes)} chaîne(s) ni dans le châssis, ni dans config/ :")
        for valeur, n in sorted(restes.items(), key=lambda x: -x[1]):
            print(f"  {n:4}×  {valeur[:96]}")
        return

    if not os.path.isdir(ROOT):
        sys.exit(f"{ROOT} n'existe pas.")

    attendues, ecrites, inchangees, vestiges = produis()
    marque = "[à blanc] " if DRY else ""
    print(f"{marque}miroir {os.path.join(ROOT, MIROIR)} : {attendues} pages "
          f"({ecrites} écrite(s), {inchangees} inchangée(s)).")
    for vestige in vestiges:
        print(f"  {marque}vestige retiré : {vestige}")


if __name__ == "__main__":
    main()
