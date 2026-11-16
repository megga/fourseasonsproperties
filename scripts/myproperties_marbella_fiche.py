"""La fiche d'un bien du site Marbella (fspmarbella.com).

Maquette retenue par Julien le 13.11.2026 (« Fiche Villa Olie ») : l'ordre de
la fiche de l'agence partenaire, aux couleurs du site. De haut en bas : la
grande photo (et l'accès à la galerie, à la vidéo, aux plans), le nom, le
lieu, quatre repères, le début de la description, le prix, la galerie, la
vidéo, les plans par étage, le récapitulatif (chiffres, frais, prix) et la
carte du quartier.

Importé par scripts/myproperties-site-marbella.py, qui l'appelle sur la copie
déployée : le site principal garde ses fiches. Tout vient de
config/myproperties-objets.json, texte du client tel quel. Ce qui manque à un
bien (plans, vidéo, carte, un chiffre) ne s'affiche pas. Le comportement (photo
suivante, onglets des plans, description, vidéo, visionneuse) est dans
js/myproperties-marbella.js ; la mise en forme dans
css/myproperties-marbella.css.
"""
import html
import json
import re
import urllib.parse

ESC = html.escape

TEXTES = {
    "fr": {
        "type": "Type", "ch": "Chambres", "sdb": "Salles de bain", "lieu": "Lieu",
        "galerie": "Galerie", "video": "Vidéo", "plans": "Plans", "voir": "Voir les {n} photos",
        "plus": "Description complète", "moins": "Réduire la description", "prix": "Prix",
        "carte": "Localisation", "agrandir": "Agrandir la carte", "precedente": "Photo précédente", "suivante": "Photo suivante",
        "lire": "Lire la vidéo", "fermer": "Fermer", "medias": "Médias", "etages": "Étages",
        "hab": "m² habitables", "ter": "m² terrain", "park": "Parkings", "expo": "Exposition",
        "ibi": "Impôt foncier (IBI)", "ordures": "Taxe des ordures", "copro": "Charges de copropriété",
        "photos_de": "Photos de {t}", "bref": "En bref", "carte_de": "Carte du quartier de {l}",
        "meuble": "Ameublement", "promoteur": "Promoteur", "livraison": "Livraison", "annee": "Construction",
        "ref": "Réf.",
    },
    "en": {
        "type": "Type", "ch": "Bedrooms", "sdb": "Bathrooms", "lieu": "Location",
        "galerie": "Gallery", "video": "Video", "plans": "Floor plans", "voir": "View {n} photos",
        "plus": "Full description", "moins": "Shorter description", "prix": "Price",
        "carte": "Location", "agrandir": "Enlarge the map", "precedente": "Previous photo", "suivante": "Next photo",
        "lire": "Play the video", "fermer": "Close", "medias": "Media", "etages": "Floors",
        "hab": "m² built", "ter": "m² plot", "park": "Parking", "expo": "Orientation",
        "ibi": "Property tax (IBI)", "ordures": "Garbage tax", "copro": "Community fees",
        "photos_de": "Photos of {t}", "bref": "At a glance", "carte_de": "Map of {l}",
        "meuble": "Furnishing", "promoteur": "Developer", "livraison": "Handover", "annee": "Built",
        "ref": "Ref.",
    },
}
CATEGORIES_EN = {"Appartement": "Apartment", "Maison de ville": "Townhouse", "Terrain": "Plot", "Maison": "House", "Immeuble": "Building"}
POINTS_EN = {"nord": "north", "sud": "south", "est": "east", "ouest": "west"}

TRAIT = 'fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"'
ICONES = {
    "type": '<path d="M3.5 11L12 4l8.5 7v9h-17z"/>',
    "ch": '<path d="M3 18V8m0 6h18v4M21 14v-2a3 3 0 00-3-3h-7v5M7.5 11.5a1.5 1.5 0 100-.01"/>',
    "sdb": '<path d="M4 12h16v2a5 5 0 01-5 5H9a5 5 0 01-5-5v-2zM6 12V6a2 2 0 014 0M7 19l-1 2m11-2l1 2"/>',
    "lieu": '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0113 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
    "hab": '<path d="M4 11l8-6 8 6v8H4v-8zm6 8v-5h4v5"/>',
    "ter": '<path d="M4 5h16v14H4zM4 9h4V5m12 10h-5v4"/>',
    "park": '<path d="M5 16v3m14-3v3M4 16h16v-3l-2-5H6l-2 5z"/><circle cx="8" cy="13" r=".8"/><circle cx="16" cy="13" r=".8"/>',
    "expo": '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
    "ibi": '<circle cx="12" cy="12" r="10"/><path d="M15.5 8.5a4 4 0 100 7M7 11h6M7 13.5h6"/>',
    "ordures": '<circle cx="12" cy="12" r="10"/><path d="M8 8.5h8M10.5 8.5V7h3v1.5M9 8.5l.7 8.5h4.6l.7-8.5"/>',
    "copro": '<circle cx="12" cy="12" r="10"/><path d="M8 17V9l4-2.5L16 9v8M10.5 17v-3h3v3"/>',
    "meuble": '<path d="M5 11V8a2 2 0 012-2h10a2 2 0 012 2v3M3 13a2 2 0 014 0v2h10v-2a2 2 0 014 0v5H3zM6 18v2m12-2v2"/>',
    "promoteur": '<path d="M4 21V7l6-3v17M10 21V9l10 3v9M3 21h18M7 10v.01M7 14v.01M14 15v.01M17 15v.01"/>',
    "livraison": '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4m6-4v4"/>',
    "annee": '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4m6-4v4"/>',
    "g": '<path d="M15 5l-7 7 7 7"/>',
    "d": '<path d="M9 5l7 7-7 7"/>',
    "x": '<path d="M6 6l12 12M18 6L6 18"/>',
}
LECTURE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4l14 8-14 8z" fill="currentColor"/></svg>'
# Clé de config/myproperties-objets.json (détails) → repère de la fiche.
CLES = {"ch": "Chambres", "sdb": "Salles de bains", "hab": "Surface habitable", "ter": "Surface du terrain",
        "park": "Parkings", "expo": "Exposition", "ibi": "Impôt foncier (IBI)", "ordures": "Taxe des ordures",
        "copro": "Charges de copropriété", "meuble": "Ameublement", "promoteur": "Promoteur",
        "livraison": "Livraison", "annee": "Année de construction"}


def icone(nom):
    return f'<svg viewBox="0 0 24 24" {TRAIT} aria-hidden="true">{ICONES[nom]}</svg>'


def detail(annonce, cle, langue):
    """Un détail du bien, en anglais quand la traduction en porte un. None s'il manque."""
    for i, (k, v) in enumerate(annonce["details"]):
        if k != cle:
            continue
        if langue == "en":
            en = annonce.get("en", {}).get("details") or []
            if i < len(en) and en[i]:
                v = en[i]
            elif cle == "Exposition":
                v = "-".join(POINTS_EN.get(p.lower(), p) for p in v.split("-")).capitalize()
        v = (v or "").strip()
        return None if v in ("", "\u2014", "\u2013") else v
    return None


def nombre(v):
    """« 937 m² » → « 937 » ; « 67 m² (717 pi²) » → « 67 » (les m², sans les pieds carrés)."""
    if not v:
        return v
    m = re.match(r"\s*([\d’',.]+)\s*m²", v)
    return m.group(1) if m else v.replace(" m²", "")


def element(e, cache):
    """Un élément de la description : un paragraphe, ["titre", texte] ou ["liste", [lignes]].

    Même forme que scripts/myproperties-annonces.py (rend_description).
    """
    attr = ' class="fm-suite" hidden' if cache else ""
    if isinstance(e, str):
        return f"<p{attr}>{ESC(e)}</p>"
    genre, contenu = e
    if genre == "titre":
        return f"<h3{attr}>{ESC(contenu)}</h3>"
    return f"<ul{attr}>" + "".join(f"<li>{ESC(l)}</li>" for l in contenu) + "</ul>"


def separe(annonce, langue):
    """Les photos d'un côté, les plans de l'autre : [(fichier, légende)]."""
    legendes = annonce.get("en", {}).get("photos") if langue == "en" else None
    photos, plans = [], []
    for i, (fichier, legende) in enumerate(annonce["photos"]):
        if langue == "en" and legendes and i < len(legendes) and legendes[i]:
            legende = legendes[i]
        # Un plan s'appelle « <bien>-plan-<n>.jpg » : on regarde ce qui suit le
        # nom du bien, pas tout le nom (« …-payment-plan-01.jpg » est une photo).
        est_plan = fichier.startswith(annonce["slug"] + "-plan")
        (plans if est_plan else photos).append((fichier, legende))
    return photos, plans


def etage(legende):
    """« Villa Olie, plan : sous-sol » → « Sous-sol »."""
    nom = legende.split(":", 1)[-1].strip()
    return nom[:1].upper() + nom[1:]


def video(annonce):
    """La première vidéo déposée dans R2 (un lien externe ne s'affiche pas ici)."""
    for ref, _ in annonce.get("videos") or []:
        if not ref.startswith("http"):
            return ref
    return None


def carte(lieu, quartiers, t, mapbox=None):
    """La carte du quartier : un cercle, jamais une adresse.

    mapbox : un jeton public Mapbox (pk.…). Avec lui, le fond est une image
    Mapbox Static, sinon la carte OpenStreetMap. Les deux sont fixes.
    """
    point = quartiers.get(lieu)
    if not point:
        return ""
    zone = point["precision"] == "zone"
    lat, lon = point["lat"], point["lon"]
    titre = ESC(t['carte_de'].format(l=lieu))
    classe = ""
    grande = ""
    if mapbox:
        # Concept « Brume », choisi par Julien le 13.11.2026 : le fond clair de
        # Mapbox, la mer et les lacs recolorés au bleu du site par Mapbox même,
        # puis tout le fond voilé de brume (CSS), le cercle en bleu marine.
        zoom = 12 if zone else 13
        eau = urllib.parse.quote(json.dumps({"id": "eau", "type": "fill", "source": "composite",
                                             "source-layer": "water", "paint": {"fill-color": "#72a5f1"}},
                                            separators=(",", ":")))
        reglages = (f"?addlayer={eau}&amp;before_layer=waterway-label"
                    f"&amp;attribution=false&amp;logo=false&amp;access_token={ESC(mapbox)}")
        base = f"https://api.mapbox.com/styles/v1/mapbox/light-v11/static/{lon:.4f},{lat:.4f},{zoom}"
        source = f"{base}/1280x416@2x{reglages}"
        # La même carte en grand (Julien, 13.11.2026 : au clic, en grand, refermable) :
        # plus haute, chargée seulement à l'ouverture.
        grande = f"{base}/1280x900@2x{reglages}"
        fond = (f'<img class="fm-mapbox" src="{source}" alt="{titre}" loading="lazy" decoding="async">'
                '<span class="fm-voile" aria-hidden="true"></span>')
        classe = " fm-brume"
    else:
        dlon, dlat = (0.07, 0.026) if zone else (0.04, 0.015)
        bbox = f"{lon - dlon:.4f},{lat - dlat:.4f},{lon + dlon:.4f},{lat + dlat:.4f}"
        fond = f'<iframe src="https://www.openstreetmap.org/export/embed.html?bbox={bbox}&amp;layer=mapnik" title="{titre}" loading="lazy" tabindex="-1"></iframe>'
    cercle = f'<span class="fm-zone{" fm-large" if zone else ""}" aria-hidden="true"></span>'
    if not grande:
        return f"""
<section class="fm-carte" aria-label="{t['carte']}">
<h2 class="fm-titre">{t['carte']}</h2>
<div class="fm-fond{classe}">
{fond}
{cercle}
</div>
</section>"""
    return f"""
<section class="fm-carte" aria-label="{t['carte']}">
<h2 class="fm-titre">{t['carte']}</h2>
<button class="fm-fond{classe} fm-agrandir" type="button" aria-label="{t['agrandir']}">
{fond}
{cercle}
</button>
<dialog class="fm-carte-grande" aria-label="{titre}">
<button class="fm-fermer" type="button" aria-label="{t['fermer']}">{icone("x")}</button>
<div class="fm-fond{classe} fm-plein"><img class="fm-mapbox" data-src="{grande}" alt="{titre}"><span class="fm-voile" aria-hidden="true"></span>{cercle}</div>
</dialog>
</section>"""


def corps(annonce, langue, quartiers, autre_langue, accroche=True, lieu=None, mapbox=None):
    """Le corps de la fiche, entre <body> et </body>.

    lieu : imposé par l'appelant (la commune, sur le site principal) ; sinon le
    quartier du bien.
    """
    t = TEXTES[langue]
    en = annonce.get("en", {}) if langue == "en" else {}
    titre = en.get("titre") or annonce["titre"]
    prix = en.get("prix") or annonce["prix"]
    accroche = (en.get("accroche") or annonce.get("accroche") or "") if accroche else ""
    description = (en.get("description") if langue == "en" else None) or annonce["description"]
    lieu = lieu or detail(annonce, "Quartier", "fr") or annonce["adresse"].split(",")[0]
    categorie = annonce["categorie"] if langue == "fr" else CATEGORIES_EN.get(annonce["categorie"], annonce["categorie"])
    photos, plans = separe(annonce, langue)
    fichier_video = video(annonce)
    img = lambda f: f"/images/{ESC(f)}"
    long = ' class="fm-long"' if len(titre) > 34 else ""

    cachee = ' aria-hidden="true" loading="lazy"'
    une = "".join(f'<img src="{img(f)}" alt="{ESC(l)}"{"" if i == 0 else cachee}>'
                  for i, (f, l) in enumerate(photos[:5]))
    fleches = (f'<button class="fm-fleche fm-g" type="button" aria-label="{t["precedente"]}">{icone("g")}</button>'
               f'<button class="fm-fleche fm-d" type="button" aria-label="{t["suivante"]}">{icone("d")}</button>'
               if len(photos) > 1 else "")
    acces = [f'<a href="#galerie">{t["galerie"]}<span class="fm-vignette"><img src="{img(photos[0][0])}" alt="" loading="lazy"></span></a>']
    if fichier_video:
        apercu = photos[min(1, len(photos) - 1)][0]
        acces.append(f'<a href="#video">{t["video"]}<span class="fm-vignette"><img src="{img(apercu)}" alt="" loading="lazy">'
                     f'<span class="fm-lecture">{LECTURE}</span></span></a>')
    if plans:
        acces.append(f'<a href="#plans">{t["plans"]}<span class="fm-vignette fm-plan"><img src="{img(plans[min(1, len(plans) - 1)][0])}" alt="" loading="lazy"></span></a>')

    def repere(cle, valeur):
        return (f'<li data-repere="{cle}"><span class="fm-ic">{icone(cle)}</span><p><small>{t[cle]}</small>'
                f'<span>{ESC(valeur)}</span></p></li>') if valeur else ""
    reperes = (repere("type", categorie) + repere("ch", detail(annonce, CLES["ch"], langue))
               + repere("sdb", detail(annonce, CLES["sdb"], langue)) + repere("lieu", lieu))

    paragraphes = "".join(element(e, i >= 2) for i, e in enumerate(description))
    bouton_plus = (f'<button class="fm-bouton" type="button" data-plus="{t["plus"]}" data-moins="{t["moins"]}" aria-expanded="false">{t["plus"]}</button>'
                   if len(description) > 2 else "")

    galerie = "".join(f'<button type="button" data-photo="{i}"><img src="{img(f)}" alt="{ESC(l)}" loading="lazy"></button>'
                      for i, (f, l) in enumerate(photos[:6]))
    voir = (f'<button class="fm-toutes" type="button" data-photo="0">{t["voir"].format(n=len(photos))}</button>'
            if len(photos) > 6 else "")
    liste = json.dumps([[img(f), l] for f, l in photos], ensure_ascii=False).replace("</", "<\\/")

    bloc_video = ""
    if fichier_video:
        affiche = photos[min(1, len(photos) - 1)][0]
        bloc_video = (f'<section class="fm-video" id="video" aria-label="{t["video"]}">'
                      f'<video src="/videos/{ESC(fichier_video)}" poster="{img(affiche)}" preload="none" playsinline></video>'
                      f'<button type="button" aria-label="{t["lire"]}">{LECTURE}</button></section>')

    bloc_plans = ""
    if plans:
        onglets = "".join(f'<button type="button" role="tab" aria-selected="{"true" if i == 0 else "false"}" data-plan="{i}">{ESC(etage(l))}</button>'
                          for i, (_, l) in enumerate(plans))
        images = "".join(f'<img src="{img(f)}" alt="{ESC(l)}" data-plan="{i}" loading="lazy"{"" if i == 0 else " hidden"}>'
                         for i, (f, l) in enumerate(plans))
        bloc_plans = (f'<section class="fm-plans" id="plans"><h2 class="fm-titre">{t["plans"]}</h2>'
                      + (f'<div class="fm-onglets" role="tablist" aria-label="{t["etages"]}">{onglets}</div>' if len(plans) > 1 else "")
                      + f'<figure>{images}</figure></section>')

    def chiffre(cle, valeur, est_nombre=True):
        if not valeur:
            return ""
        return f'<li><span class="fm-ic">{icone(cle)}</span><b>{ESC(nombre(valeur) if est_nombre else valeur)}</b><small>{t[cle]}</small></li>'
    chiffres = (chiffre("ch", detail(annonce, CLES["ch"], langue)) + chiffre("sdb", detail(annonce, CLES["sdb"], langue))
                + chiffre("hab", detail(annonce, CLES["hab"], langue)) + chiffre("ter", detail(annonce, CLES["ter"], langue))
                + chiffre("park", detail(annonce, CLES["park"], langue)) + chiffre("expo", detail(annonce, CLES["expo"], langue), False)
                + "".join(chiffre(c, detail(annonce, CLES[c], langue), False) for c in ("meuble", "livraison", "promoteur", "annee")))
    frais = "".join(f'<li><span class="fm-ic">{icone(c)}</span><p><b>{ESC(v)}</b><small>{t[c]}</small></p></li>'
                    for c in ("ibi", "copro", "ordures") if (v := detail(annonce, CLES[c], langue)))
    recap_photo = photos[len(photos) // 2][0]

    return f"""
<header class="mb-barre"><div class="mb-barre-dedans"><a class="mb-logo" href="../"><img src="/images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg" alt="Four Seasons Properties"/></a><nav class="mb-langue mb-langue-haut" aria-label="Langue">{autre_langue}</nav></div></header>
<main class="fm">
<section class="fm-une" aria-label="{ESC(t['photos_de'].format(t=titre))}">{une}{fleches}
<nav class="fm-acces" aria-label="{t['medias']}">{''.join(acces)}</nav>
</section>
<div class="fm-gout">
<section class="fm-tete"><h1{long}>{ESC(titre)}</h1><p class="fm-lieu">{ESC(lieu)}</p>{f'<p class="fm-ref">{t["ref"]} {ESC(annonce["reference"])}</p>' if annonce.get("reference") else ""}</section>
<ul class="fm-reperes">{reperes}</ul>
<div class="fm-texte">{paragraphes}
<p class="fm-prix"><small>{t['prix']}</small>{ESC(prix)}</p>
{bouton_plus}
</div>
</div>
<section class="fm-galerie" id="galerie"><h2 class="fm-titre">{t['galerie']}</h2>
<div class="fm-photos">{galerie}{voir}</div>
<script type="application/json" id="fm-photos">{liste}</script>
</section>
<div class="fm-gout">{bloc_video}</div>
{bloc_plans}
<div class="fm-gout">
<section class="fm-recap" aria-label="{t['bref']}">
<div class="fm-recap-photo"><img src="{img(recap_photo)}" alt="" loading="lazy"></div>
<div class="fm-panneau">
<h2{long}>{ESC(titre)}</h2>
{f'<p class="fm-accroche">{ESC(accroche)}</p>' if accroche else ''}
<p class="fm-lieu2">{ESC(lieu)}</p>
<ul class="fm-chiffres">{chiffres}</ul>
<div class="fm-frais">{f'<ul>{frais}</ul>' if frais else '<span></span>'}<p class="fm-prix">{ESC(prix)}</p></div>
</div>
</section>
{carte(lieu, quartiers, t, mapbox)}
</div>
</main>
<dialog class="fm-visionneuse" aria-label="{t['galerie']}">
<button class="fm-fermer" type="button" aria-label="{t['fermer']}">{icone("x")}</button>
<button class="fm-fleche fm-g" type="button" aria-label="{t['precedente']}">{icone("g")}</button>
<img alt="">
<button class="fm-fleche fm-d" type="button" aria-label="{t['suivante']}">{icone("d")}</button>
</dialog>
<footer class="mb-pied"><p>{{DOMAINE}}</p><nav class="mb-langue" aria-label="Langue">{autre_langue}</nav></footer>"""
