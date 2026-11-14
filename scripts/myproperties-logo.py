#!/usr/bin/env python3
"""Remplace le wordmark des logos Houz par un nouveau texte, icône conservée.

Les deux logos (clair et sombre) sont bâtis pareil : le pictogramme est un
<path> plus un <rect>, et TOUT le wordmark tient dans un seul <path> compound.
On garde les deux premières formes, on remplace la troisième par le texte
demandé converti en tracés — pas en <text> : un SVG chargé via <img> n'a accès
ni au CSS ni aux polices web de la page, seul un tracé garantit le même rendu
partout. C'est d'ailleurs ainsi qu'était fait le wordmark d'origine.

Le texte est composé à la hauteur de capitale et sur la ligne de base du
wordmark d'origine. Depuis le 12.11.2026 (choix de Julien), en Instrument
Serif, la serif de l'application de gestion et des titres des annonces :

    python3 scripts/myproperties-logo.py templates/myproperties \
        --font fonts/instrument-serif-400-latin.woff2

Il l'était auparavant en Gambetta Medium, la serif des autres titres du site
(valeur par défaut de --font). Les polices sont déjà dans le template ; avec
uharfbuzz installé, le crénage est celui de la police.

« Four Seasons Properties » étant plus long que « Houz X », le SVG s'élargit ; comme le
CSS borne la largeur du logo (.logo-wrapper._108px et .footer-logo-wrapper),
ces bornes sont relevées d'autant, sans quoi le logo serait affiché plus petit
en hauteur.

Usage : python3 scripts/myproperties-logo.py templates/myproperties [--text "Four Seasons Properties"]
                                                    [--font fonts/....woff2]

Gambetta existe en Regular (400), Medium (500) et Semibold (600) ; --font prend
un chemin relatif au dossier du template.
"""
import os, re, sys, tempfile
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
TEXT = (sys.argv[sys.argv.index("--text") + 1]
        if "--text" in sys.argv else "Four Seasons Properties")

FONT = (sys.argv[sys.argv.index("--font") + 1] if "--font" in sys.argv
        else "fonts/65c643430c0a2a9e293fe9e7_Gambetta-Medium.woff2")

# Géométrie relevée sur le wordmark d'origine : le « H » de Houz va de y=5.93562
# (haut de capitale) à y=21 (ligne de base) et commence à x=35.3163.
CAP_TOP, BASELINE, START_X = 5.93562, 21.0, 35.3163
SVG_H = 27

LOGOS = {  # fichier -> couleur du wordmark
    "images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg": "white",
    "images/65c68ba94f399f9196cc2242_logo-light-mode.svg": "#232327",
}
# Les conteneurs dont le CSS borne la largeur du logo, à chaque point de rupture.
CSS_REGLES = [".logo-wrapper._108px", ".footer-logo-wrapper"]


def ttf_copy(path):
    """harfbuzz ne lit pas le woff2 : on le repasse en TTF le temps du crénage."""
    tmp = os.path.join(tempfile.gettempdir(), "myproperties-logo-font.ttf")
    f = TTFont(path)
    f.flavor = None
    f.save(tmp)
    return tmp


def draw(text, font):
    """Rend `text` en tracés SVG, et renvoie (chemins, largeur, crénage)."""
    cap = font["OS/2"].sCapHeight
    scale = (BASELINE - CAP_TOP) / cap          # capitale à la hauteur d'origine
    cmap = font.getBestCmap()
    glyphs = font.getGlyphSet()
    hmtx = font["hmtx"]

    try:                                        # crénage réel si harfbuzz est là
        import uharfbuzz as hb
        blob = hb.Blob.from_file_path(ttf_copy(FONT))
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(hb.Font(hb.Face(blob)), buf)
        order = font.getGlyphOrder()
        placed, x = [], 0.0
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            placed.append((order[info.codepoint], x + pos.x_offset))
            x += pos.x_advance
        kerned = True
    except Exception:                           # sinon, chasses simples
        placed, x, kerned = [], 0.0, False
        for ch in text:
            g = cmap.get(ord(ch))
            if g is None:
                continue
            placed.append((g, x))
            x += hmtx[g][0]

    paths = []
    for name, gx in placed:
        pen = SVGPathPen(glyphs)
        # le repère des polices monte, celui de SVG descend : on inverse Y
        glyphs[name].draw(TransformPen(
            pen, (scale, 0, 0, -scale, START_X + gx * scale, BASELINE)))
        d = pen.getCommands()
        if d:
            paths.append(d)
    return paths, x * scale, kerned


def main():
    os.chdir(ROOT)
    font = TTFont(FONT)                         # woff2 : brotli requis
    # La table « name » des woff2 exportés par Webflow est bancale (la Regular
    # s'y déclare « false »), on affiche donc la graisse, qui est fiable.
    print(f"Police : {os.path.basename(FONT)} — graisse "
          f"{font['OS/2'].usWeightClass}, capitale {font['OS/2'].sCapHeight}"
          f"/{font['head'].unitsPerEm}")
    paths, text_w, kerned = draw(TEXT, font)
    width = round(START_X + text_w, 2)
    print(f"Texte « {TEXT} » : {len(paths)} tracés, crénage "
          f"{'harfbuzz' if kerned else 'chasses simples'}")
    print(f"Largeur du SVG : {width}")

    premier = open(next(iter(LOGOS)), encoding="utf-8").read()
    ancienne = float(re.search(r'<svg width="([\d.]+)"', premier).group(1))

    for f, colour in LOGOS.items():
        src = open(f, encoding="utf-8").read()
        keep = re.findall(r"<(?:path|rect)\b[^>]*/>", src)
        # Depuis le 14.11.2026, le pictogramme est le monogramme FSP
        # (myproperties-monogramme.py) : ses formes portent data-picto.
        picto = [k for k in keep if "data-picto" in k]
        if picto:
            keep = picto + ["", ""] + [k for k in keep if "data-picto" not in k]
        if len(keep) < 3:
            print(f"  !! {f} : {len(keep)} formes au lieu de 3 au moins, ignoré")
            continue
        # Le picto est TOUJOURS les deux premières formes, path puis rect — dans
        # le SVG d'origine comme dans celui qu'on écrit. Prendre « tout sauf la
        # dernière » ne vaudrait qu'au premier passage : le wordmark qu'on pose
        # compte une forme par lettre, et une deuxième exécution le rempilerait
        # sous le nouveau.
        icon = "\n".join(picto) if picto else "\n".join(keep[:2])
        word = "\n".join(f'<path d="{d}" fill="{colour}"/>' for d in paths)
        open(f, "w", encoding="utf-8").write(
            f'<svg width="{width}" height="{SVG_H}" '
            f'viewBox="0 0 {width} {SVG_H}" fill="none" '
            f'xmlns="http://www.w3.org/2000/svg">\n{icon}\n{word}\n</svg>\n')
        print(f"  {os.path.basename(f)} réécrit ({os.path.getsize(f)} o)")

    # Les bornes de largeur suivent le logo dans le même rapport, à chaque
    # point de rupture (bureau, tablette, mobile) : le logo garde ainsi la
    # hauteur qu'il avait. Le rapport vaut 1 à la seconde exécution.
    rapport = width / ancienne
    css_file = next(f for f in sorted(os.listdir("css"))
                    if f.endswith(".css")
                    and ".logo-wrapper._108px" in open(os.path.join("css", f), encoding="utf-8").read())
    css = open(os.path.join("css", css_file), encoding="utf-8").read()
    for selecteur in CSS_REGLES:
        motif = re.compile(r"(" + re.escape(selecteur) + r"\s*\{[^}]*?max-width:\s*)(\d+)px")
        css, n = motif.subn(lambda m: f"{m.group(1)}{round(int(m.group(2)) * rapport)}px", css)
        print(f"  CSS {selecteur} : {n} borne(s) ajustée(s), rapport {rapport:.3f}")
    open(os.path.join("css", css_file), "w", encoding="utf-8").write(css)


if __name__ == "__main__":
    main()
