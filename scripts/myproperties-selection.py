#!/usr/bin/env python3
"""Réduit le scrape Houz aux pages retenues et remet une vraie navigation.

Le template livre 57 pages : une vitrine de ses propres variantes (trois homes,
trois blogs, trois contacts…) dont le menu n'est qu'un catalogue. On garde les
41 pages choisies, on remonte à la racine celles dont le chemin de variante ne
distingue plus rien (home-v1, blog-v3, contact-v1) et on reconstruit menu et
pied de page en navigation utilisable.

Chirurgical : on ne touche ni aux <script>/<style>, ni aux classes, ni aux
data-* — les liens sont clonés depuis un prototype pris dans la page elle-même,
donc le câblage Webflow (IX2, dropdown) reste intact.

Usage : python3 scripts/myproperties-selection.py templates/myproperties [--dry-run]
"""
import copy, os, re, sys, urllib.parse
from bs4 import BeautifulSoup

ROOT = next((a for a in sys.argv[1:] if not a.startswith("-")), "templates/myproperties")
DRY = "--dry-run" in sys.argv

# ── Pages supprimées : variantes de démo, pages de vente du template, tunnel
# d'achat de crédits et catégories de blog non retenues.
DROP = [
    "index.html",                      # page de vente du template (« Sales »)
    "agents.html", "properties.html", "search.html",
    "subscribe.html", "coming-soon.html",
    "home-pages/home-v2.html", "home-pages/home-v3.html",
    "blog-pages/blog-v1.html", "blog-pages/blog-v2.html",
    "blog-category/articles.html", "blog-category/news.html",
    "blog-category/resources.html",
    "contact-pages/contact-v2.html", "contact-pages/contact-v3.html",
    "template-pages/start-here.html",
]
# Le parcours payant de dépôt d'annonce est conservé : pricing.html, les trois
# pages produit (les crédits) et checkout.html. Le panier de l'en-tête reste
# donc en place, ses liens ont de nouveau une destination.

# ── Ces trois pages remontent à la racine : uniques dans la sélection, leur chemin
# de variante ne distinguait plus rien et se lisait dans l'URL. À plat plutôt
# qu'en blog/index.html : Cloudflare Pages sert « blog.html » à /blog sans slash
# final, là où un index de dossier redirigerait /blog vers /blog/.
PROMOTE = {"home-pages/home-v1.html": "index.html",
           "blog-pages/blog-v3.html": "blog.html",
           "contact-pages/contact-v1.html": "contact.html"}

# ── Le menu cible, en chemins relatifs à la racine du site.
PROPERTIES = [("By location", "property-location/los-angeles.html"),
              ("By type of property", "property-category/houses.html"),
              ("By type", "property-type/for-sales.html")]
UTILITY = [("Style guide", "template-pages/styles-and-components.html"),
           ("Password protected", "401.html"),
           ("404 Not found", "404.html"),
           ("Licenses", "template-pages/licensing.html"),
           ("Changelog", "template-pages/changelog.html")]
# detemplatize.py supprime « template-pages/licenses.html » — c'est la page de
# licences de l'auteur du template — et le fait avant sa passe de nettoyage,
# donc aucune version scrubée n'en subsiste. On la renomme en amont : elle
# échappe au filtre et se fait nettoyer comme les autres pages.
RENAME = {"template-pages/licenses.html": "template-pages/licensing.html"}
TOP_BEFORE = [("Home", "index.html"), ("About", "about.html")]
TOP_AFTER = [("Blog", "blog.html"), ("FAQs", "faqs.html"),
             ("Contact", "contact.html"), ("Pricing", "pricing.html")]
BUTTON = ("Post a property", "submit-property.html")
FOOTER_PAGES = TOP_BEFORE + PROPERTIES + TOP_AFTER + [BUTTON]

# ── Renvois du corps des pages vers une page supprimée : on repointe vers
# l'équivalent conservé quand il en existe un, sinon on retire l'affordance
# plutôt que de laisser un bouton qui ne mène nulle part.
# Les pages remontées à la racine laissent derrière elles des renvois vers leur
# ancien chemin — pagination du blog, badge « All », bouton de contact — que le
# menu reconstruit ne couvre pas : d'où PROMOTE fondu dans la table.
REPOINT = {"properties.html": "property-type/for-sales.html",
           "blog-pages/blog-v1.html": "blog.html",
           "blog-pages/blog-v2.html": "blog.html",
           **PROMOTE}
# Badges de catégorie : aucune page de catégorie retenue. On enlève le href et
# on garde le <a> — les classes de style (.badge) sont portées par lui.
UNLINK = ("blog-category/",)
# Plus aucune destination : « Browse all agents » (pas de liste d'agents dans la
# sélection) et la loupe de l'en-tête (page de recherche supprimée).
DROP_LINK = ("agents.html", "search.html")


# « ../ » en tête d'URL seulement : précédé d'un mot, d'un point ou d'un slash,
# ce n'en est pas une, on laisse.
URL_PREFIX = re.compile(r'(?<![\w./])\.\./')
# Un srcset porte plusieurs URL séparées par des virgules : réécrire seulement
# la première laisserait toutes les autres pointer un cran trop haut.
URL_ATTRS = ("href", "src", "srcset", "poster", "action", "content",
             "data-video-urls", "data-poster-url")


def promote(html):
    """Passe une page de profondeur 1 à la racine : « ../x » devient « x »."""
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup.find_all(True):
        for k in URL_ATTRS:
            if tag.has_attr(k) and isinstance(tag[k], str):
                tag[k] = URL_PREFIX.sub("", tag[k])
        if tag.has_attr("style"):
            tag["style"] = URL_PREFIX.sub("", tag["style"])
    for st in soup.find_all("style"):
        if st.string:
            st.string = URL_PREFIX.sub("", st.string)
    return str(soup)


def rel(target, page):
    """Chemin de `target` (relatif à la racine) vu depuis `page`."""
    depth = page.count("/")
    return "../" * depth + target


def set_label(a, text):
    """Remplace le libellé visible sans toucher à la structure interne."""
    for s in a.find_all(string=True):
        if s.strip():
            s.replace_with(text)
            return
    a.string = text


def make_link(proto, label, target, page):
    """Clone un lien prototype et lui donne libellé, cible et état courant."""
    node = copy.deepcopy(proto)
    a = node if node.name == "a" else node.find("a")
    a["href"] = rel(target, page)
    set_label(a, label)
    cls = [c for c in a.get("class", []) if c != "w--current"]
    if target == page:
        cls.append("w--current")
    a["class"] = cls
    return node


def fill_groups(col, items, page, stack=False):
    """Réécrit les liens d'une colonne, en les répartissant sur ses sous-listes.

    On descend d'abord jusqu'au conteneur des liens : vider la colonne entière
    emporterait son titre, qui est un frère de la grille et non un parent.

    `stack` empile tout dans la première sous-liste au lieu de répartir : la
    grille du déroulant est taillée pour une vingtaine de liens de démo, y
    étaler trois entrées ne donnerait qu'un grand vide.
    """
    grid = next((c for c in col.find_all(recursive=False) if c.find("a")), col)
    links = grid.find_all("a")
    if not links:
        return False
    proto = links[0]
    proto = proto.parent if proto.parent.name == "li" else proto
    proto = copy.deepcopy(proto)

    cols = grid.find_all("ul", recursive=False) or [grid]
    for c in cols:
        c.clear()
    if stack:
        cols = cols[:1]
    n = len(cols)
    # répartition contiguë : 9 liens sur 3 colonnes -> 3/3/3
    size, extra = divmod(len(items), n)
    i = 0
    for k, col in enumerate(cols):
        take = size + (1 if k < extra else 0)
        for label, target in items[i:i + take]:
            col.append(make_link(proto, label, target, page))
        i += take
    return True


def set_heading(col, text):
    h = col.find(class_="mg-bottom-40px")
    if h:
        inner = h.find("div") or h
        inner.string = text


def rebuild_nav(soup, page):
    nav = soup.find("nav")
    ul = nav.find(class_="list-nav-menu") if nav else None
    if not ul:
        return False
    lis = ul.find_all("li", recursive=False)
    drop_li = next((l for l in lis if l.find(class_="dropdown-wrapper")), None)
    btn_li = next((l for l in lis if "header-buttons" in l.get("class", [])), None)
    simple = next((l for l in lis if l is not drop_li and l is not btn_li
                   and l.find("a")), None)
    if not (drop_li and simple):
        return False

    # Le dropdown « Pages » devient « Properties ».
    tog = drop_li.find(class_="dropdown-toogle")
    if tog:
        lbl = tog.find("div")
        if lbl:
            lbl.string = "Properties"
    cols = drop_li.find(class_="dropdown-menu-grid-2-col")
    if cols:
        c = cols.find_all("div", recursive=False)
        if len(c) >= 2:
            set_heading(c[0], "Properties")
            fill_groups(c[0], PROPERTIES, page, stack=True)
            set_heading(c[1], "Utility pages")
            fill_groups(c[1], UTILITY, page)

    proto = copy.deepcopy(simple)
    new = [make_link(proto, l, t, page) for l, t in TOP_BEFORE]
    new.append(drop_li.extract())
    new += [make_link(proto, l, t, page) for l, t in TOP_AFTER]
    if btn_li:
        b = btn_li.extract()
        a = b.find("a")
        a["href"] = rel(BUTTON[1], page)
        set_label(a, BUTTON[0])
        new.append(b)
    ul.clear()
    for n in new:
        ul.append(n)
    return True


def rebuild_footer(soup, page):
    foot = soup.find("footer")
    grid = foot.find(class_="menu-grid-2-col") if foot else None
    if not grid:
        return False
    cols = grid.find_all("div", recursive=False)
    if len(cols) < 2:
        return False
    set_heading(cols[0], "Pages")
    fill_groups(cols[0], FOOTER_PAGES, page)
    set_heading(cols[1], "Utility pages")
    fill_groups(cols[1], UTILITY, page)
    return True


def fix_body_links(soup, page):
    """Répare les renvois du corps de page laissés morts par la sélection."""
    n = 0
    for a in soup.find_all("a", href=True):
        h = a["href"].strip()
        if not h or h.startswith(("http", "#", "mailto:", "tel:", "javascript:")):
            continue
        t = os.path.normpath(os.path.join(os.path.dirname(page),
                                          h.split("#")[0].split("?")[0]))
        t = t.replace("\\", "/")
        if t in REPOINT:
            a["href"] = rel(REPOINT[t], page)
        elif t.startswith(UNLINK):
            del a["href"]
        elif t in DROP_LINK:
            a.decompose()
        else:
            continue
        n += 1
    return n


def sweep_orphans():
    """Supprime les images que plus aucune page, feuille de style ou script
    n'appelle. On compare sur le nom de fichier, sous sa forme brute et sous sa
    forme percent-encodée : le doute profite au fichier, on préfère garder une
    image inutile que d'en casser une utilisée."""
    hay = []
    for d, _, fs in os.walk("."):
        for f in fs:
            if f.lower().endswith((".html", ".css", ".js")):
                hay.append(open(os.path.join(d, f), encoding="utf-8",
                                errors="ignore").read())
    hay = "\n".join(hay)
    orphans = [os.path.join(d, f) for d, _, fs in os.walk("images") for f in fs
               if f not in hay and urllib.parse.quote(f) not in hay]
    if not DRY:
        for p in orphans:
            os.remove(p)
    return len(orphans)


def main():
    os.chdir(ROOT)

    # 1. suppression des pages non retenues
    gone = [p for p in DROP if os.path.exists(p)]
    if not DRY:
        for p in gone:
            os.remove(p)
    print(f"Pages supprimées : {len(gone)}")

    # 1b. renommages destinés à survivre à detemplatize.py
    for old, new in RENAME.items():
        if os.path.exists(old) and not DRY:
            os.rename(old, new)
    print(f"Pages renommées : {len(RENAME)}")

    # 2. pages remontées à la racine (les refs passent de « ../x » à « x »)
    for src, dst in PROMOTE.items():
        if not os.path.exists(src):
            continue
        html = promote(open(src, encoding="utf-8").read())
        if not DRY:
            open(dst, "w", encoding="utf-8").write(html)
            os.remove(src)
            d = os.path.dirname(src)
            if d and not os.listdir(d):
                os.rmdir(d)
        print(f"  {src} -> {dst}")

    # 3. menu et pied de page reconstruits partout
    pages = sorted(os.path.relpath(os.path.join(d, f), ".").replace("\\", "/")
                   for d, _, fs in os.walk(".") for f in fs if f.endswith(".html"))
    nav_ok = foot_ok = links = 0
    for p in pages:
        soup = BeautifulSoup(open(p, encoding="utf-8"), "html.parser")
        n, f = rebuild_nav(soup, p), rebuild_footer(soup, p)
        k = fix_body_links(soup, p)
        nav_ok += n
        foot_ok += f
        links += k
        if (n or f or k) and not DRY:
            open(p, "w", encoding="utf-8").write(str(soup))
    print(f"Pages traitées : {len(pages)} | menu : {nav_ok} | pied : {foot_ok} | "
          f"renvois réparés : {links}")

    # 4. images que plus aucune page retenue n'appelle
    print(f"Images orphelines supprimées : {sweep_orphans()}")


if __name__ == "__main__":
    main()
