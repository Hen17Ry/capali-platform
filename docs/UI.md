# Interface — principes et état (décembre 2026, mission 5)

Identité conservée :
- logo ;
- vert `#1B6B3A` et or de la marque ;
- Inter et Playfair Display, auto-hébergées.

Pas de bibliothèque d'interface : le système de composants est décrit dans [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
Ce document résume les principes retenus, ce qui a changé et où trouver les mesures.

## Principes

Le cahier des charges (§9) fixe le cadre. Les sites de référence ont été consultés et comparés, sans en reprendre
l'interface, les textes ni l'identité : [qa/UI_UX_AUDIT.md](qa/UI_UX_AUDIT.md) §2 liste ce qui a été observé, ce qui ne
l'a pas été et pourquoi.

1. **Partir de la situation de la personne** : je prépare mon départ, je viens d'arriver, je peux aider. L'accueil et
   l'espace membre proposent la suite selon le profil.
2. **Une carte, un lien.** Toute la carte d'un mentor est cliquable et ne porte qu'une action.
3. **L'état en texte, jamais par la seule couleur** : « Accepte de nouveaux mentorés », « Complet », « En attente ».
4. **Le coût et les règles à côté du bouton** : gratuit, réponse sous 5 jours ouvrés, une seule demande active à la
   fois, et pourquoi.
5. **Aucun chiffre ni témoignage inventé** : statistiques réelles, masquées sous un seuil.
6. **Les actions graves se confirment** dans une fenêtre accessible qui dit ce qui va se passer : suppression,
   envoi de newsletter, refus. Jamais `alert`, `confirm` ni `prompt` (un test l'interdit).
7. **Un paiement non confirmé n'est jamais présenté comme réussi** ; seuls les moyens de paiement configurés sont
   proposés.
8. **Peu de poids, pas d'animation décorative** : contenu visible dès le HTML, aucune animation au défilement,
   `prefers-reduced-motion` respecté.
9. **Accessibilité partout** :
   - lien d'évitement, un seul `<main>`, titres sans saut de niveau ;
   - champs étiquetés, erreurs annoncées et récapitulées ;
   - focus visible et géré dans les menus et fenêtres ;
   - cibles de 44 px.

## Ce qui a changé (mission 5)

| Écran | Changement |
|---|---|
| Accueil | Parcours selon la situation, mentorat, ressources récentes, association, chiffres réels ; anciennes sections décoratives et animations retirées |
| Menus (public, membre, équipe) | Ouverture au clavier, focus sur le premier lien, Échap rend le focus ; dans le back-office, « Tableau de bord » n'est actif que sur sa page |
| Inscription et connexion | Google seulement s'il est configuré, rendu par le serveur ; profil choisi depuis l'accueil (`?profil=`) ; réponse uniforme expliquée |
| Annuaire des mentors | Filtres repliés sur mobile, nombre de filtres actifs |
| Espace membre | Ressources de l'étape, 1 à 3 mentors recommandés, règle de la demande active expliquée |
| Back-office | Entièrement traduit ; formulaires et tableaux communs ; tableaux en fiches sous 768 px ; recherche, filtres, pagination ; confirmations accessibles ; suppression d'un membre renforcée (PD-13) ; newsletter confirmée et tracée ; journal d'audit lisible |
| Éditeur des ressources | Éditeur riche rétabli, texte alternatif demandé pour chaque image |
| Transverse | Jetons de couleur contrastés, messages brefs (`useToast`), fenêtres (`useConfirm`, `BaseModal`), récapitulatif d'erreurs, pagination, dates et montants selon la langue |

Écrans audités et laissés en l'état : [qa/UI_UX_AUDIT.md](qa/UI_UX_AUDIT.md).

## Mesures

| Sujet | Rapport | En bref |
|---|---|---|
| Accessibilité | [qa/ACCESSIBILITY_REPORT.md](qa/ACCESSIBILITY_REPORT.md) | axe : 36 → 151 captures sur 162 sans violation, puis corrections ; reste un faux positif (logo). Pas de test avec lecteur d'écran réel : aucune conformité complète déclarée |
| Largeurs d'écran | [qa/RESPONSIVE_REPORT.md](qa/RESPONSIVE_REPORT.md) | Contenu coupé : 32 mesures sur 491 avant, 3 à la dernière mesure complète (58 écrans, 320 à 1 440 px), corrigées et vérifiées à 320, 375 et 390 px |
| Performance | [qa/FRONTEND_PERFORMANCE.md](qa/FRONTEND_PERFORMANCE.md) | JS initial 155 à 168 Ko gzip (objectif < 200 Ko atteint). Moins de 2 s en 3G sur 2 pages sur 6 avec compression ; accueil à 2,8 s |
| Avant / après | [qa/VISUAL_COMPARISON.md](qa/VISUAL_COMPARISON.md) | Mêmes données, mêmes états, sept largeurs ; rapport HTML local |

## Reste à faire

- Lecteurs d'écran réels (NVDA, VoiceOver) et tests avec des personnes concernées.
- Chargement de l'accueil en 3G :
  - hydratation différée des sections basses ;
  - traductions chargées par rubrique ;
  - mesure sur appareil réel.
- Afficher « Vous êtes inscrit(e) » sur un événement auquel le membre est déjà inscrit.
- Test d'interface de l'éditeur riche.
- Test d'orientation :
  - style propre (styles en ligne, émojis), non refait car l'écran fonctionne ;
  - contenu à valider par l'association.

## Vérifier localement

```bash
npm run build
npm run e2e:serve                                   # pile isolée, données fictives, http://127.0.0.1:3400
CAPALI_E2E_REUSE=1 npm run test:e2e                 # 28 tests d'interface
CAPALI_CAPTURE_DIR=qa-evidence/current npm run qa:visual   # captures, débordements, axe
```
