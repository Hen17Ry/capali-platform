# ADR-0007 : Rapprochement des paiements et file d'envoi des emails dans PostgreSQL

**Date** : 2026-12-18
**Statut** : Accepté

## Contexte

Deux traitements ne devaient plus dépendre d'un seul essai :

- **Paiements.** La confirmation d'un paiement Mobile Money (Kkiapay) dépendait du navigateur : une page fermée juste
  après le paiement laissait un membre débité sans billet ni don confirmé (constat CA-11). Stripe était confirmé par
  webhook, mais un webhook perdu ou un remboursement n'étaient pas rattrapés.
- **Emails.** Rappels d'événement, billets, reçus de dons et alertes partaient au moment de l'action ; une panne de
  Resend ou du réseau les perdait sans nouvel essai (P3-11).

L'application est un monolithe répliqué (ADR-0003) avec PostgreSQL, Redis et MongoDB ; aucune file de messages
n'est déployée.

## Décision

1. **Paiements** : une table `payment_attempts` (une ligne par tentative, référence interne unique `PAY-…` transmise
   au prestataire) et un journal `payment_events`. Webhooks (Stripe signé, Kkiapay authentifié par secret), retour du
   navigateur et tâche planifiée (toutes les 2 minutes, verrou Redis) appellent les **mêmes transitions
   conditionnelles** ; une transaction n'est acceptée qu'après vérification auprès du prestataire. Détails :
   [docs/qa/PAYMENT_RECONCILIATION.md](../qa/PAYMENT_RECONCILIATION.md).
2. **Emails** : une table `email_outbox` (file durable) traitée chaque minute ; réservation par
   `FOR UPDATE SKIP LOCKED` avec bail de 5 minutes, clé d'idempotence Resend par email, nouveaux essais espacés
   (1, 2, 4… minutes, 8 essais, 20 h au plus), dédoublonnage par clé métier. Les emails porteurs d'un lien personnel
   (confirmation d'adresse, mot de passe oublié) restent envoyés immédiatement et ne sont jamais stockés.

## Alternatives considérées

| Alternative | Avantages | Inconvénients |
| ----------- | --------- | ------------- |
| Tables PostgreSQL + tâches planifiées (retenu) | Aucune brique nouvelle ; transactions avec les données métier ; diagnostic en SQL et dans l'administration | Délai de 1 à 2 minutes ; scrutation périodique |
| File BullMQ sur Redis | Délais courts, nouveaux essais intégrés | Redis devient une donnée à sauvegarder ; perte possible si Redis est vidé ; nouvelle dépendance |
| Service externe (file gérée, automatisation des emails) | Rien à exploiter | Coût, données personnelles hors de l'infrastructure, dépendance supplémentaire |
| Rester sur le navigateur et une procédure manuelle quotidienne (Kkiapay) | Aucun développement | Dépend d'une personne ; paiements non confirmés pendant des heures |

## Conséquences

### Positives
- Un paiement Kkiapay est confirmé même si le navigateur est fermé (webhook) ; un webhook Stripe perdu est rattrapé.
- Plusieurs instances de l'application peuvent tourner : verrous Redis pour les tâches, `SKIP LOCKED` pour la file.
- Historique financier et état des envois consultables dans l'administration (Paiements, Emails).

### Négatives
- Deux tables qui grossissent : purge automatique de la file (envoyés 30 jours, échecs 90 jours) ; `payment_events`
  est conservé (pièce comptable).
- Une confirmation peut arriver 1 à 2 minutes après le paiement si le webhook et le navigateur échouent tous deux.

### Risques
- Kkiapay ne permet pas de rechercher une transaction : sans webhook ni retour du navigateur, un paiement ne peut pas
  être retrouvé automatiquement (limite documentée, visible dans l'administration).
- Une instance arrêtée pendant un envoi peut laisser un email en cours jusqu'à la fin de son bail ; la clé
  d'idempotence de Resend (24 h) évite alors un double envoi.
