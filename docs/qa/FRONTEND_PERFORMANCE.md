# Performance de l'interface — mission 5 (NFR-01)

## 1. Objectifs du cahier des charges (§9.1)

| Indicateur | Objectif |
|---|---|
| Chargement de la page initiale (SSR) | < 2 secondes sur connexion 3G (priorité mobile Afrique) |
| Taille du bundle JS initial | < 200 Ko (gzip) |

## 2. Conditions de mesure

| | |
|---|---|
| Outil | Lighthouse 13.9.0, Chrome sans interface |
| Profil « 3G » | Limitation simulée : 300 ms d'aller-retour, 1,6 Mbit/s en réception, 768 kbit/s en envoi, processeur ralenti 4 fois. Plus sévère que le profil mobile par défaut de Lighthouse (150 ms) |
| Build | Production (`npm run build`), servi par Node sur la pile de test isolée, données fictives identiques |
| Pages | Accueil, mentors, ressources, événements, connexion, orientation |
| Comparaison | **Avant** : build de `ca868cc`, fin de la mission 4. **Après** : build de la branche. Les deux serveurs tournent côte à côte sur les mêmes bases ; les passages **alternent** avant / après, 5 fois par page ; on retient la médiane |
| Compression | Node ne compresse pas le HTML ; en production, Caddy le fait (`deploy/Caddyfile`, `encode zstd gzip`). Le §4 mesure aussi avec une compression gzip équivalente |

Pourquoi alterner : la machine de mesure exécute d'autres projets. Une première série, mesurée « avant » puis
« après » à plusieurs heures d'écart, donnait des temps de blocage jusqu'à trois fois plus élevés d'un passage à
l'autre sur la même page (`qa-evidence/perf/lighthouse-before.json` et `lighthouse-after.json`). Elle n'est donc pas
retenue pour comparer. Même en alternant, le temps de blocage (TBT) reste très dispersé : les fourchettes sont
données.

## 3. Résultats (profil 3G, médianes de 5 passages alternés)

| Page | Score avant → après | FCP | LCP | TBT (fourchette) | CLS | Octets transférés |
|---|---|---|---|---|---|---|
| Accueil | 54 → 66 | 3,04 → 2,90 s | **4,29 → 2,90 s** | 1 108 → 1 129 ms (1 078–1 698 → 775–5 574) | 0 → 0,019 | 738 → 743 Ko |
| Mentors | 68 → 60 | 2,70 → 2,47 s | 2,70 → 3,07 s | 1 157 → 855 ms (839–2 872 → 322–2 682) | 0 → 0 | 371 → 431 Ko |
| Ressources | 66 → 65 | 2,90 → 2,80 s | 2,90 → 2,80 s | 1 106 → 1 390 ms | 0 → 0,007 | 364 → 393 Ko |
| Événements | 72 → 69 | 2,52 → 2,66 s | 2,52 → 2,68 s | 1 092 → 1 084 ms | 0 → 0 | 370 → 406 Ko |
| Connexion | 85 → 83 | 2,04 → 2,12 s | 2,04 → 2,32 s | 422 → 467 ms | 0,047 → **0,018** (après correction, 5 passages chacun) | 357 → 385 Ko |
| Orientation | 78 → 76 | 2,65 → 2,59 s | 2,65 → 2,70 s | 571 → 526 ms | 0 → 0 | 387 → 417 Ko |

Fichiers :
- `qa-evidence/perf/lighthouse-ab-3g.json` (résumé) ;
- `qa-evidence/perf/ab-3g/` (rapports bruts).

Le dossier `qa-evidence/` n'est pas versionné.

Lecture :
- **Accueil** : le contenu principal s'affiche 1,4 s plus tôt.
  - Avant, le plus grand élément affiché était une image : le logo de la barre, à télécharger.
  - Après, c'est le texte du bandeau, présent dans le HTML : il ne dépend d'aucun téléchargement.
- **Autres pages** : différences de quelques dixièmes de seconde, dans la dispersion des mesures. Aucune
  amélioration ni dégradation n'est démontrée.
- **Octets** : +30 à +60 Ko par page. Ils viennent surtout des requêtes `fetch` (+22 Ko sur la page des mentors :
  messages traduits, 500 clés ajoutées dont tout le back-office) et du HTML, mesurés ici **sans compression**.
- **Connexion** : le bouton Google apparaissait après le chargement et décalait la carte. Cela existait déjà avant (2
  passages sur 5). Il est maintenant rendu par le serveur.

Correction faite pendant la mesure :
- les formats de date et de nombre créaient un objet `Intl` à chaque appel (129 ms de calcul sur l'accueil, processeur
  ralenti 4 fois) ;
- ils sont maintenant créés une fois par langue (`useLocaleFormat`).

## 4. Avec compression, comme en production

Même profil 3G, build actuel seulement. Un petit proxy local compresse en gzip les réponses texte (HTML, JS, CSS,
JSON), comme Caddy en production. Résultat : HTML de l'accueil de 72 Ko ramené à 15 Ko.

Médianes de 3 passages, fourchette du LCP entre crochets :

| Page | FCP | LCP | TBT | Octets transférés |
|---|---|---|---|---|
| Accueil | 2,78 s | 2,78 s [2,55–3,07] | 1 559 ms | 643 Ko |
| Mentors | 2,27 s | 2,27 s [1,86–2,38] | 1 426 ms | 346 Ko |
| Ressources | 2,18 s | 2,18 s [1,92–2,23] | 811 ms | 336 Ko |
| Événements | 1,93 s | 1,93 s [1,85–2,32] | 242 ms | 307 Ko |
| Connexion | 1,93 s | 1,93 s [1,59–2,15] | 401 ms | 329 Ko |
| Orientation | 2,25 s | 2,25 s [2,08–2,36] | 848 ms | 340 Ko |

Rapports : `qa-evidence/perf/gzip-3g/`.

L'accueil reste la page la plus lourde : il contient la photo du bandeau et celle du mentorat, 85 Ko de polices et
la plus grande part de JavaScript.

## 5. JavaScript initial (gzip)

Mesuré sur les fichiers du build (`<script>` et `modulepreload` de chaque page).

| Page | Avant | Après |
|---|---|---|
| Accueil | 161,5 Ko | 161,1 Ko |
| Mentors | 154,1 Ko | 157,2 Ko |
| Ressources | 153,3 Ko | 156,3 Ko |
| Événements | 152,0 Ko | 155,0 Ko |
| Connexion | 151,8 Ko | 154,8 Ko |
| Inscription | 155,4 Ko | 158,3 Ko |
| Orientation | 164,5 Ko | 167,5 Ko |
| Forum | 153,6 Ko | 156,7 Ko |

Objectif < 200 Ko : **atteint** sur toutes les pages mesurées. Les +3 Ko sont dans le code commun à toutes les pages ;
le détail par module n'a pas été mesuré.

Autres mesures :

| Mesure | Avant | Après |
|---|---|---|
| HTML de l'accueil (non compressé) | 84,8 Ko | 70,8 Ko |
| CSS total | 81,8 Ko | 69,9 Ko |
| JS total du build | 428,3 Ko | 430,5 Ko |

## 6. Objectif « < 2 s en 3G »

**Non atteint sur toutes les pages.**
- Avec la compression de production (§4), les événements et la connexion passent sous 2 s (1,93 s en médiane).
- Les ressources, l'orientation et les mentors sont entre 2,2 et 2,3 s.
- L'accueil est à 2,8 s.
- Sans compression (§3), toutes les pages sont au-dessus de 2 s, sauf la connexion dans certaines séries.

Ces mesures :
- sont plus sévères que la production côté réseau (300 ms d'aller-retour) ;
- ne reflètent ni le cache du navigateur ni celui du service worker (visites suivantes) ;
- ne valent pas preuve sur un vrai téléphone en Afrique : aucune mesure n'a été faite sur appareil réel ni depuis le
  réseau cible.

D'après le profil de l'accueil, le temps passé est surtout du calcul dans le navigateur (mise en page, hydratation de
Vue) ; le réseau pèse moins. Pistes non engagées, car elles touchent l'architecture plutôt que l'interface :
- hydratation différée des sections basses de l'accueil ;
- réduction du JavaScript commun à toutes les pages ;
- traductions chargées par rubrique : aujourd'hui, les 12 fichiers d'une langue sont tous chargés, y compris ceux du
  back-office, inutiles à un visiteur.

À décider avant d'en faire un objectif bloquant : mesurer sur un appareil d'entrée de gamme réel, depuis le réseau
visé.
