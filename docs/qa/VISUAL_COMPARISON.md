# Comparaison visuelle avant / après (mission 5)

## 1. Méthode

Les captures avant et après sont prises dans **les mêmes conditions** :

| | Avant | Après |
|---|---|---|
| Code | `ca868cc` (fin de la mission 4) | `chore/production-readiness`, mission 5 |
| Données | Pile de test isolée (`npm run e2e:serve`), jeu de données fictif identique (`tests/e2e/seed.ts`), recréé à chaque lancement | idem |
| Comptes | Visiteur, membre pré-départ, membre installé, mentor, administratrice (`tests/e2e/env.ts`) | idem |
| Largeurs | 320, 375, 390, 768, 1 024, 1 280 et 1 440 px ; captures pleine page à 375 et 1 280 px | idem |
| Langues | FR partout, EN sur les écrans principaux (320, 375 et 1 280 px) | idem |
| Navigateur | Chromium de Playwright, build de production | idem |

Commande : `CAPALI_CAPTURE_DIR=qa-evidence/<dossier> npm run qa:visual`.

Pour chaque écran et chaque largeur, la commande enregistre :
- la capture ;
- le défilement horizontal et les éléments qui débordent ;
- les violations axe-core (WCAG 2.1 A et AA, à 375 et 1 280 px).

## 2. Rapport local

```
node tests/e2e/visual/report.mjs qa-evidence/before qa-evidence/after qa-evidence/index.html
```

Le rapport `qa-evidence/index.html` est une page statique, sans dépendance. Il présente :
- un tableau récapitulatif : mesures, débordements, écrans analysés et sans violation, règles en échec ;
- chaque écran avant et après, côte à côte.

**Les images ne sont pas versionnées** (`qa-evidence/` est ignoré par git) : 162 captures par série, environ 16 Mo,
pour ne pas alourdir le dépôt. Pour les reproduire :
1. extraire `ca868cc` dans un `git worktree` ;
2. lancer la commande ci-dessus avec `CAPALI_CAPTURE_DIR=qa-evidence/before` ;
3. faire de même sur la branche avec `qa-evidence/after` ;
4. lancer le script de rapport.

En CI, les captures ne sont produites qu'en cas d'échec des tests d'interface (artefact `playwright`, 14 jours).

## 3. Résultat

| | Avant | Après |
|---|---|---|
| Mesures (écran × largeur × langue) | 491 | 491 |
| Contenu coupé ou défilement horizontal | 32 | 8 dans la capture complète, puis 3 à la nouvelle mesure, corrigés ensuite (voir RESPONSIVE_REPORT.md) |
| Captures analysées par axe | 162 | 162 |
| Captures sans violation axe | 36 | 151, puis les 7 en défaut hors logo corrigées et réanalysées (voir ACCESSIBILITY_REPORT.md) |

Changements visibles les plus nets :

| Écran | Avant | Après |
|---|---|---|
| Accueil | Huit sections, animations au défilement, chiffres « 500+ » écrits en dur, visuels décoratifs | Parcours selon la situation (je prépare mon départ, je viens d'arriver, je peux aider) ; chiffres réels seulement (masqués sous un seuil) ; plus d'animation d'apparition |
| Menu public et menu membre (mobile) | Liens présents mais non atteignables au clavier à l'ouverture | Focus sur le premier lien, Échap ferme et rend le focus |
| Back-office (toutes rubriques) | Textes en dur en français, confirmations natives du navigateur, tableaux coupés sous 400 px | Traduit (FR/EN), fenêtres de confirmation accessibles, tableaux en fiches sous 768 px, filtres avec libellés |
| Suppression d'un membre (équipe) | Confirmation native | Motif, mot de passe de l'administratrice, saisie de « SUPPRIMER » ; refus pour un administrateur ; journalisé (PD-13) |
| Annuaire des mentors (mobile) | Quatre listes de filtres avant le premier mentor | Filtres repliés derrière un bouton, ouverts d'office si un filtre est actif |
| Paiements (équipe) | Libellés techniques, statut « pending » | Statuts traduits, compteurs « en attente » et « à examiner », un paiement en attente n'apparaît jamais comme réussi ; vérification auprès du prestataire sur demande |

Écrans volontairement inchangés (fonctionnels, refaire leur apparence n'apportait rien) :
- le test d'orientation ;
- le forum ;
- la messagerie ;
- les pages légales.

Ils ont seulement été vérifiés en largeur et par axe. Liste complète : UI_UX_AUDIT.md, « Écrans audités et laissés en l'état ».
