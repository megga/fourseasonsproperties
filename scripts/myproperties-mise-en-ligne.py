#!/usr/bin/env python3
"""La mise en ligne : le dossier déployé ne garde aucune trace du gabarit d'origine.

Demande de Julien, 12.11.2026 : « débranche-moi des choses de Webflow, il faut
qu'il n'y ait plus aucune trace ». Le site est né d'un gabarit Webflow ; la
chaîne de génération travaille encore sur cette structure (classes, attributs,
moteur), et le dépôt la garde. C'est au déploiement, sur la copie qui part en
ligne (_site), que ce script la retire :

  - le moteur du gabarit (js/runtime.js) et jQuery, remplacés par
    js/myproperties-site.js (galerie photo, demande d'information) ;
  - les attributs du gabarit (data-wf-*, data-w-id, data-animation…) et les
    styles de départ de ses animations (sans eux, ces blocs resteraient
    invisibles) ;
  - ses noms : les classes « w-… » deviennent « fs-… », ses identifiants
    d'éléments « w-node-… » deviennent courts, dans les pages et la feuille de
    style ; la police d'icônes est renommée ;
  - ses fichiers : images et fontes dont le nom commence par un identifiant
    d'export (24 caractères) sont renommées, les images rangées sous
    images/charte/ (que _worker.js laisse passer, comme l'habillage) ;
  - ses scripts en ligne et ses règles propres (badge, promotion) ;
  - le formulaire de demande d'information, qui partait chez l'hébergeur
    d'origine : il poste désormais sur /api/demande, le site lui-même.

Il écrit enfin rendu/deploiement.mjs : l'empreinte du code du rendu (rendu/,
ce fichier excepté), qui entre dans la clé du cache et l'ETag des pages
fabriquées depuis D1 (rendu/servir.mjs). Une correction du rendu change
l'empreinte, et l'ancienne page n'est plus servie.

Puis il vérifie, et s'arrête en erreur au moindre écart : aucun mot du
gabarit d'origine dans les fichiers servis, aucun attribut ni classe ni nom
de fichier hérité, et aucune référence locale qui ne mène nulle part.

Usage : python3 scripts/myproperties-mise-en-ligne.py _site
        python3 scripts/myproperties-mise-en-ligne.py _site --verifier   (contrôle seul)
"""
import hashlib
import json
import os
import re
import sys
from urllib.parse import unquote

from bs4 import BeautifulSoup

DOSSIER = next((a for a in sys.argv[1:] if not a.startswith("-")), "_site")
CONTROLE_SEUL = "--verifier" in sys.argv
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# L'application de gestion et le rendu n'ont rien du gabarit : ils sont contrôlés, pas transformés. Le rendu part
# tel que la garde du rendu (tests/rendu-identique.test.mjs) l'a essayé.
EXCLUS = ("gestion", "rendu")
DEPLOIEMENT = "rendu/deploiement.mjs"
TEXTES = (".html", ".css", ".js", ".mjs", ".xml", ".txt", ".json", ".svg", ".webmanifest")
NOM = "web" + "flow"  # le mot cherché, écrit en deux morceaux pour que ce fichier ne le porte pas d'un bloc
IDENTIFIANT = re.compile(r"[0-9a-f]{24}_")
ATTRIBUTS_RETIRES = {"data-animation", "data-collapse", "data-duration", "data-easing", "data-easing2",
                     "data-delay", "data-hover", "data-node-type", "data-name", "data-ix"}
FEUILLE_GABARIT = "css/myproperties.c23b11dc7.css"
FEUILLE = "css/myproperties.css"


def fichiers(extensions=None):
    for dossier, sous, noms in os.walk(DOSSIER):
        for nom in sorted(noms):
            if extensions is None or nom.endswith(extensions):
                yield os.path.join(dossier, nom)


def relatif(chemin):
    return os.path.relpath(chemin, DOSSIER).replace(os.sep, "/")


def exclu(chemin):
    return relatif(chemin).split("/")[0] in EXCLUS


def empreinte_du_rendu():
    """Douze signes hexadécimaux du SHA-256 des fichiers de rendu/ (chemins et contenus), deploiement.mjs excepté."""
    h = hashlib.sha256()
    for chemin in sorted(fichiers(), key=relatif):
        r = relatif(chemin)
        if r.split("/")[0] != "rendu" or r == DEPLOIEMENT:
            continue
        h.update(r.encode("utf-8") + b"\0" + open(chemin, "rb").read() + b"\0")
    return h.hexdigest()[:12]


def ecrit_deploiement():
    """rendu/deploiement.mjs, avec l'empreinte du code du rendu (rendu/servir.mjs, empreinteDe)."""
    if not os.path.isdir(os.path.join(DOSSIER, "rendu")):
        return None
    valeur = empreinte_du_rendu()
    with open(os.path.join(DOSSIER, DEPLOIEMENT), "w", encoding="utf-8") as f:
        f.write("// Écrit par scripts/myproperties-mise-en-ligne.py : l'empreinte du code du rendu (rendu/, ce fichier excepté).\n"
                f'export const CODE_DU_RENDU = "{valeur}";\n')
    return valeur


# ── 1. Les fichiers à identifiant d'export ────────────────────────

def renomme_fichiers():
    """images/<id>_x.svg → images/charte/x.svg ; fonts/<id>_x.woff → fonts/x.woff."""
    table = {}
    for base, cible in (("images", "images/charte"), ("fonts", "fonts")):
        dossier = os.path.join(DOSSIER, base)
        if not os.path.isdir(dossier):
            continue
        os.makedirs(os.path.join(DOSSIER, cible), exist_ok=True)
        for nom in sorted(os.listdir(dossier)):
            if not IDENTIFIANT.match(nom):
                continue
            # Certains noms en portent deux à la suite (« <id>_<id>_nom.jpeg »).
            propre = nom
            while IDENTIFIANT.match(propre):
                propre = propre[25:]
            nouveau, n = propre, 2
            while os.path.exists(os.path.join(DOSSIER, cible, nouveau)) or f"{cible}/{nouveau}" in table.values():
                racine, ext = os.path.splitext(propre)
                nouveau, n = f"{racine}-{n}{ext}", n + 1
            os.rename(os.path.join(dossier, nom), os.path.join(DOSSIER, cible, nouveau))
            table[f"{base}/{nom}"] = f"{cible}/{nouveau}"
    return table


def remplace_chemins(texte, table):
    """Chaque mention d'un fichier renommé, quel que soit le préfixe qui la précède."""
    def un(m):
        dossier, nom = m.group(1), m.group(2)
        cle = f"{dossier}/{unquote(nom)}"
        return table.get(cle, m.group(0))
    return re.sub(r"(images|fonts)/([0-9a-f]{24}_[^\"'()\s?#,]+)", un, texte)


# ── 2. La feuille de style ────────────────────────────────────────

def blocs(css):
    """Découpe une feuille en (sélecteur, corps) de premier niveau, accolades équilibrées."""
    i, n = 0, len(css)
    while i < n:
        ouverture = css.find("{", i)
        if ouverture < 0:
            break
        profondeur, j = 1, ouverture + 1
        while j < n and profondeur:
            profondeur += {"{": 1, "}": -1}.get(css[j], 0)
            j += 1
        yield css[i:ouverture].strip(), css[ouverture + 1:j - 1]
        i = j


INDESIRABLES = re.compile(r"w-mod-|data-w-|data-wf|" + NOM, re.I)


def nettoie_css(css, noeuds):
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    sortie = []
    for selecteur, corps in blocs(css):
        if selecteur.startswith("@"):
            if selecteur.startswith(("@media", "@supports", "@layer", "@container")):
                corps = nettoie_css(corps, noeuds)
                if corps.strip():
                    sortie.append(f"{selecteur} {{\n{corps}\n}}")
            else:
                sortie.append(f"{selecteur} {{{corps}}}")
            continue
        gardes = [s for s in (x.strip() for x in selecteur.split(",")) if s and not INDESIRABLES.search(s)]
        if gardes:
            sortie.append(f"{', '.join(gardes)} {{{corps}}}")
    css = "\n".join(sortie)
    css = re.sub(r"#w-node-([A-Za-z0-9_-]+)", lambda m: "#" + noeuds.setdefault("w-node-" + m.group(1), f"fs-g{len(noeuds) + 1}"), css)
    css = re.sub(r"(?<![\w-])\.w-", ".fs-", css)
    css = re.sub(r'(\[class[\^*$|~]?=["\']\s?)w-', r"\1fs-", css)
    css = re.sub(NOM + r"-icons", "fs-icones", css, flags=re.I)
    return css


# ── 3. Les pages ──────────────────────────────────────────────────

def styles_de_depart(style, anime):
    """Retire les états de départ des animations du moteur retiré.

    Sur un élément animé (data-w-id), toute opacité ou transformation posée en
    ligne ; ailleurs, l'opacité nulle et les transformations d'entrée
    (translate3d, scale3d, rotate), que le moteur posait aussi par classe,
    sur l'enveloppe de la page entre autres. Sans lui, ces blocs resteraient
    invisibles ou décalés.
    """
    def depart(d):
        if anime:
            return re.match(r"\s*(-\w+-)?(opacity|transform)\s*:", d)
        return (re.match(r"\s*opacity\s*:\s*0(\.0+)?\s*$", d)
                or re.match(r"\s*(-\w+-)?transform\s*:.*(translate3d|scale3d|rotate)", d))
    return ";".join(d for d in style.split(";") if d.strip() and not depart(d))


def nettoie_page(html, noeuds, page):
    soup = BeautifulSoup(html, "html.parser")
    # Les pages anglaises sont la copie des françaises : une adresse relative
    # vaut depuis la page française. On la rend absolue.
    francaise = page[3:] if page.startswith("en/") else page
    for el in soup.find_all(True):
        anime = el.has_attr("data-w-id")
        for a in list(el.attrs):
            if a.startswith(("data-wf", "data-w-")) or a in ATTRIBUTS_RETIRES:
                del el[a]
            elif a == "data-wait":
                el["data-attente"] = el[a]
                del el[a]
        if el.get("style"):
            reste = styles_de_depart(el["style"], anime)
            if reste:
                el["style"] = reste
            else:
                del el["style"]
        if el.get("class"):
            el["class"] = ["fs-" + c[2:] if c.startswith("w-") else c for c in el["class"]]
        ident = el.get("id")
        if isinstance(ident, str) and ident.startswith("w-node-"):
            if ident in noeuds:
                el["id"] = noeuds[ident]
            else:
                del el["id"]
        for cle in ("id", "name"):
            v = el.get(cle)
            if isinstance(v, str) and v.startswith("wf-form-"):
                el[cle] = "demande"
            elif isinstance(v, str) and v == "email-form":
                el[cle] = "acces"

    # La galerie : le lien porte la photo, le groupe dans data-galerie.
    for script in soup.select("script.fs-json"):
        lien = script.find_parent("a")
        try:
            donnees = json.loads(script.string or "{}")
            url = donnees["items"][0]["url"]
        except (ValueError, KeyError, IndexError):
            url = None
        if lien is not None and url:
            if not url.startswith(("/", "http:", "https:")):
                url = "/" + os.path.normpath(os.path.join(os.path.dirname(francaise), url)).replace(os.sep, "/")
            lien["href"] = url
            lien["data-galerie"] = donnees.get("group") or "galerie"
        script.decompose()

    # Les scripts du gabarit.
    for script in soup.find_all("script"):
        src = script.get("src") or ""
        texte = script.string or ""
        if src.endswith("jquery-3.5.1.min.js"):
            script.decompose()
        elif src.endswith("runtime.js"):
            script["src"] = src[: -len("runtime.js")] + "myproperties-site.js"
            script["defer"] = ""
            for a in ("type", "crossorigin", "integrity"):
                if script.has_attr(a):
                    del script[a]
        elif not src and ("w-mod-" in texte or "_handlePasswordPageOnload" in texte):
            script.decompose()

    # La feuille de style, sous son nom neutre.
    for lien in soup.find_all("link", href=True):
        if lien["href"].endswith(FEUILLE_GABARIT.split("/")[1]):
            lien["href"] = lien["href"][: -len(FEUILLE_GABARIT.split("/")[1])] + FEUILLE.split("/")[1]

    # La demande d'information poste au site.
    for formulaire in soup.find_all("form"):
        if formulaire.get("id") == "demande":
            formulaire["action"] = "/api/demande"
            formulaire["method"] = "post"
    return str(soup)


# ── 4. La vérification ────────────────────────────────────────────

PHOTOS_R2 = None
ROUTES = {"gestion", "gestion/", "gestion/connexion", "gestion/deconnexion", "__acces", "api/demande"}


def existe(cible):
    global PHOTOS_R2
    if PHOTOS_R2 is None:
        chemin = os.path.join(RACINE, "tests", "reference", "donnees", "myproperties-photos-r2.txt")
        PHOTOS_R2 = set()
        if os.path.exists(chemin):
            for ligne in open(chemin, encoding="utf-8"):
                l = ligne.strip()
                if l and not l.startswith("#"):
                    PHOTOS_R2.add(l if l.startswith(("documents/", "videos/")) else "images/" + l)
    plein = os.path.join(DOSSIER, cible)
    return (cible in ROUTES or cible in PHOTOS_R2 or os.path.isfile(plein) or os.path.isfile(plein + ".html")
            or os.path.isfile(os.path.join(plein, "index.html")))


def cible(page, ref):
    ref = ref.strip()
    if not ref or ref.startswith(("http:", "https:", "//", "mailto:", "tel:", "#", "data:", "javascript:")):
        return None
    ref = unquote(ref.split("#")[0].split("?")[0])
    if not ref:
        return None
    if ref.startswith("/"):
        return ref.lstrip("/")
    return os.path.normpath(os.path.join(os.path.dirname(page), ref)).replace(os.sep, "/")


def verifie():
    fautes = []
    for chemin in fichiers():
        r = relatif(chemin)
        if IDENTIFIANT.match(os.path.basename(chemin)):
            fautes.append(f"nom de fichier à identifiant : {r}")
        if r in ("js/runtime.js", "js/jquery-3.5.1.min.js", FEUILLE_GABARIT):
            fautes.append(f"fichier du gabarit encore là : {r}")
        if not chemin.endswith(TEXTES):
            continue
        texte = open(chemin, encoding="utf-8", errors="replace").read()
        if re.search(NOM, texte, re.I):
            fautes.append(f"le mot du gabarit d'origine dans {r}")
        if re.search(r"%WF_|\.wf_auth", texte):
            fautes.append(f"un jeton du gabarit d'origine dans {r}")
        if IDENTIFIANT.search(texte) and not r.endswith("_worker.js"):
            fautes.append(f"référence à un fichier à identifiant dans {r}")
        if chemin.endswith(".css"):
            for m in re.finditer(r"url\(\s*['\"]?([^'\")]+)['\"]?\s*\)", texte):
                c = cible(r, m.group(1))
                if c and not existe(c):
                    fautes.append(f"{r} → {m.group(1)} introuvable")
        if chemin.endswith(".html") and not exclu(chemin):
            soup = BeautifulSoup(texte, "html.parser")
            for el in soup.find_all(True):
                if re.search(r"(^|;)\s*opacity\s*:\s*0(\.0+)?\s*(;|$)", el.get("style") or ""):
                    fautes.append(f"{r} : bloc invisible ({' '.join(el.get('class') or []) or el.name})")
                for a in el.attrs:
                    if a.startswith(("data-wf", "data-w-")) or a in ATTRIBUTS_RETIRES or a == "data-wait":
                        fautes.append(f"{r} : attribut {a}")
                if any(c.startswith("w-") for c in el.get("class") or []):
                    fautes.append(f"{r} : classe {' '.join(el.get('class'))}")
                if str(el.get("id", "")).startswith(("w-node-", "wf-")):
                    fautes.append(f"{r} : identifiant {el.get('id')}")
            for balise, attribut in (("a", "href"), ("link", "href"), ("img", "src"), ("script", "src"), ("source", "src")):
                for el in soup.find_all(balise):
                    c = cible(r, el.get(attribut) or "")
                    if c and not existe(c):
                        fautes.append(f"{r} → {el.get(attribut)} introuvable")
            for el in soup.find_all(srcset=True):
                for morceau in el["srcset"].split(","):
                    c = cible(r, morceau.strip().split(" ")[0])
                    if c and not existe(c):
                        fautes.append(f"{r} → {morceau.strip()} introuvable")
            for formulaire in soup.find_all("form"):
                if formulaire.get("action") not in ("/api/demande", "/__acces", "/gestion/connexion", "/gestion/deconnexion"):
                    fautes.append(f"{r} : formulaire sans destination du site ({formulaire.get('action')})")
    return fautes


def main():
    if not os.path.isdir(DOSSIER):
        sys.exit(f"{DOSSIER} introuvable")
    if not CONTROLE_SEUL:
        table = renomme_fichiers()
        noeuds = {}
        gabarit = os.path.join(DOSSIER, FEUILLE_GABARIT)
        if os.path.exists(gabarit):
            os.rename(gabarit, os.path.join(DOSSIER, FEUILLE))
        for chemin in fichiers(".css"):
            css = open(chemin, encoding="utf-8").read()
            open(chemin, "w", encoding="utf-8").write(remplace_chemins(nettoie_css(css, noeuds), table))
        pages = 0
        for chemin in fichiers(".html"):
            html = open(chemin, encoding="utf-8").read()
            if exclu(chemin):
                # L'application de gestion : seulement les chemins des fichiers renommés.
                open(chemin, "w", encoding="utf-8").write(remplace_chemins(html, table))
                continue
            open(chemin, "w", encoding="utf-8").write(remplace_chemins(nettoie_page(html, noeuds, relatif(chemin)), table))
            pages += 1
        for chemin in fichiers((".xml", ".json", ".webmanifest", ".txt", ".js", ".mjs")):
            if relatif(chemin).split("/")[0] == "rendu":
                continue
            texte = open(chemin, encoding="utf-8").read()
            neuf = remplace_chemins(texte, table)
            if neuf != texte:
                open(chemin, "w", encoding="utf-8").write(neuf)
        for vestige in ("js/runtime.js", "js/jquery-3.5.1.min.js"):
            if os.path.exists(os.path.join(DOSSIER, vestige)):
                os.remove(os.path.join(DOSSIER, vestige))
        print(f"{pages} pages nettoyées, {len(table)} fichiers renommés, {len(noeuds)} identifiants raccourcis.")
        code = ecrit_deploiement()
        if code:
            print(f"Code du rendu : {code}.")
    fautes = verifie()
    if fautes:
        print(f"{len(fautes)} écart(s) :")
        for f in fautes[:40]:
            print("  " + f)
        sys.exit(1)
    print("Aucune trace du gabarit d'origine, aucune référence brisée.")


if __name__ == "__main__":
    main()
