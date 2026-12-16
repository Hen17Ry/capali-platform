# Interface — principes et état (décembre 2026)

Identité conservée : vert `#1B6B3A`, or de la marque, Inter et Playfair Display (auto-hébergées), composants existants.
Ce document résume les principes retenus, ce qui a changé dans `chore/production-readiness` et comment le vérifier.

## Principes

Tirés de sites de référence (ADPList pour le mentorat, Campus France pour le public, la page de dons de Wikimedia,
Linear pour les écrans de travail ; MentorCruise refuse l'accès automatisé et n'a pas été étudié) et du cahier des
charges (§9).

1. **Une carte, un lien.** Toute la carte mentor est cliquable et ne porte qu'une action.
2. **L'état en texte, jamais par la seule couleur** : « Accepte de nouveaux mentorés », « Complet ».
3. **Le coût et les règles à côté du bouton** : « Gratuit », « réponse sous 5 jours ouvrés », « deux mentors maximum ».
4. **Les démarches en étapes numérotées** (déroulé d'une demande de mentorat).
5. **Des liens qui nomment leur destination** : le menu mène à de vraies pages, pas à des ancres de l'accueil.
6. **Un état vide propose la suite** (effacer les filtres, aller au forum, poser la première question).
7. **Peu de poids** : pages d'abord textuelles, images compressées, rien d'animé en continu, contenu visible sans
   JavaScript.
8. **Accessibilité de base partout** : lien d'évitement, un seul `<main>`, titres sans saut de niveau, champs étiquetés,
   focus visible, cibles de 44 px, `prefers-reduced-motion` respecté.

## Ce qui a changé

| Écran | Changement |
|---|---|
| Toutes les pages publiques | Menu, pied de page (liens légaux) et lien « Aller au contenu » via le layout par défaut ; la barre n'est transparente que sur l'accueil. |
| Accueil | Sections visibles dès le HTML (l'animation d'apparition n'est activée qu'après le montage) ; animations en `transform` seulement ; « Gratuit · Inscription en 2 minutes » sous les boutons. |
| Mentors | Filtres sujet / ville / format, nombre de résultats, disponibilité, langues, sujets lisibles, état vide, encadré « Devenir mentor ». |
| Fiche mentor | Disponibilité (bouton remplacé par « Complet »), bloc « En pratique », « Comment ça marche » en trois étapes. |
| Forum | Catégories défilantes sur mobile, états vide et erreur, compteurs accessibles, retour au forum après connexion. |
| Ressources | Couverture compacte sur mobile pour les ressources sans image. |
| Espace membre | Liens « Trouver un mentor », ressources, forum, événements. |
| Back-office | Profils en français, en-tête lisible à 375 px. |
| Transverse | Skeletons de chargement, SEO (titre, description, URL canonique, Open Graph, sitemap, robots), polices locales, images allégées (2,6 Mo → 0,7 Mo), PWA limitée à l'essentiel. |

Libellés partagés : `app/utils/mentorTopics.ts` (sujets et formats des mentors), `app/utils/userStatus.ts` (profils).

## Mesures (build de production, Lighthouse 13, profil mobile)

| Page | Performance | Accessibilité | Bonnes pratiques | SEO |
|---|---|---|---|---|
| Accueil | 72 | 96 | 96 | 100 |
| Mentors | 77 | 100 | 96 | 100 |
| Ressources | 84 | 98 | 96 | 100 |
| Forum | 80 | 100 | 96 | 100 |
| Connexion | 97 | 98 | 96 | 69 (noindex voulu) |
| Inscription | 93 | 98 | 96 | 69 (noindex voulu) |

JavaScript au premier chargement : ≈ 125 Ko (brotli). Le HTML n'est pas compressé par Node : le reverse proxy
(Caddy, `docker-compose.prod.yml`) s'en charge (accueil : 85 Ko → 16 Ko). Le point d'accessibilité restant sur
l'accueil est un faux positif (or du logo mesuré sur blanc alors qu'il est posé sur la photo assombrie).

## Reste à faire

- **Chiffres de l'accueil** (« 500+ membres actifs », « 50+ mentors validés »…) écrits en dur : à confirmer par
  l'association ou à remplacer par les compteurs réels (BUG-24 de `AUDIT.md`).
- **Anglais** : le module i18n est en place, mais seuls le menu, le pied de page et l'accueil sont traduits.
- **Recadrage de l'avatar** à l'envoi (cahier §4.1).

## Vérifier localement

```bash
docker compose -f docker-compose.test.yml up -d --wait
NUXT_DATABASE_URL=… NUXT_MONGODB_URI=… npx drizzle-kit migrate
NUXT_DATABASE_URL=… NUXT_MONGODB_URI=… npm run db:seed:demo   # mentors, ressources, événements, forum fictifs
npm run build && node .output/server/index.mjs                 # avec les variables NUXT_* de .env.example
```
