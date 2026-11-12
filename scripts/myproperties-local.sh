#!/usr/bin/env bash
#
# Prépare une session locale sur Four Seasons Properties, puis sert le site.
#
# Ce que fait le script, dans l'ordre :
#   1. vérifie git, python3 et node ;
#   2. crée .venv à la racine et y installe beautifulsoup4 et fonttools[woff]
#      — l'extra « woff » tire brotli, sans quoi myproperties-logo.py ne sait pas
#      ouvrir la police .woff2 du gabarit et s'arrête sur un ImportError —
#      les seules dépendances tierces des scripts myproperties-*.py. L'environnement
#      virtuel est indispensable : depuis PEP 668, un « pip install » hors
#      venv est refusé sur la plupart des systèmes ;
#   3. installe playwright si node_modules manque (relecture visuelle, tests) ;
#   4. rappelle les commandes du projet ;
#   5. lance scripts/myproperties-serve.py, qui résout les URL sans extension comme
#      le fait Cloudflare Pages — « python -m http.server » renvoie 404 sur
#      /about depuis que les liens internes ont perdu leur « .html ».
#
# Usage :
#   bash scripts/myproperties-local.sh              # installe et sert sur :8099
#   bash scripts/myproperties-local.sh 8100         # sur un autre port
#   bash scripts/myproperties-local.sh --no-serve   # installe seulement
#
set -euo pipefail

RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$RACINE"

PORT=8099
SERVIR=1
for arg in "$@"; do
  case "$arg" in
    --no-serve) SERVIR=0 ;;
    ''|*[!0-9]*) echo "Argument non reconnu : $arg" >&2; exit 1 ;;
    *) PORT="$arg" ;;
  esac
done

echo "── Dépôt ────────────────────────────────────────────────"
echo "   $RACINE"
echo "   branche : $(git rev-parse --abbrev-ref HEAD)"
echo "   dernier commit : $(git log --oneline -1)"
if [ -n "$(git status --porcelain)" ]; then
  echo "   ⚠  des modifications ne sont pas commitées"
fi
echo

echo "── Outils ───────────────────────────────────────────────"
for outil in git python3 node; do
  if ! command -v "$outil" >/dev/null 2>&1; then
    echo "   ✗ $outil est absent — installe-le avant de continuer" >&2
    exit 1
  fi
  echo "   ✓ $outil $("$outil" --version 2>&1 | head -1)"
done
echo

echo "── Python ───────────────────────────────────────────────"
if [ ! -d .venv ]; then
  echo "   création de .venv"
  python3 -m venv .venv
fi
# shellcheck disable=SC1091
./.venv/bin/pip install --quiet --upgrade pip
./.venv/bin/pip install --quiet beautifulsoup4 "fonttools[woff]"
echo "   ✓ beautifulsoup4 et fonttools[woff] installés dans .venv"
echo "     (préfixe les scripts par ./.venv/bin/python3, pas python3)"
echo

echo "── Node ─────────────────────────────────────────────────"
if [ ! -d node_modules ]; then
  echo "   npm install"
  npm install --no-audit --no-fund
fi
echo "   ✓ playwright installé"
if [ -z "${PLAYWRIGHT_BROWSERS_PATH:-}" ] && [ ! -d "$HOME/.cache/ms-playwright" ] \
   && [ ! -d "$HOME/Library/Caches/ms-playwright" ]; then
  echo "   ⚠  aucun navigateur Playwright détecté."
  echo "      Pour les captures de relecture : npx playwright install chromium"
fi
echo

cat <<'AIDE'
── Commandes du projet ──────────────────────────────────────

  Regénérer, dans cet ordre (chacune accepte --dry-run) :

    ./.venv/bin/python3 scripts/myproperties-annonces.py   # les 33 fiches de biens
    ./.venv/bin/python3 scripts/myproperties-listings.py   # accueil, rubriques, facettes
    ./.venv/bin/python3 scripts/myproperties-blog.py       # le blog
    ./.venv/bin/python3 scripts/myproperties-equipe.py     # les 3 fiches de courtiers

  ⚠  myproperties-annonces.py et myproperties-listings.py repartent des prototypes de
     config/ : ils perdent la chaîne de correctifs rejouée par-dessus
     (audience, accessibilité, canonical). Pour une retouche ponctuelle,
     édite les pages plutôt que de tout regénérer. myproperties-equipe.py, lui,
     est rejouable sans dérive.

  Tests :   npm test
  Contexte : docs/myproperties/contexte.md

AIDE

if [ "$SERVIR" -eq 1 ]; then
  echo "── Serveur ──────────────────────────────────────────────"
  echo "   Ctrl-C pour arrêter"
  echo
  exec python3 scripts/myproperties-serve.py templates/myproperties "$PORT"
fi
