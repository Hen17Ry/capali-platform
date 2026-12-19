# Points bloquants avant la mise en production

État au 19 décembre 2026, après la mission 5 (interface, accessibilité ; mission 4 le 18 ; mission 3 et contre-audit le 17). Priorités :
**P0** à résoudre avant toute mise en production · **P1** à résoudre avant l'ouverture au public, ou à couvrir par une
mesure acceptée · **P2** à traiter rapidement après le lancement, ou décision à prendre · **P3** à planifier.

Statuts : **Corrigé** (vérifié par test) · **Ouvert** · **Décision** (choix qui vous revient) · **Non vérifiable**
(hors de portée du dépôt : environnements ou comptes auxquels nous n'avons pas accès).

## P0

| # | Sujet | Fichier | Cause | Impact | Statut | Recommandation |
|---|---|---|---|---|---|---|
| P0-1 | Back-office ouvert sans compte (CA-01) | `server/middleware/admin.ts`, `00.security.ts`, `server/api/admin/**` | Garde appliquée à l'URL brute, routeur sur le chemin décodé | Lecture des données personnelles et modification du site sans compte | **Corrigé** `68ba8ff` | Aucune ; un test empêche une nouvelle route admin sans contrôle |
| P0-OPS | Mot de passe administrateur publié | historique git (`3199be8` … `c4c7ecc`) ; `server/scripts/seed-admin.ts`, `admin-security.ts`, `server/utils/passwordPolicy.ts` | Mot de passe de l'ancien script d'initialisation commité dans un dépôt public (volontairement non recopié) | Prise de contrôle du back-office de tout environnement initialisé avec cet ancien script | **Corrigé dans le dépôt** `930636c`, `11ee870` : aucun compte ni mot de passe par défaut, aucun compte de démonstration en production, mot de passe publié refusé partout, outil d'audit, de contrôle, de rotation et de révocation des sessions. **Non vérifiable** pour les environnements existants | **Vous** : sur chaque environnement initialisé avant `c4c7ecc` (y compris une éventuelle instance sur `capali.org`), suivre [ADMIN_SECURITY.md](ADMIN_SECURITY.md) §3–§4. Une base neuve n'est pas concernée |

## P1

| # | Sujet | Fichier | Cause | Impact | Statut | Recommandation |
|---|---|---|---|---|---|---|
| P1-1 | Données d'un tiers dans l'export RGPD (CA-02) | `server/utils/account.ts` | Rattachement par adresse non confirmée | Nom, téléphone, dons d'une autre personne | **Corrigé** `7f6087a` | — |
| P1-2 | Paiement Mobile Money sans rapprochement (CA-11) | `server/utils/kkiapay.ts`, `paymentAttempts.ts`, `paymentReconciliation.ts`, `server/api/webhooks/kkiapay.post.ts`, migration `0020` | Validation déclenchée par le navigateur seulement | Personne débitée sans billet ni don confirmé | **Corrigé** `eef6f78` : webhook authentifié, référence unique par tentative (`partnerId`), vérification serveur, rapprochement toutes les 2 min, journal financier, suivi admin ; 15 scénarios testés | **Vous** : configurer le webhook dans le tableau de bord Kkiapay et `NUXT_KKIAPAY_WEBHOOK_SECRET` ; essai de bout en bout en bac à sable. Limite connue (Kkiapay sans recherche de transaction) : [PAYMENT_RECONCILIATION.md](PAYMENT_RECONCILIATION.md) §8 |
| P1-3 | Vulnérabilités critiques et hautes de l'image (CA-12) | `Dockerfile` | npm embarqué dans `node:22-alpine` | Surface d'attaque inutile | **Corrigé** `d32d969` ; image de la mission 3 : aucune vulnérabilité | Relancer Trivy à chaque montée de version de l'image de base |
| P1-4 | `main` en retard (96 alertes npm, dont 8 critiques) | `package-lock.json` de `main` | `develop` jamais fusionnée dans `main` | Si `main` est déployée : `mongodb`, `mongoose`, `vite`… vulnérables | **Non vérifiable** (déploiements inconnus) | Fusionner `develop` dans `main` après la PR #89 ; ne déployer que depuis cette branche ou ses descendantes |

## P2

| # | Sujet | Fichier | Statut | Recommandation |
|---|---|---|---|---|
| P2-1 | WebSocket après révocation (CA-03) | `server/utils/session.ts`, `realtime.ts` | **Corrigé** `2540d8a` | — |
| P2-2 | Index des sessions expiré (CA-04) | `server/utils/session.ts` | **Corrigé** `67ae1bf` | — |
| P2-3 | Signalement par comptes jetables (CA-05) | `server/api/forum/report.post.ts` | **Corrigé** `9a4ac36` | — |
| P2-4 | Paiements fictifs en production (CA-08) | `server/utils/config.ts` | **Corrigé** `de8d332` | En préproduction seulement : `NUXT_ALLOW_TEST_PAYMENTS=true` |
| P2-5 | Mentor non validé qui accepte (CA-09) | `server/api/mentorships/[id]/status.patch.ts` | **Corrigé** `0e6204b` | — |
| P2-6 | Billet payé mais refusé (CA-10) | `server/utils/payments.ts`, migration `0019` | **Corrigé** `28a63c5` | — |
| P2-7 | Force brute répartie sur un compte | `server/utils/loginThrottle.ts`, `rateLimit.ts`, `login.post.ts` | **Corrigé** `d977771` : compteurs Redis partagés par compte et origine, par compte (10 échecs / h puis délai croissant jusqu'à 15 min, sans bloquer un appareil déjà connu), IPv6 regroupée par /64, message identique que le compte existe ou non | — |
| P2-8 | `tar` 7 (haute, outillage de build) | `package-lock.json` | **Décision du propriétaire (mission 4) : tolérance provisoire**, pas une acceptation définitive. `tar` 8 incompatible avec `@mapbox/node-pre-gyp` 2.0.3 ; absent de l'image et de `.output` ; chaîne de build vérifiée | Surveillance mensuelle et correction durable : [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md) §4 bis |
| P2-9 | Une seule demande de mentorat active | `server/utils/mentorship.ts` | **Corrigé** `a4afe24` (PD-04) : une demande en attente **ou** un mentorat accepté en cours bloque une nouvelle demande ; refus, annulation, expiration, clôture libèrent la place ; aucune relation existante supprimée ; tests `mentorship` | — |
| P2-10 | Écart au cahier des charges : cookie `SameSite=Strict` | `server/utils/session.ts`, ADR-0006 | **Décision du propriétaire (mission 4)** : `Lax` + CSRF + `Secure` + `HttpOnly` + contrôle d'origine ; écart documenté (ADR-0006, PD-03) ; compatible avec le retour de Google | — |
| P2-11 | Forum : épingler et fermer une discussion | `server/api/admin/forum/threads/[id].patch.ts` | **Corrigé** `67e9454` : épingler, désépingler, fermer, rouvrir ; fermeture appliquée par le serveur ; épinglés en tête ; journal d'audit ; tests `forum` | — |
| P2-12 | Images tierces avec vulnérabilités hautes (amont) | `docker-compose.prod.yml` | **Suivi** : SeaweedFS et Alpine mis à jour (`7c600a8`) ; restent Caddy (exposé, dernière image publiée), PostgreSQL (`gosu`), Redis 7, MongoDB 7 (outils). **Décision du propriétaire (mission 4)** : pas de version majeure sans nécessité. Redis OSS 7.x supporté jusqu'au 1er décembre 2029 ; MongoDB 7.0 jusqu'au 31 août 2027 | `docker compose pull` à chaque mise à jour ; migration MongoDB 8 à planifier avant juillet 2027 (plan et retour arrière : [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md) §2 ter) |

## P3

| # | Sujet | Fichier | Statut | Recommandation |
|---|---|---|---|---|
| P3-1 | Images de messagerie conservées après suppression (CA-06) | `server/utils/account.ts` | **Corrigé** `d788575`, `0059635` | — |
| P3-2 | Newsletter vers adresses non confirmées (CA-07) | `server/utils/newsletter.ts` | **Corrigé** `2c37dbb` | — |
| P3-3 | `css-what` modéré dans `.output` | `package.json` (`overrides`) | **Corrigé** `725694d` (8.1.0, comportement vérifié identique) ; page trop imbriquée refusée avant analyse `f9056f0` | — |
| P3-4 | Journaux : 90 jours au plus ; jetons dans les URL journalisées | `deploy/Caddyfile`, `server/utils/logger.ts`, `docker-compose.prod.yml`, `deploy/journald-capali.conf` | **Corrigé** : Caddy `ef64ffc` (fichier quotidien, 89 jours, `token`/`code` retirés, cookies masqués) ; application (aucun secret, jeton ni cookie ; emails masqués) ; **mission 4** : conteneurs en pilote `journald`, rétention de 89 jours sur le serveur (PD-06) | Appliquer `deploy/journald-capali.conf` sur le serveur ([DEPLOYMENT.md](../DEPLOYMENT.md) §1) |
| P3-5 | En-tête `x-powered-by: Nuxt` | `nuxt.config.ts`, `deploy/Caddyfile` | **Corrigé** `ef64ffc` (`x-powered-by` et `Server` retirés, vérifié derrière Caddy) | — |
| P3-6 | Mots de passe | `server/utils/passwordPolicy.ts`, `pwnedPasswords.ts` | **Corrigé** `930636c` : 12 caractères minimum, 72 octets maximum, mots de passe compromis refusés (k-anonymat), à l'inscription, à la réinitialisation et pour les administrateurs ; comptes existants inchangés (aucune réinitialisation massive) | — |
| P3-7 | Inscription : adresse déjà utilisée (énumération) | `server/api/auth/register.post.ts`, `server/utils/registration.ts` | **Corrigé** `8ee1be7` (option B, PD-02) : réponse identique ; nouveau compte → email de confirmation ; compte existant → avis au titulaire (au plus 1 par 15 min) ; aucun mot de passe modifié ; 5 inscriptions / 10 min / IP ; tests `auth` | — |
| P3-8 | Inscription invité écrasable par qui connaît l'adresse | `server/api/events/[id]/register.post.ts`, `resume.post.ts`, `server/utils/eventRegistration.ts` | **Corrigé** `d69cf7f` : une inscription existante n'est modifiée que par son titulaire ; sinon réponse identique et lien de reprise à usage unique (30 min) envoyé à l'adresse inscrite | — |
| P3-9 | Remboursement Stripe non répercuté | `server/api/webhooks/stripe.post.ts`, `server/utils/payments.ts` | **Corrigé** `eef6f78` : remboursements total et partiel, échec de remboursement, doublons et désordre ; place libérée si remboursement total ; aucun remboursement émis par l'application | Ajouter les évènements de remboursement à l'endpoint Stripe ([DEPLOYMENT.md](../DEPLOYMENT.md) §9) |
| P3-10 | Envois d'images par des comptes non confirmés ; fichiers orphelins | `server/api/upload/image.post.ts`, `server/scripts/storage-gc.ts` | **Corrigé** `703b3ff` (messagerie, quota, ancien avatar supprimé, outil de nettoyage prudent) et `8ee1be7` (**décision du propriétaire** : adresse confirmée exigée pour l'avatar ; initiales par défaut) | — |
| P3-11 | Emails importants sans nouvel essai | `server/utils/emailOutbox.ts`, `server/plugins/cron.ts` | **Corrigé** `9a0f562`, `adf1891` : file durable, idempotence Resend, nouveaux essais, suivi admin | — |
| P3-12 | Conversations : 2 requêtes par relation ; fil plafonné à 500 messages ; compteur de vues gonflable | `server/api/messages/*`, `server/api/forum/threads/[id].get.ts` | **Corrigé** `1e54890` (une agrégation, pagination par curseur, conversations clôturées en lecture seule) et `67e9454` (une vue par visiteur) ; tests `mentorship`, `forum` | — |
| P3-13 | Actions GitHub sur Node 20 | `.github/workflows/ci.yml` | **Corrigé** `8f38ab7` (`checkout@v7` sans identifiants conservés, `setup-node@v7`) | — |
| P3-14 | Couverture du serveur pendant les tests d'API non mesurée | `vitest.api.config.ts` | **Ouvert** | `NODE_V8_COVERAGE` et cartes de sources |

## Ajouts de la mission 4

| # | Sujet | Où | Statut | Action |
|---|---|---|---|---|
| M4-1 | Mentions légales : directeur de la publication et hébergeur inconnus | `.env` (`NUXT_PUBLIC_LEGAL_*`), `app/pages/mentions-legales.vue` | **Ouvert, P1** : affichés « à compléter » ; avertissement `config.legal_incomplete` au démarrage | Fournir les informations (obligation légale) ; compléter la politique de confidentialité (Resend, Google, hébergeur) |
| M4-2 | Adresses de contact et de confidentialité | `NUXT_PUBLIC_CONTACT_EMAIL`, `NUXT_PUBLIC_PRIVACY_EMAIL` | **Non vérifiable** : valeurs par défaut `hello@capali.org`, `privacy@capali.org` | Vérifier que ces boîtes existent et sont lues, ou configurer les bonnes adresses |
| M4-3 | Connexion Google | `NUXT_GOOGLE_CLIENT_ID/SECRET` | **Non vérifiable** : code testé contre un faux fournisseur ; désactivée sans identifiants | Créer le client OAuth, tester un vrai compte en préproduction ([GOOGLE_OAUTH.md](GOOGLE_OAUTH.md)) |
| M4-4 | Mobile Money | Kkiapay | **Non validé pour le lancement (décision du propriétaire)** tant qu'un paiement réel en bac à sable n'a pas été fait | Vérification n° 2 ci-dessous |
| M4-5 | Résumé hebdomadaire des notifications (§4, Should Have V1.5) | — | **Non implémenté** | Préférence, tâche hebdomadaire, modèle d'email (P3) |
| M4-6 | Emails, textes juridiques, test d'orientation en français seulement (back-office traduit en mission 5) | `server/emails/templates.ts`… | **Écart justifié** (§9.4 : anglais en V2 ; PD-19) | V2 ([I18N_REPORT.md](I18N_REPORT.md) §4) |
| M4-7 | Performance et accessibilité à remesurer | — | **Mesuré en mission 5** (M5-3, M5-4) ; test de charge de l'API toujours à faire | Test de charge en préproduction |
| M4-8 | Page de connexion en erreur 500 sur le build de production (aurait bloqué toute connexion : P0) | `i18n/locales/*/auth.json` | **Corrigé** `144835e` ; tous les messages compilés dans les tests | — |
| M4-9 | `docker compose build` impossible après la première sauvegarde (mise à jour bloquée) | `.dockerignore` | **Corrigé** `91afc9a` ; test de configuration | — |

## Ajouts de la mission 5

| # | Sujet | Où | Statut | Action |
|---|---|---|---|---|
| M5-1 | Suppression d'un membre par l'équipe sans vérification d'identité ni limite ; un administrateur supprimable (PD-13) | `server/api/admin/users/[id].delete.ts`, `server/utils/reauth.ts` | **Corrigé** `a626246` : motif, mot de passe ou connexion récente, mot saisi, 10 par heure, jamais un administrateur, refus et suppressions journalisés ; test d'API et test d'interface | — |
| M5-2 | Newsletter envoyée sans confirmation ni trace | `app/pages/admin/newsletter/index.vue`, `server/api/admin/newsletter/send.post.ts` | **Corrigé** `99241d7`, `a626246` (PD-25) | — |
| M5-3 | Chargement en moins de 2 s en 3G (NFR-01) | — | **Ouvert, P2** : atteint sur 2 pages sur 6 en conditions simulées avec compression ; accueil à 2,8 s ([FRONTEND_PERFORMANCE.md](FRONTEND_PERFORMANCE.md)) | Mesurer sur un appareil d'entrée de gamme réel ; alléger l'accueil (hydratation différée, traductions par rubrique) |
| M5-4 | Accessibilité : lecteurs d'écran réels non testés | — | **Ouvert, P2** : axe sans violation sur les écrans mesurés (hors faux positif du logo), clavier vérifié ; aucune conformité complète déclarée ([ACCESSIBILITY_REPORT.md](ACCESSIBILITY_REPORT.md) §4) | NVDA et VoiceOver sur inscription, demande de mentorat, messagerie, don |
| M5-5 | Recommandations de mentors : 4 au lieu de « 2 à 3 » (MEN-17) | `server/api/mentors/recommended.get.ts` | **Corrigé** `3f30677` (trouvé par un test d'interface) | — |
| M5-6 | Événement : un membre déjà inscrit voit encore « S'inscrire » (la double inscription est refusée) | `app/pages/events/[id].vue` | **Ouvert, P3** (UI_UX_AUDIT S9) | Exposer l'inscription du membre connecté et afficher « Vous êtes inscrit(e) » |
| M5-7 | Éditeur riche des ressources (RES-05) sans test d'interface | `app/components/admin/RichEditor.vue` | **Ouvert, P3** : l'éditeur avait disparu sans qu'aucun test ne le voie ; rétabli | Ajouter un test d'interface de l'éditeur |
| M5-9 | Une violation de CSP par image et par page dans la console (gestionnaire `onerror` en ligne ajouté par `<NuxtImg>`, antérieur à la mission 5) | `server/plugins/security-headers.ts`, `server/utils/security.ts` | **Corrigé** `8bef3ab` : attribut retiré du HTML, CSP inchangée ; trouvé par la vérification sur la pile de production locale | — |
| M5-10 | Membre connecté : avertissement d'hydratation et menu redessiné après chargement sur `/`, `/events`, `/resources`, `/galleries` (pages en cache, rendues sans session : BUG-16, antérieur à la mission 5) | `nuxt.config.ts` (`routeRules`), `app/components/ui/TheNavbar.vue` | **Ouvert, P3** : aucune donnée personnelle en cache, Vue rétablit l'affichage ; seul le menu change brièvement | Rendre la zone du compte après le montage, ou la sortir du cache |
| M5-8 | Durée de conservation du journal d'audit (365 jours) sans source dans le cahier des charges (§8.4 : 90 jours pour les journaux d'accès) | `server/plugins/cron.ts` | **Décision** (PD-20, [PRODUCT_DECISIONS.md](PRODUCT_DECISIONS.md)) | Choisir l'option 1, 2 ou 3 ; option 3 recommandée |

## Vérifications qui vous reviennent (aucun accès depuis le dépôt)

1. Anciens environnements : mot de passe administrateur publié ([ADMIN_SECURITY.md](ADMIN_SECURITY.md) §3–§4).
2. Kkiapay : webhook et secret dans le tableau de bord ; paiement de bout en bout en bac à sable, page fermée juste
   après le paiement.
3. Stripe : évènements de remboursement ajoutés à l'endpoint ; un remboursement en mode test.
4. Resend : domaine vérifié ; un email reçu depuis la préproduction.
5. Historique des modifications de la description de la PR #89 : supprimer la révision qui citait le mot de passe.
6. Google Cloud : client OAuth et URI de redirection de chaque environnement ([GOOGLE_OAUTH.md](GOOGLE_OAUTH.md) §2).
7. Serveur : configuration journald de 89 jours appliquée ([DEPLOYMENT.md](../DEPLOYMENT.md) §1).
8. Mentions légales et boîtes de contact (M4-1, M4-2).
