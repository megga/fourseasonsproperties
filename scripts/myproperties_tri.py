"""Le tri de la grille des trois sites (Julien, 13.11.2026 : « des filtres de la
plus chère à la moins chère, voire plus »), et la fourchette de prix (Greg,
14.11.2026 : « rechercher en mettant un montant entre tant et tant »).

Depuis le 15.11.2026 (Greg), la fourchette suit le modèle de RealAdvisor, au
design du site : un bouton « Prix » ouvre Min et Max ; chacun propose une liste
de montants (pas de 50'000 jusqu'à 1.0m, de 100'000 jusqu'à 2.5m, puis
2.75m, 3.0m… jusqu'à 100m), ou se tape ; « Effacer » et « Appliquer ». La
liste est dans js/myproperties-grille.js ; la devise est celle du site.

Chaque carte porte ses chiffres de tri (data-prix, data-surface, data-chambres,
data-ordre) ; le menu « Trier » les lit dans js/myproperties-grille.js. Sans
JavaScript, le menu ne s'affiche pas et la grille garde son ordre.

Un prix sur demande, une location ou un mandat confidentiel n'ont pas de prix
de vente comparable : ils passent après les autres, quel que soit le sens, et
sortent de la grille dès qu'une fourchette de prix est saisie.

La recherche (Greg, 22.11.2026 : « un petit onglet recherche, qu'on puisse marquer
le nom de la villa ou le titre de l'annonce ») : un champ, à gauche de la barre,
qui garde les cartes dont le titre (français ou anglais) ou le lieu contient
chacun des mots tapés, sans tenir compte des accents ni des majuscules. Chaque
carte porte ce texte dans data-cherche. Les références des partenaires n'y sont
pas : elles nommeraient l'agence d'origine.

Le choix « Tout », « À vendre », « À louer » (Greg, 26.11.2026 : « un onglet pour
que l'on puisse choisir entre achats ou location ») : les trois mots de l'ancien
portefeuille, à côté de la recherche. Chaque carte porte sa transaction dans
data-transaction. Le choix ne s'affiche que si le site a des biens des deux
sortes. Un loyer (par jour, semaine, mois ou année) ne se compare pas à un prix
de vente : sous « À louer », le bouton « Prix » s'efface et sa fourchette ne
compte pas. Les locations se trient pourtant entre elles (relecture du
27.11.2026) : chacune porte son loyer ramené au mois dans data-loyer, que
lisent Prix croissant et Prix décroissant sous « À louer ».

« Les plus récents » (Greg, 14.12.2026) : le dernier bien ajouté d'abord, comme dans la
gestion. Chaque carte porte son rang d'ajout dans data-recent, posé par
scripts/myproperties-site-marbella.py : la date d'ajout (ajoutee), sinon la place dans
la donnée, les biens masqués avant tous les autres.
"""
import html
import re
import unicodedata

ESC = html.escape

MOTS = {
    "fr": {"chercher": "Rechercher", "chercher_aide": "Rechercher un bien par son nom ou son titre", "prix": "Prix", "min": "Min", "max": "Max", "sans_min": "Pas de min", "sans_max": "Pas de max",
           "effacer": "Effacer", "appliquer": "Appliquer", "des": "Dès", "jusqua": "Jusqu’à",
           "vide": "Aucun bien ne correspond à ces critères.",
           "type": "Type", "tous_types": "Tous les types",
           "transaction": "Vente ou location", "transactions": [("", "Tout"), ("vente", "À vendre"), ("location", "À louer")],
           "trier": "Trier", "choix": [("ordre", "Sélection"), ("recent", "Les plus récents"), ("prix-desc", "Prix décroissant"), ("prix-asc", "Prix croissant"),
                                        ("surface", "Surface habitable"), ("chambres", "Nombre de chambres")]},
    "en": {"chercher": "Search", "chercher_aide": "Search a property by its name or title", "prix": "Price", "min": "Min", "max": "Max", "sans_min": "No min", "sans_max": "No max",
           "effacer": "Clear", "appliquer": "Apply", "des": "From", "jusqua": "Up to",
           "vide": "No property matches these criteria.",
           "type": "Type", "tous_types": "All types",
           "transaction": "Sale or rent", "transactions": [("", "All"), ("vente", "For sale"), ("location", "For rent")],
           "trier": "Sort", "choix": [("ordre", "Featured"), ("recent", "Newest"), ("prix-desc", "Price, high to low"), ("prix-asc", "Price, low to high"),
                                       ("surface", "Living area"), ("chambres", "Bedrooms")]},
}


# Le filtre « Type » (Greg, 22.11.2026 : « ajouter des immeubles et des terrains ») : les familles de biens,
# dans cet ordre, celles du site seulement. La famille d'un bien est son categorie_slug (gestion/annonces.mjs).
TYPES = [("villas", "Villas", "Villas"), ("appartements", "Appartements", "Apartments"), ("attiques", "Attiques", "Penthouses"),
         ("immeubles", "Immeubles", "Buildings"), ("terrains", "Terrains", "Plots"), ("bureaux", "Bureaux", "Offices")]


def types_de(annonces):
    """Les familles présentes parmi ces biens, dans l'ordre de TYPES."""
    presentes = {a.get("categorie_slug") for a in annonces}
    return [t for t in TYPES if t[0] in presentes]


def transactions_de(annonces):
    """Les transactions présentes parmi ces biens (« vente », « location »), dans cet ordre."""
    presentes = {a.get("transaction") for a in annonces}
    return [t for t in ("vente", "location") if t in presentes]


def sans_accents(texte):
    """« Villa Zéphire » → « villa zephire » : la forme que compare la recherche (js/myproperties-grille.js fait de même)."""
    lie = str(texte or "").lower().replace("œ", "oe").replace("æ", "ae").replace("ß", "ss")
    nu = "".join(c for c in unicodedata.normalize("NFD", lie) if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", nu).strip()


def cherche(*morceaux):
    """Le texte de recherche d'une carte : ses morceaux (titres, lieu), sans accents, sans doublon."""
    vus = []
    for m in morceaux:
        s = sans_accents(m)
        if s and s not in vus:
            vus.append(s)
    return " | ".join(vus)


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


# Les périodes d'un loyer, celles de la gestion (gestion/serveur.mjs), et ce qu'il faut pour les ramener au mois.
PAR_MOIS = {"mois": 1, "semaine": 52 / 12, "jour": 30, "an": 1 / 12}


def loyer(annonce):
    """Le loyer d'une location ramené au mois (« EUR 5’000.-/semaine » → 21667, « AED 155’000.-/an » → 12917), ou
    None : vente, loyer sur demande, mandat confidentiel. La devise reste celle du site."""
    texte = str(annonce.get("prix") or "")
    m = re.search(r"/\s*(mois|semaine|jour|an)\s*$", texte)
    if annonce.get("prive") or annonce.get("transaction") != "location" or not m:
        return None
    montant = _entier(texte)
    return round(montant * PAR_MOIS[m.group(1)]) if montant else None


def attributs(annonce, rang):
    """Les attributs de tri d'une carte, à placer dans sa balise <a>."""
    prix = None
    if not annonce.get("prive") and annonce.get("transaction") != "location" and "/" not in str(annonce.get("prix") or ""):
        prix = _entier(annonce.get("prix")) if re.search(r"\d", str(annonce.get("prix") or "")) else None
    valeurs = {"ordre": rang, "type": annonce.get("categorie_slug") or None, "transaction": annonce.get("transaction") or None, "prix": prix,
               "loyer": loyer(annonce), "surface": None if annonce.get("prive") else _detail(annonce, "Surface habitable"),
               "chambres": None if annonce.get("prive") else _detail(annonce, "Chambres"), "recent": annonce.get("_recent")}
    return " ".join(f'data-{k}="{v}"' for k, v in valeurs.items() if v is not None)


# La loupe du champ de recherche.
LOUPE = ('<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-width="1.4"/>'
         '<path d="M11 11l3.5 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>')

# Le chevron du menu « Trier » (js/myproperties-grille.js), sur le bouton « Prix ».
CHEVRON = '<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>'


def barre(langue, devise="CHF", types=(), transactions=()):
    """La recherche, le choix « Tout », « À vendre », « À louer » (si le site a des biens des deux sortes), la
    fourchette de prix, le menu « Type » (s'il y a au moins deux familles) et le menu « Trier », cachés tant que le
    script ne les a pas montrés."""
    m = MOTS.get(langue, MOTS["fr"])
    onglets = (f'<div class="mb-transaction" role="group" aria-label="{ESC(m["transaction"])}">'
               + "".join(f'<button type="button" data-transaction="{v}" aria-pressed="{"false" if v else "true"}">{ESC(t)}</button>'
                         for v, t in m["transactions"])
               + "</div>") if len(transactions) > 1 else ""
    familles = "".join(f'<option value="{v}">{ESC(en if langue == "en" else fr)}</option>' for v, fr, en in types)
    menu_type = (f'<div class="mb-tri-menu mb-type-menu"><label for="mb-type">{ESC(m["type"])}</label>'
                 f'<select id="mb-type"><option value="">{ESC(m["tous_types"])}</option>{familles}</select></div>'
                 if len(types) > 1 else "")
    options = "".join(f'<option value="{v}">{ESC(t)}</option>' for v, t in m["choix"])
    champ = lambda cle: (f'<div class="mb-prix-case"><label for="mb-prix-{cle}">{ESC(m[cle])} ({ESC(devise)})</label>'
                         f'<input id="mb-prix-{cle}" class="mb-prix-champ" type="text" inputmode="decimal" autocomplete="off" '
                         f'placeholder="{ESC(m["sans_" + cle])}" role="combobox" aria-autocomplete="list" aria-expanded="false" '
                         f'aria-controls="mb-prix-liste-{cle}"/>'
                         f'<ul id="mb-prix-liste-{cle}" class="mb-prix-liste" role="listbox" aria-label="{ESC(m[cle])}" hidden></ul></div>')
    mots = {k: m[k] for k in ("prix", "sans_min", "sans_max", "des", "jusqua")}
    donnees = " ".join(f'data-{k.replace("_", "-")}="{ESC(v)}"' for k, v in mots.items())
    return (f'<div class="mb-tri" data-vide="{ESC(m["vide"])}" data-devise="{ESC(devise)}" {donnees} hidden>'
            f'<div class="mb-tri-gauche"><div class="mb-cherche">{LOUPE}<input id="mb-cherche" type="search" autocomplete="off" '
            f'spellcheck="false" enterkeyhint="search" placeholder="{ESC(m["chercher"])}" aria-label="{ESC(m["chercher_aide"])}"/></div>'
            f'{onglets}</div>'
            f'<div class="mb-filtre-prix">'
            f'<button type="button" class="mb-prix-bouton" aria-expanded="false" aria-controls="mb-prix-panneau">'
            f'<span>{ESC(m["prix"])}</span>{CHEVRON}</button>'
            f'<div class="mb-prix-panneau" id="mb-prix-panneau" role="group" aria-label="{ESC(m["prix"])}" hidden>'
            f'<div class="mb-prix-champs">{champ("min")}{champ("max")}</div>'
            f'<div class="mb-prix-actions"><button type="button" class="mb-prix-effacer">{ESC(m["effacer"])}</button>'
            f'<button type="button" class="mb-prix-appliquer">{ESC(m["appliquer"])}</button></div>'
            f'</div></div>'
            f'{menu_type}'
            f'<div class="mb-tri-menu"><label for="mb-tri">{ESC(m["trier"])}</label>'
            f'<select id="mb-tri">{options}</select></div></div>')
