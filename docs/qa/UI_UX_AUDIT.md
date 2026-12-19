# Audit UI/UX — mission 5 (décembre 2026)

Branche `chore/production-readiness`, base `ca868cc` (fin de mission 4).

## 1. Méthode

Analyse menée dans un vrai navigateur, sur le build de production, avec la pile de test `npm run e2e:serve` :
- port 3400, bases `capali_e2e` ;
- données fictives de `tests/e2e/seed.ts` ;
- paiements simulés, aucune transaction réelle.

Mesures avant modification (`qa-evidence/before`, ignoré par Git) :
- **Captures** : 81 écrans (public, membre, mentor, équipe ; FR et EN), pleine page à 375 et 1 280 px.
- **Contenu coupé** : contrôlé à 320, 375, 390, 768, 1 024, 1 280 et 1 440 px, soit 491 mesures.
- **axe-core** : WCAG 2.1 A/AA à 375 et 1 280 px.
- **Lighthouse** : 6 pages × 2 profils × 3 passages (FRONTEND_PERFORMANCE.md).

Documents relus :
- le cahier des charges ;
- docs/UI.md ;
- docs/qa/USER_JOURNEYS.md, REQUIREMENTS_TRACEABILITY.md et PRODUCT_DECISIONS.md.

Mêmes mesures après modification, dans `qa-evidence/after`. Comparaison : `qa-evidence/index.html` (VISUAL_COMPARISON.md).

## 2. Plateformes de référence

Consultées dans le navigateur le 18 décembre 2026, sans compte. Seuls les principes sont repris : ni interface, ni
texte, ni image, ni identité visuelle.

| Plateforme | Page consultée | Pratiques relevées | Limites relevées | Principe transposé à CAP ALI |
|---|---|---|---|---|
| ADPList | adplist.org/explore | Annuaire par domaine ; fiche courte : nom, pays, poste, expérience, nombre de séances, disponibilité | Indicateurs de notoriété (« Top rated », taux de présence) mis en avant ; aucun sens pour une petite association | Fiche mentor courte et factuelle : ville, domaine, sujets, format, capacité. Pas de note ni de classement |
| MentorCruise | mentorcruise.com/mentor/browse | Filtres nombreux (compétences avec effectifs, langues, pays, disponibilité, prix), compteur de résultats | Densité de filtres et logique commerciale (prix, « Top Mentor ») ; assistant pour s'y retrouver | Peu de filtres, ceux qui servent au cahier des charges (ville, domaine, sujet, format) ; message utile quand aucun mentor ne correspond |
| Campus France | campusfrance.org/fr | Contenu organisé selon les étapes du projet : découvrir, trouver sa formation, candidater, préparer son arrivée (check-list, visas, logement, CVEC) ; recherche ; fil d'Ariane | Menu très long (plus de 25 entrées visibles dans l'en-tête) | Accueil « Par où commencer ? » organisé par situation (préparer son départ, venir d'arriver, être installé, aider) ; ressources par étape dans l'espace membre (RES-07) |
| GOV.UK Design System | composant « Error summary », modèle « Question pages » | Récapitulatif des erreurs en tête, focus déplacé, liens vers chaque champ, mêmes mots qu'à côté du champ ; une question par page si utile ; ne demander que le nécessaire ; pas d'astérisque pour les champs obligatoires | Modèle conçu pour des services publics à fort trafic ; pas d'identité visuelle à reprendre | Composant `ErrorSummary` dans les formulaires du back-office ; formulaires en sections (`fieldset`) ; demande de suppression qui n'exige que l'utile (motif, mot de passe, mot saisi) |
| Coursera | coursera.org/search?query=french | Ligne de métadonnées compacte sur chaque résultat (niveau · type · durée) | Page de résultats sans titre `h1` dans le DOM consulté | Cartes de ressources avec « thème · étape · type » sur une ligne |
| Wikimedia (dons) | donate.wikimedia.org (FR) | Montants proposés en boutons radio natifs, montant libre, fréquence explicite, un bouton par moyen de paiement nommé, consentement email par oui ou non explicite | Une variable de gabarit apparaissait telle quelle (« Et pourquoi pas $Y par mois ? ») | Fenêtre de don : moyens de paiement affichés seulement s'ils sont configurés, mode test signalé, attente jamais présentée comme réussite |
| Stripe Dashboard | — | Non observé : compte requis | — | Aucune observation inventée |
| Linear | — | Non observé : compte requis | — | Aucune observation inventée |
| LinkedIn | — | Non observé : compte requis pour les fonctions utiles (messagerie, profils complets) | — | Aucune observation inventée |
| Airbnb, Notion | — | Non consultés dans le temps de la mission | — | — |

## 3. Problèmes relevés et suites données

Gravité :
- **critique** : bloque un parcours, une personne ou une exigence ;
- **important** : gêne réelle, contournable ;
- **secondaire** : qualité.

### Critiques

| # | Écran | Problème | Suite |
|---|---|---|---|
| C1 | Back-office, ressources | L'éditeur riche avait été remplacé par une zone de texte (commit 06345c8) : plus de mise en forme ni d'images (RES-05 indiqué « Conforme » à tort) | Corrigé : éditeur rétabli ; ancien texte brut converti en paragraphes |
| C2 | Back-office, ressources | Liste limitée aux 20 premières ressources, sans pagination ni recherche | Corrigé : recherche, filtres statut et thème, tri, pagination |
| C3 | Menus mobiles (public, membre, équipe) | Menu public : à l'ouverture, `transition: all` animait la `visibility` héritée, les liens restaient masqués et le focus ne pouvait pas y aller (constaté dans le navigateur) ; même règle dans les menus membre et équipe (cause présente, effet non reproduit) ; menus fermés atteignables au clavier | Corrigé dans les trois menus : focus au premier lien, Échap rend le focus, menu fermé hors tabulation ; test `public.spec.ts` |
| C4 | Back-office, membres (PD-13) | Suppression irréversible sans vérification d'identité, sans motif, sans limite ; un administrateur pouvait être supprimé | Corrigé : mot de passe (ou connexion récente), motif conservé 365 jours, mot saisi, 10 suppressions par heure, refus pour un administrateur, refus tracés |
| C5 | Back-office, newsletter | Envoi à toute l'audience sans aucune confirmation | Corrigé : confirmation qui rappelle l'objet et le nombre de destinataires ; envoi tracé |
| C6 | Toutes les pages du back-office à 320 px | Contenu coupé (zone principale de 356 px) | Corrigé (`min-width: 0`) |
| C7 | Journal d'audit | Aucun libellé ne s'affichait : codes à point lus comme des chemins par vue-i18n | Corrigé |

### Importants

| # | Écran | Problème | Suite |
|---|---|---|---|
| I1 | Back-office | Paiements, newsletter, événements, ressources, galeries, dons, emails, messages, membres : textes en français dans le code | Corrigé : traduits (FR, EN) |
| I2 | Forum, mentorat, compte, back-office | Fenêtres natives `alert`, `confirm`, `prompt` | Corrigé : `useConfirm`, `useToast` ; test qui interdit leur retour |
| I3 | Toutes les pages | Nom accessible du sélecteur de langue différent du texte visible (122 captures) | Corrigé |
| I4 | Plusieurs pages | Contrastes insuffisants : libellés du menu d'équipe, liens de retour, alerte d'événement `#d97706`, aides de formulaire, état vide | Corrigé (jetons §2 de DESIGN_SYSTEM.md) |
| I5 | Accueil | Six sections de présentation, formes et compteurs animés, sections masquées jusqu'au défilement, aucun chemin selon la situation | Refondu : bandeau, « Par où commencer ? », mentorat, ressources récentes, événements et forum, association, invitation |
| I6 | Back-office, conversations | Lecture des conversations privées par l'équipe sans trace (hors cahier des charges) | Tracé (`admin.conversation_viewed`) ; décision PD-23 à valider |
| I7 | Back-office, événements | Suppression non tracée | Corrigé |
| I8 | Éditeur riche | Texte alternatif des images = nom du fichier | Corrigé : texte alternatif demandé |
| I9 | Back-office, listes | Champs de recherche sans libellé visible | Corrigé |
| I10 | Back-office | Même titre d'onglet sur toutes les pages (WCAG 2.4.2) | Corrigé : titre de la rubrique |
| I11 | Back-office, tableaux sur mobile | Valeurs alignées à droite après 45 % de marge : lecture difficile | Amélioré : libellé en colonne fixe, valeur alignée à gauche |
| I12 | Événements à 320 px | Grille de 340 px minimum : contenu coupé | Corrigé |
| I13 | Espace mentor, demandes | Bouton « Refuser » blanc sur `#ef4444` (3,8:1) : un style local masquait le jeton de danger | Corrigé (6,6:1) ; relevé par la capture après refonte |
| I14 | Back-office, mentors, modération, conversation ; espace mentor à 320 px | Onglets, en-têtes de signalement, note d'audit et boutons d'action sans retour à la ligne : contenu coupé | Corrigé ; relevé par la capture après refonte |
| I15 | Journal d'audit | Zone de défilement horizontal non atteignable au clavier | Corrigé : zone nommée et focalisable |
| I16 | Éditeur riche | Boutons « H2 », « H3 », « H4 » nommés « Titre 2 »… (nom accessible sans le texte visible) ; chiffres de l'icône « Liste numérotée » écrits en texte | Corrigé : « Titre H2 »…, icônes décoratives |
| I17 | Espace membre, mentors recommandés (MEN-17) | Jusqu'à 4 mentors proposés, alors que le scénario 3.1 en prévoit « 2 à 3 » ; relevé par le test d'interface | Corrigé : 3 au plus, vérifié par un test d'API et un test d'interface |
| I18 | Connexion et inscription | Bouton Google inséré après le chargement : la carte se décalait (CLS 0,047) | Corrigé : bouton rendu par le serveur (CLS 0,018) |

### Secondaires

| # | Écran | Problème | Suite |
|---|---|---|---|
| S1 | Accueil | Chiffres Playfair elzéviriens (« 14 » plus petit que les mots) ; repères mal alignés | Corrigé |
| S2 | Accueil | Événements à venir du plus lointain au plus proche ; « cette minute-ci » | Corrigé |
| S3 | Accueil | Texte alternatif de la photo du mentorat inexact | Corrigé après vérification de l'image |
| S4 | Fenêtre de don | Montants en boutons à bascule (`aria-pressed`) plutôt qu'en groupe radio | Ouvert : fonctionne au clavier ; amélioration possible |
| S5 | Test d'orientation | Styles en ligne, émojis, langage visuel propre ; FR seulement (accepté par la mission) | Ouvert : écran fonctionnel, pas refait pour son apparence |
| S6 | Tableaux sur mobile | `display: block` retirait la sémantique de tableau (constaté dans l'arbre d'accessibilité de Chrome à 375 px) | Corrigé : rôles ARIA explicites sur les tableaux du back-office |
| S8 | Annuaire des mentors sur mobile | Quatre listes de filtres avant le premier mentor | Corrigé : filtres repliés derrière un bouton qui indique le nombre de filtres actifs |
| S9 | Fiche d'un événement | Un membre déjà inscrit voit toujours « S'inscrire à l'événement » ; une seconde tentative est refusée avec « Vous êtes déjà inscrit à cet événement. » | Ouvert : pas de double inscription possible, mais l'état n'est pas affiché d'emblée (il faudrait exposer l'inscription du membre connecté) |
| S10 | Pages publiques en cache, membre connecté | Le menu affiche d'abord « Connexion » puis le compte du membre (avertissement d'hydratation dans la console) : les pages `/`, `/events`, `/resources`, `/galleries` sont mises en cache sans session (BUG-16) | Ouvert (antérieur à la mission 5) : rendre la zone du compte après le montage ; RELEASE_BLOCKERS M5-10 |
| S7 | Accueil | axe signale le contraste de « ALI » dans le logo, sur la photo | Faux positif : axe ne voit pas l'image ; 5,2:1 au pire, et un logotype est exempté (WCAG 1.4.3) |

### Écrans audités et laissés en l'état

Ils fonctionnent correctement et n'ont été modifiés que pour les corrections transverses (contrastes, dialogues,
menus) :
- connexion et inscription : Google affiché seulement s'il est configuré, réponse uniforme, formulaire mentor étendu ;
- espace membre par statut : ressources de l'étape, mentors recommandés, demande active ;
- annuaire et profils de mentors, demandes, historique ;
- forum, messagerie, notifications.

Leur comportement est désormais vérifié par les tests d'interface (TEST_COVERAGE.md).
