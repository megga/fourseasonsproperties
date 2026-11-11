#!/usr/bin/env python3
"""Pose la balise Google (gtag.js) dans le <head> de chaque page du clone.

Le gabarit Webflow est exporté sans mesure d'audience : le site est en ligne
mais ne compte rien. La balise est donc posée ici, à la source, plutôt que dans
l'interface Webflow — l'export ne repasse plus par elle, et Cloudflare Pages
sert les fichiers de ce dépôt tels quels.

Le bloc est placé juste après <meta charset>, au plus haut du <head> : c'est
l'emplacement que recommande Google, et la déclaration d'encodage doit rester
en tête. Le script distant est `async`, la mesure ne retarde donc pas le rendu.

Toutes les pages du site sont équipées, y compris 401.html et 404.html : une
erreur qui ne se compte pas est une erreur qu'on ne corrige jamais.

Sauf les dossiers autonomes, comme partout dans la chaîne (voir myproperties-a11y.py) :
un dossier qui porte un marqueur .design-sync se construit avec son propre
outil. Les treize planches du design system sont dans ce cas, et la raison est
ici plus forte qu'ailleurs — leur build.mjs les relit pour en faire le paquet
envoyé à Claude Design. Une balise de mesure posée dedans partirait avec le
paquet, dans un design system qui n'a rien à mesurer.

L'insertion est textuelle, et non un aller-retour BeautifulSoup comme ailleurs :
les pages du design system (design-system/myproperties/) sont écrites à la main
et indentées, un str(soup) les reformaterait de bout en bout pour une ligne
ajoutée. BeautifulSoup ne sert qu'à la relecture finale.

Effet de bord utile : le runtime Webflow (js/runtime.js) émet déjà `add_to_cart`
et `purchase` dès que `gtag` existe. Ces événements partiront donc dans GA4 sans
autre réglage — leurs paramètres d'articles restent au format d'origine (`id`,
`name`), que GA4 accepte sans les détailler.

LA LANGUE DE LA PAGE. Le site est servi en deux langues, et rien dans GA4 ne
les distingue : la dimension « Language » qu'il collecte tout seul est celle du
navigateur du visiteur, pas celle de la page qu'il lit. Un Genevois anglophone
qui lit la version française y compte comme anglophone. Sans une dimension
propre, les deux versions se confondent dans tous les rapports.

Le bloc envoie donc `langue_site`, lu sur l'attribut lang de <html> plutôt
qu'écrit en dur par page : une seule source de vérité, et le paramètre ne peut
pas diverger de ce que la page déclare. Il faut le déclarer une fois comme
dimension personnalisée dans GA4 — Admin › Définitions personnalisées — pour
qu'il apparaisse dans les rapports ; les données sont collectées dès
maintenant, la déclaration les rend seulement lisibles.

Le nom n'est pas `language` : celui-là est réservé par GA4, et l'écraser
abîmerait une dimension intégrée.

Rejouable : une page déjà équipée du bloc voulu est laissée intacte ; un bloc
différent — autre identifiant, ancienne forme — est remplacé.

Usage : python3 scripts/myproperties-analytics.py [templates/myproperties] [--dry-run]
        [--id G-ZJBTJJ21VY]
"""
import os, re, sys
from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv
ID = (sys.argv[sys.argv.index("--id") + 1]
      if "--id" in sys.argv else "G-ZJBTJJ21VY")

MARQUEURS_AUTONOMES = (".design-sync", ".autonome")

CHARSET = re.compile(r"<meta[^>]*\bcharset=[^>]*>", re.I)
POSEE = re.compile(r"googletagmanager\.com/gtag/js\?id=([A-Za-z0-9_-]+)")


# La forme du bloc, telle qu'on la retrouve sur disque : commentaire,
# chargement asynchrone, configuration. Elle sert à reconnaître ce qu'on a posé
# soi-même — un bloc retouché à la main n'y répond plus, et on le laisse.
#
# `async` y est écrit sans valeur par ce script, et avec (`async=""`) dès qu'une
# autre passe de la chaîne a relu la page par BeautifulSoup, qui normalise les
# attributs booléens. Les deux formes disent la même chose ; la reconnaissance
# accepte donc les deux, sans quoi ce script réécrirait le bloc à chaque
# passage et ne serait plus rejouable.
BLOC_POSE = re.compile(
    r"<!-- Google tag \(gtag\.js\) -->\s*"
    r'<script async(?:="")? src="https://www\.googletagmanager\.com/gtag/js\?id=[^"]+">'
    r"</script>\s*<script>\s*window\.dataLayer.*?</script>", re.S)


def bloc(identifiant):
    """Le bloc de Google, à l'identifiant et à la langue près.

    La langue n'est pas écrite ici mais lue sur <html lang> au chargement : le
    même bloc sert donc aux deux arbres, et il ne peut pas annoncer une langue
    que la page ne déclare pas.
    """
    return f"""<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id={identifiant}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){{dataLayer.push(arguments);}}
  gtag('js', new Date());

  gtag('config', '{identifiant}', {{
    langue_site: document.documentElement.lang
  }});
</script>"""


def equipe(html):
    """Le HTML avec la balise posée, et ce qui a été fait — ou None si rien."""
    pose = BLOC_POSE.search(html)
    if pose is not None:
        # À jour, c'est : le bon identifiant, et la dimension de langue. On
        # compare le sens, non les caractères — la chaîne reformate le bloc.
        deja = pose.group(0)
        if f"gtag('config', '{ID}'" in deja and "langue_site" in deja:
            return html, "inchangee"
        return html[:pose.start()] + bloc(ID) + html[pose.end():], "reidentifiee"
    if POSEE.search(html):                      # bloc retouché à la main
        return None, "retouchee"

    m = CHARSET.search(html)
    if m is None or "<head" not in html[:m.start()].lower():
        return None, "sans-charset"
    fin = m.end()
    saut = "" if html[fin:fin + 1] == "\n" else "\n"
    return html[:fin] + "\n" + bloc(ID) + saut + html[fin:], "posee"


def relit(html, page):
    """La balise doit se retrouver dans le <head>, une fois et une seule."""
    head = BeautifulSoup(html, "html.parser").head
    if head is None:
        return f"{page} : plus de <head>"
    src = f"https://www.googletagmanager.com/gtag/js?id={ID}"
    charges = head.find_all("script", src=src)
    configs = [s for s in head.find_all("script", src=False)
               if s.string and f"gtag('config', '{ID}'" in s.string
               and "langue_site" in s.string]
    if len(charges) != 1 or len(configs) != 1:
        return f"{page} : {len(charges)} chargement(s), {len(configs)} config(s)"
    return None


def pages_du_site():
    """Les pages du site, la descendance des dossiers autonomes exceptée."""
    trouvees = []
    for dossier, sous, fichiers in os.walk("."):
        if any(os.path.exists(os.path.join(dossier, marqueur))
               for marqueur in MARQUEURS_AUTONOMES):
            sous[:] = []
            continue
        trouvees += [os.path.relpath(os.path.join(dossier, f), ".").replace("\\", "/")
                     for f in fichiers if f.endswith(".html")]
    return sorted(trouvees)


def main():
    os.chdir(ROOT)
    pages = pages_du_site()
    comptes, alertes = {}, []
    for p in pages:
        html = open(p, encoding="utf-8").read()
        sortie, etat = equipe(html)
        comptes[etat] = comptes.get(etat, 0) + 1
        if sortie is None:
            alertes.append(f"  !! {p} : {etat}, ignorée")
            continue
        souci = relit(sortie, p)
        if souci:
            alertes.append(f"  !! {souci}, ignorée")
            comptes[etat] -= 1
            comptes["illisible"] = comptes.get("illisible", 0) + 1
            continue
        if not DRY and etat != "inchangee":
            open(p, "w", encoding="utf-8").write(sortie)
    print("\n".join(alertes))
    print(f"Balise {ID}{' (à blanc)' if DRY else ''} — posées : "
          f"{comptes.get('posee', 0)} | déjà en place : "
          f"{comptes.get('inchangee', 0)} | réidentifiées : "
          f"{comptes.get('reidentifiee', 0)} | écartées : "
          f"{sum(v for k, v in comptes.items() if k in ('retouchee', 'sans-charset', 'illisible'))}"
          f" (sur {len(pages)})")


if __name__ == "__main__":
    main()
