#!/usr/bin/env python3
"""Coupe les dernières attaches visibles du clone : polices distantes et noms de
fichiers qui nomment leur origine.

Après cette passe le site ne fait plus AUCUNE requête sortante au chargement, et
plus un seul nom de fichier ne dit d'où il vient.

Ce qui est fait :
  - Poppins passe en auto-hébergé (woff2 latin et latin-ext, unicode-range
    conservé). Le loader Google (webfont.js), son script d'appel et les deux
    preconnect disparaissent : ils n'existaient que pour elle.
  - Les deux polices d'icônes « …-brix.woff » sont renommées.
  - Le runtime « webflow.<hash>.js » est renommé. C'est sans risque : il ne se
    référence pas lui-même et ne charge aucun morceau par son nom — vérifié.
  - jQuery perd l'empreinte que Webflow accole à ses assets.

Ce qui NE PEUT PAS être retiré sans casser le site, et reste donc :
  - les 5119 classes « w-* » du HTML et les 258 sélecteurs « .w- » du CSS : le
    runtime interroge .w-dropdown, .w-nav, .w-lightbox-* pour câbler le menu,
    le déroulant et les animations ;
  - les ~1350 attributs « data-wf-* » : le runtime les lit pour rendre les
    collections CMS (data-wf-bindings à lui seul en compte 964) ;
  - la globale __WEBFLOW_CURRENCY_SETTINGS, lue trois fois par le runtime.
Un développeur qui connaît Webflow le reconnaîtra à ces marqueurs. Les retirer
demanderait de réécrire le runtime, pas de renommer des fichiers.

Usage : python3 scripts/myproperties-autonomie.py templates/myproperties [--dry-run]
"""
import os, re, sys, urllib.request
from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/124.0 Safari/537.36")            # sans quoi Google sert du ttf
GOOGLE_CSS = ("https://fonts.googleapis.com/css2"
              "?family=Poppins:wght@400;500;800&display=swap")
KEEP_SUBSETS = ("latin", "latin-ext")          # le devanagari ne sert pas ici

RENAME_FILES = {
    "fonts/65c63d86d1cc1805973df168_line-rounded-icon-font-brix.woff":
        "fonts/line-rounded-icons.woff",
    "fonts/65c63d86d1cc1805973df1a4_social-media-icon-font-brix.woff":
        "fonts/social-media-icons.woff",
    "js/webflow.f8d508862.js": "js/runtime.js",
    "js/jquery-3.5.1.min.dc5e7f18c8.js": "js/jquery-3.5.1.min.js",
}


def fetch_faces():
    """Renvoie [(nom_local, url, bloc_css)] pour les sous-ensembles retenus."""
    req = urllib.request.Request(GOOGLE_CSS, headers={"User-Agent": UA})
    css = urllib.request.urlopen(req, timeout=60).read().decode()
    out = []
    for subset, block in re.findall(
            r"/\*\s*([a-z-]+)\s*\*/\s*@font-face\s*\{(.*?)\}", css, re.S):
        if subset not in KEEP_SUBSETS:
            continue
        weight = re.search(r"font-weight:\s*(\d+)", block).group(1)
        url = re.search(r"url\((https[^)]*)\)", block).group(1)
        local = f"poppins-{weight}-{subset}.woff2"
        out.append((local, url, block.replace(url, f"../fonts/{local}")))
    return out


def main():
    os.chdir(ROOT)

    # 1. Poppins en local
    faces = fetch_faces()
    for local, url, _ in faces:
        path = os.path.join("fonts", local)
        if not os.path.exists(path) and not DRY:
            urllib.request.urlretrieve(url, path)
    print(f"Poppins auto-hébergée : {len(faces)} fichiers "
          f"({', '.join(sorted(set(f.split('-')[1] for f, _, _ in faces)))})")

    css_file = next(f for f in os.listdir("css") if f.endswith(".css"))
    css_path = os.path.join("css", css_file)
    css = open(css_path, encoding="utf-8").read()
    if "poppins-400-latin.woff2" not in css:
        css += ("\n/* Poppins auto-hébergée — le loader Google a été retiré. */\n"
                + "\n".join(f"@font-face {{{b}}}" for _, _, b in faces) + "\n")

    # 2. renommages de fichiers, et de leurs références
    renamed = {}
    for old, new in RENAME_FILES.items():
        if os.path.exists(old):
            if not DRY:
                os.rename(old, new)
            renamed[os.path.basename(old)] = os.path.basename(new)
    print(f"Fichiers renommés : {len(renamed)}")
    for old, new in renamed.items():
        css = css.replace(old, new)
    if not DRY:
        open(css_path, "w", encoding="utf-8").write(css)

    # 3. le HTML : loader retiré, références renommées
    pages = [os.path.relpath(os.path.join(d, f), ".").replace("\\", "/")
             for d, _, fs in os.walk(".") for f in fs if f.endswith(".html")]
    loader = preconnect = 0
    for p in pages:
        soup = BeautifulSoup(open(p, encoding="utf-8"), "html.parser")
        for s in soup.find_all("script"):
            src = s.get("src", "")
            if "webfont.js" in src or (s.string and "WebFont.load" in s.string):
                s.decompose()
                loader += 1
            elif src:
                for old, new in renamed.items():
                    if old in src:
                        s["src"] = src.replace(old, new)
        for l in soup.find_all("link", href=True):
            if "fonts.googleapis.com" in l["href"] or "fonts.gstatic.com" in l["href"]:
                l.decompose()
                preconnect += 1
            else:
                for old, new in renamed.items():
                    if old in l["href"]:
                        l["href"] = l["href"].replace(old, new)
        if not DRY:
            open(p, "w", encoding="utf-8").write(str(soup))
    print(f"Loader de polices retiré : {loader} balises | "
          f"preconnect Google retirés : {preconnect}")

    if os.path.exists("js/webfont.js") and not DRY:
        os.remove("js/webfont.js")
        print("js/webfont.js supprimé")


if __name__ == "__main__":
    main()
