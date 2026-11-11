#!/usr/bin/env python3
"""Rejoue les cinq correctifs d'accessibilite sur les pages du site Four Seasons Properties.

Ces correctifs avaient ete poses a la main sur la branche du design system.
Le site ayant ete reecrit depuis (interface en francais, listings suisses,
agents renommes), un merge etait impossible : les pages sont des exports
Webflow mono-ligne de ~25 000 caracteres, que git ne sait pas fusionner a
l'interieur d'une ligne. Ils sont donc rejoues ici comme une transformation,
ce qui a l'avantage decisif de survivre aux regenerations de myproperties-listings.py
et consorts : apres chaque passe de generation, relancer ce script.

Les cinq passes, toutes idempotentes :

  1. focus     le focus clavier redevient visible. La feuille
               css/myproperties-focus.css existe deja ; il manque son <link>
               sur les pages. Profondeur deduite du lien de la feuille
               principale, donc valable a la racine comme en sous-dossier.

  2. contraste les caracteristiques d'un bien (960 m2, 6 chambres) sont en
               .text-neutral-400, soit 2,04:1 sur blanc — un echec AA franc.
               Elles passent en .text-neutral-600, soit 7,83:1. Le remplacement
               n'a lieu QUE dans un attribut class= : les planches du design
               system citent .text-neutral-400 dans des <code> pour documenter
               precisement cet echec, et ces mentions doivent survivre.

  3. switch    l'interrupteur etait trois <div> pilotes par une interaction
               Webflow (a-123 au premier clic, a-122 au second) : rien
               d'atteignable au clavier, rien d'annonce, l'etat vivant
               uniquement dans le JS. Il devient un vrai
               <input type="checkbox" role="switch"> masque a l'oeil, les
               trois <span> n'etant plus que la peau, pilotee par :checked.
               Le bloc CSS correspondant est ajoute a la feuille du site.

  4. alt       le gabarit suffixe tous ses textes de remplacement par
               " - Four Seasons Properties ", ce qui fait annoncer le nom du site a
               chaque image. Le logo reprend "Four Seasons Properties" — c'est le nom
               accessible du lien vers l'accueil ; tout le reste passe a alt=""
               car il s'agit d'ornements, ou de vignettes redondantes avec le
               titre visible qui les accompagne.

  5. etiquettes le « for » de certaines etiquettes designait un identifiant
               qui n'existe nulle part dans la page. Sur le formulaire de
               depot, cinq etiquettes — type de bien, type de transaction,
               chambres, salles de bains, places de stationnement — pointaient
               toutes vers « Phone-20 », et « Listing images » vers « Name-2 » :
               six champs sans nom annonce, dont les cinq listes deroulantes,
               qu'un lecteur d'ecran annoncait vides. Chacune est reliee au
               champ de son propre bloc.

               Le meme releve trouve la loupe de la recherche, sur quinze
               pages : une etiquette qui ne contient qu'un glyphe de police
               d'icone et vise « search-2 », quand le champ s'appelle
               « search ». Celle-la n'est pas reparee mais deliee — l'associer
               donnerait au champ un nom accessible fait d'un caractere de
               zone privee, qui l'emporterait sur son texte d'exemple,
               « Rechercher un bien… », aujourd'hui son seul nom. Une
               etiquette decorative ne doit nommer personne.

Lancer depuis la racine du depot :  python3 scripts/myproperties-a11y.py
"""
import os
import re

from bs4 import BeautifulSoup

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..",
                                    "templates", "myproperties"))
FEUILLE_SITE = os.path.join(ROOT, "css", "myproperties.c23b11dc7.css")
FEUILLE_FOCUS = os.path.join(ROOT, "css", "myproperties-focus.css")

# Meme regle que le reste de la chaine, voir myproperties-francais.py.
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


def pages_du_site():
    trouvees = []
    for dossier, sous, fichiers in os.walk(ROOT):
        if autonome(dossier):
            sous[:] = []
            continue
        trouvees += [os.path.join(dossier, f) for f in fichiers
                     if f.endswith(".html")]
    return sorted(trouvees)

BLOC_INTERRUPTEUR = """/* ------------------------------------------------------------
   INTERRUPTEUR ACCESSIBLE — bloc écrit à la main
   ------------------------------------------------------------
   Avant : trois <div> dont l'état était piloté par une interaction
   Webflow (a-123 au premier clic, a-122 au second). Rien n'était
   atteignable au clavier, rien n'était annoncé, et l'état ne vivait
   que dans le JS.

   Maintenant : une vraie <input type="checkbox" role="switch">,
   masquée à l'œil mais présente pour le clavier et les lecteurs
   d'écran ; les trois <span> ne sont plus que la peau, pilotée par
   :checked. L'interaction Webflow n'est plus nécessaire — retirer
   data-w-id du balisage suffit à s'en détacher.

   Les valeurs reprennent celles de l'interaction, au pixel :
   opacité 0 -> 1 en 300 ms, translation 13 px (9 px en .small).
   ------------------------------------------------------------ */

.toggle-input {
  opacity: 0;
  position: absolute;
  z-index: -1;
  width: 32px;
  height: 18px;
  margin: 0;
}

.toggle-button-bg {
  transition: opacity .3s;
}

.toggle-input:checked + .toggle-button-wrapper .toggle-button-bg {
  opacity: 1;
}

.toggle-input:checked + .toggle-button-wrapper .toggle-button-circle-inside {
  transform: translateX(13px);
}

.toggle-input:checked + .toggle-button-wrapper.small .toggle-button-circle-inside {
  transform: translateX(9px);
}

.toggle-input:disabled + .toggle-button-wrapper {
  cursor: not-allowed;
  opacity: .5;
}"""


# --- 1. le <link> vers la feuille de focus ---------------------------------
RE_FEUILLE = re.compile(
    r'<link href="([^"]*?)css/myproperties\.c23b11dc7\.css"'
    r' rel="stylesheet" type="text/css"/>')


def passe_focus(s):
    if "myproperties-focus.css" in s:
        return s, 0
    m = RE_FEUILLE.search(s)
    if not m:
        return s, 0
    lien = ('<link href="%scss/myproperties-focus.css"'
            ' rel="stylesheet" type="text/css"/>' % m.group(1))
    return s[:m.end()] + lien + s[m.end():], 1


# --- 2. le contraste des caracteristiques ----------------------------------
RE_CLASSE = re.compile(r'class="([^"]*)"')


def passe_contraste(s):
    n = 0

    def sub(m):
        nonlocal n
        classes = m.group(1)
        if "text-neutral-400" not in classes:
            return m.group(0)
        n += classes.count("text-neutral-400")
        return 'class="%s"' % classes.replace("text-neutral-400",
                                              "text-neutral-600")

    return RE_CLASSE.sub(sub, s), n


# --- 3. l'interrupteur ------------------------------------------------------
RE_INTERRUPTEUR = re.compile(
    r'<div class="toggle-wrapper"><div class="toggle-item-wrapper">'
    r'<div class="toggle-button-wrapper( small)?" data-w-id="[^"]*">'
    r'<div class="toggle-button-bg"></div>'
    r'<div class="toggle-button-circle-inside( small)?"></div>'
    r'</div></div><div>([^<]*)</div></div>')


def passe_interrupteur(s):
    n = 0

    def sub(m):
        nonlocal n
        n += 1
        mod, mod2, texte = m.group(1) or "", m.group(2) or "", m.group(3)
        slug = "small" if mod.strip() else "default"
        return (
            '<label class="toggle-wrapper"><div class="toggle-item-wrapper">'
            '<input class="toggle-input" id="toggle-%s" role="switch"'
            ' type="checkbox"/>'
            '<span class="toggle-button-wrapper%s">'
            '<span class="toggle-button-bg"></span>'
            '<span class="toggle-button-circle-inside%s"></span>'
            '</span></div><span>%s</span></label>' % (slug, mod, mod2, texte))

    return RE_INTERRUPTEUR.sub(sub, s), n


# --- 4. les textes de remplacement -----------------------------------------
RE_IMG = re.compile(r'<img[^>]*>')
RE_ALT = re.compile(r'alt="([^"]*)"')


def passe_alt(s):
    n = 0

    def sub(m):
        nonlocal n
        balise = m.group(0)
        a = RE_ALT.search(balise)
        if not a or " - Four Seasons Properties" not in a.group(1):
            return balise
        # Le logo garde un nom : c'est le lien vers l'accueil qui le porte.
        src = re.search(r'src="([^"]*)"', balise)
        est_logo = bool(src) and "logo-" in src.group(1)
        n += 1
        return RE_ALT.sub('alt="%s"' % ("Four Seasons Properties" if est_logo else ""),
                          balise, count=1)

    return RE_IMG.sub(sub, s), n


# --- 5. les etiquettes deliees de leur champ --------------------------------
CHAMPS = ("input", "select", "textarea")

# Les types qui ne portent pas d'etiquette au-dessus d'eux : un bouton se nomme
# par son texte, un champ cache ne se nomme pas.
SANS_ETIQUETTE = ("hidden", "submit", "button", "image", "reset")


def passe_etiquettes(s):
    """Relie les etiquettes dont le « for » ne designe aucun identifiant.

    La reparation se lit dans le balisage, pas dans une table : chaque
    etiquette du gabarit partage un bloc avec le champ qu'elle nomme. On ne
    repare donc que le cas certain — le bloc de l'etiquette contient
    exactement un champ, et ce champ porte un identifiant. Deux champs dans le
    meme bloc, ou aucun, et on ne devine pas : l'etiquette est laissee telle
    quelle et signalee.

    Sauf si elle n'a pas de texte a annoncer : une etiquette qui ne contient
    qu'un glyphe de police d'icone est un dessin. La delier vaut mieux que la
    relier, car un nom accessible vide ou fait d'un caractere de zone privee
    l'emporterait sur le texte d'exemple du champ.
    """
    soup = BeautifulSoup(s, "html.parser")
    identifiants = {e["id"] for e in soup.find_all(id=True)}
    reliees = deliees = 0

    for etiquette in soup.find_all("label"):
        cible = etiquette.get("for")
        if not cible or cible in identifiants:
            continue
        if not lisible(etiquette.get_text()):
            del etiquette["for"]
            deliees += 1
            continue
        candidats = [c for c in etiquette.parent.find_all(CHAMPS)
                     if c.get("id") and c.get("type") not in SANS_ETIQUETTE]
        if len(candidats) != 1:
            print("  ? etiquette « %s » : %d champ(s) dans son bloc, "
                  "laissee telle quelle" % (etiquette.get_text(strip=True)[:30],
                                            len(candidats)))
            continue
        etiquette["for"] = candidats[0]["id"]
        reliees += 1

    return (str(soup), reliees, deliees) if (reliees or deliees) else (s, 0, 0)


def lisible(texte):
    """Le texte porte-t-il autre chose que des glyphes d'icone ?

    Les polices d'icone du gabarit dessinent dans la zone a usage prive
    d'Unicode (U+E000 a U+F8FF) : ce qui s'y trouve est un pictogramme, que
    rien n'oblige un lecteur d'ecran a prononcer.
    """
    return any(c.strip() and not "\ue000" <= c <= "\uf8ff" for c in texte)


def main():
    pages = pages_du_site()
    totaux = {"focus": 0, "contraste": 0, "switch": 0, "alt": 0,
              "reliees": 0, "deliees": 0}
    touchees = 0

    for chemin in pages:
        with open(chemin, encoding="utf-8") as fh:
            avant = fh.read()
        s = avant
        s, a = passe_focus(s)
        s, b = passe_contraste(s)
        s, c = passe_interrupteur(s)
        s, d = passe_alt(s)
        s, e, f = passe_etiquettes(s)
        if s != avant:
            with open(chemin, "w", encoding="utf-8") as fh:
                fh.write(s)
            touchees += 1
        totaux["focus"] += a
        totaux["contraste"] += b
        totaux["switch"] += c
        totaux["alt"] += d
        totaux["reliees"] += e
        totaux["deliees"] += f

    # Le bloc CSS de l'interrupteur, dans la feuille du site.
    bloc = 0
    with open(FEUILLE_SITE, encoding="utf-8") as fh:
        css = fh.read()
    if ".toggle-input" not in css:
        with open(FEUILLE_SITE, "a", encoding="utf-8") as fh:
            fh.write("\n" + BLOC_INTERRUPTEUR + "\n")
        bloc = 1

    print("pages examinees      : %d" % len(pages))
    print("pages modifiees      : %d" % touchees)
    print("  <link> focus pose  : %d" % totaux["focus"])
    print("  contrastes releves : %d" % totaux["contraste"])
    print("  interrupteurs      : %d" % totaux["switch"])
    print("  textes alternatifs : %d" % totaux["alt"])
    print("  etiquettes reliees : %d" % totaux["reliees"])
    print("  etiquettes deliees : %d" % totaux["deliees"])
    print("bloc CSS interrupteur: %s" % ("ajoute" if bloc else "deja present"))
    if not os.path.exists(FEUILLE_FOCUS):
        print("! css/myproperties-focus.css absent — le <link> pointe dans le vide")


if __name__ == "__main__":
    main()
