# Parcours utilisateurs par rôle (missions 4 et 5)

Chaque parcours suit les scénarios du cahier des charges (§3) et indique ce qui est couvert par les tests
automatiques (**auto**) et ce qui doit être rejoué à la main en préproduction (**manuel**). Les parcours sont
identiques en français (`/…`) et en anglais (`/en/…`). Depuis la mission 5, **e2e** désigne un test d'interface
Playwright (`tests/e2e`, navigateur réel sur le build de production) qui rejoue le parcours de bout en bout.

Règles communes :
- `/dashboard/*` exige une session ; `/admin/*` exige un administrateur (`app/middleware/auth.global.ts`). Les routes
  d'API vérifient toujours elles-mêmes les droits (tests `admin-security`, `admin-routes`, `sec-items`).
- Adresse non confirmée : navigation libre, bandeau de renvoi du lien ; forum, mentorat et photo de profil bloqués
  avec un message explicite (`EMAIL_NOT_VERIFIED`).
- Compte suspendu : connexion refusée, sessions fermées, plus de notifications ni d'emails de la plateforme.
- Compte supprimé : anonymisé ; ses messages et publications restent affichés sous « Membre supprimé ».

## 1. Visiteur (sans compte)

| Étape | Écran | Couverture |
|---|---|---|
| Découvrir l'association, chiffres réels (≥ 10) ou affirmations factuelles ; choisir son point de départ selon sa situation | `/` | auto : `admin.test.ts` (statistiques publiques) ; e2e : `public.spec.ts` (accueil → mentorat → profil, sans donnée privée, puis en anglais) |
| Lire les ressources, rechercher, filtrer (thème, format, étape, pays) | `/resources`, `/resources/:id` | auto : `resources.test.ts` ; manuel : filtres sur mobile |
| Parcourir l'annuaire des mentors (aperçu sans photo ni LinkedIn) | `/mentors`, `/mentors/:id` | auto : `mentorship.test.ts` ; e2e : `public.spec.ts` |
| Lire le forum (contenus signalés masqués) | `/forum`, `/forum/:id` | auto : `forum.test.ts` |
| Voir l'agenda, l'état des inscriptions et les places restantes | `/events`, `/events/:id` | auto : `event-registration.test.ts`, `event-status.test.ts` |
| S'inscrire à un événement comme invité (gratuit ou payant) | fenêtre d'inscription | auto : `event-registration.test.ts`, `payments.test.ts` |
| Faire un don (carte ou Mobile Money selon la configuration) | fenêtre de don, `/donate/success` | auto : `payments.test.ts`, `payment-reconciliation.test.ts` ; e2e : `public.spec.ts` (un retour non confirmé n'affiche jamais un don réussi) ; **manuel** : Stripe en mode test, Kkiapay en bac à sable |
| Passer le test d'orientation, sans inscription imposée | `/orientation` | e2e : `member.spec.ts` (CNT-02 : sans compte, sans score, aucune écriture vers le serveur) |
| Lire les galeries, les mentions légales, la politique de confidentialité, les CGU | `/galleries`, pages juridiques | **manuel** (mentions à compléter : PD-18) |
| Se désinscrire de la newsletter depuis un email | `/unsubscribe` | auto : `uploads.test.ts`, `tokens.test.ts` |

## 2. Inscription et connexion (tous les membres)

| Étape | Couverture |
|---|---|
| Inscription email + mot de passe : statut obligatoire, CGU non pré-cochées, même réponse si l'adresse existe déjà (PD-02) | auto : `auth.test.ts` ; e2e : `auth.spec.ts` (réponse identique, compréhensible) |
| Email de confirmation (48 h), renvoi du lien, page de confirmation | auto : `auth.test.ts`, `regression.test.ts` |
| Inscription / connexion Google, fin d'inscription (statut, CGU), pas d'association automatique par adresse | auto : `google-auth.test.ts` ; e2e : `auth.spec.ts` (bouton seulement si configuré, présent dès le HTML, lancement PKCE) ; **manuel** : vrai compte Google ([GOOGLE_OAUTH.md](GOOGLE_OAUTH.md)) |
| Connexion, « Rester connecté » 30 jours, 5 essais par minute | auto : `auth.test.ts`, `auth-throttle.test.ts` ; e2e : `auth.spec.ts` (erreur lisible, puis accès à l'espace) |
| Mot de passe oublié (lien 1 h), réinitialisation, autres sessions fermées | auto : `auth.test.ts`, `sec-items.test.ts` |
| Retour à la page demandée après connexion (chemin interne seulement) | auto : `google-auth.test.ts` ; manuel : connexion classique |

## 3. Membre « pré-départ » (scénario 3.1, Aïcha)

1. Inscription avec le statut pré-départ, confirmation de l'adresse.
2. Profil à compléter d'abord (niveau d'études, date d'arrivée, présentation), puis accueil membre : « Ressources pour
   votre étape » (niveau `predeparture`) et 1 à 3 mentors recommandés, jamais un mentor complet. e2e : `member.spec.ts`
   (RES-07, MEN-17)
3. Annuaire des mentors : filtres ville, sujet, format ; fiche complète. auto : `mentorship.test.ts`
4. Demande de mentorat avec un message d'au moins 100 caractères ; une seule demande active (PD-04), message clair
   avant l'envoi si une demande est déjà en cours. auto : `mentorship.test.ts` ; e2e : `mentoring.spec.ts`
5. Suivi dans « Mes demandes » : en attente, acceptée (coordonnées email et WhatsApp du mentor), refusée (avec le
   message du mentor), expirée (5 jours ouvrables), annulée. auto : `mentorship.test.ts`
6. Messagerie avec le mentor une fois la demande acceptée ; clôture avec motif ; historique en lecture seule.
   auto : `mentorship.test.ts` ; e2e : `mentoring.spec.ts` (message vu des deux côtés ; MEN-15)
7. Notifications (cloche) et emails selon les préférences. auto : `account-security.test.ts`, `mentorship.test.ts` ;
   e2e : `member.spec.ts` (notification de mentorat accepté menant au suivi)

## 4. Membre « nouvel arrivant » (scénario 3.2, Kofi)

1. Accueil : ressources du premier mois (niveau `first_month`). e2e : `member.spec.ts`
2. Forum : ouvrir une discussion dans un thème, répondre à une réponse (un niveau), mentionner un participant
   (`@Prénom`), signaler un contenu. auto : `forum.test.ts`, `forum-mentions.test.ts` ; e2e : `mentoring.spec.ts` (réponse
   publiée, toujours là après rechargement)
3. Cloche : réponse à sa discussion, mention, décision de modération, rappel d'événement 48 h avant.
   auto : `forum.test.ts`, `email-outbox.test.ts`
4. Événements : inscription gratuite ou payante, reprise d'un paiement en attente, complet ou clos affiché.
   auto : `event-registration.test.ts` ; e2e : `member.spec.ts` (inscription gratuite, double inscription refusée ;
   l'état « déjà inscrit » n'est pas affiché d'emblée : UI_UX_AUDIT S9)

## 5. Membre « installé »

Même espace que le nouvel arrivant, ressources du niveau `installed`. Peut devenir mentor : le statut se change
depuis le profil, puis le formulaire mentor s'affiche (§6). **manuel**

## 6. Mentor (scénario 3.3, Rodrigue)

1. Inscription avec le statut mentor : assistant en 3 étapes (ville, heures par mois, format, langues, sujets,
   1 à 3 mentorés, présentation, WhatsApp facultatif). Délai d'examen annoncé : 72 heures ouvrables. e2e :
   `auth.spec.ts` (AUTH-05 : candidature visible par l'équipe) ; création du profil : auto, `mentorship.test.ts`
2. Attente de validation : profil invisible de l'annuaire ; bandeau dans le profil ; décision notifiée (validé,
   refusé, compléments demandés). auto : `admin.test.ts` ; e2e : `admin.spec.ts` (validation → profil publié)
3. Demandes reçues : notification et email immédiats, acceptation ou refus avec message ; au-delà du maximum, le
   mentor n'apparaît plus dans l'annuaire (PD-11). auto : `mentorship.test.ts`
4. Mise en pause depuis le profil, sans perte des relations en cours. auto : `mentorship.test.ts`, `regression.test.ts`
5. Suivi : « Mon mentorat » (en cours, historique), messagerie, clôture. auto : `mentorship.test.ts` ; e2e :
   `mentoring.spec.ts` (historique, message reçu)

## 7. Administrateur

| Tâche | Écran | Couverture |
|---|---|---|
| Tableau de bord : inscrits (12 mois), mentorats, ressources les plus vues, événements à venir et inscrits confirmés, signalements, candidatures, paiements à vérifier | `/admin` | auto : `admin.test.ts` |
| Candidatures mentors : valider, refuser, demander des compléments ; charge des mentors actifs | `/admin/mentors` | auto : `admin.test.ts` |
| Membres : recherche, fiche, avertir, suspendre / réactiver, supprimer (motif, mot de passe, mot saisi ; jamais un administrateur), journal | `/admin/users`, `/admin/users/:id` | e2e : `admin.spec.ts` (PD-13) ; auto : `admin.test.ts`, `admin-security.test.ts` |
| Modération : rétablir, masquer, avertir, supprimer, suspendre ; épingler, fermer, rouvrir une discussion | `/admin/moderation`, fil du forum | auto : `forum.test.ts` |
| Contenus : ressources (brouillon, aperçu, publication), événements, galeries, newsletter (confirmation avant envoi, envoi tracé) | `/admin/resources`, `/admin/events`, `/admin/galleries`, `/admin/newsletter` | auto : `admin.test.ts`, `regression.test.ts` ; interface en français (I18N_REPORT §4) |
| Paiements et dons : suivi, vérification, rapprochement manuel, alertes Kkiapay | `/admin/payments`, `/admin/donations` | auto : `payment-reconciliation.test.ts` |
| Emails : file d'envoi, échecs, nouvel essai | `/admin/emails` | auto : `email-outbox.test.ts` |
| Journal d'audit (365 jours) | `/admin/audit` | auto : `admin.test.ts` |

Un administrateur ne peut ni se suspendre, ni se supprimer, ni retirer son propre rôle (`admin-security.test.ts`).

## 8. Cohérence des parcours : constats de la mission 4

Corrigé pendant la mission :
- notifications sans centre ni lien → centre de notifications, badge, liens vers l'élément concerné ;
- réponses du forum, mentions et rappels d'événement absents de la cloche → ajoutés ;
- état d'inscription des événements calculé différemment à l'affichage et à l'inscription → même règle ;
- moyens de paiement affichés même non configurés → seuls les moyens actifs sont proposés ;
- retours de paiement et de connexion Google toujours en français → retour dans la langue du visiteur ;
- bannière « adresse non confirmée » affichée deux fois sur l'accueil membre → une seule ;
- filtres des ressources inaccessibles sur mobile → bouton « Filtres » réparé ;
- test d'orientation conditionné à l'inscription à la newsletter → inscription facultative après les résultats ;
- page d'erreur par défaut de Nuxt (anglais, technique) → page d'erreur traduite avec retour à l'accueil.

Vérifié dans un navigateur sur la pile de production locale (fin de mission 4, [FUNCTIONAL_AUDIT.md](FUNCTIONAL_AUDIT.md) §6) :
inscription en 3 étapes et réponse identique, connexion, complétion du profil, notifications, profil, langue, pages
du back-office, en français et en anglais. Deux anomalies trouvées ainsi ont été corrigées (connexion en erreur 500,
pluriel du tableau de bord).

## 9. Mission 5

28 tests d'interface rejouent désormais les parcours marqués **e2e**. Ils vérifient un comportement : une donnée
créée, refusée ou affichée, une requête envoyée ou non, et pas seulement la présence d'un élément. Ils ont trouvé :
- 4 mentors recommandés au lieu de « 2 à 3 » (corrigé) ;
- le passage obligé par le profil avant l'accueil membre, que les parcours ci-dessus ne mentionnaient pas (documenté).

Reste à vérifier à la main : les parcours encore marqués **manuel** (galeries, paiements en mode test, vrai compte
Google), sur un vrai téléphone (les tests tournent dans Chromium, en largeur de bureau sauf le menu mobile et les
contrôles à 320 px) et avec un lecteur d'écran (ACCESSIBILITY_REPORT.md §4).
