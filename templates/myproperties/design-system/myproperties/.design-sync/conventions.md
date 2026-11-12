## Comment bâtir avec Four Seasons Properties X

**Aucun wrapper, aucun provider, aucun JS.** Ce système n'est pas une bibliothèque
React : `_ds_bundle.js` est délibérément vide et `window.MyPropertiesX` est un objet
sans clés. Il n'y a rien à importer. Charger `styles.css` suffit — il importe les
jetons puis `_ds_bundle.css`, la feuille réelle du site, qui porte à la fois les
515 jetons des trois étages et toutes les classes de composants.

### L'idiome : des classes nommées, pas des utilitaires

On ne compose pas ici avec des utilitaires atomiques ni avec des props. On pose la
**classe du composant**, puis une ou plusieurs **classes modificatrices**. Le
vocabulaire est fermé : ce sont les noms ci-dessous, tels que la feuille les sert.

| Famille | Classes réelles |
|---|---|
| Boutons | `.primary-button`, `.secondary-button` + `.large` · `.small` · `.width-100` |
| Champs | `.input` (+ `.small`, `.icon-left`, `.button-right`), `.text-area`, `.input-wrapper` |
| Cases / interrupteurs | `.checkbox-wrapper`, `.checkbox`, `.checkbox-text`, `.toggle-wrapper` |
| Titres et texte | `.display-1` … `.display-9`, `.paragraph-large`, `.paragraph-small` |
| Surfaces | `.card`, `.badge`, `.divider`, `.bg-shape` |
| Mise en page | `.container-default`, `.inner-container`, `.grid-2-columns`, `.flex-horizontal` (+ `.space-between`, `.gap-8px`, `.gap-16px---flex-wrap`) |
| États | `.error-message-wrapper`, `.success-message-wrapp` |
| Icônes | `.icon-font-rounded` |
| Espacement | `.mg-top-small`, `.text-center` |

### Les jetons — trois étages

`--core--*` les primitives · `--globals--*` le sens · `--components--*` les contrats
par composant. Écrire le travail neuf contre **globals** et **components**, jamais en
recopiant un hexadécimal. Repeindre la marque = changer `--globals--accent-color`.
Une ligne. Exemples réels : `--globals--color--texts--04`,
`--core--colors--primary--100`, `--core--border-radius--br-pill`.

### Cinq pièges qui coûtent un cycle

1. **`.link` n'est pas un lien en ligne.** Il porte `display: flex`. Le système ne
   fournit aucun lien de texte inline : un `.link` posé au milieu d'une phrase sort
   de la ligne. Composer la phrase en `.flex-horizontal` avec le lien à côté.
2. **L'étiquette est plus grosse que le champ.** `label` sort en Gambetta 18 px 600,
   le texte saisi en Poppins 14 px. C'est voulu — mais une étiquette longue casse une
   grille à deux colonnes. Trois mots maximum.
3. **Deux rayons différents.** `.input` prend la pilule
   (`--components--inputs-select--border-radius--br-pill`), `.text-area` prend 16 px
   (`--components--dropdowns--border-radius--br-medium`). Ne pas uniformiser.
4. **Les glyphes d'icône sont des codepoints PUA** des polices maison (`Icon Rounded`,
   `Icon Squared`, `Filled Icons`, `Social Media Icon Font BRIX`). Les écrire en
   entité HTML (`&#xe8a0;`) — un caractère PUA littéral se perd à l'écriture.
5. **Ne jamais câbler un formulaire sur l'API Webflow.** Les formulaires du site
   `POST`ent encore vers `webflow.com/api/v1/form/…`, qui échoue toujours *et* expédie
   les données chez un tiers. Laisser la validation native (`required` + `type`, pas
   de `novalidate`) et brancher un vrai point de collecte.

### Où est la vérité

`styles.css` (la fermeture), `tokens/tokens.css` (l'API de jetons, commentée étage par
étage) et `_ds_bundle.css` (la feuille du site, qui fait foi). Chaque carte sous
`components/` est du **HTML réel rendu par cette feuille** — lire son balisage donne
la structure exacte, jamais une reconstitution. `Forms` et `Buttons` sont les deux
plus utiles à copier.

### Un exemple idiomatique

```html
<div class="card">
  <h2 class="display-9">Réserver une visite</h2>
  <p class="paragraph-large mg-top-small">Nous répondons sous 24 heures ouvrées.</p>

  <label for="email">Adresse e-mail</label>
  <input class="input w-input" id="email" name="email" type="email"
         placeholder="vous@exemple.ch" required>

  <div class="mg-top-small flex-horizontal space-between gap-16px---flex-wrap">
    <label class="checkbox-wrapper">
      <input class="checkbox" type="checkbox"><span class="checkbox-text">Me rappeler</span>
    </label>
    <a class="link small" href="/contact">Nous écrire</a>
  </div>

  <div class="mg-top-small">
    <input class="primary-button large width-100" type="submit" value="Envoyer">
  </div>
</div>
```
