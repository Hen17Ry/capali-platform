# Accessibilité — mission 5 (NFR-04, WCAG 2.1 AA)

Ce rapport ne déclare **pas** la conformité WCAG 2.1 AA. Il rend compte :
- des mesures automatiques (axe-core, Lighthouse) ;
- des vérifications manuelles faites au clavier et sur l'arbre d'accessibilité ;
- de ce qui n'a pas pu être vérifié.

Un score automatique ne couvre qu'une partie des critères. Une conformité ne peut être affirmée qu'après un audit
complet, avec des lecteurs d'écran réels et des personnes concernées.

## 1. Mesures automatiques

axe-core 4 (`@axe-core/playwright`, règles WCAG 2.1 A et AA) :
- sur chaque écran du parcours (public, membre, mentor, équipe ; FR et EN) ;
- à 375 et 1 280 px ;
- build de production, données fictives (`npm run qa:visual`).

| | Avant (`ca868cc`) | Après (capture complète) |
|---|---|---|
| Captures analysées | 162 | 162 |
| Captures sans aucune violation | 36 | 151 |
| `label-content-name-mismatch` | 122 captures (sélecteur de langue) | 4 captures (boutons de l'éditeur) |
| `color-contrast` | 40 captures | 6 captures : logo (4, faux positif) et bouton « Refuser » de l'espace mentor (2) |
| `scrollable-region-focusable` | 0 | 1 capture (journal d'audit) |

Les 7 captures en défaut autres que le logo ont été corrigées après la capture complète :
- bouton « Refuser » ramené au jeton de danger (6,6:1) ;
- boutons « H2 » à « H4 » de l'éditeur nommés « Titre H2 »… ;
- icônes de l'éditeur décoratives, chiffres de la liste numérotée dessinés et non écrits ;
- zone défilante du journal nommée et focalisable.

Les 4 écrans concernés ont été réanalysés à 375 et 1 280 px sur le build final : aucune violation. Restent les 4
captures du logo de l'accueil.

Lighthouse 13.9 (accessibilité, médiane de 3 passages, profil mobile) : voir FRONTEND_PERFORMANCE.md §2.

Violation restante : contraste de « ALI » dans le logo de l'accueil, posé sur la photo assombrie.
- C'est un **faux positif** : axe ne voit pas l'image de fond et compare l'or au blanc de la page.
- Le logo est à gauche, sur la partie la plus sombre du voile. Même sur une photo blanche : 5,2:1.
- Un logotype est de toute façon exempté du critère 1.4.3.

## 2. Corrections

| Critère WCAG | Correction |
|---|---|
| 1.3.1 Information et relations | Tableaux du back-office : `caption`, `scope="col"`. Rôles ARIA explicites (`table`, `row`, `columnheader`, `cell`) : sous 768 px, les lignes deviennent des fiches et Chrome retirait la sémantique de tableau (constaté dans l'arbre d'accessibilité). Formulaires en `fieldset` / `legend` ; récapitulatif d'erreurs relié aux champs |
| 1.4.3 Contraste (minimum) | Jetons de texte à 5,9:1 au moins (`--color-text-subtle`) ; `--neutral-500` porté à 5,7:1 ; avertissements `#8a4b06` (6,8:1) au lieu de `#d97706` ; libellés du menu d'équipe, liens de retour, aides, états vides |
| 1.4.10 Redistribution | Plus aucun contenu coupé sur les 58 écrans mesurés, de 320 à 1 440 px (RESPONSIVE_REPORT.md) |
| 1.4.11 Contraste des éléments d'interface | Contour des champs `--color-border-input` 3,9:1 |
| 2.1.1 Clavier | Menus mobiles : liens atteignables dès l'ouverture (la `visibility` n'est plus animée) ; montants, onglets et boutons de l'éditeur au clavier ; champ fichier masqué mais atteignable |
| 2.1.2 Pas de piège au clavier | Fenêtres `<dialog>` natives : Échap ferme, le focus revient à l'élément d'origine |
| 2.4.2 Titre de page | Chaque rubrique du back-office a son titre d'onglet |
| 2.4.3 Parcours du focus | Menus fermés retirés de l'ordre de tabulation (`visibility: hidden`) ; focus au premier lien à l'ouverture, rendu au bouton à la fermeture ; récapitulatif d'erreurs focalisé |
| 2.4.6 En-têtes et étiquettes | Libellés visibles pour les recherches du back-office ; noms d'action complétés par leur objet (« Supprimer : <titre> ») |
| 2.5.3 Étiquette dans le nom | Sélecteur de langue : nom accessible qui commence par le texte visible (FR / EN) |
| 2.5.5 Taille de la cible (AAA, exigé par le cahier §9.4) | Boutons et menus de 44 px (`--control-height`) |
| 3.3.1 Identification des erreurs | Message sous le champ, `aria-invalid`, récapitulatif en tête de formulaire |
| 4.1.2 Nom, rôle et valeur | `aria-expanded` et `aria-controls` sur les menus ; `aria-pressed` sur les outils de l'éditeur ; fenêtres de confirmation accessibles à la place de `alert`, `confirm` et `prompt` (test qui interdit leur retour) |
| 4.1.3 Messages d'état | Messages brefs : `role="status"` (réussite) ou `role="alert"` (erreur) ; compteurs de résultats en `aria-live` |
| 1.1.1 Contenu non textuel | Texte alternatif demandé à l'insertion d'une image (et non plus le nom du fichier) ; texte de la photo du mentorat corrigé après examen de l'image ; icônes décoratives `aria-hidden` |
| 2.3.3 Animations | Animations d'apparition au défilement supprimées ; tout mouvement coupé avec `prefers-reduced-motion` |

## 3. Vérifications manuelles

Faites dans Chrome, au clavier et sur l'arbre d'accessibilité :
- **Menu mobile public** à 375 px : Entrée ouvre et le focus va sur « Mentorat » ; Échap ferme et le focus revient au
  bouton ; menu fermé : aucun lien atteignable. Aussi couvert par `public.spec.ts`.
- **Fenêtres de confirmation** :
  - titre annoncé, bouton d'action nommé ;
  - pour la suppression d'un membre, champs étiquetés et erreur de mot de passe annoncée (`role="alert"`) ;
  - couvert par `admin.spec.ts`.
- **Tableau des paiements** à 375 px : sans les rôles explicites, les en-têtes étaient lus comme du texte simple ;
  avec les rôles, le tableau est exposé comme tel.
- **Formulaires du back-office** : chaque champ a un libellé visible ; le récapitulatif d'erreurs reçoit le focus et
  ses liens amènent au champ.

## 4. Limites

- **Lecteur d'écran** : Orca est installé sur la machine de développement mais n'a pas été lancé. Il aurait pris la
  main sur la synthèse vocale de la session graphique de l'utilisateur, et son retour sonore n'est pas exploitable
  ici. Les vérifications portent sur l'arbre d'accessibilité de Chrome, c'est-à-dire ce qu'un lecteur d'écran
  reçoit, pas sur l'écoute réelle. À faire : NVDA (Windows) et VoiceOver (iOS, macOS) sur les parcours d'inscription,
  de demande de mentorat, de messagerie et de don.
- **Test d'orientation** : écran conservé tel quel (styles en ligne, émojis), seulement mesuré par axe ; non refait
  pour son apparence.
- **Contenus saisis par l'équipe** (ressources, newsletter) : leur accessibilité dépend de la rédaction (titres,
  textes alternatifs). L'éditeur demande le texte alternatif, il ne peut pas en garantir la qualité.
- **Zoom à 200 % et espacement du texte (1.4.4, 1.4.12)** : non mesurés de façon systématique.
- **Personnes concernées** : aucun test avec des utilisateurs en situation de handicap.
