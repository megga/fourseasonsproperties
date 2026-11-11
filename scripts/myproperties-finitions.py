#!/usr/bin/env python3
"""Finitions du clone Houz, après scrape.py, localize.py, myproperties-selection.py et
detemplatize.py.

Ce que la chaîne d'outils ne couvre pas :

1. Une URL du CDN Webflow survit dans les gabarits de collection
   (<script type="text/x-wf-template">), où le HTML est percent-encodé :
   localize.py cherche des URL en clair et passe donc à côté. Sept fiches bien
   appellent encore cdn.prod.website-files.com au moment où le runtime CMS
   reclone un élément.
2. data-wf-domain et data-wf-status sur <html> : les deux déclencheurs du badge
   « Made in Webflow ». detemplatize.py se contente de le masquer en CSS, mais
   le runtime le construit quand même et va chercher ses deux images sur un CDN
   Webflow — visible dans l'onglet Réseau. On retire donc la cause.
   Le module « brand » lit d'abord data-wf-status, et ne regarde data-wf-domain
   qu'ensuite : retirer le domaine seul ne suffisait pas. data-wf-status
   n'apparaît nulle part ailleurs dans le runtime.
3. Le <link rel="preconnect"> vers le CDN Webflow : plus rien n'y est chargé
   depuis localize.py, l'indice réseau ne sert donc qu'à annoncer l'origine du
   template. Les preconnect vers Google Fonts restent, eux : les polices sont
   toujours distantes.
4. Les titres, les adresses e-mail, le crédit « Designed by » et les href vides :
   voir les constantes plus bas, chacune porte le détail de ce qu'elle répare.
5. Les dossiers vidés par la sélection restent sur le disque : os.remove ne
   supprime pas le répertoire qui devient vide.
6. Le bloc d'inscription du pied de page, resté au faux latin du gabarit sur
   toutes les pages : son titre a été traduit, son corps non.

Usage : python3 scripts/myproperties-finitions.py templates/myproperties [--dry-run]

La chaîne complète, rejouable depuis le scrape brut (commit e60ae6e2) :

    git checkout e60ae6e2 -- templates/myproperties
    python3 scripts/myproperties-selection.py templates/myproperties
    python3 scripts/webflow-clone/detemplatize.py \
        --src templates/myproperties --dst /tmp/houz --old-brand "Houz X" \
        --new-brand "Four Seasons Properties" --old-slug myproperties-x \
        --new-slug myproperties --domain fourseasonsproperties.ch
    rm -rf templates/myproperties && cp -r /tmp/houz templates/myproperties
    python3 scripts/myproperties-finitions.py templates/myproperties
    python3 scripts/myproperties-panier.py templates/myproperties
    python3 scripts/myproperties-logo.py templates/myproperties
    python3 scripts/myproperties-liens.py templates/myproperties
    python3 scripts/myproperties-canonical.py templates/myproperties

myproperties-panier.py retire le panier, l'achat et la caisse : le module « commerce »
du runtime démarrait à la seule vue du bloc panier et émettait un POST vers
/.wf_graphql/csrf sur chaque page.

myproperties-liens.py retire l'extension .html des liens internes : le dossier ne se sert
alors plus qu'avec un hébergeur qui résout les URL sans extension. En local,
scripts/myproperties-serve.py fait ce travail.

Le domaine et le slug diffèrent à dessein : le slug nomme les fichiers
(myproperties.c23b11dc7.css), le domaine sert les adresses (@fourseasonsproperties.ch).
"""
import os, re, sys
from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv

# L'unique URL CDN encodée qui subsiste, et le fichier local correspondant tel
# que detemplatize.py l'a renommé (le suffixe de marque en moins).
CDN_ENC = ("https%3A%2F%2Fcdn.prod.website-files.com%2F65c63d86d1cc1805973df140%2F"
           "65cd2184384ecbd7f79b6b72_65c67b9405d3b180e9c6ee16_"
           "property-gallery-two-image-myproperties-x-webflow-template.jpeg")
LOCAL_ENC = ("..%2Fimages%2F65cd2184384ecbd7f79b6b72_65c67b9405d3b180e9c6ee16_"
             "property-gallery-two-image.jpeg")
# Les gabarits concernés vivent tous dans property/, donc à une profondeur de 1 :
# « ..%2Fimages%2F » les ramène bien à la racine.
DEPTH = "property/"

WF_DOMAIN = re.compile(r'\s*data-wf-(?:domain|status)="[^"]*"')
WF_PRECONNECT = re.compile(
    r'<link[^>]*href="https://cdn\.prod\.website-files\.com"[^>]*/?>')

SLUG = "myproperties"          # identifiant : nom de la feuille de style
DOMAIN = "fourseasonsproperties.ch"     # domaine des adresses e-mail
# La feuille de style garde « houztemplate.webflow. » : detemplatize.py attend
# le slug de la marque (myproperties-x) là où le fichier porte celui du sous-domaine.
CSS_OLD = "houztemplate.webflow."
# brixagency.com n'est pas dans la liste de detemplatize.py, qui ne neutralise
# que brixtemplates.com et webflow.com.
AGENCY = re.compile(r'href="https?://(?:www\.)?brixagency\.com/?"')
# detemplatize.py écrase TOUS les mailto par une adresse unique, mais ne touche
# pas au texte affiché : on lisait « johncarter@houz.com » en cliquant vers
# « hello@fourseasonsproperties.ch ». On rétablit chaque adresse, domaine échangé.
MAIL = re.compile(r'\b([\w.+-]+)@houz\.com\b')
# Les titres gardaient le nom de variante du catalogue, devenu faux une fois la
# sélection faite : « Home V1 » sur la page qui EST l'accueil, « Blog V3 » sur le
# seul blog, « Contact V1 » sur le seul contact. Le tiret dans le motif borne le
# remplacement au titre (« Blog V3 - Four Seasons Properties ») : title, og et twitter.
VARIANT_TITLES = {"index.html": ("Home V1", "Home"),
                  "blog.html": ("Blog V3", "Blog"),
                  "contact.html": ("Contact V1", "Contact")}
# « Copyright © X | Designed by BRIX Templates - Powered by Webflow » : les deux
# crédits étaient des liens, detemplatize.py en a vidé le texte et laissé deux
# <a> creux derrière un « | Designed by » qui ne désigne plus personne.
CREDIT = re.compile(r"\s*[|·-]?\s*Designed by\s*$")
# Sur les pages racine le logo porte href="" — hérité du scrape, et fabriqué par
# myproperties-selection.py sur index.html, dont le « ../ » d'origine s'est vidé en
# remontant à la racine. Un href vide recharge la page au lieu de rentrer.
EMPTY_HREF = 'href=""'
# Les titres finissaient en « - Ecommerce website » : ce qu'il reste de
# « - Webflow Ecommerce website template » une fois les jetons Webflow et
# template retirés par le scrub. Présent dans title, og:title et twitter:title.
TITLE_SUFFIX = re.compile(r"\s*[-|·]\s*Ecommerce website\s*$")
# Même origine que le suffixe ci-dessus, mais en plein corps de texte : le scrub
# a retiré « Webflow » et « Template » de « Houz X Ecommerce Template » et laissé
# « Ecommerce » seul, qui ne désigne plus rien. Les deux phrases enjambent une
# balise, d'où un remplacement sur le HTML sérialisé plutôt que par nœud.
ECOMMERCE = [
    ("All images used in the <strong>Four Seasons Properties</strong> Ecommerce are licensed",
     "All images used in <strong>Four Seasons Properties</strong> are licensed"),
    ("Initial Four Seasons Properties Ecommerce", "Initial Four Seasons Properties"),
]

# Le bloc d'inscription du pied de page, sur les 83 pages du site. Son titre a
# été traduit avec le reste du châssis, son corps est resté au faux latin du
# gabarit — et comme il ne commence pas par « Lorem », les relectures qui
# cherchaient cette amorce l'ont laissé passer. Le <span class="text-no-wrap">
# est une astuce de mise en page du gabarit : il garde les derniers mots
# ensemble en fin de ligne, on le conserve donc, sur des mots qui le méritent.
PIED = [
    ("Orci est morbi in id lacus fermentum \xa0auctor fames convallis dignissim "
     "aliquet fames massa netus <span class=\"text-no-wrap\">in mi consequat."
     "</span>",
     "Recevez nos nouvelles adresses avant leur mise en ligne, ainsi que nos "
     "analyses du <span class=\"text-no-wrap\">marché suisse.</span>"),
]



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


def pages_du_site(racine="."):
    """Les pages du site, la descendance des dossiers autonomes exceptée."""
    trouvees = []
    for dossier, sous, fichiers in os.walk(racine):
        if autonome(dossier):
            sous[:] = []
            continue
        trouvees += [
            os.path.relpath(os.path.join(dossier, f), racine).replace("\\", "/")
            for f in fichiers if f.endswith(".html")]
    return trouvees

def rel_home(page):
    """Chemin vers index.html depuis `page`."""
    return "../" * page.lstrip("./").count("/") + "index.html"


def main():
    os.chdir(ROOT)
    pages = pages_du_site()

    # la feuille de style porte encore le sous-domaine du template
    css_ren = {}
    for f in os.listdir("css"):
        if f.startswith(CSS_OLD):
            nf = SLUG + "." + f[len(CSS_OLD):]
            if not DRY:
                os.rename(os.path.join("css", f), os.path.join("css", nf))
            css_ren[f] = nf
    print(f"Feuille de style renommée : {css_ren or 'aucune'}")

    cdn = dom = pre = agency = mails = credit = empt = titles = ecom = pied = 0
    for p in pages:
        html = open(p, encoding="utf-8").read()
        out = html
        for old, new in ECOMMERCE:
            if old in out:
                out = out.replace(old, new)
                ecom += 1
        for old, new in PIED:
            if old in out:
                out = out.replace(old, new)
                pied += 1
        for old, new in css_ren.items():
            out = out.replace(old, new)
        n = len(AGENCY.findall(out))
        if n:
            out = AGENCY.sub('href="#"', out)
            agency += n
        if CDN_ENC in out:
            if not p.startswith(DEPTH):
                print(f"  !! {p} : hors de {DEPTH}, profondeur incertaine, ignoré")
            else:
                out = out.replace(CDN_ENC, LOCAL_ENC)
                cdn += 1
        n = len(WF_DOMAIN.findall(out))
        if n:
            out = WF_DOMAIN.sub("", out)
            dom += n
        n = len(WF_PRECONNECT.findall(out))
        if n:
            out = WF_PRECONNECT.sub("", out)
            pre += n
        variant = VARIANT_TITLES.get(p.lstrip("./"))
        if variant:
            out = out.replace(variant[0] + " -", variant[1] + " -")

        if ("@houz.com" in out or "Designed by" in out or EMPTY_HREF in out
                or "Ecommerce website" in out):
            soup = BeautifulSoup(out, "html.parser")

            if soup.title and soup.title.string:
                nt = TITLE_SUFFIX.sub("", soup.title.string)
                if nt != soup.title.string:
                    soup.title.string = nt
                    titles += 1
            for m in soup.find_all("meta", content=True):
                if TITLE_SUFFIX.search(m["content"]):
                    m["content"] = TITLE_SUFFIX.sub("", m["content"])
                    titles += 1

            for a in soup.find_all("a", href=True):
                if a["href"].startswith("mailto:"):
                    m = MAIL.search(a.get_text())
                    if m:                   # le lien retrouve l'adresse qu'il affiche
                        a["href"] = f"mailto:{m.group(1)}@{DOMAIN}"
                        mails += 1
                elif a["href"] == "":       # le logo doit ramener à l'accueil
                    a["href"] = rel_home(p)
                    empt += 1

            for t in soup.find_all(string=re.compile(r"Copyright ©")):
                for sib in list(t.parent.find_all("a")):
                    if not sib.get_text(strip=True):
                        sib.decompose()     # les deux crédits vidés de leur texte
                new = CREDIT.sub("", str(t))
                if new != str(t):
                    t.replace_with(new)
                    credit += 1

            out = MAIL.sub(rf"\1@{DOMAIN}", str(soup))

        if out != html and not DRY:
            open(p, "w", encoding="utf-8").write(out)
    print(f"URL CDN encodées réparées : {cdn} | data-wf-domain retirés : {dom} | "
          f"preconnect Webflow retirés : {pre}")
    print(f"Liens brixagency neutralisés : {agency} | adresses e-mail rendues à "
          f"leur destinataire : {mails}")
    print(f"Crédits « Designed by » orphelins retirés : {credit} | "
          f"liens vides ramenés à l'accueil : {empt}")
    print(f"Suffixe « - Ecommerce website » retiré : {titles} champs | "
          f"« Ecommerce » orphelins dans le corps : {ecom}\n"
          f"Bloc d'inscription du pied de page réécrit : {pied}")

    # dossiers vidés par la sélection
    empty = [d for d, sub, fs in os.walk(".", topdown=False)
             if d != "." and not fs and not sub]
    if not DRY:
        for d in empty:
            os.rmdir(d)
    print(f"Dossiers vides supprimés : {len(empty)}" +
          (f" ({', '.join(x.lstrip('./') for x in empty)})" if empty else ""))


if __name__ == "__main__":
    main()
