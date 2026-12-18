# Système de conception CAP ALI

Référence des jetons, styles et composants partagés de l'interface (mission 5, décembre 2026). Ce document décrit ce
qui existe dans le code. Aucune bibliothèque d'interface externe n'est utilisée : CSS global
(`app/assets/css/main.css`) et composants Vue de `app/components/ui` et `app/components/admin`.

## 1. Identité conservée

- Nom, logo (`public/logo-192.png`) et vert CAP ALI `#1B6B3A` (`--green-600`), or `--gold-*` pour l'accent.
- Typographies : Inter (texte, interface) et Playfair Display (titres). Les chiffres en Playfair utilisent
  `font-variant-numeric: lining-nums` : ses chiffres elzéviriens par défaut paraissent plus petits que le texte.
- Ton : le corps de texte vouvoie (« vous ») ; le slogan « Tu n'es plus seul(e) dans ton parcours » et le test
  d'orientation, destiné aux lycéens, tutoient (décision PD-24, à valider).
- À éviter :
  - dégradés et ombres décoratives, glassmorphism ;
  - animations d'apparition au défilement (supprimées : le contenu restait masqué tant qu'il n'était pas atteint) ;
  - cartes imbriquées, badges sans information, compteurs animés, témoignages, partenaires ou chiffres inventés.

## 2. Jetons (`:root`)

Couleurs sémantiques. À préférer aux couleurs brutes. Contrastes mesurés sur blanc :

| Jeton | Valeur | Contraste | Usage |
|---|---|---|---|
| `--color-text` | `--neutral-800` | 15,1:1 | texte courant |
| `--color-text-muted` | `#4b524d` | 8,0:1 | texte secondaire |
| `--color-text-subtle` | `#5f6661` | 5,9:1 | métadonnées, aides, texte indicatif |
| `--color-link` | `--green-600` | 7,8:1 | liens |
| `--color-border` | `#e3e6e3` | — | séparateurs décoratifs uniquement |
| `--color-border-input` | `#7b847e` | 3,9:1 | contour des champs et cases (WCAG 1.4.11) |
| `--color-success` / `-bg` / `-border` | `#166534` | 7,1:1 | réussite confirmée |
| `--color-warning` / `-bg` / `-border` | `#8a4b06` | 6,8:1 | attente, avertissement |
| `--color-danger` / `-bg` / `-border` | `#b42318` | 6,5:1 | erreur, action destructrice |
| `--color-info` / `-bg` / `-border` | `#1d4f91` | 8,1:1 | information |

`--neutral-500` passe de `#737373` (4,7:1, en limite) à `#636863` (5,7:1). Il servait à de nombreux textes
secondaires.

Autres jetons :
- Focus : `--focus-ring` (3 px vert) ; sur fond sombre, `.on-dark` bascule sur `--focus-color-on-dark` (or).
- Tailles : `--control-height` 44 px (cible tactile), `--control-height-sm` 36 px.
- Mouvement : `--duration-fast` 120 ms, `--duration-base` 200 ms, `--ease-standard` ; tout est coupé avec
  `prefers-reduced-motion`.
- Superposition : `--z-header`, `--z-dropdown`, `--z-modal`, `--z-toast`.

Règle : ne jamais écrire `transition: all`. Une `visibility` héritée et animée laissait les liens des menus mobiles
masqués, donc impossibles à atteindre au clavier, pendant l'ouverture.

## 3. Styles partagés (`main.css`)

| Élément | Classes | Notes |
|---|---|---|
| Bouton | `.btn` + `--primary`, `--secondary` (= `--outline`), `--ghost`, `--danger`, `--danger-outline`, `--gold`, `--white`, `--outline-white`; tailles `--sm`, `--lg`, `--full`, `--icon` | 44 px de haut (36 px en `--sm`), `:disabled` et `aria-busy` |
| Champ | `.field`, `.form-label`, `.form-input`, `.form-select`, `.form-textarea`, `.form-hint`, `.field-error`, `.form-error` | libellé visible obligatoire ; erreur liée par `aria-describedby`, `aria-invalid` |
| Case, bouton radio | `.field--check` | case native, libellé cliquable |
| Statut | `.status` + `--success`, `--warning`, `--danger`, `--info`, `--neutral` | pastille + texte (jamais la couleur seule) |
| Lien | `.link` | bouton qui a l'aspect d'un lien |
| Masquage accessible | `.sr-only` | texte lu par les lecteurs d'écran |
| Fond sombre | `.on-dark` | couleurs de texte, de lien et de focus pour les bandeaux verts ou sombres |
| Back-office | `.admin-page-header`, `.admin-list-header`, `.admin-filters` (`__search`, `__field`), `.admin-table-wrap`, `.admin-table`, `.cell-strong`, `.cell-muted`, `.empty-row`, `.row-actions`, `.admin-form`, `.form-card` | voir §5 |

## 4. Composants

| Composant | Fichier | Rôle |
|---|---|---|
| Fenêtre modale | `ui/BaseModal.vue` | `<dialog>` natif : focus piégé et rendu à l'élément d'origine, Échap, titre lié (`aria-labelledby`), `describedby` facultatif, pied de fenêtre (`#footer`) |
| Confirmation et saisie | `ui/ConfirmHost.vue` + `useConfirm()` | remplace `window.confirm` et `window.prompt`. `confirm({ title, message, confirmLabel, tone: 'danger', requireText })` renvoie un booléen ; `confirm.prompt({ title, label, hint, type, required })` renvoie le texte ou `null` |
| Messages brefs | `ui/ToastHost.vue`, `ui/ToastItem.vue` + `useToast()` | `toast.success / error / info(message)` ; zone `role="status"` (erreurs : `role="alert"`), fermeture manuelle, pas de disparition des erreurs |
| Récapitulatif d'erreurs | `ui/ErrorSummary.vue` | liste des erreurs d'un formulaire en tête, reçoit le focus, chaque lien amène au champ (modèle GOV.UK) ; `items` = `{ path, message }`, `fieldIds` = champ par chemin |
| Pagination | `ui/Pagination.vue` | `v-model:page`, `total`, `label` ; précédent / suivant, « Page n sur N » annoncé ; masquée s'il n'y a qu'une page |
| Squelette de chargement | `ui/SkeletonList.vue` | `variant` cards, rows ou text ; `aria-busy` et libellé |
| Avatar | `ui/UserAvatar.vue` | photo ou initiales, couleur stable par nom ; `decorative` quand le nom est déjà écrit à côté |
| Langue | `ui/LanguageSwitcher.vue` | FR / EN ; nom accessible qui commence par le texte visible (WCAG 2.5.3) |
| Image (back-office) | `admin/ImageUpload.vue` | envoi, aperçu, remplacement, retrait ; champ fichier masqué mais atteignable au clavier |
| Éditeur riche | `admin/RichEditor.vue` | TipTap ; barre d'outils `role="toolbar"`, texte alternatif demandé à l'insertion d'une image, ancien texte brut converti en paragraphes |
| Formulaires du back-office | `admin/EventForm.vue`, `admin/ResourceForm.vue`, `admin/GalleryForm.vue` | un seul composant pour la création et la modification |
| Journal d'audit | `admin/AuditTable.vue` | filtres par famille d'action et période, libellés traduits |

Composants volontairement absents : DataTable générique, Dropdown, Tooltip, Tabs génériques, Card, Badge,
Breadcrumb. Les besoins réels sont couverts par les styles du §3. Les onglets existants (mentorat, éditeur) suivent
le modèle ARIA des onglets. Un composant générique de plus n'apporterait que de l'abstraction.

## 5. Règles d'usage

1. **Actions destructrices ou irréversibles** :
   - confirmation par `useConfirm` avec `tone: 'danger'` ;
   - saisie d'un mot (`requireText`) pour une suppression définitive ;
   - jamais de fenêtre native (test `tests/unit/no-native-dialogs.test.ts`).
2. **Formulaires** :
   - libellé visible, aide sous le libellé ;
   - validation à l'envoi ;
   - `ErrorSummary` en tête, erreur sous chaque champ ;
   - les messages du serveur sont traduits (`apiErrorMessage`, `apiErrorField`, `apiErrorIssues`).
3. **Tableaux** :
   - `<caption>` (au moins `sr-only`), `scope="col"` ;
   - noms d'action complétés par le contexte (« Supprimer : <titre> » via `sr-only`) ;
   - `data-label` sur chaque cellule : sous 768 px, la ligne devient une fiche (libellé à gauche, valeur à gauche) ;
   - rôles explicites `role="table"`, `rowgroup`, `row`, `columnheader`, `cell` : sans eux, `display: block` retire
     la sémantique de tableau (constaté dans l'arbre d'accessibilité de Chrome) ;
   - zone qui défile horizontalement (journal d'audit) : `tabindex="0"`, `role="region"` et un nom.
4. **Statuts de paiement** : « Confirmé » uniquement après confirmation du prestataire ; une attente est en
   `--warning`, jamais en `--success`.
5. **Grilles** : `minmax(0, 1fr)` ou `min(100 %, Npx)`, jamais `1fr` seul ni une largeur minimale fixe : une grille ne
   rétrécit pas sous la largeur de son contenu (adresse email, onglets), et le contenu est coupé à 320 px.
6. **Boutons d'icône** : nom accessible qui contient le texte visible (« Titre H2 » pour « H2 ») ; icône
   `aria-hidden="true"`, sans texte SVG (`<text>`).
7. **Menus mobiles** :
   - bouton de 44 px avec `aria-expanded` et `aria-controls` ;
   - focus sur le premier lien à l'ouverture, Échap referme et rend le focus ;
   - menu fermé en `visibility: hidden`, donc hors de l'ordre de tabulation.
8. **Textes** :
   - tout texte visible passe par vue-i18n (FR, EN) ;
   - les codes contenant un point (actions d'audit) se lisent avec `tm()` + `rt()`, car `t()` les prend pour un
     chemin.
