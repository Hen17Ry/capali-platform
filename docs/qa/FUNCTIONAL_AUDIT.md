# Audit fonctionnel (mission 4)

Objet : vérifier, fonction par fonction, que ce qui est affiché fonctionne réellement et respecte le cahier des
charges ; corriger ce qui peut l'être sans refonte (mission 5) ; documenter le reste. Matrice complète :
[REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md). Décisions : [PRODUCT_DECISIONS.md](PRODUCT_DECISIONS.md).

## 1. Méthode

1. Lecture du cahier des charges (PDF : scénarios §3, fonctions §4, architecture §5, API §7, sécurité §8, exigences non fonctionnelles §9).
2. Pour chaque exigence : code serveur, route d'API, écran, test. « Conforme » seulement avec un test qui échouerait
   sans le comportement.
3. Balayage du code (§3 ci-dessous) : TODO, FIXME, données fictives, textes de remplissage, boutons sans action.
4. Corrections par ordre de priorité de la consigne : Must Have, fonctions cassées, règles métier, Should Have,
   traduction, parcours, nettoyage des contenus fictifs.

## 2. Constats et corrections

| # | Domaine | Constat initial | Correction | Commit | Tests |
|---|---|---|---|---|---|
| F-01 | Connexion Google | Exigence Must Have absente (paquets installés, jamais utilisés) | OpenID Connect complet (state, nonce, PKCE, vérification du jeton, `sub` stable, pas d'association par adresse) | `8ee1be7` | `google-auth.test.ts` (22) |
| F-02 | Inscription | Une adresse existante était signalée (énumération) | Option B (PD-02) | `8ee1be7` | `auth.test.ts` |
| F-03 | Compte | Pas de changement de mot de passe connecté | Mot de passe actuel exigé, autres sessions fermées, email de sécurité | `8ee1be7` | `account-security.test.ts` |
| F-04 | Profil | Photo sans recadrage ; avatar sans adresse confirmée | Recadrage carré ; adresse confirmée exigée ; initiales par défaut | `8ee1be7`, `099766c` | `account-security.test.ts`, `uploads.test.ts` |
| F-05 | Préférences | Une seule préférence email ; cloche sans réglage | Préférences email et application séparées | `e85b6fe`, `8ee1be7` | `account-security.test.ts` |
| F-06 | Mentorat | Plusieurs demandes simultanées possibles (2 mentors) | Une seule demande active (PD-04), relations existantes conservées | `a4afe24` | `mentorship.test.ts` |
| F-07 | Mentorat | Coordonnées non échangées à l'acceptation | Email et WhatsApp (facultatif) visibles des deux parties après acceptation seulement | `a4afe24` | `mentorship.test.ts` |
| F-08 | Mentorat | Pause et capacité gérées seulement par l'admin ; mentors complets toujours proposés | Pause et capacité 1–3 depuis le profil ; mentors complets masqués (PD-11) | `a4afe24` | `mentorship.test.ts` |
| F-09 | Mentors (admin) | Ni « demander des compléments », ni charge des mentors | Trois décisions avec note, charge x / max | `a4afe24`, `47f3771` | `admin.test.ts` |
| F-10 | Forum | Épinglage et fermeture : champs sans route ; fermeture non appliquée | Route admin, fermeture appliquée par le serveur, épinglés en tête, journal | `67e9454` | `forum.test.ts` |
| F-11 | Forum | Catégories libres ; recherche dans le titre seulement ; vues gonflables | Thèmes des ressources (PD-12) ; recherche titre + message ; une vue par visiteur | `67e9454` | `forum.test.ts`, `forum-categories.test.ts` |
| F-12 | Modération | Décisions limitées, non journalisées | Rétablir, masquer, avertir, supprimer, suspendre ; journal d'audit ; notification à l'auteur | `67e9454`, `47f3771` | `forum.test.ts` |
| F-13 | Notifications | Table inutilisée, aucune cloche | Centre, badge, lu / tout lu, liens, historique paginé, temps réel, purge 180 jours | `e85b6fe`, `355930a` | `account-security.test.ts`, `admin.test.ts` |
| F-14 | Notifications | Réponses, mentions, rappels d'événement : types prévus mais jamais créés | Créés (une notification par personne, préférences respectées, sans doublon au rappel) | `c9319d7` | `forum.test.ts`, `email-outbox.test.ts`, `forum-mentions.test.ts` |
| F-15 | Messagerie | Deux requêtes par conversation ; 500 messages au plus | Une agrégation ; pagination par curseur ; conversations clôturées en lecture seule | `1e54890` | `mentorship.test.ts` |
| F-16 | Tableau de bord admin | Pas d'évolution, pas de ressources les plus vues, inscrits gonflés par les paiements en attente | Données réelles sur 12 mois, vues par visiteur et par jour, inscrits confirmés | `1e54890`, `3514f54` | `admin.test.ts` |
| F-17 | Membres (admin) | Pas de suppression, pas d'avertissement, pas d'historique | Supprimer (PD-13), avertir, journal par membre | `47f3771` | `admin.test.ts`, `admin-security.test.ts` |
| F-18 | Accueil | Chiffres inventés (« 500+ membres »…), logos de partenaires fictifs | Chiffres réels ≥ 10 sinon affirmations factuelles ; aucun partenaire fictif (PD-16, PD-17) | `4f3616b` | `admin.test.ts` |
| F-19 | Orientation | Inscription à la newsletter imposée ; résultats en pourcentages présentés comme une mesure | Inscription facultative et consentie ; rangs relatifs ; mention « non validé scientifiquement » (PD-15) | `4f3616b` | manuel |
| F-20 | Événements | État d'inscription affiché différent de la règle serveur ; moyens de paiement non configurés proposés | Même règle partout, places restantes ; seuls les moyens actifs | `4677801` | `event-registration.test.ts`, `event-status.test.ts` |
| F-21 | Paiements | Retours Stripe / Kkiapay toujours en français | Retour dans la langue du visiteur | `4677801` | `event-registration.test.ts` |
| F-22 | Kkiapay | Tentative expirée sans transaction : aucun signal | Alerte admin (application + email) pour rapprochement manuel (PD-08) | `1e54890` | `payment-reconciliation.test.ts` |
| F-23 | Ressources | Filtres inaccessibles sur mobile ; pas d'adaptation à l'étape du membre | Bouton « Filtres » ; ressources de l'étape sur l'accueil membre | `f8299a6`, `3514f54` | `resources.test.ts` |
| F-24 | Mentions légales | Hébergeur (Render, Cloudflare) sans rapport avec le déploiement ; badge « Conforme au RGPD » | Directeur et hébergeur lus dans la configuration, « à compléter » sinon (PD-18) | `f8299a6` | manuel |
| F-25 | Traduction | ~100 clés, pages en dur en français | 1 285 clés FR/EN, messages du serveur traduits, tests de parité | `099766c` → `f8299a6` | `i18n.test.ts` |
| F-26 | Erreurs | Page d'erreur par défaut de Nuxt (anglais, technique) | Page d'erreur traduite | `8f9825e` | manuel |
| F-27 | Mentor | Délai d'examen de 72 h ouvrables (§4.2) non annoncé | Annoncé à l'inscription et dans le profil | `8f9825e` | `i18n.test.ts` |
| F-28 | Connexion | **Page de connexion en erreur 500 sur le build de production** (FR et EN) : « @ » non échappé dans le texte d'exemple de l'adresse, lu par vue-i18n comme un message lié ; toutes les pages protégées y renvoyaient | Forme littérale `{'@'}` ; tous les messages compilés par le compilateur de l'application dans les tests | `144835e` | `i18n.test.ts` (échoue sur l'ancienne valeur) |
| F-29 | Déploiement | **`docker compose build` impossible après la première sauvegarde** : `./backups` (dossiers de root) dans le contexte de build ; lisibles, les copies des bases seraient entrées dans l'étape de build | `backups` exclu par `.dockerignore` | `91afc9a` | `deploy-config.test.ts` (échoue sur l'ancien fichier) |
| F-30 | Interface | « 1 inscriptions » (tableau de bord) ; réglage « langue de l'interface et des emails » alors que les emails restent en français ; page d'erreur sans `lang` | Pluriel ; libellé exact ; `lang` sur la page d'erreur | `5078e0e`, `144835e` | `i18n.test.ts` |

F-28 à F-30 ont été trouvés en fin de mission sur la pile de production locale construite depuis une copie propre
(§6), et non par les tests automatiques : les tests d'API n'affichent pas les pages.

## 3. Balayage du code (consigne §17)

| Recherche | Résultat |
|---|---|
| `TODO`, `FIXME`, `XXX`, `HACK` dans `app/`, `server/` | Aucun |
| Données fictives (`mock`, `fake`, `lorem`, `dummy`, faux chiffres) hors tests | Aucune après F-18 et F-24 ; les simulateurs sont limités à `tests/`. Seule occurrence : `verifyAgainstDummy` (`server/utils/password.ts`), comparaison volontaire qui égalise le temps de réponse de la connexion |
| Boutons sans action, liens `href="#"` | Aucun bouton mort. Deux liens `href="#"` (barre de navigation, bandeau d'appel) ouvrent bien la fenêtre de don ; à transformer en `<button>` lors de la refonte (mission 5). « Devenir partenaire » n'apparaît que si une adresse de contact est configurée |
| Textes de remplissage juridiques | Remplacés par des variables de configuration affichées « à compléter » (F-24) |
| Dialogues natifs `alert()` / `confirm()` | Restent dans les éditeurs de contenu du back-office (ressources, événements, galeries) : fonctionnels, en français ; à remplacer par des fenêtres de l'interface en mission 5 |
| Fonctions incomplètes | Aucune supprimée ; listées dans la matrice (résumé hebdomadaire, emails en anglais) |

## 4. RGPD : ce que fait le code (registre technique)

Ce tableau décrit le **comportement technique** de la plateforme. Il ne remplace pas le registre des traitements de
l'association : bases légales, responsable de traitement, DPO éventuel et rédaction des textes juridiques relèvent
de l'association.

| Données | Où | Durée de conservation (code) | Accès |
|---|---|---|---|
| Compte (nom, email, statut, profil, préférences, langue) | PostgreSQL | Jusqu'à la suppression du compte, puis anonymisation immédiate | Le membre ; les admins (fiche membre) |
| Profil mentor (ville, disponibilités, langues, présentation, LinkedIn, WhatsApp) | PostgreSQL | Idem ; WhatsApp montré seulement à un mentorat accepté | Membres connectés ; WhatsApp : la relation |
| Demandes de mentorat et messages | PostgreSQL, MongoDB | Conservés pour l'autre partie, texte effacé à la suppression du compte | Les deux parties |
| Forum | MongoDB | Conservé, auteur anonymisé à la suppression | Public |
| Inscriptions aux événements | PostgreSQL | Gratuites : anonymisées à la suppression du compte ; payées : conservées détachées (obligation comptable) | Admins |
| Paiements et dons | PostgreSQL ; Stripe, Kkiapay | Conservés (obligation comptable) ; aucune donnée bancaire sur la plateforme | Admins |
| Notifications | PostgreSQL | 180 jours | Le membre |
| Journal d'audit (actions sensibles des admins et des comptes) | PostgreSQL | 365 jours | Admins |
| File d'envoi des emails | PostgreSQL | Envoyés : 30 jours ; échecs : 90 jours (adresses masquées à l'affichage) | Admins |
| Sessions | Redis | 24 h, ou 30 jours avec « Rester connecté » ; supprimées à la déconnexion, au changement de mot de passe, à la suspension | — |
| Journaux techniques (conteneurs, accès HTTP) | journald, volume Caddy | 89 jours ; sans jeton, mot de passe ni cookie ; adresses email masquées | Exploitant |
| Sauvegardes | Serveur (`./backups`) | PostgreSQL et MongoDB 30 jours ; fichiers 7 jours | Exploitant |
| Photos et images envoyées | Stockage S3 (SeaweedFS) | Supprimées avec le compte ; fichiers orphelins mis en corbeille par l'outil `storage-gc` | Public (avatars, images de contenu) |

Sous-traitants techniques selon la configuration : Stripe (carte), Kkiapay (Mobile Money), Resend (emails),
Google (connexion, si activée), hébergeur du serveur (à indiquer dans les mentions légales). La politique de
confidentialité actuelle cite Stripe et Kkiapay ; **Resend, Google et l'hébergeur sont à ajouter par l'association**.

Droits implémentés : accès et portabilité (export JSON depuis le profil), rectification (profil), effacement
(suppression du compte avec double confirmation), opposition aux emails non essentiels (préférences, lien de
désinscription en un clic), consentement CGU non pré-coché, newsletter sur consentement explicite.

## 5. Écarts restants

Voir la matrice (§3 à §6) et [RELEASE_BLOCKERS.md](RELEASE_BLOCKERS.md). Principaux : résumé hebdomadaire des
notifications non implémenté ; emails, textes juridiques, test d'orientation et éditeurs du back-office en français
seulement (PD-19) ; vérifications externes (Google, Resend, Stripe en mode test, Kkiapay en bac à sable) ;
informations légales à fournir ; mesures de performance et audit d'accessibilité complet à refaire en préproduction.

## 6. Vérification sur la pile de production locale

Copie propre (clone du dernier commit), image construite par `docker compose build`, 9 services sains, 23 migrations
appliquées au démarrage, secrets aléatoires jetables, Caddy en HTTPS (certificat local). Aucun paiement ni email réel
(clé Resend factice : l'échec d'envoi est journalisé et attendu).

| Contrôle | Résultat |
|---|---|
| `/api/health` | `ok` (base, Redis, MongoDB), y compris après redémarrage de l'application |
| Toutes les pages publiques, FR et EN (38 adresses) | 200 après F-28 ; pages protégées : redirection vers la connexion ; adresse inconnue : page d'erreur traduite (404, `lang` correct) |
| Navigateur (Chrome) : inscription en 3 étapes | Réponse publique identique (option B) ; compte créé non confirmé |
| Navigateur : connexion, espace membre, notifications, profil (FR et EN) | Fonctionnent ; avatar à initiales ; Google indiqué indisponible (non configuré) ; aucune erreur de l'application dans la console |
| Navigateur : back-office (16 pages, FR et EN) | Toutes affichées ; tableau de bord calculé sur les données réelles |
| Session après redémarrage | Conservée (Redis) |
| Mentions légales sans configuration | « à compléter » affiché ; `config.legal_incomplete` journalisé au démarrage |
| Moyens de paiement, connexion Google sans configuration | Aucun proposé ; `{ google: false }` |
| Statistiques publiques (1 membre) | Toutes masquées (seuil de 10) |
| Journaux | Pilote journald : `journalctl CONTAINER_NAME=capali-qa-app-1` et `docker compose logs` |
| Reconstruction après les sauvegardes | Échouait (F-29) ; réussit après correction |
| Trivy 0.76.2 sur l'image | Aucune vulnérabilité haute ni critique |
