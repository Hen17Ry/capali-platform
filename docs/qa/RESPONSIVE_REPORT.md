# Adaptation aux écrans — mission 5

## 1. Méthode

Mesure automatique (`npm run qa:visual`, voir VISUAL_COMPARISON.md) :
- **58 écrans**, sur **7 largeurs** : 320, 375, 390, 768, 1 024, 1 280 et 1 440 px ;
- tous en français, les écrans principaux aussi en anglais ;
- au total, 491 mesures par série ;
- build de production, données fictives identiques avant et après.

Les écrans couvrent :
- les pages publiques ;
- l'espace d'une membre en pré-départ et d'un membre installé ;
- l'espace mentor ;
- le back-office.

Pour chaque mesure, deux contrôles :
- **défilement horizontal** : la page est-elle plus large que la fenêtre ?
- **contenu coupé** : un élément dépasse-t-il à droite sans être dans une zone qui défile volontairement, comme un
  tableau large ou des onglets ?

Les éléments fixes ou masqués sont exclus. Le second contrôle a été ajouté pendant la mission : le premier ne voyait
pas le contenu rogné par un `overflow: hidden`, pourtant illisible.

Vérifications manuelles dans Chrome (émulation mobile, tactile, 375 × 740 et 320 × 700) :
- menus ;
- fenêtres de dialogue ;
- tableaux du back-office en fiches ;
- filtres de l'annuaire ;
- espace membre.

## 2. Résultats

| Largeur | Avant (`ca868cc`) | Après (capture complète) |
|---|---|---|
| 320 px | 25 / 81 | 4 / 81 |
| 375 px | 4 / 81 | 2 / 81 |
| 390 px | 3 / 62 | 2 / 62 |
| 768 px | 0 / 62 | 0 / 62 |
| 1 024 px | 0 / 62 | 0 / 62 |
| 1 280 px | 0 / 81 | 0 / 81 |
| 1 440 px | 0 / 62 | 0 / 62 |
| **Total** | **32 / 491** | **8 / 491** |

Mesures avec contenu coupé ou défilement horizontal / mesures.

Les 8 cas restants dans la capture complète ont été corrigés ensuite. Nouvelle mesure complète des 491 combinaisons
(`CAPALI_CAPTURE_MODE=overflow`) : **3 / 491**, tous sur la page « mentors » du back-office (320, 375 et 390 px :
fiches de 413 px à cause d'une adresse email sans coupure). Après correction (`minmax(0, 1fr)`, adresse qui passe à
la ligne), vérifié dans Chrome à 320, 375 et 390 px : aucun contenu coupé.

| Cas restant dans la capture | Cause | Correction |
|---|---|---|
| Back-office, mentors (320–390 px) | Six onglets de filtre (« À examiner », « Précisions demandées »… « Tous ») sur une ligne de 588 px | Onglets qui passent à la ligne ; grille de fiches `min(100 %, 420 px)` |
| Back-office, modération (320 px) | En-tête de signalement sans retour à la ligne | `flex-wrap` |
| Back-office, conversation (320–390 px) | Note d'audit en pastille `inline-flex` d'une seule ligne | Bloc qui s'enroule |
| Espace mentor, demandes (320 px) | Boutons « Accepter / Refuser » côte à côte | `flex-wrap` |
| Back-office, mentors, après la première correction (320–390 px) | Fiche de 413 px : la grille `1fr` ne descend pas sous la largeur de l'adresse email | `minmax(0, 1fr)`, `overflow-wrap: anywhere` sur l'adresse |

## 3. Corrections principales

| Problème (avant) | Écrans | Correction |
|---|---|---|
| Zone principale du back-office plus large que la fenêtre (356 px à 320 px ; 382 px à 375 px sur le formulaire de ressource) | Toutes les pages du back-office | `min-width: 0` sur la zone principale (une grille ne rétrécit pas sous la largeur de son contenu) |
| Tableaux larges coupés | Membres, paiements, dons, emails, ressources, événements, galeries, newsletter, messages | Sous 768 px, chaque ligne devient une fiche : libellé à gauche, valeur à droite, actions en bas. Rôles de tableau conservés (ACCESSIBILITY_REPORT.md) |
| Journal d'audit de 430 px | Journal | Tableau dans une zone qui défile, atteignable au clavier |
| Grille de 340 px minimum | Événements (320 px) | `min(100 %, 340 px)` |
| Fiches mentor de 420 px minimum | Back-office, mentors | `min(100 %, 420 px)` |
| Filtres de l'annuaire : quatre listes avant le premier mentor | Annuaire (mobile) | Filtres repliés derrière un bouton qui indique le nombre de filtres actifs ; ouverts d'office si un filtre est actif |
| Liens de menu non atteignables à l'ouverture | Menus mobiles (public, membre, équipe) | Voir ACCESSIBILITY_REPORT.md (2.1.1, 2.4.3) |

Cibles tactiles : boutons, liens de menu et champs à 44 px de haut (`--control-height`), y compris le bouton du menu
du back-office.

## 4. Limites

- Mesures dans Chromium seulement. Safari (iOS) et Firefox n'ont pas été testés ; le site n'utilise pas de
  fonctionnalité récente non prise en charge par ces navigateurs, mais ce n'est pas une preuve.
- Aucun test sur appareil réel. L'émulation ne reproduit ni le clavier virtuel, qui réduit la hauteur visible dans
  les formulaires et la messagerie, ni les zones protégées des écrans à encoche.
- Le test d'orientation n'a été que mesuré (aucun débordement). Il garde son propre style.
- Les contenus saisis par l'équipe (images très larges, tableaux dans une ressource) sont contraints par la feuille de
  style (`max-width: 100 %`), mais leur rendu dépend de leur rédaction.
