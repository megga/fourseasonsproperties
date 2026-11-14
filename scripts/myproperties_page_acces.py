"""La page du mot de passe de fourseasonsproperties.ch, et celle de fspmarbella.com.

Importé par scripts/myproperties-site-marbella.py, qui l'applique à la copie
déployée, avant scripts/myproperties-mise-en-ligne.py : sur le .ch (photo de
Genève et phrase de Greg), et sur le site Marbella, pour le jour où Greg le
ferme sous mot de passe (sa vidéo de bienvenue, sans phrase).
"""
import html
import os
import shutil

from bs4 import BeautifulSoup

ESC = html.escape

# La page du mot de passe (Greg, vocal du 14.11.2026) : une photo de Genève à
# la place de la vidéo, plus aucun texte du gabarit (ni « Accès protégé », ni
# la phrase, ni FR EN), en anglais seulement. Sous le logo, en petit, la
# phrase de Greg ; en bas à gauche, le champ « Password » ; dessous, la
# mention. La même page sert les deux langues et la porte d'un mandat
# confidentiel. Le worker (pageAcces) y retrouve l'encart d'erreur et le
# champ caché « path ».
#
# La photo (vue de Cologny sur la rade et le jet d'eau) est copiée sous
# images/charte/, que le worker laisse passer avant le mot de passe : les
# autres photos du site restent derrière la porte.
PHOTO_SOURCE = "cologny-01-vue-lac.jpg"
PHOTO = "images/charte/acces-geneve.jpg"
PHRASE = "Where Swiss Elegance meets luxury real estate"
LIBELLE = "Password"
BOUTON = "Enter"
ERREUR = "Incorrect password. Please try again."
MENTION = "© 2026 Four Seasons Properties"
ACCES_STYLE = """
.ac-fond::-webkit-media-controls-start-playback-button,.ac-fond::-webkit-media-controls{display:none!important;-webkit-appearance:none}
@font-face{font-family:'FSP Poppins';font-weight:400;font-display:swap;src:url(/fonts/poppins-400-latin.woff2) format('woff2')}
@font-face{font-family:'FSP Poppins';font-weight:500;font-display:swap;src:url(/fonts/poppins-500-latin.woff2) format('woff2')}
/* Une seule ligne verticale (la marge du logo), deux tailles : 15 (champ), 12 (tout le reste). */
:root{--ac-m:max(16px,4vw);--ac-encre:#0c1836}
html,body{margin:0;height:100%;background:var(--ac-encre)}
body{font-family:'FSP Poppins',system-ui,sans-serif;color:#fff;overflow:hidden}
*{box-sizing:border-box}
.ac-fond{position:fixed;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 30%}
.ac-voile{position:fixed;inset:0;background:rgba(12,24,54,.24)}
.ac-cache{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ac-barre{position:fixed;z-index:3;top:0;left:0;right:0;padding:28px var(--ac-m)}
.ac-barre img{display:block;height:30px;width:auto}
.ac-phrase,.ac-bas label,.ac-bas [type=submit],.ac-pied,.ac-bas .error-message-wrapper{font-size:12px;font-weight:500;letter-spacing:.04em}
.ac-phrase{margin:12px 0 0}
.ac-bas{position:fixed;z-index:2;left:var(--ac-m);right:var(--ac-m);bottom:84px}
.ac-bas .error-message-wrapper{display:none;margin-bottom:16px}
.ac-bas form{width:min(420px,100%);display:grid;grid-template-columns:1fr auto;column-gap:16px;row-gap:8px;align-items:end}
.ac-bas label{grid-column:1/-1}
.ac-bas [type=password]{width:100%;font:inherit;font-size:15px;line-height:1.6;padding:8px 0;border:0;border-bottom:2px solid #fff;border-radius:0;background:transparent;color:#fff;outline:none}
.ac-bas [type=submit]{font-family:inherit;padding:12px 28px;border:0;border-radius:0;background:#fff;color:var(--ac-encre);cursor:pointer}
.ac-pied{position:fixed;z-index:2;left:var(--ac-m);right:var(--ac-m);bottom:28px;margin:0}
@media(max-width:700px){.ac-fond{object-position:28% 30%}.ac-bas{bottom:112px}.ac-bas form{grid-template-columns:1fr;row-gap:16px}.ac-bas label{margin-bottom:-8px}.ac-bas [type=submit]{width:100%}}
"""


def copie_photo(dossier, images):
    """La photo de fond, rangée là où le worker la sert sans mot de passe."""
    os.makedirs(os.path.join(dossier, os.path.dirname(PHOTO)), exist_ok=True)
    shutil.copyfile(os.path.join(images, PHOTO_SOURCE), os.path.join(dossier, PHOTO))


def fond_photo(chemin=PHOTO):
    return f'<img class="ac-fond" src="/{chemin}" alt="" aria-hidden="true"/>'


def fond_video(video, video_mobile, affiche):
    """Une vidéo sans son qui boucle d'elle-même, son affiche le temps qu'elle arrive."""
    return (f'<video class="ac-fond" poster="{affiche}" autoplay muted loop playsinline preload="auto" aria-hidden="true">'
            f'<source src="{video_mobile}" media="(max-width: 820px)" type="video/mp4"><source src="{video}" type="video/mp4"></video>')


def refait(source, fond=None, phrase=PHRASE):
    """La page du mot de passe : le fond, le logo et sa phrase, le champ, la mention."""
    fond = fond or fond_photo()
    sous_logo = f'<p class="ac-phrase">{ESC(phrase)}</p>' if phrase else ""
    soup = BeautifulSoup(source, "html.parser")
    soup.html["lang"] = "en"
    for lien in soup.find_all("link", rel="stylesheet"):
        lien.decompose()
    titre = "Four Seasons Properties"
    if soup.title:
        soup.title.string = titre
    for meta in soup.select('meta[property="og:title"], meta[property="twitter:title"]'):
        meta["content"] = titre
    style = soup.new_tag("style")
    style.string = ACCES_STYLE
    soup.head.append(style)
    soup.body.clear()
    soup.body.attrs = {}
    soup.body.append(BeautifulSoup(f"""
{fond}
<div class="ac-voile"></div>
<header class="ac-barre"><a href="/"><img src="/images/charte/logo-dark-mode.svg" alt="Four Seasons Properties"/></a>{sous_logo}</header>
<main class="ac-bas">
<h1 class="ac-cache">{ESC(titre)}</h1>
<div class="error-message-wrapper"><div>{ESC(ERREUR)}</div></div>
<form action="/__acces" id="acces" method="post" name="acces">
<label for="pass">{ESC(LIBELLE)}</label>
<input autofocus id="pass" maxlength="256" name="pass" type="password" autocomplete="current-password"/>
<input type="submit" value="{ESC(BOUTON)}"/>
<input name="path" type="hidden" value="__chemin__"/>
</form>
</main>
<p class="ac-pied">{ESC(MENTION)}</p>""", "html.parser"))
    return str(soup)
