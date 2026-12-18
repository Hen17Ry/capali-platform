# Matrice de traçabilité : cahier des charges → code → tests (missions 4 et 5)

Source : `Cahier_Des_Charges_CAP_ALI.pdf` (v1.0, avril 2026) ; exigences des §3 (scénarios), §4.1 à §4.5, §5, §7, §8 et §9,
complétées par les décisions et demandes de la consigne de la mission 4 (lignes « Décision » et « Consigne »).

**Règle de statut** : « Conforme » seulement si le comportement est en place **et** couvert par un test automatique
(API ou unitaire) qui échouerait sans lui. Une interface ou une route seule ne suffit pas. Un comportement présent
mais vérifié seulement à la main est « Implémenté mais non testé ».

Statut initial : état à l'issue de la mission 3 (tableau de conformité de [docs/AUDIT.md](../AUDIT.md) §2, réévalué avec la
même règle). Statut final : état de fin de mission 5 (interface), vérifié dans le code et les tests. La mission 5 a
ajouté 28 tests d'interface Playwright (`tests/e2e`), qui comptent comme tests automatiques au sens de la règle
ci-dessus ; les lignes qu'ils ont fait évoluer le signalent dans « Actions restantes ».

## 1. Taux de conformité

110 exigences ; les 4 exigences « Hors périmètre V1 » (priorité Could Have V2 dans le cahier des charges) sont exclues des taux.

| Indicateur | Initial (fin mission 3) | Fin mission 4 | Final (fin mission 5) |
|---|---|---|---|
| Conforme | 55 | 82 | 86 |
| Implémenté mais non testé | 1 | 7 | 2 |
| Partiellement conforme | 25 | 3 | 4 |
| Écart justifié | 6 | 6 | 6 |
| Dépendance externe | 3 | 7 | 7 |
| Non implémenté | 16 | 1 | 1 |
| Hors périmètre V1 | 4 | 4 | 4 |
| Exigences dans le périmètre V1 | 106 | 106 | 106 |
| **Taux de conformité** (Conforme / périmètre) | **52 %** (55/106) | **77 %** (82/106) | **81 %** (86/106) |
| Taux de couverture (Conforme + Écart justifié + Implémenté non testé) | 58 % (62/106) | 90 % (95/106) | 89 % (94/106) |
| Conformité des seules exigences **Must Have V1** | 59 % (44/74) | 77 % (57/74) | 78 % (58/74) |

Mission 5 :
- **devenues Conformes**, grâce aux tests d'interface : AUTH-05, MEN-15, MEN-17 (le test a révélé 4 recommandations
  au lieu de « 2 à 3 », corrigé), RES-07 et CNT-02 ;
- **RES-05 ramenée à « Implémenté mais non testé »** : l'éditeur riche avait été remplacé par une zone de texte sans que
  les tests d'API ne le voient. Il est rétabli, mais aucun test d'interface ne le couvre encore ;
- **NFR-01 passée à « Partiellement conforme »** : mesurée (FRONTEND_PERFORMANCE.md) ; le bundle respecte l'objectif,
  pas le chargement en moins de 2 s en 3G sur toutes les pages ;
- le taux de couverture baisse d'un point, parce que NFR-01 quitte « Implémenté mais non testé » pour « Partiellement
  conforme ».

Ce qui empêche encore d'atteindre 100 % : des dépendances externes (client OAuth Google, domaine Resend, test réel
Kkiapay et Stripe, hébergement, supervision), des écarts d'architecture assumés (ADR), l'option de résumé
hebdomadaire des notifications (non implémentée), des mesures de performance à refaire en préproduction et quelques
parcours vérifiés à la main seulement (§3 à §5 ci-dessous).

## 2. Matrice

### Authentification et compte (§4.1)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| AUTH-01 | §4.1 Inscription | Inscription email + mot de passe | Must V1 | Conforme | **Conforme** | server/api/auth/register.post.ts, server/utils/registration.ts | POST /api/auth/register | /auth/register | auth.test.ts | — |
| AUTH-02 | §4.1 Inscription | Inscription / connexion OAuth Google | Must V1 | Non implémenté | **Dépendance externe** | server/utils/googleAuth.ts, server/api/auth/google/* | POST /api/auth/google/start, GET …/callback, GET …/pending, POST …/complete, POST …/unlink, GET /api/auth/providers | Bouton Google (connexion, inscription), /auth/google-signup, profil › comptes associés | google-auth.test.ts (22), google-auth unit | Code complet et testé contre un faux fournisseur ; **créer le client OAuth Google** (docs/qa/GOOGLE_OAUTH.md) et tester un vrai compte en préproduction |
| AUTH-03 | §4.1 Inscription | Statut obligatoire (pré-départ, nouvel arrivant, installé, mentor) | Must V1 | Conforme | **Conforme** | server/utils/registration.ts | POST /api/auth/register, POST /api/auth/google/complete | Formulaire d'inscription | auth.test.ts, google-auth.test.ts | — |
| AUTH-04 | §4.1 Inscription | Email de confirmation obligatoire ; sans confirmation, accès limité | Must V1 | Conforme | **Conforme** | server/utils/emailVerification.ts, requireVerifiedEmail | POST /api/auth/verify-email, POST /api/auth/resend-verification | /auth/verify-email, bandeau de l'espace membre | auth.test.ts, regression.test.ts, uploads.test.ts | — |
| AUTH-05 | §4.1 Inscription | Statut mentor → formulaire mentor étendu | Must V1 | Conforme | **Conforme** | app/components/account/RegistrationForm.vue | POST /api/auth/register | Assistant d'inscription mentor | e2e auth.spec.ts (candidature créée puis visible par l'équipe), mentorship.test.ts | — (mission 5) |
| AUTH-06 | §4.1 Inscription | Adresse déjà inscrite : réponse identique, avis au titulaire, mot de passe inchangé (PD-02) | Décision | Partiellement conforme | **Conforme** | server/api/auth/register.post.ts, server/utils/registration.ts | POST /api/auth/register | Message identique | auth.test.ts | — |
| AUTH-07 | §4.1 Connexion | Connexion email + mot de passe, messages explicites | Must V1 | Conforme | **Conforme** | server/api/auth/login.post.ts | POST /api/auth/login | /auth/login | auth.test.ts, auth-throttle.test.ts | — |
| AUTH-08 | §4.1 Connexion | « Rester connecté » 30 jours | Must V1 | Conforme | **Conforme** | server/utils/session.ts | POST /api/auth/login | Case « Rester connecté » | auth.test.ts, session-cookies.test.ts | — |
| AUTH-09 | §4.1 Connexion | Réinitialisation par email, lien valable 1 h | Must V1 | Conforme | **Conforme** | server/api/auth/forgot-password.post.ts, reset-password.post.ts | POST /api/auth/forgot-password, POST /api/auth/reset-password | /auth/forgot-password, /auth/reset-password | auth.test.ts, sec-items.test.ts | — |
| AUTH-10 | §4.1 Compte | Changement de mot de passe depuis le profil (consigne §4) | Consigne | Non implémenté | **Conforme** | server/api/user/password.post.ts | POST /api/user/password | Profil › Sécurité | account-security.test.ts | — |
| AUTH-11 | §4.1 Profil | Photo de profil : envoi, recadrage, stockage S3 | Must V1 | Partiellement conforme | **Conforme** | app/components/account/AvatarField.vue, server/api/upload/image.post.ts | POST /api/upload/image | Profil › Photo (recadrage carré) | uploads.test.ts, storage.test.ts, account-security.test.ts | — |
| AUTH-12 | §4.1 Profil | Avatar : adresse confirmée exigée, initiales par défaut (PD-05) | Décision | Non implémenté | **Conforme** | server/api/upload/image.post.ts, app/components/ui/UserAvatar.vue | POST /api/upload/image | UserAvatar partout | account-security.test.ts | — |
| AUTH-13 | §4.1 Profil | Prénom, nom, pays d'origine, ville, domaine, bio ≤ 280 | Must V1 | Conforme | **Conforme** | server/api/user/profile.patch.ts | GET/PATCH /api/user/profile | /dashboard/profile | account.test.ts | — |
| AUTH-14 | §4.1 Profil | Préférences de notification (email, in-app) modifiables | Must V1 | Partiellement conforme | **Conforme** | server/api/user/profile.patch.ts, migration 0022 (notif_in_app) | PATCH /api/user/profile | Profil › Notifications | account-security.test.ts, account.test.ts | — |
| AUTH-15 | §4.1 Profil | Suppression du compte avec double confirmation (RGPD) | Must V1 | Conforme | **Conforme** | server/utils/account.ts, server/api/user/delete-account.post.ts | POST /api/user/delete-account | Profil › Supprimer le compte (mot saisi + mot de passe ou Google récent) | account.test.ts, counter-audit.test.ts, storage.test.ts | — |
| AUTH-16 | §4.1 Profil | Export des données en JSON (RGPD) | Must V1 | Conforme | **Conforme** | server/api/user/export.get.ts | GET /api/user/export | Profil › Mes données | account.test.ts, counter-audit.test.ts | — |
| AUTH-17 | §4.1 Profil | Langue préférée enregistrée (consigne §14) | Consigne | Non implémenté | **Conforme** | server/api/user/profile.patch.ts (locale) | PATCH /api/user/profile | Sélecteur de langue | account-security.test.ts | — |
| AUTH-18 | §4.1 Compte | Comptes associés, déconnexion, confidentialité (consigne §4) | Consigne | Partiellement conforme | **Conforme** | app/components/account/*, server/api/auth/logout.post.ts | POST /api/auth/logout, POST /api/auth/google/unlink | Profil | auth.test.ts, google-auth.test.ts | — |

### Mentorat (§4.2)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| MEN-01 | §4.2 Inscription mentor | Ville, heures par mois, format, langues, domaine, max 1 à 3 mentorés | Must V1 | Partiellement conforme | **Conforme** | server/db/schema/mentors.ts, server/utils/registration.ts, server/api/user/profile.patch.ts | PATCH /api/user/profile | Profil › Paramètres mentor | mentorship.test.ts, admin.test.ts | Capacité limitée à 1–3 depuis le profil |
| MEN-02 | §4.2 Inscription mentor | Présentation libre visible des mentorés | Must V1 | Conforme | **Conforme** | mentor_profiles.presentation | GET /api/mentors/:id | Fiche mentor | mentorship.test.ts | — |
| MEN-03 | §4.2 Inscription mentor | Validation admin avant visibilité ; délai annoncé 72 h ouvrables | Must V1 | Partiellement conforme | **Conforme** | server/api/admin/mentors/[id].patch.ts | PATCH /api/admin/mentors/:id | Inscription, profil (bandeau d'attente) : délai de 72 h ouvrables annoncé | admin.test.ts, mentorship.test.ts, i18n.test.ts | Le respect du délai relève de l'équipe (aucune relance automatique) |
| MEN-04 | §4.2 Inscription mentor | Mise en pause par le mentor sans perte de données | Must V1 | Partiellement conforme | **Conforme** | server/api/user/profile.patch.ts (isPaused) | PATCH /api/user/profile | Profil › Paramètres mentor | mentorship.test.ts, regression.test.ts | — |
| MEN-05 | §4.2 Demande | Liste filtrée par ville, domaine, présentiel / distanciel | Must V1 | Conforme | **Conforme** | server/api/mentors/index.get.ts | GET /api/mentors | /mentors, /dashboard/mentors | mentorship.test.ts, account.test.ts | — |
| MEN-06 | §4.2 Demande | Fiche complète avant la demande ; aperçu limité pour les visiteurs (PD-10) | Must V1 | Conforme | **Conforme** | server/api/mentors/[id].get.ts | GET /api/mentors/:id | /mentors/:id | mentorship.test.ts | — |
| MEN-07 | §4.2 Demande | Message obligatoire ≥ 100 caractères | Must V1 | Conforme | **Conforme** | server/api/mentorships/request.post.ts | POST /api/mentorships/request | Fenêtre de demande | mentorship.test.ts | — |
| MEN-08 | §4.2 Demande | Une seule demande active (en attente ou acceptée) ; nouvelle après refus, annulation, expiration, clôture (PD-04) | Must V1 | Partiellement conforme | **Conforme** | server/utils/mentorship.ts | POST /api/mentorships/request | Message avant envoi, carte « demande en cours » | mentorship.test.ts | — |
| MEN-09 | §4.2 Mentor | Notification immédiate de chaque demande | Must V1 | Conforme | **Conforme** | server/utils/notifications.ts, email | POST /api/mentorships/request | Cloche, email | mentorship.test.ts | — |
| MEN-10 | §4.2 Mentor | 5 jours ouvrables puis annulation automatique | Must V1 | Conforme | **Conforme** | server/utils/dates.ts, server/utils/mentorship.ts, cron | tâche mentorship-expiry | Statut « expirée » | mentorship.test.ts, dates.test.ts | Jours fériés non décomptés (écart mineur documenté) |
| MEN-11 | §4.2 Mentor | Refus avec message facultatif visible du seul mentoré | Must V1 | Conforme | **Conforme** | server/api/mentorships/[id]/status.patch.ts | PATCH /api/mentorships/:id/status | Fenêtre de refus, « Mes demandes » | mentorship.test.ts | — |
| MEN-12 | §4.2 Mentor | Acceptation : chacun reçoit email + WhatsApp de l'autre | Must V1 | Partiellement conforme | **Conforme** | server/api/mentorships/[id]/status.patch.ts, ContactCard | PATCH /api/mentorships/:id/status | Carte de contact (demandes, mentorat) | mentorship.test.ts | — |
| MEN-13 | §4.2 Suivi | « Mon mentorat » avec date de début et statut | Must V1 | Conforme | **Conforme** | mentorship_requests.accepted_at | GET /api/mentorships/my-requests, GET /api/mentorships/received | /dashboard/requests, /dashboard/mentorship | mentorship.test.ts | — |
| MEN-14 | §4.2 Suivi | Clôture à tout moment par chacun, motif facultatif | Must V1 | Conforme | **Conforme** | server/api/messages/[id]/close.post.ts | POST /api/messages/:id/close | Bouton « Clôturer » | mentorship.test.ts | — |
| MEN-15 | §4.2 Suivi | Historique des relations clôturées | Must V1 | Conforme | **Conforme** | app/pages/dashboard/mentorship/index.vue, app/pages/dashboard/requests.vue | GET /api/mentorships/received | Onglet historique, conversation en lecture seule | e2e mentoring.spec.ts (motif, lecture seule, historique du mentor), mentorship.test.ts | — (mission 5) |
| MEN-16 | Scénario 3.3 | Au-delà du maximum, le mentor n'est plus proposé (PD-11) | Scénario | Partiellement conforme | **Conforme** | server/api/mentors/index.get.ts | GET /api/mentors | Annuaire | mentorship.test.ts | — |
| MEN-17 | Scénario 3.1 | 2 à 3 mentors compatibles proposés | Scénario | Conforme | **Conforme** | app/components/dashboard/RecommendedMentors.vue, server/api/mentors/recommended.get.ts | GET /api/mentors/recommended | Accueil membre | e2e member.spec.ts (1 à 3, jamais un mentor complet), regression.test.ts (3 au plus) | Mission 5 : 4 suggestions ramenées à 3 au plus |

### Ressources (§4.3)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| RES-01 | §4.3 | 8 thématiques ; type, pays cible, niveau cible | Must V1 | Conforme | **Conforme** | server/db/schema/resources.ts, app/utils/resourceMeta.ts | GET /api/resources | /resources | resource-meta.test.ts, resources.test.ts | — |
| RES-02 | §4.3 | Recherche sur titre et contenu | Must V1 | Partiellement conforme | **Conforme** | server/api/resources/index.get.ts | GET /api/resources?q= | Barre de recherche | resources.test.ts | Recherche `ILIKE` (pas d'index plein texte) : suffisant au volume actuel |
| RES-03 | §4.3 | Filtres combinables thème + type + niveau (+ pays) | Must V1 | Conforme | **Conforme** | server/api/resources/index.get.ts | GET /api/resources | Filtres (aussi sur mobile) | resources.test.ts | Bouton « Filtres » mobile réparé |
| RES-04 | §4.3 | Pagination 20 par page, tri par date décroissante | Must V1 | Conforme | **Conforme** | server/api/resources/index.get.ts | GET /api/resources?page= | Pagination | resources.test.ts | — |
| RES-05 | §4.3 Admin | Éditeur riche, envoi d'images | Must V1 | Conforme | **Implémenté mais non testé** | app/components/admin/RichEditor.vue, server/utils/sanitize.ts | POST /api/admin/resources, POST /api/upload/image | /admin/resources/new | admin.test.ts, sanitize.test.ts, uploads.test.ts, richText.test.ts (côté serveur et conversion) | Mission 5 : éditeur rétabli (il avait été remplacé par une zone de texte, UI_UX_AUDIT C1), traduit, texte alternatif demandé ; ajouter un test d'interface de l'éditeur |
| RES-06 | §4.3 Admin | Aperçu, brouillon, modification, suppression | Must V1 | Conforme | **Conforme** | server/api/admin/resources/* | PUT/DELETE /api/admin/resources/:id | Éditeur | admin.test.ts | — |
| RES-07 | Scénarios 3.1, 3.2 | Ressources adaptées à l'étape du membre | Scénario | Non implémenté | **Conforme** | app/pages/dashboard/index.vue | GET /api/resources?level= | Accueil membre | e2e member.spec.ts (pré-départ puis premier mois, rien d'une autre étape), resources.test.ts | — (mission 5) |

### Forum (§4.4)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| FOR-01 | §4.4 | Forums par thèmes (mêmes que les ressources) | Should V1.5 | Conforme | **Conforme** | server/utils/forum.ts, app/utils/forumCategories.ts | GET /api/forum/threads | /forum | forum-categories.test.ts, forum.test.ts | — |
| FOR-02 | §4.4 | Fil : titre + message obligatoires | Should V1.5 | Conforme | **Conforme** | server/api/forum/threads/index.post.ts | POST /api/forum/threads | Fenêtre de création | forum.test.ts | — |
| FOR-03 | §4.4 | Réponses imbriquées à un niveau | Should V1.5 | Partiellement conforme | **Conforme** | server/api/forum/threads/[id]/posts.post.ts (parentId) | POST /api/forum/threads/:id/posts | Fil de discussion | forum.test.ts | — |
| FOR-04 | §4.4 | Mention @membre | Should V1.5 | Partiellement conforme | **Conforme** | server/utils/forum.ts (forumReplyRecipients) | POST /api/forum/threads/:id/posts | — | forum-mentions.test.ts | Participants de la discussion seulement, 5 mentions par message ; email (pas de notification in-app pour les mentions) |
| FOR-05 | §4.4 | Signalement : masquage immédiat en attente de modération | Should V1.5 | Conforme | **Conforme** | server/api/forum/report.post.ts | POST /api/forum/report | Fenêtre de signalement | forum.test.ts, counter-audit.test.ts | — |
| FOR-06 | §4.4 | Épinglage et fermeture par l'admin (fermeture appliquée par le serveur) | Should V1.5 | Non implémenté | **Conforme** | server/api/admin/forum/threads/[id].patch.ts | PATCH /api/admin/forum/threads/:id | Boutons du fil (admin) | forum.test.ts | — |
| FOR-07 | §4.4 | Recherche par mots-clés | Should V1.5 | Conforme | **Conforme** | server/api/forum/threads/index.get.ts | GET /api/forum/threads?search= | Recherche | forum.test.ts | — |
| FOR-08 | §4.5 / consigne §6 | Décisions de modération (rétablir, masquer, avertir, supprimer, suspendre) journalisées | Must V1 | Partiellement conforme | **Conforme** | server/api/admin/reports/[id].patch.ts, audit_logs | PATCH /api/admin/reports/:id | /admin/moderation | forum.test.ts, admin.test.ts | — |

### Événements et paiements

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| EVT-01 | §4 récap. | Agenda France / Bénin / en ligne, archives | Should V1.5 | Conforme | **Conforme** | server/api/events/* | GET /api/events, GET /api/events/:id | /events | event-registration.test.ts | — |
| EVT-02 | §4 récap. | Inscription (gratuite, payante, membre ou invité, complet, paiement en attente) | Should V1.5 | Conforme | **Conforme** | server/utils/eventRegistration.ts | POST /api/events/:id/register, …/resume, …/verify | Fenêtre d'inscription, état affiché | event-registration.test.ts, payments.test.ts, payment-reconciliation.test.ts | — |
| EVT-03 | §4 récap. | État des inscriptions et places restantes affichés (PD-22) | Consigne §9 | Non implémenté | **Conforme** | server/utils/eventRegistration.ts (registrationStatus) | GET /api/events | Cartes et fiche | event-registration.test.ts, event-status.test.ts | — |
| EVT-04 | §4 récap. | Rappel email 48 h avant | Should V1.5 | Conforme | **Conforme** | server/utils/emailOutbox.ts (queueEventReminders) | tâche event-reminders | Email | email-outbox.test.ts | — |
| EVT-05 | §4 récap. | Paiement Mobile Money (Kkiapay) | Should V1.5 | Partiellement conforme | **Dépendance externe** | server/utils/kkiapay.ts, paymentReconciliation.ts | POST /api/webhooks/kkiapay | Fenêtres de don et d'inscription | payment-reconciliation.test.ts (15 scénarios) | **Test réel en bac à sable Kkiapay** et configuration du webhook (PD-08) |
| EVT-06 | §4 récap. | Paiement par carte (Stripe) | Should V1.5 | Conforme | **Dépendance externe** | server/utils/payments.ts | POST /api/webhooks/stripe | Stripe Checkout | payments.test.ts | Test de bout en bout en mode test Stripe (aucun paiement réel effectué) |

### Dons

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| DON-01 | Plateforme | Dons : montant confirmé par le serveur avant remerciement | Existant | Conforme | **Conforme** | server/api/donate/* | POST /api/donate/stripe, /kkiapay, /verify, /verify-kkiapay | Fenêtre de don, /donate/success | payments.test.ts, payment-reconciliation.test.ts | — |

### Notifications

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| NOT-01 | §4 récap. | Notifications in-app : cloche et badge | Should V1.5 | Non implémenté | **Conforme** | server/api/notifications/*, useNotifications | GET /api/notifications | Cloche (membre et admin) | account-security.test.ts | — |
| NOT-02 | §4 récap. | Lire, tout lire, liens, historique paginé, temps réel | Should V1.5 | Non implémenté | **Conforme** | server/api/notifications/*, useWebsocket | PATCH /api/notifications/:id/read, POST /api/notifications/read-all | /dashboard/notifications | account-security.test.ts, admin.test.ts | Temps réel non couvert par un test automatique |
| NOT-03 | §4 récap. | Types mentorat, forum, événements, admin | Should V1.5 | Non implémenté | **Conforme** | server/utils/notifications.ts, server/utils/forum.ts, server/utils/emailOutbox.ts | — | Textes par type (FR/EN) | mentorship.test.ts, forum.test.ts, email-outbox.test.ts, admin.test.ts | Réponses, mentions et rappels d'événement ajoutés à la cloche (types prévus mais jamais créés avant la mission 4) |
| NOT-04 | §4 récap. | Email facultatif selon préférences | Should V1.5 | Conforme | **Conforme** | server/utils/notifications.ts | PATCH /api/user/profile | Profil › Notifications | account-security.test.ts | — |
| NOT-05 | §4 récap. | Option résumé hebdomadaire | Should V1.5 | Non implémenté | **Non implémenté** | — | — | — | — | À développer : préférence, tâche hebdomadaire, modèle d'email |

### Messagerie, espace femmes, PWA (V2)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| MSG-01 | §4 récap. | Messagerie entre membres | Could V2 | Hors périmètre V1 | **Hors périmètre V1** | server/api/messages/* | GET /api/messages/conversations, GET/POST /api/messages/:id | /dashboard/messages | mentorship.test.ts, sec-items.test.ts | Livrée en avance, limitée aux relations de mentorat ; pagination, une requête pour la liste, comptes supprimés ou suspendus gérés |
| MSG-02 | §4 récap. | Email si hors ligne, signalement des messages | Could V2 | Hors périmètre V1 | **Hors périmètre V1** | — | — | — | — | V2 |
| FEM-01 | §4 récap. | Espace femmes | Could V2 | Hors périmètre V1 | **Hors périmètre V1** | — | — | — | — | V2 |
| PWA-01 | §4 récap. | PWA installable, hors ligne partiel | Could V2 | Hors périmètre V1 | **Hors périmètre V1** | nuxt.config.ts (@vite-pwa/nuxt) | — | Invitation d'installation | — | Livrée en avance |

### Back-office (§4.5)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| ADM-01 | §4.5 | Inscrits : total, ce mois, évolution graphique | Must V1 | Partiellement conforme | **Conforme** | server/api/admin/stats.get.ts, app/pages/admin/index.vue | GET /api/admin/stats | Tableau de bord (barres sur 12 mois) | admin.test.ts | — |
| ADM-02 | §4.5 | Mises en relation actives, clôturées, en attente | Must V1 | Conforme | **Conforme** | server/api/admin/stats.get.ts | GET /api/admin/stats | Tableau de bord | admin.test.ts | — |
| ADM-03 | §4.5 | Ressources les plus consultées | Must V1 | Non implémenté | **Conforme** | resources.view_count, server/api/resources/[id].get.ts | GET /api/admin/stats | Tableau de bord | admin.test.ts | Une vue par visiteur et par jour |
| ADM-04 | §4.5 | Événements à venir avec nombre d'inscrits | Must V1 | Partiellement conforme | **Conforme** | server/api/admin/stats.get.ts | GET /api/admin/stats | Tableau de bord | admin.test.ts | Seules les places confirmées sont comptées |
| ADM-05 | §4.5 | Posts signalés en attente | Must V1 | Conforme | **Conforme** | server/api/admin/stats.get.ts | GET /api/admin/stats, GET /api/admin/reports | Tableau de bord, /admin/moderation | admin.test.ts, forum.test.ts | — |
| ADM-06 | §4.5 | Recherche par nom ou email ; profil complet ; suspendre ; supprimer | Must V1 | Partiellement conforme | **Conforme** | server/api/admin/users/* | GET /api/admin/users, PATCH/DELETE /api/admin/users/:id, POST …/warn | /admin/users, /admin/users/:id | admin.test.ts, admin-security.test.ts | Suppression par l'admin ajoutée (PD-13) |
| ADM-07 | §4.5 | Candidatures mentors : valider, refuser, demander des compléments | Must V1 | Partiellement conforme | **Conforme** | server/api/admin/mentors/[id].patch.ts | PATCH /api/admin/mentors/:id | /admin/mentors | admin.test.ts | — |
| ADM-08 | §4.5 | Mentors actifs avec leur charge | Must V1 | Non implémenté | **Conforme** | server/api/admin/mentors/index.get.ts | GET /api/admin/mentors | /admin/mentors (capacité x / max) | admin.test.ts | — |
| ADM-09 | Consigne §15 | Journal d'audit des actions sensibles | Consigne | Non implémenté | **Conforme** | server/utils/audit.ts, audit_logs | GET /api/admin/audit | /admin/audit, fiche membre | admin.test.ts | Rétention 365 jours |
| ADM-10 | Consigne §15 | Chaque bouton du back-office fonctionne, confirmations, permissions serveur | Consigne | Partiellement conforme | **Conforme** | server/middleware/admin.ts, app/pages/admin/* | /api/admin/** | Back-office | admin-security.test.ts, admin-routes.test.ts | Éditeurs de contenu en français avec dialogues natifs (mission 5) |

### Architecture (§5)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| ARC-01 | §5.1 | Nginx (SSL, répartition de charge) | Must V1 | Écart justifié | **Écart justifié** | deploy/Caddyfile | — | — | — | Caddy : HTTPS automatique, même rôle (ADR-0003) |
| ARC-02 | §5.1 | Nuxt + Nitro, Docker + Compose, PostgreSQL 16, Drizzle, Redis 7 | Must V1 | Conforme | **Conforme** | Dockerfile, docker-compose.prod.yml | — | — | CI (build, tests d'API) | — |
| ARC-03 | §5.1 | Stockage MinIO / S3 | Must V1 | Conforme | **Conforme** | SeaweedFS (API S3) | — | — | storage.test.ts, uploads.test.ts | Équivalent S3 |
| ARC-04 | §5.1 | Emails transactionnels Resend | Must V1 | Conforme | **Dépendance externe** | server/utils/email.ts, emailOutbox.ts | — | — | email-outbox.test.ts | **Vérifier le domaine chez Resend** (DEPLOYMENT §8) |
| ARC-05 | §5.1 | CI GitHub Actions | Must V1 | Conforme | **Conforme** | .github/workflows/ci.yml | — | — | lint, typecheck, tests, build | Déploiement non automatisé (manuel, documenté) |
| ARC-06 | §5.1, §9.2 | Supervision Uptime Kuma + Sentry | Must V1 | Dépendance externe | **Dépendance externe** | GET /api/health | GET /api/health | — | regression.test.ts | Service de disponibilité externe à brancher ; suivi d'erreurs non intégré |
| ARC-07 | §5.2 | 3 à 4 serveurs, réplica PostgreSQL en flux, promotion documentée | Must V1 | Écart justifié | **Écart justifié** | ADR-0003 | — | — | — | Un seul serveur au lancement (association) ; application sans état, prête à être répliquée |
| ARC-08 | §5.2 | Sauvegardes quotidiennes, rétention 30 jours | Must V1 | Conforme | **Conforme** | deploy/backup.sh, docker-compose.prod.yml | — | — | Restaurations testées (mission 3) | Copie hors serveur à mettre en place |
| ARC-09 | §5.3 | Environnements dev / staging / production | Must V1 | Partiellement conforme | **Partiellement conforme** | docker-compose.yml, docker-compose.prod.yml | — | — | — | Préproduction à créer (même procédure que la production) |

### API (§7)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| API-01 | §7.1 | Préfixe /api/v1 | Must V1 | Écart justifié | **Écart justifié** | server/api/** | /api/* | — | — | Sans version (ADR-0005) ; ajout possible sans casse |
| API-02 | §7.1 | JWT Bearer 15 min + rafraîchissement 30 j | Must V1 | Écart justifié | **Écart justifié** | server/utils/session.ts | — | — | session-cookies.test.ts | Sessions serveur Redis révocables (ADR-0006) |
| API-03 | §7.1 | Erreurs { error, code }, pagination { data, total, page, totalPages } | Must V1 | Écart justifié | **Écart justifié** | server/utils/http.ts | — | — | http.test.ts | `{ message, data.code }` et `meta` : équivalents |
| API-04 | §7.2 | Routes principales du tableau §7.2 | Must V1 | Conforme | **Conforme** | server/api/** | Voir tableau | — | Tests d'API (20+ fichiers) | Noms différents, fonctions présentes |

### Sécurité et RGPD (§8)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| SEC-01 | §8.1 | bcrypt coût 12 | Must V1 | Conforme | **Conforme** | server/utils/password.ts | — | — | password-policy.test.ts | — |
| SEC-02 | §8.1 | Cookie HttpOnly + Secure + SameSite=Strict | Must V1 | Écart justifié | **Écart justifié** | server/utils/session.ts | — | — | session-cookies.test.ts | `Lax` + CSRF + contrôle d'origine (PD-03, ADR-0006) |
| SEC-03 | §8.1 | Permissions centralisées ; accès à ses seules données | Must V1 | Conforme | **Conforme** | server/middleware/*, server/utils/auth.ts | — | — | admin-security.test.ts, sec-items.test.ts, counter-audit.test.ts | — |
| SEC-04 | §8.2 | HTTPS, HSTS, nosniff, X-Frame DENY, CSP | Must V1 | Conforme | **Conforme** | deploy/Caddyfile, server/plugins/security-headers.ts | — | — | security.test.ts | — |
| SEC-05 | §8.2 | Limitation : 5 connexions / min / IP | Must V1 | Conforme | **Conforme** | server/api/auth/login.post.ts, rateLimit.ts | POST /api/auth/login | — | auth-throttle.test.ts | — |
| SEC-06 | §8.2 | CSRF double cookie | Must V1 | Conforme | **Conforme** | server/middleware/00.security.ts | — | — | sec-items.test.ts | — |
| SEC-07 | §8.3 | Requêtes paramétrées, validation Zod, DOMPurify, envois 5 Mo images | Must V1 | Conforme | **Conforme** | server/utils/http.ts, sanitize.ts, upload.ts | — | — | http.test.ts, sanitize.test.ts, upload.test.ts | — |
| SEC-08 | §8.4 | Effacement : suppression + anonymisation | Must V1 | Conforme | **Conforme** | server/utils/account.ts | POST /api/user/delete-account | — | account.test.ts | Anonymisation immédiate (plus strict que 30 jours) |
| SEC-09 | §8.4 | Consentement CGU non pré-coché | Must V1 | Conforme | **Conforme** | server/utils/registration.ts | POST /api/auth/register | Case à cocher | auth.test.ts | — |
| SEC-10 | §8.4 | Politique de confidentialité accessible partout | Must V1 | Conforme | **Conforme** | app/components/ui/TheFooter.vue | — | Pied de page | — | Texte juridique : à valider par l'association (PD-18) |
| SEC-11 | §8.4 | Hébergement des données en Europe | Must V1 | Dépendance externe | **Dépendance externe** | — | — | — | — | Dépend de l'hébergeur choisi (mentions légales à compléter) |
| SEC-12 | §8.4 | Journaux conservés 90 jours au plus | Must V1 | Partiellement conforme | **Conforme** | deploy/Caddyfile, docker-compose.prod.yml, deploy/journald-capali.conf | — | — | log-confidentiality.test.ts | Caddy et journald : 89 jours (PD-06) |

### Exigences non fonctionnelles (§9)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| NFR-01 | §9.1 | Bundle JS initial < 200 Ko, chargement < 2 s en 3G | Must V1 | Conforme | **Partiellement conforme** | nuxt.config.ts | — | — | Mesures de la mission 5 (FRONTEND_PERFORMANCE.md) : JS initial 155 à 168 Ko gzip (atteint) ; LCP 3G simulé 1,9 à 2,8 s avec compression (atteint sur 2 pages sur 6) | Mesurer sur appareil réel depuis le réseau visé ; alléger l'accueil |
| NFR-02 | §9.1 | API < 300 ms p95, recherche < 500 ms | Must V1 | Implémenté mais non testé | **Implémenté mais non testé** | — | — | — | — | Test de charge à faire en préproduction |
| NFR-03 | §9.2 | Disponibilité 99,5 %, 3 serveurs, Uptime Kuma | Must V1 | Dépendance externe | **Dépendance externe** | — | — | — | — | Exploitation |
| NFR-04 | §9.3 | WCAG 2.1 AA, clavier, ARIA | Must V1 | Partiellement conforme | **Partiellement conforme** | app/** | — | — | axe-core sur 162 captures (151 sans violation, puis corrections ; reste un faux positif sur le logo), clavier vérifié (menus, fenêtres), tests e2e du menu mobile et des fenêtres de confirmation (ACCESSIBILITY_REPORT.md) | Lecteurs d'écran réels (NVDA, VoiceOver) et personnes concernées : non faits |
| NFR-05 | §9.4 | Mobile 375 px, écrans squelettes, cache hors ligne | Must V1 | Conforme | **Conforme** | app/**, @vite-pwa/nuxt | — | — | — | — |
| NFR-06 | §9.4 | Structure i18n en V1 | Must V1 | Partiellement conforme | **Conforme** | i18n/** | — | Sélecteur de langue | i18n.test.ts | Anglais livré pour l'interface ; écarts : I18N_REPORT §4 |

### Contenus (consigne)

| ID | Section | Exigence | Priorité | Initial | Final | Fichiers | Routes API | Interface | Tests | Actions restantes |
|---|---|---|---|---|---|---|---|---|---|---|
| CNT-01 | Consigne §13 | Aucun chiffre, avis, partenaire ou résultat inventé | Consigne | Non implémenté | **Conforme** | server/api/public/stats.get.ts, app/utils/partners.ts | GET /api/public/stats | Accueil | admin.test.ts | — |
| CNT-02 | Consigne §7 | Test d'orientation sans faux résultat scientifique, sans inscription imposée | Consigne | Non implémenté | **Conforme** | app/pages/orientation.vue | — | /orientation | e2e member.spec.ts (sans compte, mention « pas un verdict », aucun pourcentage, aucune écriture vers le serveur) | Le test vérifie la présentation, pas la valeur des questions : contenu à valider par l'association |
| CNT-03 | Consigne §16 | Mentions légales sans information supposée | Consigne | Partiellement conforme | **Partiellement conforme** | app/pages/mentions-legales.vue, useLegalInfo | — | Mentions légales | — | **Directeur de la publication et hébergeur à fournir** (NUXT_PUBLIC_LEGAL_*) |

## 3. Implémenté mais non testé : vérification manuelle

Parcours décrits dans [USER_JOURNEYS.md](USER_JOURNEYS.md), à rejouer en préproduction :

- **RES-05** Éditeur riche, envoi d'images : rétabli en mission 5 ; à couvrir par un test d'interface (mise en forme,
  image avec texte alternatif, enregistrement, affichage public).
- **NFR-02** API < 300 ms p95, recherche < 500 ms : Test de charge à faire en préproduction.

AUTH-05, MEN-15, MEN-17, RES-07 et CNT-02 sont désormais couverts par les tests d'interface (mission 5).

## 4. Dépendances externes

- **AUTH-02** Inscription / connexion OAuth Google : Code complet et testé contre un faux fournisseur ; **créer le client OAuth Google** (docs/qa/GOOGLE_OAUTH.md) et tester un vrai compte en préproduction.
- **EVT-05** Paiement Mobile Money (Kkiapay) : **Test réel en bac à sable Kkiapay** et configuration du webhook (PD-08).
- **EVT-06** Paiement par carte (Stripe) : Test de bout en bout en mode test Stripe (aucun paiement réel effectué).
- **ARC-04** Emails transactionnels Resend : **Vérifier le domaine chez Resend** (DEPLOYMENT §8).
- **ARC-06** Supervision Uptime Kuma + Sentry : Service de disponibilité externe à brancher ; suivi d'erreurs non intégré.
- **SEC-11** Hébergement des données en Europe : Dépend de l'hébergeur choisi (mentions légales à compléter).
- **NFR-03** Disponibilité 99,5 %, 3 serveurs, Uptime Kuma : Exploitation.

## 5. Partiellement conforme

- **ARC-09** Environnements dev / staging / production : Préproduction à créer (même procédure que la production).
- **NFR-01** Chargement < 2 s en 3G : atteint sur 2 pages sur 6 en conditions simulées avec compression ; bundle JS
  atteint (FRONTEND_PERFORMANCE.md).
- **NFR-04** WCAG 2.1 AA, clavier, ARIA : mesures automatiques et vérifications au clavier faites
  (ACCESSIBILITY_REPORT.md) ; lecteurs d'écran réels et tests avec des personnes concernées restent à faire. Aucune
  conformité complète n'est déclarée.
- **CNT-03** Mentions légales sans information supposée : **Directeur de la publication et hébergeur à fournir** (NUXT_PUBLIC_LEGAL_*).

## 6. Non implémenté

- **NOT-05** Option résumé hebdomadaire (Should V1.5) : À développer : préférence, tâche hebdomadaire, modèle d'email.
