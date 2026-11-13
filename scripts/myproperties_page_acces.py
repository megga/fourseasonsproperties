"""La page du mot de passe du site principal, fourseasonsproperties.ch.

Importé par scripts/myproperties-site-marbella.py (--destination suisse), qui
l'applique à la copie déployée, avant scripts/myproperties-mise-en-ligne.py.
"""
import html

from bs4 import BeautifulSoup

ESC = html.escape

# La page du mot de passe du site principal (concept « P5 », Julien,
# 13.11.2026) : la vidéo de Marbella en plein écran, un voile uni, et tout le
# texte aligné sur la marge du logo. Textes du gabarit repris tels quels. Le
# worker (pageAcces) retouche toujours les mêmes ancres : la phrase
# « paragraph-large mg-top-small », l'encart « error-message-wrapper » et le
# champ caché « path ». La vidéo vient du site Marbella, public : le .ch
# n'ouvre rien de plus avant le mot de passe.
# Recoupée sans ses fondus au noir et sans son, elle boucle d'elle-même (13.11.2026 : l'ancienne boucle
# revenait en arrière à la main et faisait recharger les téléphones) ; 720p sur mobile.
ACCES_VIDEO = "https://fspmarbella.com/videos/acces-liora-1080.mp4"
ACCES_VIDEO_MOBILE = "https://fspmarbella.com/videos/acces-liora-720.mp4"
ACCES_AFFICHE = "https://fspmarbella.com/images/marbella-villa-liora-01.jpg"
ACCES_STYLE = """
.ac-fond::-webkit-media-controls-start-playback-button,.ac-fond::-webkit-media-controls{display:none!important;-webkit-appearance:none}
@font-face{font-family:'FSP Poppins';font-weight:400;font-display:swap;src:url(/fonts/poppins-400-latin.woff2) format('woff2')}
@font-face{font-family:'FSP Poppins';font-weight:500;font-display:swap;src:url(/fonts/poppins-500-latin.woff2) format('woff2')}
/* Règle stricte : une seule ligne verticale (la marge du logo), trois tailles :
   40 (titre), 15 (phrase, champ), 12 (tout le reste, un seul style). */
:root{--ac-m:max(16px,4vw);--ac-encre:#0c1836}
html,body{margin:0;height:100%;background:#fff}
body{font-family:'FSP Poppins',system-ui,sans-serif;color:#fff;overflow:hidden}
*{box-sizing:border-box}
.ac-fond{position:fixed;inset:0;width:100%;height:100%;object-fit:cover}
.ac-voile{position:fixed;inset:0;background:rgba(12,24,54,.32)}
.ac-barre{position:fixed;z-index:3;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:center;padding:28px var(--ac-m)}
.ac-barre img{display:block;height:30px;width:auto}
.ac-langue,.ac-langue a,.ac-bas label,.ac-bas [type=submit],.ac-pied,.ac-bas .error-message-wrapper{font-size:12px;font-weight:500;letter-spacing:.04em}
.ac-langue a{color:#fff;margin-left:16px;text-decoration:none}
.ac-bas{position:fixed;z-index:2;left:var(--ac-m);right:var(--ac-m);bottom:84px;display:flex;flex-direction:column;align-items:flex-start}
.ac-bas h1{margin:0;font-size:40px;font-weight:500;letter-spacing:.08em;line-height:1.1;text-transform:uppercase}
.ac-bas p.paragraph-large{margin:16px 0 0;max-width:420px;font-size:15px;line-height:1.6}
.ac-bas .error-message-wrapper{display:none;margin-top:16px}
.ac-bas form{margin-top:32px;width:min(420px,100%);display:grid;grid-template-columns:1fr auto;column-gap:16px;row-gap:8px;align-items:end}
.ac-bas label{grid-column:1/-1}
.ac-bas [type=password]{width:100%;font:inherit;font-size:15px;line-height:1.6;padding:8px 0;border:0;border-bottom:2px solid #fff;border-radius:0;background:transparent;color:#fff;outline:none}
.ac-bas [type=submit]{font-family:inherit;padding:12px 28px;border:0;border-radius:0;background:#fff;color:var(--ac-encre);cursor:pointer}
.ac-pied{position:fixed;z-index:2;left:var(--ac-m);right:var(--ac-m);bottom:28px;margin:0}
@media(max-width:700px){.ac-bas{bottom:112px}.ac-bas h1{font-size:30px}.ac-bas form{grid-template-columns:1fr;row-gap:16px}.ac-bas label{margin-bottom:-8px}.ac-bas [type=submit]{width:100%}}
@media(prefers-reduced-motion:reduce){.ac-fond{display:none}.ac-voile{background:var(--ac-encre)}}
"""


def refait(source):
    """La page du mot de passe, refaite au concept P5 avec ses propres textes."""
    soup = BeautifulSoup(source, "html.parser")
    texte = lambda sel: soup.select_one(sel).get_text(" ", strip=True)
    titre = texte("h1")
    phrase = soup.select_one("p.paragraph-large.mg-top-small").decode_contents()
    libelle = texte('label[for="pass"]')
    bouton = soup.select_one('input[type="submit"]')
    erreur = texte(".error-message-wrapper > div")
    mention = texte(".footer-bottom-v1 p")
    nav = soup.select_one("nav.langue")
    for e in nav.find_all(["span", "a"]):
        e.attrs.pop("class", None)
    langues_html = "".join(str(e) for e in nav.find_all(["span", "a"]) if e.get("aria-hidden") != "true")
    for lien in soup.find_all("link", rel="stylesheet"):
        lien.decompose()
    style = soup.new_tag("style")
    style.string = ACCES_STYLE
    soup.head.append(style)
    soup.body.clear()
    soup.body.attrs = {}
    soup.body.append(BeautifulSoup(f"""
<video class="ac-fond" poster="{ACCES_AFFICHE}" autoplay muted loop playsinline preload="auto" aria-hidden="true"><source src="{ACCES_VIDEO_MOBILE}" media="(max-width: 820px)" type="video/mp4"><source src="{ACCES_VIDEO}" type="video/mp4"></video>
<div class="ac-voile"></div>
<header class="ac-barre"><a href="/"><img src="/images/charte/logo-dark-mode.svg" alt="Four Seasons Properties"/></a><nav class="ac-langue" aria-label="Langue">{langues_html}</nav></header>
<main class="ac-bas">
<h1>{ESC(titre)}</h1>
<p class="paragraph-large mg-top-small">{phrase}</p>
<div class="error-message-wrapper"><div>{ESC(erreur)}</div></div>
<form action="/__acces" id="acces" method="post" name="acces">
<label for="pass">{ESC(libelle)}</label>
<input autofocus id="pass" maxlength="256" name="pass" type="password" autocomplete="current-password"/>
<input type="submit" value="{ESC(bouton['value'])}"/>
<input name="path" type="hidden" value="__chemin__"/>
</form>
</main>
<p class="ac-pied">{ESC(mention)}</p>""", "html.parser"))
    return str(soup)
