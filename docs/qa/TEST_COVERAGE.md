# Tests et couverture

État au 19 décembre 2026 (mission 5 : interface ; mission 4 le 18 ; mission 3 et contre-audit le 17).

## 1. Chiffres

| Suite | Avant le contre-audit | Après le contre-audit | Après la mission 3 | Après la mission 4 | Après la mission 5 | Commande |
|---|---|---|---|---|---|---|
| Tests unitaires (`tests/unit`, sans base de données) | 14 fichiers, 166 tests | 15 fichiers, 201 tests | 19 fichiers, 239 tests | 26 fichiers, 288 tests | 27 fichiers, **431 tests** (dont 138 contrôles « aucun dialogue natif », un par fichier de `app/`) | `npm test` |
| Tests d'API (`tests/api`, build de production + PostgreSQL, Redis, MongoDB, S3 réels) | 7 fichiers, 75 tests | 10 fichiers, 136 tests | 18 fichiers, 215 tests | 21 fichiers, 276 tests | 21 fichiers, **281 tests** | `npm run test:api` |
| Tests d'interface (`tests/e2e`, Playwright, Chromium, build de production, bases `capali_e2e`, données fictives) | — | — | — | — | 5 fichiers, **28 tests** | `npm run test:e2e` |
| Routes d'API appelées par un test d'API | 69 / 83 | 83 / 83 | toutes les routes ajoutées par la mission 3 (webhook Kkiapay, reprise d'inscription, paiements et emails de l'administration) sont appelées | toutes les routes ajoutées par la mission 4 (Google, mot de passe, notifications, modération, audit, statistiques publiques, moyens de paiement) | route ajoutée par la mission 5 (`DELETE /api/admin/users/:id`, PD-13) appelée, avec ses refus | — |

Total : 564 tests à la fin de la mission 4, **740** à la fin de la mission 5 (431 + 281 + 28). La hausse des tests
unitaires vient surtout du contrôle des dialogues natifs, un test par fichier : elle mesure une règle, pas une
couverture fonctionnelle.

Durée des suites complètes sur la machine de développement, chargée par d'autres projets : API 272 s (mission 4),
413 à 483 s (fin de mission 5 : 5 tests de plus, et la machine plus chargée) ; interface 2,4 à 3 min.

Tests ajoutés ou étendus par la mission 5 :

| Fichier | Contenu |
|---|---|
| `tests/e2e/public.spec.ts` (11) | Accueil → annuaire → profil d'un mentor sans donnée privée (ni email, ni WhatsApp, ni LinkedIn), puis en anglais ; menu mobile au clavier (focus, Échap) ; rien de coupé à 320 px sur 8 pages ; retour d'un paiement non confirmé jamais présenté comme un don réussi |
| `tests/e2e/auth.spec.ts` (4) | AUTH-05 : profil mentor depuis l'accueil, formulaire étendu, candidature visible par l'équipe ; réponse d'inscription identique pour une adresse existante ; Google proposé seulement s'il est configuré, dès le HTML, lancement PKCE ; erreur de connexion lisible puis accès à l'espace |
| `tests/e2e/member.spec.ts` (5) | RES-07 : profil à compléter, puis ressources de l'étape du membre et d'elle seule ; MEN-17 : 1 à 3 mentors recommandés ; CNT-02 : orientation sans compte, sans score, aucune écriture vers le serveur ; notification de mentorat accepté ; inscription à un événement puis double inscription refusée |
| `tests/e2e/mentoring.spec.ts` (4) | Demande de mentorat puis règle d'une seule demande active expliquée ; MEN-15 : mentorat clôturé consultable en lecture seule avec son motif ; message vu des deux côtés ; réponse du forum toujours là après rechargement |
| `tests/e2e/admin.spec.ts` (4) | Validation d'une candidature → profil publié ; PD-13 : suppression refusée sans le bon mot de passe, puis effectuée et tracée ; pas de suppression d'un administrateur ; newsletter : annuler la confirmation n'envoie rien |
| `tests/api/admin.test.ts` (+4, 1 étendu) | Filtres et tri des membres ; PD-13 : suppression avec mot saisi, mot de passe et motif, refus journalisé, administrateur protégé, 10 suppressions par heure |
| `tests/api/mentorship.test.ts` (+1) | PD-23 : lecture d'une conversation par l'équipe tracée, celle des participants non |
| `tests/api/regression.test.ts` (+1 vérification) | MEN-17 : au plus 3 recommandations (trouvé par un test d'interface : 4 étaient renvoyées) |
| `tests/unit/no-native-dialogs.test.ts` (138) | Aucun `alert`, `confirm` ni `prompt` dans `app/` (un test par fichier) |
| `tests/unit/richText.test.ts` (+3) | Texte brut des ressources : paragraphes, échappement, HTML et vide inchangés |
| `tests/unit/security.test.ts` (+2) | Gestionnaire d'erreur en ligne de `<NuxtImg>` retiré (refusé par la CSP), tout autre gestionnaire laissé |

Les tests d'interface vérifient un résultat (donnée créée ou refusée, requête envoyée ou non, texte affiché après
rechargement, focus), pas seulement la présence d'un élément. Ils tournent dans la CI (job « Build, tests d'API et
d'interface ») avec captures, traces et rapport conservés 14 jours en cas d'échec.

Tests ajoutés ou étendus par la mission 4 (une fonction n'est comptée « conforme » dans
[REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) que si un de ces tests la couvre) :

| Fichier | Contenu |
|---|---|
| `tests/api/google-auth.test.ts` (22) | Connexion Google contre un faux fournisseur OpenID : URL d'autorisation (state, nonce, PKCE), CSRF, inscription, pas d'association par adresse, consentement refusé, comptes suspendu et supprimé, clé, audience, émetteur, expiration, `nonce` rejoué, PKCE, `state` à usage unique et lié au navigateur, association, dissociation |
| `tests/api/account-security.test.ts` (11) | Changement de mot de passe (sessions), avatar réservé aux adresses confirmées, préférences, langue, notifications (liste, lu, tout lu, liens sûrs) |
| `tests/api/resources.test.ts` (4) | Recherche titre et contenu, filtres combinés, brouillons exclus, 20 par page, tri par date |
| `tests/api/auth.test.ts` (+2) | Inscription option B : réponse identique, avis au titulaire, mot de passe inchangé |
| `tests/api/mentorship.test.ts` (+5) | Une demande active (en attente ou acceptée), libération après refus / annulation / expiration / clôture, coordonnées à l'acceptation, mentors complets masqués, pagination de la messagerie |
| `tests/api/forum.test.ts` (+7) | Catégories, recherche, vues par visiteur, réponses imbriquées, épingler / fermer / rouvrir, décisions de modération, notifications de réponse et de mention |
| `tests/api/admin.test.ts` (+7) | Tableau de bord, statistiques publiques (seuil), candidatures mentors (compléments), avertir / supprimer un membre, journal d'audit |
| `tests/api/event-registration.test.ts` (+3) | État d'inscription et places restantes, retour Stripe dans la langue du visiteur, moyens de paiement sans secret |
| `tests/api/email-outbox.test.ts` (étendu) | Rappel d'événement aussi dans la cloche, une seule fois, pas pour une place en attente de paiement |
| `tests/unit/i18n.test.ts` (7) | Parité FR/EN, valeurs non vides, paramètres et pluriels, **chaque message compilé par le compilateur de vue-i18n utilisé à l'exécution** (ajouté après l'erreur 500 de la page de connexion, F-28), clés écrites dans le code existantes, messages du serveur traduits |
| `tests/unit/deploy-config.test.ts` (2) | Dossiers montés en écriture par la pile de production exclus du contexte de build (F-29) ; journaux en journald, 89 jours |
| `tests/unit/forum-mentions.test.ts` (5), `forum-categories.test.ts` (4), `event-status.test.ts` (4), `google-auth.test.ts` (5), `resource-meta.test.ts` (1) | Mentions, catégories, règle d'état des inscriptions, chemins de retour et configuration Google, listes de valeurs des ressources |

Tests ajoutés par la mission 3 (chacun échouait, ou n'existait pas, avant la correction correspondante) :

| Fichier | Contenu |
|---|---|
| `tests/api/payment-reconciliation.test.ts` (27) | Les 15 scénarios Kkiapay de la mission (navigateur fermé, webhook en double ou invalide, montant faux, transaction d'un tiers ou réutilisée, Kkiapay indisponible, redémarrage, concurrence…), limite documentée, remboursements Stripe (total, partiel, échec, désordre, doublons), administration |
| `tests/api/admin-security.test.ts` (11) | Contrôle et rotation du mot de passe administrateur, révocation des sessions et WebSocket, comptes de démonstration, règles de mot de passe, mots de passe compromis, comptes existants inchangés |
| `tests/api/auth-throttle.test.ts` (8) | Force brute répartie sur 11 IP et 2 instances, appareil connu, regroupement IPv6 /64, absence d'énumération |
| `tests/api/event-registration.test.ts` (10) | Inscription invité non écrasable, lien de reprise à usage unique, concurrence |
| `tests/api/storage.test.ts` (9) | Envois d'images (messagerie, quota, avatars), outil de nettoyage (simulation, corbeille, arrêt si une base manque) |
| `tests/api/email-outbox.test.ts` (7) | Erreurs temporaires et définitives de Resend (simulateur), plafond, reprise sans double envoi, rappels 48 h, confirmation de paiement |
| `tests/api/log-confidentiality.test.ts` (3) | Aucun jeton, mot de passe, cookie ni adresse complète dans les journaux ; jeton dans le fragment ; pas de `x-powered-by` |
| `tests/api/session-cookies.test.ts` (4) | Protections sur lesquelles repose `SameSite=Lax` (ADR-0006) : rotation, fixation, écritures intersites, révocation |
| `tests/unit/password-policy.test.ts`, `logger.test.ts`, `page-metadata.test.ts`, `email-outbox.test.ts` | Règles de mot de passe, masquage des journaux, refus des pages trop imbriquées en temps linéaire, délais de la file d'envoi |

Tests ajoutés par le contre-audit :

Tests ajoutés par le contre-audit :

| Fichier | Contenu |
|---|---|
| `tests/api/counter-audit.test.ts` | Un bloc par constat CA-01 à CA-10 ; chaque test échouait avant la correction |
| `tests/api/sec-items.test.ts` | Cas négatifs manquants pour SEC-01, 03, 04, 05, 10, 11, 13, 16, 17, 19, 20 |
| `tests/api/regression.test.ts` | Routes qu'aucun test n'appelait : annuaire des mentors, réponses du forum, conversations, tableau de bord, renvoi de confirmation, galeries, listes et envois du back-office |
| `tests/unit/admin-routes.test.ts` | Échoue si une route de `server/api/admin` ne vérifie pas elle-même les droits |
| `tests/unit/security.test.ts`, `config.test.ts` | Chemin décodé vu par une vraie application h3 ; refus des paiements fictifs en production |

## 2. Couverture du code par les tests unitaires

`npm run test:coverage` (ajouté par le contre-audit, `@vitest/coverage-v8`, rapport HTML dans `coverage/`).

| Périmètre | Lignes | Branches | Fonctions |
|---|---|---|---|
| `server/**`, `app/utils`, `app/composables` | 20,5 % | 21,9 % | 24,8 % |

Ce chiffre ne mesure que les tests unitaires : le code exercé par les tests d'API tourne dans le serveur de test,
dans un autre processus, et n'est pas compté. Les utilitaires purs sont bien couverts (`config` 93 %, `tokens` 92 %,
`password` 90 %, `http` 89 %, `security` 83 %, `sanitize`, `content`, `dates` 100 %). Les modules qui touchent la base
(`account`, `auth`, `session`, `payments`, `mentorship`, `realtime`…) sont à 0 % en unitaire et couverts par les
tests d'API (couverture par route ci-dessus). Mesurer la couverture du serveur pendant les tests d'API
(`NODE_V8_COVERAGE` + cartes de sources) est une amélioration possible (P3).

## 3. Revue de la qualité des tests

| Critère | Constat |
|---|---|
| Réalisme | Les tests d'API visent le **build de production** et de vrais services (pas de base simulée). Seuls Stripe, Kkiapay, Resend et Have I Been Pwned sont remplacés par un faux service local, ce qui est voulu (aucune transaction ni aucun email réels) ; ces simulateurs reproduisent les comportements documentés (statuts Kkiapay, idempotence et codes d'erreur de Resend) |
| Indépendance | Chaque test crée ses propres comptes (adresses uniques) et sa propre adresse IP (`X-Forwarded-For` aléatoire avec `NUXT_TRUST_PROXY_HOPS=1`) : pas d'ordre imposé, pas de collision de limites de débit |
| Cas négatifs | Ajoutés pour toutes les failles corrigées : refus, absence d'effet de bord (titre inchangé, statut `pending` conservé, fichier toujours présent…) |
| Tests qui ne prouvaient rien | Aucun trouvé. Un test du contre-audit qui reproduisait le décodage du chemin « à la main » a été remplacé par un essai sur une vraie application h3 avant d'être commité |
| Intermittence | Test bcrypt (coût 12) au-delà de 5 s sous charge → délai explicite de 30 s. Tests WebSocket : délais de 1,5 à 5 s, attente d'un événement réel (pas de `sleep` fixe) |
| Reproductibilité | `docker compose -f docker-compose.test.yml up -d --wait`, puis `npm run build && npm run test:api` ; la CI exécute la même chose |
| Concurrence | Webhook, navigateur, rapprochement et vérification manuelle lancés en même temps ; deux instances du serveur pour la limite de connexion et la file d'envoi |
| Limites connues | CSP vérifiée hors suite (le serveur de test tourne sans `NODE_ENV=production`) ; comportement réel de Stripe, Kkiapay et Resend non testé (comptes non disponibles) ; tests d'interface dans Chromium seulement, sur la largeur de bureau (plus deux parcours mobiles) |

## 4. Parcours sans test automatisé

| Parcours | Raison | Vérification faite |
|---|---|---|
| Interface : parcours non couverts par `tests/e2e` (éditeur riche, galeries, dons payants, paiement d'un événement, export RGPD, suppression de son compte par le membre) | Les 28 tests couvrent les parcours de la mission 5 ; les paiements réels sont hors de portée | Captures et mesures (`npm run qa:visual`), vérifications manuelles (VISUAL_COMPARISON.md) |
| Planification des tâches (`server/plugins/cron.ts`) | Désactivée en test ; les tâches elles-mêmes sont testées (rappels, file, rapprochement) | Pile de production locale : rapprochement exécuté par la tâche planifiée (tentative expirée au bout de 2 min) |
| Envoi réel des emails | Pas de compte Resend en test | Simulateur de l'API Resend (`email-outbox`), gabarits en unitaire |
| Sauvegardes et restauration | Hors suite | Mission 3 : les trois sauvegardes (`--now`) écrites sur la pile de production locale ; restauration complète rejouée lors de la phase 5 (`PRODUCTION_READINESS.md`), pas depuis |
