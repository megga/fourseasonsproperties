#!/usr/bin/env bash
#
# Régénère tout le site depuis config/, dans l'ordre, puis le vérifie.
#
# C'est ce que rejoue le déploiement à chaque modification des données —
# notamment chaque enregistrement fait depuis la gestion (/gestion/).
# Rejouée en entier, la chaîne est idempotente : sur des données inchangées,
# elle ne modifie pas un octet.
#
# myproperties-portefeuille.py fait de l'accueil la page unique du site (le
# portefeuille) et allège l'habillage des pages qui restent publiées ; les
# autres pages sont toujours fabriquées, mais mises de côté
# (config/myproperties-pages-retirees.json).
#
# myproperties-logo.py n'y figure pas : selon la version de fontTools, il
# redessine le logo avec un crénage différent du SVG commité.
#
# Usage : bash scripts/myproperties-reconstruire.sh [python]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
PY="${1:-python3}"

for etape in annonces listings blog equipe \
             francais navigation liens canonical a11y analytics finitions \
             login portefeuille langues anglais hebergement; do
  echo "── myproperties-${etape}.py"
  "$PY" "scripts/myproperties-${etape}.py" | tail -3
done

echo "── contrôles"
# verifie.py sort en erreur au premier contrôle manqué.
"$PY" scripts/myproperties-verifie.py | tail -2

# Les deux audits de traduction finissent par « Rien ne reste » quand tout
# est couvert, et listent sinon ce qui manque.
for mode in --audit --contenu; do
  sortie=$("$PY" scripts/myproperties-anglais.py "$mode")
  if ! grep -q "Rien ne reste" <<<"$sortie"; then
    echo "Traductions manquantes ($mode) :"; echo "$sortie"; exit 1
  fi
done
echo "traductions : complètes"

# Un commit de la gestion ne change que des données : le déploiement passe
# SANS_TESTS=1 et lance la suite de tests à côté, sans attendre son verdict
# pour publier (14.12.2026 : 2 minutes gagnées sur chaque enregistrement).
if [ "${SANS_TESTS:-0}" = "1" ]; then
  echo "tests : lancés à part (commit de données)"
else
  npm test --silent | tail -2
fi
