#!/usr/bin/env python3
"""Le site en une page : le portefeuille, et l'habillage des pages gardées.

Demandé par Grégory (via Julien) le 12.11.2026 : toutes ses annonces sur une
seule page, qui devient l'accueil (concept A, « Portefeuille »). Les autres
pages sont mises de côté (config/myproperties-pages-retirees.json) : la
chaîne continue de les fabriquer, elles restent dans le dépôt, mais elles ne
sont plus publiées. Restent en ligne : l'accueil, la fiche de chaque bien, et
les pages d'accès (401) et d'erreur (404).

Ce que fait ce script, sur l'arbre français (le miroir anglais suit, par
myproperties-anglais.py) :

1. L'HABILLAGE des pages gardées. Le menu de l'en-tête (Biens, À propos,
   Blog…) et le haut du pied de page (ses colonnes de liens) ne mènent plus
   qu'à des pages retirées : ils s'en vont. Restent le logo, le bouton
   « Login » de la gestion (désormais visible aussi sur téléphone), et la
   barre du bas du pied de page, teinte en entier, où myproperties-langues.py
   pose ensuite la bascule FR EN. Un lien vers une page retirée (sur une
   fiche, « Page précédente » et « Voir tous les biens ») mène au portefeuille.
   Un chiffre clé absent ne s'affiche plus en « — » : sa case disparaît.
2. LE PORTEFEUILLE. index.html garde son <head> (titre, canonical, mesure
   d'audience, feuilles) ; son corps devient l'en-tête et le pied de la page
   404 (à la racine comme lui), et entre les deux : le titre, les filtres
   (destination, vente ou location) et une carte par bien. Un mandat
   confidentiel a sa carte, verrouillée : sa commune seule, rien de ce qui le
   désigne (ni titre, ni adresse, ni photo), et un lien vers sa fiche, que le
   worker garde derrière son mot de passe. Sous les cartes, le contact de
   Grégory : la page Contact est retirée.
3. LA FENÊTRE DE CONNEXION, sur toutes les pages publiées : « Login » ouvre
   l'adresse et le mot de passe sur la page même, dit « Connexion en cours »
   pendant la vérification, puis « Vous êtes connecté » avant d'ouvrir la
   gestion (js/myproperties-connexion.js, css/myproperties-connexion.css).

Les filtres sont des boutons ; js/myproperties-portefeuille.js montre ou
cache les cartes. Sans JavaScript, toutes les cartes restent visibles. La mise
en forme est dans css/myproperties-portefeuille.css (cartes, filtres) ; les
titres en Instrument Serif viennent de css/myproperties-titres.css.

Place dans la chaîne : après myproperties-login.py, avant myproperties-langues.py
(qui pose la bascule et les hreflang sur ce qu'on écrit ici). Les étapes
précédentes remettent menu et pied de page complets à chaque passage : ce
script les retire à chaque fois, et la chaîne rejouée ne change pas un octet.

Usage : python3 scripts/myproperties-portefeuille.py [templates/myproperties] [--dry-run]
"""
import copy
import html
import json
import os
import sys

from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(RACINE, "config")

FEUILLE = "css/myproperties-portefeuille.css"
SCRIPT = "js/myproperties-portefeuille.js"
FEUILLE_CONNEXION = "css/myproperties-connexion.css"
SCRIPT_CONNEXION = "js/myproperties-connexion.js"
LOGO_CLAIR = "images/65c68ba94f399f9196cc2242_logo-light-mode.svg"
DESTINATIONS = [("geneve", "Genève & région"), ("marbella", "Marbella"), ("dubai", "Dubaï")]
ESC = html.escape
# Le site est celui de Grégory : c'est lui qu'on contacte depuis le portefeuille.
COURTIER = "gregory-lyonnet"


def retirees():
    """Les pages mises de côté : (pages, dossiers), chemins relatifs à ROOT."""
    r = json.load(open(os.path.join(CONFIG, "myproperties-pages-retirees.json"), encoding="utf-8"))
    return set(r["pages"]), tuple(d.rstrip("/") + "/" for d in r["dossiers"])


PAGES_RETIREES, DOSSIERS_RETIRES = retirees()


def est_retiree(relatif):
    """Une page française (ou sa jumelle anglaise) mise de côté."""
    nu = relatif[3:] if relatif.startswith("en/") else relatif
    return nu in PAGES_RETIREES or nu.startswith(DOSSIERS_RETIRES)


def gardees():
    """Les pages françaises qui restent publiées."""
    fiches = sorted(f"property/{f}" for f in os.listdir(os.path.join(ROOT, "property")) if f.endswith(".html"))
    return ["index.html", "401.html", "404.html"] + fiches


# ── 1. L'habillage ────────────────────────────────────────────────

def redirige(soup, relatif):
    """Un lien vers une page retirée mène désormais au portefeuille.

    Sur une fiche, « Page précédente » et « Voir tous les biens » menaient à
    la rubrique des biens à vendre : c'est le portefeuille qui en tient lieu.
    """
    accueil = "../" * relatif.count("/") or "./"
    n = 0
    for lien in soup.find_all("a", href=True):
        href = lien["href"]
        if href.startswith(("http", "//", "mailto:", "tel:", "#", "/")):
            continue
        chemin = os.path.normpath(os.path.join(os.path.dirname(relatif), href.split("#")[0]))
        chemin = chemin.replace(os.sep, "/")
        page = chemin if chemin.endswith(".html") else chemin.rstrip("/") + ".html"
        if est_retiree(page) or est_retiree(chemin.rstrip("/") + "/"):
            lien["href"] = accueil
            n += 1
    return n


def retire_cases_vides(soup):
    """Un chiffre clé absent s'affichait « — » : la case s'en va, pictogramme compris.

    La donnée garde son « — » (myproperties-listings.py exige autant de cases
    que de chiffres clés) ; c'est l'affichage qui ne le montre plus.
    """
    n = 0
    for case in soup.select(".property-info > div"):
        if case.get_text(strip=True) in ("—", "–"):
            case.decompose()
            n += 1
    return n


def remplit_demande(soup):
    """Les trois cases de « Contactez-nous pour en savoir plus » disent ce
    qu'elles attendent (Julien, 12.11.2026 : elles étaient vides).

    Leurs étiquettes existent mais sont masquées, et myproperties-francais.py
    retire les textes d'exemple des champs étiquetés : on pose donc ici, après
    lui, l'étiquette de chaque champ en indication. Le miroir anglais la
    traduit (Name, Email, Phone).
    """
    n = 0
    for champ in soup.select("form#wf-form-Property-Form input[id]"):
        etiquette = soup.find("label", attrs={"for": champ["id"]})
        if etiquette and etiquette.get_text(strip=True) and champ.get("type") != "submit":
            champ["placeholder"] = etiquette.get_text(strip=True)
            n += 1
    return n


def simplifie_habillage(soup, relatif):
    """Retire de l'en-tête et du pied de page ce qui mène aux pages retirées."""
    retraits = 0
    for selecteur in (".header-wrapper .nav-menu-wrapper", ".header-wrapper .hamburger-menu"):
        for el in soup.select(selecteur):
            el.decompose()
            retraits += 1
    # Sur téléphone, le bouton « Login » de l'en-tête était caché : on le
    # retrouvait dans le menu, qui n'existe plus. Il reste donc affiché.
    for rangee in soup.select(".header-wrapper .nav-menu-hidden-on-mobile"):
        rangee["class"] = [c for c in rangee["class"] if c != "nav-menu-hidden-on-mobile"]
        retraits += 1
    pied = soup.select_one("footer.footer-wrapper")
    if pied:
        # Le haut du pied de page (visuel, appel à contacter, colonnes de
        # liens) est le premier bloc ; la barre du bas, le second.
        for bloc in pied.find_all("div", class_="z-index-1", recursive=False):
            if bloc.select_one(".footer-top-grid-01, .footer-middle"):
                bloc.decompose()
                retraits += 1
        # Le demi-fond bleu nuit était calé sur le haut du pied de page : seul,
        # il laissait une bande claire au-dessus du logo. La variante « _02 »
        # du gabarit teint le pied de page entier, de la même couleur.
        for fond in pied.select(":scope > .half-bg-bottom"):
            fond.decompose()
            retraits += 1
        if "_02" not in pied.get("class", []):
            pied["class"] = pied.get("class", []) + ["_02"]
            retraits += 1
    return retraits + retire_cases_vides(soup) + redirige(soup, relatif)


# ── 2. Le portefeuille ────────────────────────────────────────────

def destination(annonce):
    slug = annonce["localite_slug"]
    return slug if slug in ("marbella", "dubai") else "geneve"


def chiffres(annonce):
    """« 960 m²  6 chambres », en morceaux traduisibles, ou rien.

    Les deux premiers chiffres clés de l'annonce (surface, chambres) : ce sont
    ceux des cartes du gabarit, déjà traduits dans la clé « en ».
    """
    surface, chambres = (annonce["cles"] + ["—", "—"])[:2]
    morceaux = []
    if surface and surface != "—":
        morceaux.append(ESC(surface))
    if chambres.isdigit():
        mot = "chambre" if chambres == "1" else "chambres"
        morceaux.append(f"<span>{chambres}</span> <span>{mot}</span>")
    if not morceaux:
        return ""
    # Pas de point médian entre les deux : l'espacement les sépare (Julien,
    # 12.11.2026 : ni point médian ni tiret long, nulle part).
    return '<p class="pf-chiffres">' + "".join(f"<span>{m}</span>" for m in morceaux) + "</p>"


def carte(annonce):
    dest = destination(annonce)
    tx = annonce["transaction"]
    pastille = "À louer" if tx == "location" else "À vendre"
    if annonce.get("prive"):
        # Rien de ce qui désigne le bien : myproperties-verifie.py le contrôle.
        return f"""
<article class="pf-carte pf-verrou" data-dest="{dest}" data-tx="{tx}">
<a class="pf-lien" href="property/{ESC(annonce['slug'])}">
<div class="pf-visuel pf-visuel-verrou"><svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#a9ccff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10.5" width="16" height="10.5" rx="2.5"></rect><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"></path></svg></div>
<div class="pf-corps">
<p class="pf-surtitre"><span>{ESC(annonce['localite'])}</span><span>Mandat confidentiel</span></p>
<h2 class="pf-titre">Bien diffusé hors annonce</h2>
<p class="pf-texte">Ce bien est diffusé de manière confidentielle. Saisissez le mot de passe communiqué par votre <span class="text-no-wrap">interlocuteur.</span></p>
<div class="pf-bas"><span class="pf-bouton">Saisir le mot de passe</span></div>
</div>
</a>
</article>"""
    image = annonce.get("carte") or annonce["photos"][0][0]
    return f"""
<article class="pf-carte" data-dest="{dest}" data-tx="{tx}">
<a class="pf-lien" href="property/{ESC(annonce['slug'])}">
<div class="pf-visuel"><img src="images/{ESC(image)}" alt="{ESC(annonce['titre'] + ', ' + annonce['localite'])}" loading="lazy" decoding="async"/><span class="pf-pastille">{pastille}</span></div>
<div class="pf-corps">
<p class="pf-surtitre"><span>{ESC(annonce['localite'])}</span><span>{ESC(annonce['categorie'])}</span></p>
<h2 class="pf-titre">{ESC(annonce['titre'])}</h2>
{chiffres(annonce)}
<div class="pf-bas"><span class="pf-prix">{ESC(annonce['prix'])}</span><span class="pf-voir">Voir le bien</span></div>
</div>
</a>
</article>"""


def contact(courtier):
    """Le bandeau de contact, sous les cartes : la page Contact est retirée."""
    tel = "".join(c for c in courtier["telephone"] if c.isdigit() or c == "+")
    return f"""
<section class="pf-contact" id="contact" aria-label="Contact">
<div class="pf-contact-dedans">
<div class="pf-contact-nom"><p class="pf-contact-titre">{ESC(courtier['nom'])}</p><p class="pf-contact-fonction">{ESC(courtier['fonction'])}</p></div>
<div class="pf-contact-liens"><a href="mailto:{ESC(courtier['email'])}">{ESC(courtier['email'])}</a><a href="tel:{tel}">{ESC(courtier['telephone'])}</a></div>
</div>
</section>"""


def portefeuille(annonces, courtier):
    """Le contenu de l'accueil, entre l'en-tête et le pied de page."""
    biens = [a for a in annonces if a.get("photos")]
    compte = {d: sum(1 for a in biens if destination(a) == d) for d, _ in DESTINATIONS}
    mot = "bien" if len(biens) == 1 else "biens"
    filtres = [f'<button type="button" class="pf-filtre" data-dest="tous" aria-pressed="true"><span>Tous</span> <span class="pf-compte">{len(biens)}</span></button>']
    filtres += [f'<button type="button" class="pf-filtre" data-dest="{d}" aria-pressed="false"><span>{nom}</span> <span class="pf-compte">{compte[d]}</span></button>'
                for d, nom in DESTINATIONS if compte[d]]
    return f"""
<main class="pf-page">
<section class="pf-tete">
<h1 class="pf-h1"><span>Le portefeuille,</span> <em><span class="pf-nombre">{len(biens)}</span> <span>{mot}</span></em></h1>
</section>
<section class="pf-filtres" aria-label="Filtres">
<div class="pf-filtres-dedans">
<div class="pf-groupe" role="group" aria-label="Destination">{''.join(filtres)}</div>
<div class="pf-groupe pf-transactions" role="group" aria-label="Transaction"><button type="button" class="pf-tx" data-tx="tous" aria-pressed="true">Tout</button><button type="button" class="pf-tx" data-tx="vente" aria-pressed="false">À vendre</button><button type="button" class="pf-tx" data-tx="location" aria-pressed="false">À louer</button></div>
</div>
</section>
<section class="pf-liste">
<p class="pf-resultat" aria-live="polite"><span class="pf-nombre">{len(biens)}</span> <span class="pf-mot">{mot}</span></p>
<div class="pf-grille">{''.join(carte(a) for a in biens)}
</div>
</section>
{contact(courtier)}
</main>"""


def lie_feuille_et_script(soup):
    """La feuille du portefeuille après celle des titres, son script en fin de page."""
    if not soup.find("link", href=FEUILLE):
        apres = soup.find("link", href="css/myproperties-titres.css")
        lien = soup.new_tag("link", rel="stylesheet", type="text/css", href=FEUILLE)
        if apres:
            apres.insert_after(lien)
        else:
            soup.head.append(lien)
    if not soup.find("script", src=SCRIPT):
        soup.body.append(soup.new_tag("script", src=SCRIPT, defer=""))


# ── 3. La fenêtre de connexion ────────────────────────────────────

CROIX = ('<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" '
         'stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>')
COCHE = ('<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#0c1836" stroke-width="1.4" '
         'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle>'
         '<path d="M7.5 12.5l3 3 6-6.5"></path></svg>')


def fenetre_connexion(prefixe):
    """Le bouton « Login » ouvre cette fenêtre (js/myproperties-connexion.js).

    Demande de Julien, 12.11.2026 : l'adresse et le mot de passe sur le site
    même, « Connexion en cours » pendant la vérification, puis la
    confirmation d'être connecté. Tous les textes sont dans la page, pour que
    le miroir anglais les traduise ; le script ne fait que montrer l'un ou
    l'autre. Sans JavaScript, le lien mène à /gestion/connexion, la même
    connexion sur sa propre page.
    """
    return f"""<dialog class="cx" id="connexion" aria-labelledby="cx-titre">
<div class="cx-boite">
<button class="cx-fermer" type="button" aria-label="Fermer" data-cx-fermer="">{CROIX}</button>
<img class="cx-logo" src="{prefixe}{LOGO_CLAIR}" alt="Four Seasons Properties"/>
<div class="cx-etat" data-cx-etat="formulaire">
<h2 class="cx-titre" id="cx-titre">Login</h2>
<p class="cx-alerte" data-cx-erreur="identifiants" role="alert" hidden="">Adresse ou mot de passe incorrect.</p>
<p class="cx-alerte" data-cx-erreur="reseau" role="alert" hidden="">La connexion n’a pas abouti. Réessayez.</p>
<form class="cx-form" method="post" action="/gestion/connexion">
<label class="cx-label" for="cx-email">Adresse e-mail</label>
<input class="cx-champ" id="cx-email" name="email" type="email" autocomplete="username" required=""/>
<label class="cx-label" for="cx-pass">Mot de passe</label>
<input class="cx-champ" id="cx-pass" name="pass" type="password" autocomplete="current-password" required=""/>
<button class="cx-bouton" type="submit"><span data-cx-repos="">Se connecter</span><span data-cx-cours="" hidden="">Connexion en cours…</span></button>
</form>
</div>
<div class="cx-etat cx-etat-ok" data-cx-etat="connecte" hidden="">
{COCHE}
<h2 class="cx-titre">Vous êtes connecté</h2>
<p class="cx-texte" data-cx-ouverture="" hidden="">Ouverture de la gestion…</p>
<a class="cx-bouton" href="/gestion/" data-cx-gestion="">Ouvrir la gestion</a>
<form class="cx-sortie" method="post" action="/gestion/deconnexion"><button class="cx-lien" type="submit">Se déconnecter</button></form>
</div>
</div>
</dialog>"""


def pose_connexion(soup, relatif):
    """La fenêtre, sa feuille et son script, refaits à chaque passage."""
    prefixe = "../" * relatif.count("/")
    for ancienne in soup.select("dialog#connexion"):
        ancienne.decompose()
    soup.body.append(BeautifulSoup(fenetre_connexion(prefixe), "html.parser"))
    feuille = prefixe + FEUILLE_CONNEXION
    if not soup.find("link", href=feuille):
        apres = soup.find("link", href=prefixe + "css/myproperties-titres.css")
        lien = soup.new_tag("link", rel="stylesheet", type="text/css", href=feuille)
        if apres:
            apres.insert_after(lien)
        else:
            soup.head.append(lien)
    script = prefixe + SCRIPT_CONNEXION
    if not soup.find("script", src=script):
        soup.body.append(soup.new_tag("script", src=script, defer=""))


def construis_accueil(index_html, page404_html, annonces, courtier):
    soup = BeautifulSoup(index_html, "html.parser")
    modele = BeautifulSoup(page404_html, "html.parser")
    simplifie_habillage(modele, "404.html")
    enveloppe = soup.select_one(".page-wrapper")
    if enveloppe is None:
        sys.exit("index.html : .page-wrapper introuvable, le gabarit a changé")
    entete = modele.select_one(".header-wrapper")
    pied = modele.select_one("footer.footer-wrapper")
    if entete is None or pied is None:
        sys.exit("404.html : en-tête ou pied de page introuvable")
    enveloppe.clear()
    enveloppe.append(copy.copy(entete))
    enveloppe.append(BeautifulSoup(portefeuille(annonces, courtier), "html.parser"))
    enveloppe.append(copy.copy(pied))
    # La bascule du modèle désignait la 404 anglaise : myproperties-langues.py
    # refait celle de l'accueil juste après.
    for nav in enveloppe.select("nav.langue"):
        nav.decompose()
    lie_feuille_et_script(soup)
    pose_connexion(soup, "index.html")
    return str(soup)


def main():
    objets = json.load(open(os.path.join(CONFIG, "myproperties-objets.json"), encoding="utf-8"))
    annonces = objets["annonces"]
    courtier = next(c for c in objets["courtiers"] if c["slug"] == COURTIER)
    modifiees = 0
    for relatif in gardees():
        if relatif == "index.html":
            continue
        chemin = os.path.join(ROOT, relatif)
        source = open(chemin, encoding="utf-8").read()
        soup = BeautifulSoup(source, "html.parser")
        simplifie_habillage(soup, relatif)
        remplit_demande(soup)
        pose_connexion(soup, relatif)
        produit = str(soup)
        if produit != source:
            modifiees += 1
            if not DRY:
                open(chemin, "w", encoding="utf-8").write(produit)
    print(f"{'[dry-run] ' if DRY else ''}habillage simplifié sur {modifiees} page(s) gardée(s)")

    chemin = os.path.join(ROOT, "index.html")
    source = open(chemin, encoding="utf-8").read()
    produit = construis_accueil(source, open(os.path.join(ROOT, "404.html"), encoding="utf-8").read(),
                                annonces, courtier)
    if produit != source and not DRY:
        open(chemin, "w", encoding="utf-8").write(produit)
    publics = sum(1 for a in annonces if a.get("photos"))
    print(f"{'[dry-run] ' if DRY else ''}portefeuille : index.html, {publics} cartes "
          f"({'refait' if produit != source else 'inchangé'})")


if __name__ == "__main__":
    main()
