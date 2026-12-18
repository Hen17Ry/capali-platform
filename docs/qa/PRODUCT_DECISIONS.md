# Décisions produit (mission 4)

Deux catégories :
- **Décidé par le propriétaire** : choix arbitrés dans la consigne de la mission 4, appliqués tels quels.
- **Proposé dans la mission 4** : choix techniques ou produit faits pendant la mission, réversibles, à valider.

Aucune décision ci-dessous ne supprime de données existantes.

## Décidé par le propriétaire

| # | Sujet | Décision | Mise en œuvre | Statut |
|---|---|---|---|---|
| PD-01 | `tar` 7 (outillage de build) | Garder la version compatible ; **tolérance provisoire**, pas une acceptation définitive du risque | Risque, surveillance et correction durable : [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md) §4 bis | Appliqué, à revoir |
| PD-02 | Inscription avec une adresse déjà utilisée (P3-7) | Option B : réponse publique identique ; nouveau compte → email de confirmation ; compte existant → notification sécurisée ; aucun mot de passe existant modifié ; abus limité | `server/api/auth/register.post.ts`, `server/utils/registration.ts` (avis au titulaire au plus 1 fois par 15 min, 5 inscriptions / 10 min / IP) ; pas de session ouverte à l'inscription ; tests `auth.test.ts` | Appliqué (`8ee1be7`) |
| PD-03 | Cookie de session | `SameSite=Lax` + CSRF double cookie + `Secure` + `HttpOnly` + contrôle d'origine ; écart documenté | ADR-0006 ; compatibilité Google : le retour de `accounts.google.com` est une navigation de premier niveau (bloquée par `Strict`) | Appliqué |
| PD-04 | Mentorat : une seule demande active | Une demande **en attente** ou un mentorat **accepté en cours** bloque une nouvelle demande ; refus, annulation, expiration ou clôture libèrent la place. Relations existantes conservées | `server/utils/mentorship.ts`, `server/api/mentorships/request.post.ts` ; message explicite avant l'envoi (fiche mentor) ; tests `mentorship.test.ts` | Appliqué (`a4afe24`) |
| PD-05 | Avatars | Adresse confirmée exigée avant l'envoi ; avatar par défaut avec initiales | `server/api/upload/image.post.ts` (dossier `avatars`), `app/components/ui/UserAvatar.vue` | Appliqué (`8ee1be7`) |
| PD-06 | Journaux Docker | 89 jours au plus (journald) | Pilote `journald` dans `docker-compose.prod.yml`, `deploy/journald-capali.conf`, [DEPLOYMENT.md](../DEPLOYMENT.md) §1 et §13 | Appliqué (`da71021`) ; à configurer sur le serveur |
| PD-07 | Redis 7 / MongoDB 7 | Pas de version majeure sans nécessité ; vérifier fin de vie, correctifs, failles ; plan de migration et de retour arrière | Redis OSS 7.x : support jusqu'au 1er décembre 2029 ; MongoDB 7.0 : 31 août 2027 ; plan dans [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md) §2 ter | Appliqué |
| PD-08 | Kkiapay | Rapprochement conservé ; limite documentée ; alerte admin pour rapprochement manuel ; **Mobile Money non validé avant un vrai test en bac à sable** | `server/utils/paymentReconciliation.ts` (alerte app + email quand une tentative expire sans transaction), [PAYMENT_RECONCILIATION.md](PAYMENT_RECONCILIATION.md) §8 | Appliqué ; **test en bac à sable à faire** |

## Proposé dans la mission 4 (à valider)

| # | Sujet | Choix | Raison | Réversibilité |
|---|---|---|---|---|
| PD-09 | Changement de mot de passe | Mot de passe actuel exigé ; autres sessions fermées, session courante conservée ; email de sécurité, notification et audit ; compte créé avec Google : passer par « mot de passe oublié » | §4.1 ; un vol de session ne suffit pas à changer le mot de passe | Code |
| PD-10 | Annuaire des mentors pour les visiteurs | Aperçu (prénom, domaine, ville, présentation), sans photo ni LinkedIn ; fiche complète pour les membres connectés | §7.2 indique `GET /mentors` authentifié ; l'aperçu sert la page publique sans exposer de données personnelles | Code |
| PD-11 | Mentors à capacité maximale | Masqués de l'annuaire (scénario 3.3 : « au-delà du max, son profil est mis en pause ») sans changer leur statut | Évite des demandes vouées à l'échec ; ils réapparaissent dès qu'une place se libère | Code |
| PD-12 | Catégories du forum | Les 8 thèmes des ressources + « Général » (§4.4) ; anciennes catégories lues et converties à l'affichage, aucune donnée réécrite | Cohérence forum / ressources | Code |
| PD-13 | Suppression d'un compte par un administrateur | Anonymisation identique à la suppression par le membre, confirmation saisie (« SUPPRIMER »), jamais son propre compte, entrée d'audit | §4.5 « suspendre ou supprimer » | Irréversible pour le compte concerné (comme la suppression par le membre) |
| PD-14 | Recadrage de l'avatar | Recadrage carré dans le navigateur avant l'envoi | §4.1 « recadrage dans l'interface » | Code |
| PD-15 | Test d'orientation | Plus d'inscription à la newsletter imposée avant le test ; inscription facultative après les résultats, avec consentement explicite ; résultats en barres relatives et rangs, pas de pourcentages ; mention « inspiré du modèle RIASEC, non validé scientifiquement » ; réponses gardées dans le navigateur | Consentement libre (RGPD) ; ne pas présenter de résultat scientifique fictif (§7 de la consigne) | Code |
| PD-16 | Chiffres publics | Affichés seulement s'ils sont réels et ≥ 10 (pays ≥ 3) ; sinon, des affirmations factuelles sur la plateforme. Les chiffres inventés (« 500+ », « 50+ »…) sont retirés | Pas de chiffres fabriqués (§13 de la consigne) | Seuil dans `server/api/public/stats.get.ts` |
| PD-17 | Partenaires | Aucun logo factice ; liste vide documentée (`app/utils/partners.ts`) à remplir avec des partenaires confirmés ; bouton « Devenir partenaire » seulement si `NUXT_PUBLIC_CONTACT_EMAIL` est défini | Pas de partenaires fabriqués | Code / configuration |
| PD-18 | Mentions légales | Texte de l'association conservé ; directeur de la publication et hébergeur lus dans la configuration (`NUXT_PUBLIC_LEGAL_*`), affichés « à compléter » sinon ; Render / Cloudflare retirés (ne correspondaient pas au déploiement VPS documenté) ; badge « Conforme au RGPD » remplacé par « RGPD » (conformité non attestée juridiquement) | Pas d'information juridique supposée (§16 de la consigne) | Configuration |
| PD-19 | Langue des contenus juridiques, emails, test d'orientation et back-office de contenu | Restent en français ; les pages juridiques l'indiquent en anglais | §9.4 : l'anglais est prévu en V2, la V1 exige la structure i18n ; une traduction juridique doit être validée par l'association | À traiter en V2 ([I18N_REPORT.md](I18N_REPORT.md)) |
| PD-20 | Notifications | Rétention 180 jours ; journal d'audit 365 jours ; texte des notifications construit dans la langue du lecteur | Minimisation des données | Configuration du code |
| PD-21 | Moyens de paiement proposés | Seuls les moyens configurés sur le serveur apparaissent (dons et billets) ; mode bac à sable signalé | Éviter un bouton qui échoue | Code |
| PD-22 | État des inscriptions aux événements | Affiché depuis la même règle que celle appliquée à l'inscription (ouvert, clos, complet, terminé, places restantes) ; les paiements en cours réservent leur place pendant leur validité | Cohérence affichage / serveur | Code |
