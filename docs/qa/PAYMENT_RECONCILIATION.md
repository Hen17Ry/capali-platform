# Rapprochement des paiements (Kkiapay, Stripe)

Mission 3, §2 et §3 (décembre 2026). Objectif : qu'aucun paiement ne dépende du navigateur. Un don ou un billet
n'est confirmé qu'après une vérification faite **par le serveur** auprès du prestataire ; ce que le navigateur
envoie sert seulement d'indice (un identifiant de transaction à vérifier).

Code : `server/utils/paymentAttempts.ts`, `kkiapay.ts`, `paymentReconciliation.ts`, `payments.ts`,
`paymentNotifications.ts` ; routes `server/api/webhooks/kkiapay.post.ts`, `webhooks/stripe.post.ts`,
`admin/payments/**` ; migration `0020_payment_reconciliation.sql`. Tests : `tests/api/payment-reconciliation.test.ts`.
Décision d'architecture : [ADR-0007](../adr/0007-payment-reconciliation-email-outbox.md).

## 1. Architecture

```
Navigateur ── widget Kkiapay (partnerId = PAY-…) ──► Kkiapay ──► webhook POST /api/webhooks/kkiapay
     │                                                                    │ (journalisé, puis vérifié)
     └── « j'ai payé : transaction T » (indice) ──► serveur ── POST /api/v1/transactions/status (Kkiapay)
                                                       │
                     payment_attempts (une ligne par tentative) + payment_events (journal financier)
                                                       │
                     tâche « payment-reconciliation » toutes les 2 min (verrou Redis : une instance)
```

- Chaque tentative de paiement (don ou billet, Stripe ou Kkiapay) crée une ligne `payment_attempts` avec une
  **référence interne unique** `PAY-` + 16 caractères base32, créée par le serveur avant l'ouverture du paiement.
- Trois sources peuvent faire avancer une tentative : le **webhook** du prestataire, le **retour du navigateur**
  (indice seulement) et la **tâche planifiée**. Toutes passent par les mêmes fonctions de transition
  (`markAttemptSucceeded`, `markAttemptFailed`, `applyRefundState`), **conditionnelles** : une transition ne
  s'applique qu'une fois, même si plusieurs sources arrivent en même temps.
- Confirmation (don `completed`, billet `paid`), email au payeur et alerte à l'équipe ne sont produits que par la
  transition gagnante ; les emails passent par la file d'envoi durable (`server/utils/emailOutbox.ts`).

## 2. Capacités officielles utilisées (aucune autre)

Sources consultées :
- Kkiapay, webhook : https://docs.kkiapay.me/v1/tableau-de-bord/webhook et https://docs.kkiapay.me/v1/en-1.0.0/tableau-de-bord/webhook
- Kkiapay, widget JavaScript (option `partnerId`) : https://docs.kkiapay.me/v1/plugin-et-sdk/sdk-javascript
- Kkiapay, SDK serveur (vérification) : https://docs.kkiapay.me/v1/en-1.0.0/plugin-et-sdk/admin-sdks-server-side/node.js-admin-sdk,
  https://docs.kkiapay.me/v1/en-1.0.0/plugin-et-sdk/admin-sdks-server-side/php-admin-sdk, et leur code source
  https://github.com/kkiapay/nodejs-sdk, https://github.com/kkiapay/php-sdk
- Kkiapay, bac à sable : https://docs.kkiapay.me/v1/en-1.0.0/compte/kkiapay-sandbox-guide-de-test.md
- Stripe : https://docs.stripe.com/webhooks, https://docs.stripe.com/api/events/types, https://docs.stripe.com/refunds,
  https://docs.stripe.com/api/refunds/object, https://docs.stripe.com/api/charges/object,
  https://docs.stripe.com/api/checkout/sessions/list

| Prestataire | Capacité | Utilisation |
|---|---|---|
| Kkiapay | Vérification : `POST {base}/api/v1/transactions/status` `{ transactionId }`, en-têtes `x-api-key`, `x-secret-key`, `x-private-key` ; bases `https://api.kkiapay.me` et `https://api-sandbox.kkiapay.me` (mêmes chemin et en-têtes que les SDK officiels) | Seule source de vérité : statut, montant, `partnerId` |
| Kkiapay | Statuts : `SUCCESS`, `FAILED`, `PENDING`, `REVERTED`, `INSUFFICIENT_FUND`, `TRANSACTION_NOT_FOUND`… | `SUCCESS` → confirmé ; `PENDING` → revérifié ; `REVERTED` → remboursé ; échecs → échec ; introuvable → rien n'est conclu |
| Kkiapay | Option `partnerId` du widget, renvoyée par la vérification et par le webhook | Porte la référence `PAY-…` : relie une transaction à sa tentative sans croire le navigateur |
| Kkiapay | Webhook : en-tête `x-kkiapay-secret` (secret saisi dans le tableau de bord), champs `transactionId`, `isPaymentSucces`, `partnerId`, évènements `transaction.success` / `transaction.failed` ; 5 nouveaux envois rapprochés si la réponse n'est pas 2xx | Déclencheur seulement : la transaction annoncée est toujours **revérifiée** par l'API avant toute décision |
| Stripe | Webhooks signés (`checkout.session.completed`, `…async_payment_succeeded/failed`, `…expired`, `charge.refunded`, `refund.created/updated/failed`, `charge.refund.updated`) ; aucun ordre de livraison garanti | Session relue avant confirmation ; remboursements recalculés depuis la charge |
| Stripe | `charge.amount_refunded` (cumul), `checkout.sessions.list({ payment_intent })` | État de remboursement recalculé à partir du cumul : un évènement en double ou hors d'ordre ne change rien |

La documentation Kkiapay ne dit pas si `x-kkiapay-secret` contient le secret brut ou une signature : le serveur
accepte les deux formes (secret brut, ou HMAC-SHA256 du corps en hexadécimal ou base64), comparées à temps
constant. Webhook non authentifié : 401 ; sans secret configuré : 503 (et la production refuse de démarrer si les
clés Kkiapay sont présentes sans `NUXT_KKIAPAY_WEBHOOK_SECRET` d'au moins 16 caractères). Limite de débit :
120 requêtes par minute.

## 3. Références et unicité

| Donnée | Garantie |
|---|---|
| `payment_attempts.reference` (`PAY-…`) | Unique ; créée par le serveur ; passée à Kkiapay comme `partnerId` |
| `payment_attempts.provider_reference` | Unique : une transaction Kkiapay (ou une session Stripe) ne sert qu'à une seule tentative, tous usages confondus |
| Transaction déjà utilisée par une autre tentative | Refusée (`transaction_reused`) et journalisée |
| `partnerId` d'une autre tentative | Refusé (`foreign_transaction`) |
| Montant ou devise différents de ceux attendus | Tentative `needs_review` : rien n'est confirmé |
| Deux paiements réussis pour la même cible | Le second passe en `needs_review` (remboursement à décider par l'équipe) |

## 4. États d'une tentative

| État | Sens | Suite |
|---|---|---|
| `pending` | Paiement ouvert, résultat inconnu | Webhook, retour du navigateur ou revérification planifiée |
| `succeeded` | Vérifié chez le prestataire | Définitif, sauf remboursement |
| `failed` | Refusé par le prestataire | Un nouvel essai reste possible |
| `expired` | Aucun paiement constaté en 2 h (`no_payment_received`), ou session Stripe expirée | Repris si une transaction réussie apparaît ensuite (webhook tardif) |
| `refunded` / `partially_refunded` | Remboursement constaté chez le prestataire | Don `refunded` ; billet `refunded` (place libérée) seulement si le remboursement est total |
| `needs_review` | Incohérence (montant, devise, double paiement, 12 vérifications sans conclusion) | Décision humaine depuis l'administration |

Chaque évènement (webhook reçu, vérification, transition, refus, demande manuelle) est inscrit dans
`payment_events` : journal financier sans donnée sensible (ni clé, ni numéro de téléphone, ni coordonnée bancaire).

## 5. Stratégie de rapprochement

Tâche `payment-reconciliation`, toutes les 2 minutes, sous verrou Redis (`cron:payment-reconciliation`) :

1. **Revérifications dues** (`next_check_at` échu) : prestataire indisponible, paiement `PENDING`, transaction
   annoncée mais pas encore vérifiée (serveur redémarré pendant le traitement). Délais : 1, 2, 4… minutes, 6 h au
   plus ; après 12 vérifications sans conclusion, `needs_review`.
2. **Sessions Stripe** relues 5 minutes après leur expiration : filet si un webhook a été perdu.
3. **Tentatives de plus de 2 h** sans transaction connue : dernière vérification, puis `expired`.
4. **Transactions reçues par webhook et non rattachées** (2 dernières heures, après 60 s de grâce) : nouvelle
   tentative de rattachement par `partnerId`.

Un administrateur peut lancer la même passe (« Lancer le rapprochement », même verrou) ou demander la
vérification d'une tentative : cela **interroge le prestataire** et ne permet jamais de déclarer un paiement
réussi à la main.

## 6. Erreurs et nouvelles tentatives

| Situation | Comportement |
|---|---|
| Kkiapay injoignable, 429, 5xx, délai de 10 s dépassé | Rien n'est conclu ; transaction mémorisée ; revérification planifiée |
| Clés Kkiapay refusées (401/403) | Erreur journalisée ; revérification planifiée (configuration à corriger) |
| Transaction introuvable | Rien n'est conclu ; jamais d'échec sur la seule foi du navigateur |
| Webhook en double, ou simultané au retour du navigateur | Transitions conditionnelles : un seul effet, un seul email |
| Évènements Stripe hors d'ordre (remboursement avant paiement) | Paiement confirmé depuis la session, puis remboursement recalculé |
| Remboursement Stripe échoué ou annulé (`refund.failed`) | Cumul recalculé : l'état revient à « réglé » |

## 7. Diagnostic

- **Administration → Paiements** (`/admin/payments`) : filtres (état, prestataire, référence), compteurs (en
  attente, à examiner), historique de chaque tentative (`payment_events`), transactions reçues sans tentative
  correspondante, boutons « Vérifier » et « Lancer le rapprochement ».
- **Journaux** : évènements `payment.*`, `kkiapay.*`, `stripe.*`, `cron.task_failed` ; aucune clé ni donnée de
  carte n'y figure.
- **Runbook** : `docs/runbook.md`, section « Paiements ».

## 8. Limites de Kkiapay

- **Pas de recherche de transaction.** L'API ne permet ni de lister les transactions ni de les chercher par
  `partnerId`. Le serveur ne peut vérifier une transaction que s'il connaît son identifiant : par le webhook ou
  par le retour du navigateur.
- **Cas non récupérable automatiquement** : le membre paie, **ferme la page** avant le retour du widget, **et**
  tous les envois du webhook échouent (serveur arrêté pendant ces quelques secondes, réseau). La tentative expire
  au bout de 2 h (`no_payment_received`). Seule intervention possible : comparer le tableau de bord Kkiapay (par
  date ; la référence `PAY-…` figure dans le champ partenaire) avec les tentatives expirées, puis demander la
  vérification de la transaction depuis l'administration. Le webhook réduit ce risque à un arrêt du serveur
  coïncidant avec un paiement.
- Les nouveaux envois du webhook sont rapprochés (secondes) : ils ne couvrent pas un arrêt long.

## 9. Tests (aucun paiement réel)

`tests/api/payment-reconciliation.test.ts`, contre un simulateur local de Stripe et de Kkiapay
(`tests/api/payment-mock.ts`) : aucune clé réelle, aucun appel au bac à sable. Scénarios de la mission (§2.4) :
1. succès normal ; 2. navigateur fermé juste après le paiement (webhook seul) ; 3. perte de connexion puis retour
tardif ; 4. webhook reçu plusieurs fois ; 5. webhook invalide ; 6. montant incorrect ; 7. transaction d'une autre
opération ; 8. paiement annulé (expiration) ; 9. échec puis réussite dans le même widget ; 10. paiement en attente
chez l'opérateur ; 11. Kkiapay indisponible puis rétabli ; 12. redémarrage du serveur pendant un webhook ;
13. webhook, navigateur, rapprochement et vérification manuelle simultanés ; 14. transaction réutilisée ;
15. paiement notifié après l'expiration de la tentative. S'y ajoutent la limite du §8 et le refus d'une
transaction annoncée par le seul navigateur pour un tiers. Stripe (§3) : webhook perdu, session expirée,
remboursement total d'un don avec doublons, remboursement partiel d'un billet puis échec du remboursement,
remboursement total d'un billet (place libérée), évènements hors d'ordre, historique. Administration (§2.5) :
vue, vérification sans déclaration manuelle, accès réservé.

## 10. Actions au déploiement

1. Appliquer la migration `0020_payment_reconciliation.sql` (service `migrate`, lancé par `docker compose up`).
2. Tableau de bord Kkiapay → Webhook : URL `https://<domaine>/api/webhooks/kkiapay`, secret long et aléatoire,
   même valeur dans `NUXT_KKIAPAY_WEBHOOK_SECRET`.
3. Tableau de bord Stripe → Webhooks : ajouter `charge.refunded`, `refund.created`, `refund.updated`,
   `refund.failed` et `charge.refund.updated` aux évènements Checkout déjà configurés.
4. En préproduction (bac à sable Kkiapay, clé Stripe de test) : un paiement de bout en bout en fermant la page
   juste après le paiement, pour voir la confirmation arriver par le webhook. Ces essais demandent les comptes
   Kkiapay et Stripe : ils n'ont pas pu être faits depuis le dépôt.
5. Les remboursements s'émettent depuis les tableaux de bord des prestataires, jamais par l'application, qui les
   constate et met à jour dons et billets.
