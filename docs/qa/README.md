# Contre-audit et finalisation CAP ALI (missions 2 à 4)

Contrôle indépendant du travail livré dans `chore/production-readiness` (PR #89), avant toute mise en production
(mission 2), traitement des blocages et des risques résiduels (mission 3), puis finalisation fonctionnelle et
conformité au cahier des charges (mission 4). Ce dossier contient les livrables ; ce fichier suit l'avancement.

| Document | Contenu |
|---|---|
| [COUNTER_AUDIT.md](COUNTER_AUDIT.md) | Rapport détaillé : méthode, 26 failles revérifiées, nouvelles failles, anomalies, corrections, preuves |
| [SECURITY_MATRIX.md](SECURITY_MATRIX.md) | Contrôles de sécurité et autorisations par rôle |
| [TEST_COVERAGE.md](TEST_COVERAGE.md) | Inventaire et qualité des tests, couverture, tests ajoutés |
| [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md) | Dépendances npm, images Docker, `tar`, alertes de `main` |
| [RELEASE_BLOCKERS.md](RELEASE_BLOCKERS.md) | Bloquants classés P0 à P3, et vérifications qui vous reviennent |
| [ADMIN_SECURITY.md](ADMIN_SECURITY.md) | Mot de passe administrateur publié : environnements concernés, contrôle, rotation, révocation |
| [PAYMENT_RECONCILIATION.md](PAYMENT_RECONCILIATION.md) | Rapprochement des paiements Kkiapay et Stripe : architecture, états, erreurs, limites, déploiement |
| [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) | Mission 4 : cahier des charges → code → routes → écrans → tests, statuts et taux de conformité |
| [FUNCTIONAL_AUDIT.md](FUNCTIONAL_AUDIT.md) | Mission 4 : constats et corrections, balayage du code, registre technique RGPD |
| [USER_JOURNEYS.md](USER_JOURNEYS.md) | Mission 4 : parcours par rôle, couverture automatique et vérifications manuelles |
| [PRODUCT_DECISIONS.md](PRODUCT_DECISIONS.md) | Mission 4 : décisions du propriétaire et choix proposés à valider |
| [GOOGLE_OAUTH.md](GOOGLE_OAUTH.md) | Mission 4 : connexion Google, configuration Google Cloud, vérifications |
| [I18N_REPORT.md](I18N_REPORT.md) | Mission 4 : bilinguisme FR/EN, contrôles automatiques, écarts restants |

## Avancement

Légende : `[x]` fait · `[~]` en cours · `[ ]` à faire.

### 1. Préparation
- [x] Cahier des charges relu (§4 fonctionnel, §8 sécurité, §9 non fonctionnel)
- [x] Notes Antigravity relues (`~/.gemini/antigravity/brain/*/artifacts`, mai–août 2026)
- [x] Documents du dépôt relus (AUDIT, PRODUCTION_READINESS, UI, DEPLOYMENT, ADR, runbook)
- [x] Six fichiers reformatés : vérifiés identiques à Prettier appliqué au commit précédent, committés à part
- [x] Secrets : Gitleaks sur tout l'historique et sur le dossier de travail, recherche des mots de passe connus
- [x] Différences `develop` → branche analysées (fusion sans conflit)

### 2. Contre-audit des 26 failles
- [x] SEC-01 à SEC-26 : 20 confirmées, 3 partielles et 1 inefficace (corrigées), 2 risques résiduels

### 3. Nouvelles failles
- [x] Authentification et sessions
- [x] Autorisations (matrice par rôle)
- [x] API et entrées
- [x] Paiements Stripe
- [x] Paiements Kkiapay
- [x] Infrastructure (Docker, Caddy, réseaux, volumes, sauvegardes, journaux)

### 4. Dépendances
- [x] npm audit, OSV, Trivy (image), `tar`, alertes de `main`

### 5. Qualité des tests
- [x] Revue des tests unitaires et d'API, couverture, ordre, reproductibilité

### 6. Régressions fonctionnelles
- [x] Parcours du cahier des charges sur la pile locale (2 écarts, 1 fonction absente)

### 7. Qualité du code
- [x] Code mort, erreurs silencieuses, N+1, cohérence PostgreSQL / MongoDB / Redis, configuration par défaut

### 8. Livrables et validation
- [x] COUNTER_AUDIT, SECURITY_MATRIX, TEST_COVERAGE, DEPENDENCY_AUDIT, RELEASE_BLOCKERS
- [x] Lint, typecheck, build, tests, audits, secrets, image, pile de production, healthcheck
- [x] Compatibilité avec `develop` (sans conflit), push, CI de la PR #89

## Avancement de la mission 3

- [x] §1 Mot de passe administrateur publié : retiré, refusé, outil de rotation et de révocation (ADMIN_SECURITY)
- [x] §2 Rapprochement Kkiapay côté serveur, 15 scénarios testés (PAYMENT_RECONCILIATION)
- [x] §3 Remboursements Stripe constatés (aucun remboursement émis)
- [x] §4 Force brute répartie (P2-7) ; énumération à l'inscription (P3-7) : décision soumise
- [x] §5 Règles de mot de passe (P3-6), sans réinitialisation massive
- [x] §6 Journaux (P3-4, P3-5) ; reste : journaux Docker de l'application tournés par taille (décision)
- [x] §7 Inscriptions invité (P3-8)
- [x] §8 Fichiers (P3-10), sans aucune suppression de données réelles
- [x] §9 Emails et tâches planifiées (P3-11)
- [x] §10 Dépendances et images : `css-what`, `semver`, actions v7, SeaweedFS, Alpine ; `tar` : décision soumise
- [x] §11 `SameSite=Lax` documenté (ADR-0006)
- [x] §13 Documentation, ADR-0007, exemples de configuration
- [x] §15 Lint, typecheck, build, tests, audits, secrets, image, pile de production, santé, persistance, sauvegardes

## Avancement de la mission 4

- [x] §1 Décisions appliquées : `tar` (tolérance provisoire), inscription option B, `SameSite=Lax`, une demande de
  mentorat active, avatars, journaux 89 jours (journald), Redis / MongoDB 7 (support vérifié, plan de migration),
  Kkiapay (alerte de rapprochement ; Mobile Money non validé avant un test en bac à sable)
- [x] §2 Matrice de traçabilité, taux initial et final
- [x] §3 Connexion Google complète (désactivée sans identifiants)
- [x] §4 Mot de passe et paramètres du compte
- [x] §5 Parcours de mentorat et tous les états
- [x] §6 Modération du forum
- [x] §7 Orientation sans faux résultat
- [x] §8 Ressources (recherche, filtres, pagination testés)
- [x] §9 Événements (gratuits, payants, invités, complets, paiements en attente ; aucun paiement réel)
- [x] §10 Dons (montants confirmés par le serveur)
- [x] §11 Messagerie (agrégation, pagination, comptes suspendus ou supprimés)
- [x] §12 Notifications (centre, badge, liens, préférences, temps réel, réponses, mentions, rappels)
- [ ] §12 Résumé hebdomadaire : non implémenté (documenté)
- [x] §13 Chiffres, avis, partenaires fictifs retirés
- [x] §14 Traduction FR/EN (écarts documentés : emails, textes juridiques, orientation, éditeurs du back-office)
- [x] §15 Back-office : boutons réels, confirmations, droits vérifiés par le serveur
- [x] §16 RGPD : registre technique ; informations juridiques laissées à l'association (configuration)
- [x] §17 Balayage : aucun TODO, donnée fictive ni bouton mort
- [x] §18 Parcours par rôle
- [x] §21 Documentation
- [x] §22 Vérifications finales (voir la PR #89)
