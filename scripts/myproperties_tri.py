"""Le tri de la grille des trois sites (Julien, 13.11.2026 : « des filtres de la
plus chère à la moins chère, voire plus »).

Chaque carte porte ses chiffres de tri (data-prix, data-surface, data-chambres,
data-ordre) ; le menu « Trier » les lit dans js/myproperties-grille.js. Sans
JavaScript, le menu ne s'affiche pas et la grille garde son ordre.

Un prix sur demande, une location ou un mandat confidentiel n'ont pas de prix
de vente comparable : ils passent après les autres, quel que soit le sens.
"""
import html
import re

ESC = html.escape

MOTS = {
    "fr": {"trier": "Trier", "choix": [("ordre", "Sélection"), ("prix-desc", "Prix décroissant"), ("prix-asc", "Prix croissant"),
                                        ("surface", "Surface habitable"), ("chambres", "Nombre de chambres")]},
    "en": {"trier": "Sort", "choix": [("ordre", "Featured"), ("prix-desc", "Price, high to low"), ("prix-asc", "Price, low to high"),
                                       ("surface", "Living area"), ("chambres", "Bedrooms")]},
}


def _entier(texte):
    """Le premier nombre d'un texte (« 1’046 m² » → 1046), ou None."""
    m = re.search(r"\d[\d’' .,]*", str(texte or ""))
    if not m:
        return None
    chiffres = re.sub(r"[^\d]", "", m.group(0).split(",")[0])
    return int(chiffres) if chiffres else None


def _detail(annonce, cle):
    for k, v in annonce.get("details") or []:
        if k == cle:
            return _entier(v)
    return None


def attributs(annonce, rang):
    """Les attributs de tri d'une carte, à placer dans sa balise <a>."""
    prix = None
    if not annonce.get("prive") and annonce.get("transaction") != "location" and "/" not in str(annonce.get("prix") or ""):
        prix = _entier(annonce.get("prix")) if re.search(r"\d", str(annonce.get("prix") or "")) else None
    valeurs = {"ordre": rang, "prix": prix, "surface": None if annonce.get("prive") else _detail(annonce, "Surface habitable"),
               "chambres": None if annonce.get("prive") else _detail(annonce, "Chambres")}
    return " ".join(f'data-{k}="{v}"' for k, v in valeurs.items() if v is not None)


def barre(langue):
    """Le menu « Trier », caché tant que le script ne l'a pas montré."""
    m = MOTS.get(langue, MOTS["fr"])
    options = "".join(f'<option value="{v}">{ESC(t)}</option>' for v, t in m["choix"])
    return (f'<div class="mb-tri" hidden><label for="mb-tri">{ESC(m["trier"])}</label>'
            f'<select id="mb-tri">{options}</select></div>')
