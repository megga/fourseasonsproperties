"""La page du mot de passe de fourseasonsproperties.ch, de fspdubai.com et de fspmarbella.com.

Importé par scripts/myproperties-site-marbella.py, qui l'applique à la copie
déployée, avant scripts/myproperties-mise-en-ligne.py : sur le .ch (photo de
Genève), sur le site Dubaï (une photo de Dubaï) et sur le site Marbella (sa
vidéo de bienvenue), pour le jour où Greg ferme ces deux-là sous mot de passe.
"""
import html
import os
import shutil

from bs4 import BeautifulSoup

ESC = html.escape

# La page du mot de passe (Greg, vocal du 14.11.2026) : une photo de Genève à
# la place de la vidéo, plus aucun texte du gabarit (ni « Accès protégé », ni
# la phrase, ni FR EN), en anglais seulement. En bas à gauche, le titre et la
# phrase de Greg (15.11.2026, les mêmes sur les trois sites, aux tailles de
# l'écran de bienvenue), le champ « Password » ; dessous, la mention. La même
# page sert les deux langues et la porte d'un mandat confidentiel. Le worker
# (pageAcces) y retrouve l'encart d'erreur et le champ caché « path ».
#
# La photo (vue de Cologny sur la rade et le jet d'eau) est copiée sous
# images/charte/, que le worker laisse passer avant le mot de passe : les
# autres photos du site restent derrière la porte.
# Depuis le 16.11.2026 (Greg) : un intérieur de villa, qui ne dit pas où l'on est, plutôt que le lac. C'est aussi
# l'affiche de la vidéo de fond (VIDEO_GENEVE), le temps qu'elle arrive.
PHOTO_SOURCE = "geneve-bienvenue.jpg"
VIDEO_GENEVE = ("/videos/geneve-bienvenue-1080.mp4", "/videos/geneve-bienvenue-720.mp4")
PHOTO = "images/charte/acces-geneve.jpg"
# Les deux lignes des pages d'accueil des trois sites (Greg, 15.11.2026), en
# anglais quelle que soit la langue : la page du mot de passe et l'écran de
# bienvenue de Marbella. Exactement ces majuscules. Une phrase par site depuis
# l'appel du 16.11.2026 (Swiss, Spanish, Dubai's Grandeur : DESTINATIONS de
# myproperties-site-marbella.py) ; celle-ci reste pour un site qui n'en dit pas.
PHRASE = "Where Elegance Meets Luxury Real Estate"
LIBELLE = "Password"
BOUTON = "Enter"
ERREUR = "Incorrect password. Please try again."
MENTION = "© 2026 Four Seasons Properties"
ACCES_STYLE = """
.ac-fond::-webkit-media-controls-start-playback-button,.ac-fond::-webkit-media-controls{display:none!important;-webkit-appearance:none}
@font-face{font-family:'FSP Poppins';font-weight:400;font-display:swap;src:url(/fonts/poppins-400-latin.woff2) format('woff2')}
@font-face{font-family:'FSP Poppins';font-weight:500;font-display:swap;src:url(/fonts/poppins-500-latin.woff2) format('woff2')}
@font-face{font-family:'FSP Serif';font-weight:400;font-display:swap;src:url(/fonts/instrument-serif-400-latin.woff2) format('woff2')}
/* Une seule ligne verticale (la marge du logo), l'échelle de l'écran de bienvenue : 28 à 36 selon la largeur (la phrase, trop grande à 64 puis à 52 sur ordinateur, Greg et Julien, 16.11.2026 ; dans le sérif du logo), 30 sur téléphone (40 était trop grand, Greg, 17.11.2026), 16 (champ : sous 16 px, Safari sur iPhone zoome à la saisie), 12 (le reste). Le nom est déjà dans le logo : pas de titre qui le redise (Julien, 15.11.2026). */
:root{--ac-m:max(16px,4vw);--ac-encre:#0c1836}
html,body{margin:0;height:100%;background:var(--ac-encre)}
body{font-family:'FSP Poppins',system-ui,sans-serif;color:#fff;overflow:hidden}
*{box-sizing:border-box}
.ac-fond{position:fixed;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 30%}
.ac-voile{position:fixed;inset:0;background:rgba(12,24,54,.24)}
.ac-barre{position:fixed;z-index:3;top:0;left:0;right:0;padding:28px var(--ac-m)}
.ac-barre img{display:block;width:351px;max-width:100%;height:auto}
.ac-bas label,.ac-bas [type=submit],.ac-pied,.ac-bas .error-message-wrapper{font-size:12px;font-weight:500;letter-spacing:.04em}
.ac-bas{position:fixed;z-index:2;left:var(--ac-m);right:var(--ac-m);bottom:84px}
.ac-phrase{margin:0 0 32px;max-width:900px;font-family:'FSP Serif',Georgia,serif;font-size:clamp(28px,2.4vw,36px);font-weight:400;line-height:1.05;letter-spacing:0}
.ac-bas .error-message-wrapper{display:none;margin-bottom:16px}
.ac-bas form{width:min(420px,100%);display:grid;grid-template-columns:1fr auto;column-gap:16px;row-gap:8px;align-items:end}
.ac-bas label{grid-column:1/-1}
/* L'identifiant, quand la page le demande (_worker.js, ajouteIdentifiant) : 16 px d'air avant « Password » sur ordinateur ; le téléphone a déjà ses 16 px entre les lignes. */
@media(min-width:701px){.ac-bas [name=identifiant]+label{margin-top:16px}}
.ac-bas [type=password],.ac-bas [name=identifiant]{width:100%;font:inherit;font-size:16px;line-height:1.6;padding:8px 0;border:0;border-bottom:2px solid #fff;border-radius:0;background:transparent;color:#fff;outline:none}
.ac-bas [type=submit]{font-family:inherit;padding:12px 28px;border:0;border-radius:0;background:#fff;color:var(--ac-encre);cursor:pointer}
.ac-pied{position:fixed;z-index:2;left:var(--ac-m);right:var(--ac-m);bottom:28px;margin:0}
@media(max-width:700px){.ac-phrase{font-size:30px}.ac-fond{object-position:28% 30%}.ac-bas{bottom:112px}.ac-bas form{grid-template-columns:1fr;row-gap:16px}.ac-bas label{margin-bottom:-8px}.ac-bas [type=submit]{width:100%}}
"""


def copie_photo(dossier, images):
    """La photo de fond, rangée là où le worker la sert sans mot de passe."""
    os.makedirs(os.path.join(dossier, os.path.dirname(PHOTO)), exist_ok=True)
    shutil.copyfile(os.path.join(images, PHOTO_SOURCE), os.path.join(dossier, PHOTO))


# Une photo ou une vidéo de fond absente (R2) s'efface d'elle-même : reste le
# fond bleu de la page, jamais une icône d'image cassée.
def fond_photo(chemin=PHOTO):
    return f'<img class="ac-fond" src="/{chemin}" alt="" aria-hidden="true" onerror="this.remove()"/>'


def fond_video(video, video_mobile, affiche):
    """Une vidéo sans son qui boucle d'elle-même, son affiche le temps qu'elle arrive."""
    return (f'<video class="ac-fond" poster="{affiche}" autoplay muted loop playsinline preload="auto" aria-hidden="true">'
            f'<source src="{video_mobile}" media="(max-width: 820px)" type="video/mp4">'
            f'<source src="{video}" type="video/mp4" onerror="this.parentNode.remove()"></video>')


def refait(source, fond=None, phrase=PHRASE):
    """La page du mot de passe : le fond, le logo, le titre et la phrase, le champ, la mention."""
    fond = fond or fond_photo()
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
<header class="ac-barre"><a href="/"><img src="/images/charte/logo-dark-mode.svg" alt="Four Seasons Properties"/></a></header>
<main class="ac-bas">
<h1 class="ac-phrase">{ESC(phrase)}</h1>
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
