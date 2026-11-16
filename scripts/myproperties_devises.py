"""La conversion des prix en francs suisses sur les sites de Marbella (EUR) et de Dubaï (AED) (Greg, 16.11.2026).

Le taux est celui de la Banque centrale européenne du jour (eurofxref-daily.xml, public, sans clé), relu à
chaque construction des sites. Le dirham n'y est pas : il est arrimé au dollar (3,6725 AED pour 1 USD depuis
1997), on passe donc par le dollar. Si la BCE ne répond pas, le taux de secours de
config/myproperties-taux.json sert, avec sa date, et la construction le signale : un site se construit
toujours. Ce fichier ne se réécrit pas tout seul (il est dans le dépôt) : à remettre à jour à la main de temps
en temps.

La page porte le taux et sa date (attributs de <html>) ; js/myproperties-devise.js montre le menu EUR / CHF
(ou AED / CHF) en haut à droite et convertit les prix affichés, arrondis au millier.
"""
import json
import os
import re
import urllib.request

BCE = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml"
AED_PAR_USD = 3.6725
FICHIER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "config", "myproperties-taux.json")


def lire_bce(xml):
    """{date, EUR, AED} en francs suisses pour une unité, depuis le XML de la BCE ; None s'il ne se lit pas."""
    date = re.search(r"time=['\"](\d{4}-\d{2}-\d{2})['\"]", xml)
    chf = re.search(r"currency=['\"]CHF['\"]\s+rate=['\"]([\d.]+)['\"]", xml)
    usd = re.search(r"currency=['\"]USD['\"]\s+rate=['\"]([\d.]+)['\"]", xml)
    if not (date and chf and usd):
        return None
    eur_chf, eur_usd = float(chf.group(1)), float(usd.group(1))
    if not (0.5 < eur_chf < 2 and 0.5 < eur_usd < 2):
        return None
    return {"date": date.group(1), "EUR": round(eur_chf, 4), "AED": round(eur_chf / (eur_usd * AED_PAR_USD), 5)}


def taux(en_ligne=True):
    """Le taux du jour, gardé dans FICHIER ; sinon le dernier gardé."""
    if en_ligne:
        try:
            with urllib.request.urlopen(BCE, timeout=10) as r:
                t = lire_bce(r.read().decode("utf-8", "replace"))
            if t:
                return t
        except Exception as e:  # la BCE injoignable : le taux de secours
            print(f"::warning::taux de la BCE indisponible ({e.__class__.__name__}) : taux de secours du dépôt")
    with open(FICHIER, encoding="utf-8") as f:
        t = json.load(f)
    if en_ligne:
        print(f"::warning::conversion en CHF au taux de secours du {t['date']}")
    return t


def attributs(devise, t):
    """Les attributs de <html> d'une page d'un site en EUR ou en AED : rien pour un site en CHF."""
    if devise not in ("EUR", "AED") or not t.get(devise):
        return {}
    a, m, j = t["date"].split("-")
    return {"data-devise": devise, "data-taux-chf": str(t[devise]), "data-taux-date": f"{j}.{m}.{a}"}
