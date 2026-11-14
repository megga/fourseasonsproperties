#!/usr/bin/env python3
"""Le monogramme FSP à la place de l'ancien pictogramme (Julien, 14.11.2026 :
« sur le favicon, le logo, et partout ailleurs »).

La source est images/logo-fsp-monogramme-encre.svg (fond transparent, le creux
du P percé). Ce script la recopie, mise à l'échelle, dans :
  - les deux logos du site (clair et sombre), à la place du pictogramme, le nom
    « Four Seasons Properties » gardé à droite : les trois sites, la gestion, sa
    page de connexion et la page du mot de passe les utilisent ;
  - les icônes carrées (logo-icon clair et sombre) ;
  - l'icône d'onglet (favicon) et celle de l'écran d'accueil (webclip), sur fond blanc ;
  - le logo de la fiche PDF d'Alix (alix/src/fiche/ressources.js).

Dans le PDF, le remplissage suit la règle « nonzero » : le contour du creux du P
y est retourné pour rester un vide. Rejouable : le pictogramme est repéré par
data-picto, le reste du fichier est gardé tel quel.

Usage : python3 scripts/myproperties-monogramme.py
"""
import json
import os
import re

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMAGES = os.path.join(RACINE, "templates", "myproperties", "images")
SOURCE = os.path.join(IMAGES, "logo-fsp-monogramme-encre.svg")
RESSOURCES = os.path.join(RACINE, "alix", "src", "fiche", "ressources.js")
ENCRE, BLANC = "#0C1836", "white"

NOMBRE = r"-?\d*\.?\d+(?:e-?\d+)?"


def source():
    """Les formes du monogramme et son cadre (x, y, largeur, hauteur)."""
    s = open(SOURCE, encoding="utf-8").read()
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', s).group(1).split()]
    formes = [(m.group(2), bool(m.group(1))) for m in re.finditer(r'<path fill="[^"]+"( fill-rule="evenodd")? d="([^"]+)"/>', s)]
    return formes, vb


def jetons(d):
    return re.findall(rf"[MLCZ]|{NOMBRE}", d)


def sous_chemins(d):
    """[[(commande, [x, y, …]), …], …] ; seules M, L, C, Z (c'est tout ce que contient la source)."""
    t, i, res, cour = jetons(d), 0, [], []
    while i < len(t):
        c = t[i]; i += 1
        if c == "Z":
            cour.append(("Z", [])); res.append(cour); cour = []
            continue
        n = {"M": 2, "L": 2, "C": 6}[c]
        pts = [float(v) for v in t[i:i + n]]; i += n
        if c == "M" and cour:
            res.append(cour); cour = []
        cour.append((c, pts))
    if cour:
        res.append(cour)
    return res


def aire(sc):
    pts = [p[-2:] for c, p in sc if p]
    return sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1])) / 2


def retourne(sc):
    """Le même contour parcouru à l'envers (M, L et C absolus)."""
    pts, segs = [], []
    for c, p in sc:
        if c == "M":
            pts = [p[-2:]]
        elif c in ("L", "C"):
            segs.append((c, pts[-1], p)); pts.append(p[-2:])
    out = [("M", pts[-1])]
    for c, debut, p in reversed(segs):
        out.append(("L", debut) if c == "L" else ("C", [p[2], p[3], p[0], p[1], debut[0], debut[1]]))
    out.append(("Z", []))
    return out


def ecrire(scs, f):
    morceaux = []
    for sc in scs:
        for c, p in sc:
            morceaux.append(c + " ".join(f(x, y) for x, y in zip(p[0::2], p[1::2])))
    return "".join(morceaux)


def placer(formes, vb, x0, y0, taille, nonzero=False):
    """Les formes ramenées dans un carré de `taille`, coin en (x0, y0)."""
    e = taille / max(vb[2], vb[3])
    dx = x0 + (taille - vb[2] * e) / 2
    dy = y0 + (taille - vb[3] * e) / 2
    f = lambda x, y: f"{round((x - vb[0]) * e + dx, 3):g} {round((y - vb[1]) * e + dy, 3):g}"
    res = []
    for d, evenodd in formes:
        scs = sous_chemins(d)
        if nonzero and evenodd and len(scs) > 1:
            signe = aire(scs[0]) > 0
            scs = [scs[0]] + [retourne(sc) if (aire(sc) > 0) == signe else sc for sc in scs[1:]]
        res.append((ecrire(scs, f), evenodd))
    return res


def svg_formes(formes, couleur):
    regle = ' fill-rule="evenodd"'
    return "\n".join(f'<path data-picto="fsp" fill="{couleur}"{regle if eo else ""} d="{d}"/>' for d, eo in formes)


def remplacer_picto(chemin, couleur, formes, vb, taille):
    """Un logo avec le nom : le pictogramme (ancien ou déjà posé) laisse place au monogramme."""
    s = open(chemin, encoding="utf-8").read()
    s = re.sub(r'<path data-picto="fsp"[^>]*/>\n?', "", s)
    s = re.sub(r'<path d="M15\.1491 2\.70654[^>]*/>\n?<rect y="14\.4883"[^>]*/>\n?', "", s)
    entete = re.match(r"<svg[^>]*>\n?", s).group(0)
    s = entete + svg_formes(placer(formes, vb, 0, 0, taille), couleur) + "\n" + s[len(entete):]
    open(chemin, "w", encoding="utf-8").write(s)


def icone(chemin, cote, couleur, fond, marge):
    formes, vb = source()
    rect = f'<rect width="{cote}" height="{cote}" fill="{fond}"/>\n' if fond else ""
    corps = svg_formes(placer(formes, vb, marge, marge, cote - 2 * marge), couleur)
    open(chemin, "w", encoding="utf-8").write(
        f'<svg width="{cote}" height="{cote}" viewBox="0 0 {cote} {cote}" fill="none" xmlns="http://www.w3.org/2000/svg">\n{rect}{corps}\n</svg>\n')


def main():
    formes, vb = source()
    for nom, couleur in (("65c68ba9c5c43c52f3496be5_logo-dark-mode.svg", BLANC), ("65c68ba94f399f9196cc2242_logo-light-mode.svg", ENCRE)):
        remplacer_picto(os.path.join(IMAGES, nom), couleur, formes, vb, 27)
    icone(os.path.join(IMAGES, "65c68ba84e86af4811de1149_logo-icon-dark-mode.svg"), 80, BLANC, None, 6)
    icone(os.path.join(IMAGES, "65c68ba8ada7208ad7f7ca1e_logo-icon-light-mode.svg"), 80, ENCRE, None, 6)
    icone(os.path.join(IMAGES, "65c6430049c98f265932990f_favicon.svg"), 32, ENCRE, "white", 3)
    icone(os.path.join(IMAGES, "65c64304c3390abbb9d3edf0_webclip.svg"), 256, ENCRE, "white", 28)

    # La fiche PDF : le pictogramme (les formes sans « wordmark ») laisse place au monogramme.
    js = open(RESSOURCES, encoding="utf-8").read()
    pdf = placer(formes, vb, 0, 0, 27, nonzero=True)
    for cle, couleur in (("surPhoto", BLANC), ("surBlanc", ENCRE)):
        m = re.search(rf"  {cle}: (\[.*?\]),\n", js)
        liste = json.loads(m.group(1))
        mot = [x for x in liste if not x.get("picto") and not (x.get("d", "").startswith("M15.1491") or "rect" in x)]
        neuf = [{"d": d, "fill": couleur, "picto": True} for d, _ in pdf] + mot
        js = js.replace(m.group(0), f"  {cle}: {json.dumps(neuf, ensure_ascii=False)},\n")
    open(RESSOURCES, "w", encoding="utf-8").write(js)
    print("monogramme posé : 2 logos, 2 icônes, favicon, webclip, fiche PDF")


if __name__ == "__main__":
    main()
