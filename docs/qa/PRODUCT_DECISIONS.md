# Décisions produit (missions 4 et 5)

Deux catégories :
- **Décidé par le propriétaire** : choix arbitrés dans la consigne de la mission 4, appliqués tels quels.
- **Proposé dans la mission 4** : choix techniques ou produit faits pendant la mission, réversibles, à valider.
- **Mission 5** : PD-09 à PD-22 sont retenues provisoirement (consigne de la mission 5) ; PD-13 et PD-20 sont
  précisées ci-dessous ; PD-23 à PD-25 sont nouvelles et à valider.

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
| PD-13 | Suppression d'un compte par un administrateur | Anonymisation identique à la suppression par le membre, confirmation saisie (« SUPPRIMER »), jamais son propre compte, entrée d'audit. **Renforcée en mission 5** : mot de passe de l'administrateur (ou connexion Google de moins de 15 min), motif écrit (10 à 500 caractères) conservé au journal, 10 suppressions par heure et par administrateur, refus pour un compte administrateur (409), tentatives refusées tracées sans le mot de passe | §4.5 « suspendre ou supprimer » ; suppression irréversible (consigne de la mission 5) | Code (`a626246`) ; tests `admin.test.ts`, `admin.spec.ts` |
| PD-14 | Recadrage de l'avatar | Recadrage carré dans le navigateur avant l'envoi | §4.1 « recadrage dans l'interface » | Code |
| PD-15 | Test d'orientation | Plus d'inscription à la newsletter imposée avant le test ; inscription facultative après les résultats, avec consentement explicite ; résultats en barres relatives et rangs, pas de pourcentages ; mention « inspiré du modèle RIASEC, non validé scientifiquement » ; réponses gardées dans le navigateur | Consentement libre (RGPD) ; ne pas présenter de résultat scientifique fictif (§7 de la consigne) | Code |
| PD-16 | Chiffres publics | Affichés seulement s'ils sont réels et ≥ 10 (pays ≥ 3) ; sinon, des affirmations factuelles sur la plateforme. Les chiffres inventés (« 500+ », « 50+ »…) sont retirés | Pas de chiffres fabriqués (§13 de la consigne) | Seuil dans `server/api/public/stats.get.ts` |
| PD-17 | Partenaires | Aucun logo factice ; liste vide documentée (`app/utils/partners.ts`) à remplir avec des partenaires confirmés ; bouton « Devenir partenaire » seulement si `NUXT_PUBLIC_CONTACT_EMAIL` est défini | Pas de partenaires fabriqués | Code / configuration |
| PD-18 | Mentions légales | Texte de l'association conservé ; directeur de la publication et hébergeur lus dans la configuration (`NUXT_PUBLIC_LEGAL_*`), affichés « à compléter » sinon ; Render / Cloudflare retirés (ne correspondaient pas au déploiement VPS documenté) ; badge « Conforme au RGPD » remplacé par « RGPD » (conformité non attestée juridiquement) | Pas d'information juridique supposée (§16 de la consigne) | Configuration |
| PD-19 | Langue des contenus juridiques, emails, test d'orientation et back-office de contenu | Restent en français ; les pages juridiques l'indiquent en anglais | §9.4 : l'anglais est prévu en V2, la V1 exige la structure i18n ; une traduction juridique doit être validée par l'association | À traiter en V2 ([I18N_REPORT.md](I18N_REPORT.md)) |
| PD-20 | Notifications | Rétention 180 jours ; journal d'audit 365 jours ; texte des notifications construit dans la langue du lecteur | Minimisation des données | Configuration du code |
| PD-21 | Moyens de paiement proposés | Seuls les moyens configurés sur le serveur apparaissent (dons et billets) ; mode bac à sable signalé | Éviter un bouton qui échoue | Code |
| PD-22 | État des inscriptions aux événements | Affiché depuis la même règle que celle appliquée à l'inscription (ouvert, clos, complet, terminé, places restantes) ; les paiements en cours réservent leur place pendant leur validité | Cohérence affichage / serveur | Code |

## Mission 5 : précisions et nouvelles décisions (à valider)

### PD-20 : durées de conservation, à valider sans présumer

| Donnée | Durée appliquée | Source |
|---|---|---|
| Journaux techniques (Docker, journald) | 89 jours au plus | PD-06 ; cahier des charges §8.4 (Conformité RGPD) : « Logs d'accès conservés 90 jours maximum » |
| Journal d'audit métier (`audit_logs`) | 365 jours (`AUDIT_RETENTION_DAYS`, `server/utils/audit.ts`) | Proposition de la mission 4 ; **aucune source dans le cahier des charges** |
| Notifications | 180 jours | Proposition de la mission 4 |

Le cahier des charges ne fixe que la durée des journaux d'accès. L'écart de 90 à 365 jours n'est donc **pas
établi comme autorisé** :
- Le journal d'audit est une catégorie distincte : actions sensibles, auteur, cible, motif, sans adresse IP ni
  contenu de message.
- Certaines de ses entrées ressemblent toutefois à des journaux d'accès :
  - `admin.conversation_viewed` dit qui a lu quelle conversation ;
  - `admin.user_delete_refused` garde une trace de tentative.

Options :
1. Garder 365 jours pour tout le journal d'audit : traçabilité des suppressions et des sanctions sur une année
   associative. À justifier dans le registre des traitements et la politique de confidentialité.
2. Ramener tout le journal à 90 jours : une constante à changer. Les motifs de suppression disparaissent plus tôt.
3. Durée par famille : 90 jours pour les consultations (`*_viewed`), 365 jours pour les décisions (suppressions,
   suspensions, validations). Petite modification de la purge.

Recommandation : option 3, à confirmer par l'association (responsable de traitement). Le texte d'aide du formulaire
de suppression (« conservé 365 jours ») suivra la décision.

### Nouvelles décisions

| N° | Sujet | Décision proposée | Raison | Mise en œuvre |
|---|---|---|---|---|
| PD-23 | Lecture des conversations privées par l'équipe | Hors cahier des charges (la messagerie est Could Have V2). En attendant une décision : lecture seule, chaque ouverture tracée (`admin.conversation_viewed`, sans contenu), avertissement affiché à l'administrateur. Recommandé : limiter la lecture aux conversations signalées ou aux demandes légales, et l'indiquer dans la politique de confidentialité | Confidentialité des échanges mentor / mentoré | Code (`a626246`) ; test `mentorship.test.ts` |
| PD-24 | Ton des textes | Corps des pages au vouvoiement ; slogan « Tu n'es plus seul(e) dans ton parcours » et test d'orientation (public lycéen) au tutoiement | Les pages mélangeaient « tu » et « vous » ; le slogan appartient à l'identité de l'association | Textes FR (`home.json`) |
| PD-25 | Envoi de la newsletter | Confirmation explicite (objet, nombre de destinataires, « ne peut pas être annulé »), puis entrée d'audit `admin.newsletter_sent` (objet et nombre, jamais les adresses) | Action de masse irréversible | Code (`a626246`, `99241d7`) ; tests `regression.test.ts`, `admin.spec.ts` |

### Rappels

- **Google OAuth** reste « Must Have V1 » : priorité du cahier des charges inchangée. Le bouton n'apparaît que
  lorsque la connexion Google est configurée sur le serveur (`GET /api/auth/providers`) ; test `auth.spec.ts`.
- Aucune priorité du cahier des charges n'a été modifiée.

