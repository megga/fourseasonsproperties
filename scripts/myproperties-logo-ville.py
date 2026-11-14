#!/usr/bin/env python3
"""Le logo de chaque site : le monogramme FSP, puis la ville à la place du nom.

Demande de Julien, 14.11.2026 : « à droite de l'icône Four Seasons Properties,
mets Geneva, Dubai, Marbella ». Le logo commun (monogramme + « Four Seasons
Properties ») reste celui de la gestion ; chaque site public reçoit le sien,
même monogramme, même police (Instrument Serif), même hauteur de capitale :

    images/<id>_logo-light-mode-<ville>.svg   (texte encre)
    images/<id>_logo-dark-mode-<ville>.svg    (texte blanc)

La chaîne de génération (myproperties-site-marbella.py) y renvoie les pages
de chaque site ; la mise en ligne les range sous images/charte/.
Rejouable. Usage : python3 scripts/myproperties-logo-ville.py
"""
import importlib.util
import os
import re
import sys

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GABARIT = os.path.join(RACINE, "templates", "myproperties")
VILLES = {"geneve": "Four Seasons Properties Geneva", "dubai": "Four Seasons Properties Dubai", "marbella": "Four Seasons Properties Marbella"}
LOGOS = {  # modèle -> (nom du fichier avec {v}, couleur du texte)
    "images/65c68ba94f399f9196cc2242_logo-light-mode.svg": ("images/65c68ba94f399f9196cc2242_logo-light-mode-{v}.svg", "#232327"),
    "images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg": ("images/65c68ba9c5c43c52f3496be5_logo-dark-mode-{v}.svg", "white"),
}


def charge_logo():
    """Le module du logo commun, avec la police des titres (Instrument Serif)."""
    sys.argv = [sys.argv[0], GABARIT, "--font", "fonts/instrument-serif-400-latin.woff2"]
    spec = importlib.util.spec_from_file_location("logo", os.path.join(RACINE, "scripts", "myproperties-logo.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def main():
    logo = charge_logo()
    os.chdir(GABARIT)
    font = logo.TTFont(logo.FONT)
    for modele, (cible, couleur) in LOGOS.items():
        src = open(modele, encoding="utf-8").read()
        picto = re.findall(r'<path data-picto="fsp"[^>]*/>', src)
        if not picto:
            sys.exit(f"{modele} : le monogramme manque (lancer myproperties-monogramme.py)")
        for cle, texte in VILLES.items():
            chemins, largeur, _ = logo.draw(texte, font)
            w = round(logo.START_X + largeur, 2)
            mot = "\n".join(f'<path d="{d}" fill="{couleur}"/>' for d in chemins)
            p = "\n".join(picto)  # le monogramme, tel qu'il est dans le logo commun
            open(cible.format(v=cle), "w", encoding="utf-8").write(
                f'<svg width="{w}" height="{logo.SVG_H}" viewBox="0 0 {w} {logo.SVG_H}" fill="none" '
                f'xmlns="http://www.w3.org/2000/svg">\n{p}\n{mot}\n</svg>\n')
            print(f"{cible.format(v=cle)} : {texte}, largeur {w}")


if __name__ == "__main__":
    main()
