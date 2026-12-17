#!/usr/bin/env bash
#
# La référence du rendu : fabrique les trois sites comme le font les workflows
# deploy-myproperties.yml (Genève), deploy-marbella.yml et deploy-dubai.yml,
# avec les mêmes commandes, dans <dossier>/geneve, <dossier>/marbella et
# <dossier>/dubai. Écrit aussi <dossier>/taux.json, le taux gardé dans config/
# (les deux sites en EUR et en AED le lisent avec --hors-ligne : aucun appel
# à la BCE, le rendu reste le même d'un passage à l'autre).
#
# Le rendu JavaScript du worker se compare à ces dossiers, à l'octet près
# (tests/rendu-identique.test.mjs).
#
# Usage : bash scripts/oracle-sites.sh <dossier>
# L'interpréteur : $PYTHON, sinon python3 du PATH (beautifulsoup4 4.15.0 requis).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

SORTIE="${1:?usage : bash scripts/oracle-sites.sh <dossier>}"
PY="${PYTHON:-python3}"
SRC=templates/myproperties
PAGES_RETIREES=config/myproperties-pages-retirees.json

# Jamais de fond de carte Mapbox dans la référence : le jeton n'est pas dans le dépôt.
unset MAPBOX_TOKEN

mkdir -p "${SORTIE}"
SORTIE="$(cd "${SORTIE}" && pwd)"
test -d "${SRC}" || { echo "${SRC} introuvable" >&2; exit 1; }

# Préparer <dossier> <destination> [--domaine <domaine>] : la copie du gabarit,
# réduite comme le fait le workflow du site.
fabriquer() {
  local dossier="$1" destination="$2"; shift 2
  rm -rf "${SORTIE:?}/${dossier:?}" && cp -R "${SRC}" "${SORTIE}/${dossier}"
  rm -rf "${SORTIE:?}/${dossier:?}/design-system"
  rm -f "${SORTIE}/${dossier}/en/.autonome" "${SORTIE}/${dossier}/gestion/.autonome"
  local p d
  for p in $(jq -r '.pages[]' "${PAGES_RETIREES}"); do
    rm -f "${SORTIE:?}/${dossier:?}/${p:?}" "${SORTIE:?}/${dossier:?}/en/${p:?}"
  done
  for d in $(jq -r '.dossiers[]' "${PAGES_RETIREES}"); do
    rm -rf "${SORTIE:?}/${dossier:?}/${d:?}" "${SORTIE:?}/${dossier:?}/en/${d:?}"
  done
  "${PY}" scripts/myproperties-site-marbella.py "${SORTIE}/${dossier}" --destination "${destination}" --hors-ligne "$@"
  "${PY}" scripts/myproperties-mise-en-ligne.py "${SORTIE}/${dossier}"
}

fabriquer geneve suisse
fabriquer marbella marbella --domaine fspmarbella.com
fabriquer dubai dubai --domaine fspdubai.com

# Le taux de secours gardé dans config/, que la référence a lu (--hors-ligne).
cp config/myproperties-taux.json "${SORTIE}/taux.json"
