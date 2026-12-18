# Bilinguisme français / anglais (mission 4 §14)

Référence : cahier des charges §9.4, « Structure i18n en place dès la V1 (@nuxtjs/i18n) pour faciliter l'ajout de
l'anglais en V2 ». La V1 exige donc la **structure** ; la mission 4 a traduit l'interface publique et membre et
l'essentiel du back-office. Ce qui reste en français est listé au §4, avec la raison.

## 1. Mise en place

| Élément | Choix |
|---|---|
| Module | `@nuxtjs/i18n`, stratégie `prefix_except_default` : français sans préfixe (`/events`), anglais sous `/en` (`/en/events`) |
| Fichiers | Un fichier JSON par domaine et par langue : `i18n/locales/{fr,en}/<domaine>.json` ; domaines listés dans `i18n/namespaces.ts` (home, common, auth, account, notifications, mentoring, forum, content, admin, legal, orientation, errors) |
| Volume | 1 285 clés par langue (dont mentoring 211, admin 208, content 175, account 168, auth 132, home 119, common 112) ; 219 messages du serveur traduits |
| Liens | `NuxtLinkLocale` / `useLocalePath` partout : la langue est conservée d'une page à l'autre |
| Langue persistante | Cookie `i18n_redirected` (sélecteur de langue) ; pour un membre connecté, enregistrée aussi dans `users.locale` (`PATCH /api/user/profile`) |
| `<html lang>` | Mis à jour par `useLocaleHead` ; les pages juridiques en français gardent `lang="fr"` sur leur contenu, même en anglais |
| SEO | Titre et description par langue, balises `hreflang` (fr, en, x-default), `og:locale` et `og:locale:alternate` (`app/app.vue`) |
| Dates, nombres, montants | `useLocaleFormat()` (`Intl` avec la langue courante) : dates, heures, mois, nombres, montants en euros |
| Pluriels | Formes de vue-i18n (`aucun | un | plusieurs`), vérifiées identiques en nombre dans les deux langues |
| Messages du serveur | Le serveur répond en français avec un code stable ; `translateApiMessage` traduit via `i18n/server-messages.en.json` (messages, libellés de champs, messages de validation avec valeur) ; un message inconnu reste en français plutôt que d'afficher une clé |
| Notifications | Stockées comme type + paramètres, rédigées à l'affichage dans la langue du lecteur |
| Contenus des membres | Jamais traduits : discussions, messages, présentations, ressources et événements s'affichent tels qu'écrits |
| Retours de paiement et Google | Stripe, Kkiapay et la connexion Google ramènent sur la page dans la langue du visiteur (`server/utils/locale.ts`) |

## 2. Contrôles automatiques (`tests/unit/i18n.test.ts`)

1. Mêmes clés en français et en anglais dans chaque domaine.
2. Aucune valeur vide.
3. Mêmes paramètres (`{name}`…) et même nombre de formes plurielles.
4. Toute clé écrite en clair dans `app/` (`$t('…')`, `t('…')`, `te('…')`) existe (1 169 appels analysés ; une faute de
   frappe volontaire est bien détectée).
5. Tout message `httpError(…, '…')` du serveur a sa traduction anglaise ; aucune traduction vide ou recopiée.
6. Chaque message, en français et en anglais, est compilé par le compilateur de vue-i18n que l'application utilise à
   l'exécution (`@intlify/message-compiler` 11.4.25) : un caractère réservé non échappé (`@`, `{`, `}`, `|`) fait
   échouer le test. Ajouté après une erreur 500 de la page de connexion sur le build de production (« @ » d'une
   adresse d'exemple, [FUNCTIONAL_AUDIT.md](FUNCTIONAL_AUDIT.md) F-28) ; écrire `{'@'}` pour un « @ » littéral.

Les clés construites dynamiquement (`content.events.status.${status}`…) sont couvertes par les tests de parité des
listes de valeurs (`forum-categories`, `resource-meta`) et par le repli de `useLabels()` (valeur inconnue affichée
telle quelle, jamais de clé brute).

## 3. Pages et composants traduits

Accueil et sections, navigation, pied de page, connexion, inscription (mot de passe et Google), mot de passe oublié,
réinitialisation, confirmation d'adresse, espace membre (accueil, profil, paramètres du compte, notifications,
demandes, mentorat, messagerie), annuaire et fiches mentors, forum, ressources, événements, inscription aux
événements, dons et page de résultat, galeries, désinscription, compte supprimé, page d'erreur, invitation PWA ;
back-office : navigation, tableau de bord, candidatures mentors, modération, fiche membre, journal d'audit.

## 4. Restent en français (écarts documentés)

| Élément | Raison | Suite proposée |
|---|---|---|
| Textes juridiques (mentions légales, confidentialité, CGU) | Textes de l'association ; une traduction juridique doit être validée par elle. Les visiteurs anglophones sont prévenus et le contenu est marqué `lang="fr"` | Traduction validée par l'association (V2) |
| Emails transactionnels et newsletters (`server/emails/templates.ts`) | 25 modèles ; la langue du destinataire (`users.locale`) est connue mais pas encore utilisée par les modèles | V2 : passer la langue au contexte des modèles (`ctx(locale)`) et traduire ; ordre conseillé : confirmation d'adresse, réinitialisation, avis de compte existant, alertes de sécurité |
| Questions et profils du test d'orientation | Contenu rédigé par l'association, à traduire avec elle ; les anglophones en sont prévenus | V2 |
| Éditeurs de contenu du back-office (ressources, événements, galeries, newsletter, emails, dons, paiements, liste des membres, messagerie admin) | Utilisés par l'équipe francophone ; fonctionnels, avec des dialogues natifs (`alert`) | Mission 5 (refonte) ou V2 |
| Messages d'erreur construits dynamiquement par le serveur (gabarits avec valeur, sauf validation) | Peu nombreux (ex. limites chiffrées particulières) | Les ajouter à la table quand ils apparaissent |

## 5. Vérifier à la main

`/en` puis : inscription, connexion, espace membre, notifications, forum, ressources (filtres), événements (statut
d'inscription), dons (fenêtre), page 404 (`/en/inexistant`). Changer de langue depuis l'espace membre, se déconnecter,
se reconnecter : la langue choisie est retrouvée.
