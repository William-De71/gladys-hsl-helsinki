# Gladys HSL Helsinki

[English](README.md) · **Français** · [Deutsch](README.de.md) · [Español](README.es.md)

[![Licence : Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)
[![Dernière version](https://img.shields.io/github/v/release/William-De71/gladys-hsl-helsinki?sort=semver)](https://github.com/William-De71/gladys-hsl-helsinki/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-hsl-helsinki/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-hsl-helsinki/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![HSL Helsinki pour Gladys Assistant](cover.jpg)

Intégration externe [Gladys Assistant](https://gladysassistant.com) pour **HSL**, les transports en commun de la région d’Helsinki, et pour le reste de la Finlande grâce à **Digitransit** : les prochains départs en temps réel à vos arrêts, avec leur retard et les départs supprimés, et les perturbations de vos lignes, avec scènes et widgets de tableau de bord. Elle lit l’API officielle Digitransit avec votre clé d’abonnement gratuite.

Documentation utilisateur : [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Intégration communautaire, ni affiliée à ni approuvée par HSL (Helsinki Region Transport), Fintraffic, Waltti ou l’équipe Digitransit.

> Données © Digitransit, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

> Écrite d’après la documentation publique et le schéma GraphQL de l’API Digitransit, sans clé de test : les requêtes sont vérifiées contre le schéma déployé par Digitransit, mais l’intégration n’a pas été essayée sur l’API réelle avant sa première version. Les retours sont les bienvenus.

## Fonctionnalités

- **Un appareil par arrêt suivi** (trois dans le formulaire, jusqu’à 7 de plus avec le bouton **Ajouter un arrêt**), saisi par son nom (« Kamppi » : une station de métro prend tous ses quais), par le code de son panneau (« H1234 ») ou par son identifiant (« HSL:1040129 »), et filtré par **ligne** (« 550 », « M1 », « 4 », « I », ou « metro », « tram », « bus », « train », « ferry ») et par **direction** : prochain départ, attente des deux prochains départs, **retard** du prochain, nombre de messages de perturbation sur l’arrêt.
- **Un appareil par ligne suivie** : son état de trafic (normal, information, perturbé, très perturbé) et son nombre de messages.
- **Temps réel, retard et suppressions** : la prévision quand le véhicule est suivi en direct, avec son retard ; l’horaire théorique sinon (signalé comme tel) ; un départ supprimé ignoré par les appareils et barré dans le widget.
- **Quatre régions Digitransit** : HSL (Helsinki, Espoo, Vantaa…), les villes Waltti (Tampere, Turku, Oulu…), toute la Finlande et l’Estonie, la Finlande du Sud-Ouest. Données en anglais, finnois ou suédois.
- **Problèmes d’accessibilité** (ascenseurs), comptés parmi les messages des arrêts si vous le demandez.
- **5 déclencheurs de scène**, **2 actions de scène** et **2 widgets de tableau de bord** (ci-dessous).
- **Respectueuse de l’API** : une seule requête pour tous les arrêts, réponses gardées 15 secondes, pause de 5 minutes quand la limite de débit est atteinte, moins de lectures la nuit, arrêts et lignes cherchés une fois puis gardés dans `/data`.
- Boutons de configuration : tester la connexion, chercher un arrêt, ajouter / retirer / lister les arrêts, diagnostic (jamais la clé).
- Quatre langues partout : anglais, français, allemand, espagnol.

## Fonctionnement

![Architecture : Gladys parle au conteneur de l’intégration, qui interroge l’API Digitransit avec la clé d’abonnement par Internet (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[conteneur gladys-hsl-helsinki]
  I -->|HTTPS POST GraphQL<br/>digitransit-subscription-key| A[api.digitransit.fi/routing/v2/hsl/gtfs/v1<br/>départs, alertes, arrêts, lignes]
  I --- D[(/data<br/>arrêts et lignes trouvés, événements vus)]
```

Au démarrage, l’intégration cherche ce que vous avez saisi — une gare ou des arrêts de ce nom, un code de panneau, un identifiant GTFS, une ligne par son nom court — une seule fois, et garde la réponse dans `/data`. Elle lit ensuite **tous les arrêts suivis en une seule requête GraphQL** (un alias par arrêt ou gare, `stoptimesWithoutPatterns` avec les départs supprimés) sur son propre minuteur, et les alertes de la région toutes les 5 minutes. Chaque lecture est comparée à la précédente pour lancer les déclencheurs de scène.

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant G as Gladys
  participant I as Intégration
  participant A as API Digitransit
  I->>A: stops(name) / stations(name) / routes(name), une fois
  I->>G: appareils découverts (arrêts, lignes)
  U->>G: crée « HSL Kamppi (M1 → Vuosaari) »
  G->>I: device-created
  loop toutes les minutes (10 min la nuit)
    I->>A: départs de tous les arrêts suivis (une requête)
    A-->>I: prévision, horaire, retard, départs supprimés
    I->>G: états (prochain départ, attentes, retard)
    I->>G: événements de scène (départ bientôt, supprimé)
  end
  loop toutes les 5 minutes
    I->>A: alerts
    A-->>I: perturbations, infos aux arrêts, accessibilité
    I->>G: états des lignes, événements (perturbée, fin de perturbation, nouveau message)
  end
  G->>I: widget-get / action de scène
  I-->>G: contenu de la dernière lecture (relue si plus d’une minute)
```

### Transport

Cloud uniquement (`"transports": ["cloud"]`) : le catalogue affiche le badge cloud. L’intégration ne contacte que `api.digitransit.fi`, avec votre clé et les identifiants de vos arrêts. Il n’y a pas d’alternative locale, donc pas de bouton « préférer la connexion locale ».

## Appareils et fonctionnalités

| Appareil                      | Fonctionnalité              | Catégorie / type             | Valeurs                                 |
| ----------------------------- | --------------------------- | ---------------------------- | --------------------------------------- |
| HSL \<arrêt\>                 | Prochain passage            | `text` / `text`              | « M1 → Vuosaari · 3 min (+4 min) »      |
| HSL \<arrêt\>                 | Attente, attente du suivant | `duration` / `integer`       | 0 … 180 min                             |
| HSL \<arrêt\>                 | Retard du prochain passage  | `duration` / `integer`       | 0 … 180 min                             |
| HSL \<arrêt\>                 | Infos trafic de l’arrêt     | `counter-sensor` / `integer` | 0 … 20                                  |
| HSL métro M1, tram 4, bus 550 | Trafic                      | `text` / `text`              | « Perturbé : Bus 550, diversion route » |
| HSL métro M1, tram 4, bus 550 | Infos trafic                | `counter-sensor` / `integer` | 0 … 20                                  |

Hors de la région d’Helsinki, les appareils s’appellent « Digitransit … ». La nuit, sans aucun départ, les attentes gardent leur dernière valeur (un 0 annoncerait un train maintenant). Le retard n’est publié que pour un départ suivi en direct. Un départ supprimé n’est jamais le prochain départ.

## Déclencheurs, actions de scène et widgets

![Les deux widgets : les prochains départs à Kamppi et le trafic des lignes suivies (illustration générée, pas une capture d’écran)](docs/assets/widgets.fr.png)

**Déclencheurs de scène** (une fois par transition ; la première lecture sert de référence et ne déclenche rien) :

- **Départ bientôt** : un véhicule d’un arrêt suivi part dans 2, 3, 5, 10, 15 ou 20 minutes. Filtres : arrêt, minutes. Variables : ligne, destination, heure, temps réel, retard, résumé.
- **Départ supprimé** : un départ d’un arrêt suivi dans les 90 prochaines minutes est supprimé en temps réel. Filtre : arrêt.
- **Ligne perturbée** : une ligne suivie devient perturbée ou très perturbée. Filtre : ligne.
- **Fin de perturbation** : une ligne suivie qui était perturbée revient à la normale. Filtre : ligne.
- **Nouveau message trafic** : un nouveau message sur une ligne ou un arrêt suivi — une perturbation, une info à l’arrêt, un problème d’accessibilité s’il est suivi ; une perturbation dont le texte change se déclenche à nouveau. Filtres : ligne ou arrêt, type.

**Actions de scène** : **prochains départs** d’un arrêt (ligne, destination, attente, heure, temps réel ou non, retard, le suivant, une phrase) et **trafic d’une ligne** (état, perturbée ou non, nombre de messages, dernier message, une phrase).

**Widgets** : **Départs** (un arrêt suivi, plusieurs dans une même liste, ou n’importe quel arrêt saisi dans les réglages) et **Trafic HSL** (les lignes suivies, les lignes saisies, ou les lignes des arrêts suivis ; le métro quand rien n’est suivi).

Exemples :

- Quand **le M1 vers Vuosaari part de Kamppi dans 5 minutes** → allumer la lampe de l’entrée en vert.
- Quand **votre bus de 7 h 42 est supprimé** → envoyer `{{triggerEvent.data.summary}}` sur votre téléphone.
- Chaque jour de semaine à 7 h 30 → **lire les prochains départs** de votre arrêt et faire dire le `summary` par l’enceinte de la cuisine.

## Prérequis

- Gladys Assistant **5.3.0** ou plus récent (widgets et déclencheurs de scène des intégrations externes, mots-clés et pays du catalogue de Gladys 5.3). Les instances plus anciennes ne peuvent pas installer l’intégration.
- Un accès à Internet depuis le serveur Gladys.
- Une **clé d’abonnement Digitransit** gratuite : un compte sur le [portail de l’API Digitransit](https://portal-api.digitransit.fi/), un abonnement au produit **Developer**, puis la clé principale de l’onglet **Profile** ([détails](https://digitransit.fi/en/developers/api-registration/)).

## Installation

- **Depuis le store** de Gladys (Intégrations → Intégrations externes), en un clic, une fois indexée.
- **Depuis l’URL du dépôt** : `https://github.com/William-De71/gladys-hsl-helsinki`.
- **Mode développeur** : construisez l’image en local (`docker build -t gladys-hsl-helsinki .`) et installez-la depuis Gladys.

## Configuration

| Champ                  | Description                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| Clé d’abonnement       | Votre clé Digitransit (secrète, jamais dans les journaux).                                            |
| Région                 | HSL (par défaut), villes Waltti, Finlande et Estonie, Finlande du Sud-Ouest.                          |
| Langue des données     | Anglais (par défaut), finnois, suédois : noms d’arrêts et messages de perturbation.                   |
| Arrêt (1 à 3)          | Un nom (« Kamppi », « Ooppera »), un code de panneau (« H1234 ») ou un identifiant (« HSL:1040129 »). |
| Ligne                  | « 550 », « M1 », « 4 », « I », ou « metro », « tram », « bus », « train », « ferry ». Vide : toutes.  |
| Direction              | Des mots de la destination : « Itäkeskus », « Itäkeskus \| Vuosaari ». Vide : les deux sens.          |
| Lignes suivies         | « 550, M1, 4, I » (jusqu’à 10) : un appareil par ligne avec son trafic.                               |
| Suivre l’accessibilité | Compte les problèmes d’accessibilité parmi les messages des arrêts. Désactivé par défaut.             |
| Lecture des arrêts     | 30 s, 1 min (par défaut), 2 min ou 5 min ; 10 min la nuit.                                            |
| Langue des textes      | Noms des appareils, résumés et sorties des scènes.                                                    |

Boutons : **Tester la connexion** (la clé, les arrêts, les alertes), **Chercher un arrêt** (par nom ou code, avec les identifiants), **Ajouter un arrêt**, **Retirer un arrêt**, **Lister les arrêts** (les arrêts au-delà des trois du formulaire, gardés dans la configuration de Gladys) et **Diagnostic** (écrit les arrêts, lignes, derniers départs, messages, erreurs et requêtes dans l’onglet Journaux, jamais la clé).

## Utilisation

1. Obtenez une clé Digitransit, saisissez-la avec un à trois arrêts — plus avec **Ajouter un arrêt** — (avec leur ligne et leur direction si vous voulez) et les lignes à suivre, puis enregistrez.
2. Dans l’onglet **Découvrir**, créez les appareils « HSL … ».
3. Ajoutez les widgets **Départs** et **Trafic HSL** à un tableau de bord, et construisez des scènes avec les déclencheurs ci-dessus.

## Développement

```bash
npm install
npm test                       # node --test, ne touche jamais le réseau
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg depuis docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<langue>.png
node scripts/extract-schema.mjs schema.graphqls src/digitransit-api.js test/fixtures/digitransit-schema.graphql
node .github/scripts/release.mjs next
```

En local, le SDK lit `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` et `GLADYS_INTEGRATION_SELECTOR` ; `DIGITRANSIT_API_URL` fait pointer l’intégration vers une autre racine (un simulateur) ; `DEBUG=gladys-integration-sdk` affiche les journaux du SDK et vérifie chaque contenu de widget. Les tests font tourner un faux Digitransit qui **exécute chaque requête avec graphql-js** contre un extrait du schéma déployé par Digitransit (`test/fixtures/digitransit-schema.graphql`, régénéré par `scripts/extract-schema.mjs`) : un champ ou un argument que la vraie API refuserait fait échouer les tests. Les règles du projet sont dans [CLAUDE.md](CLAUDE.md).

## Processus de release

![Pipeline de release (illustration)](docs/assets/release-pipeline.svg)

Chaque fusion sur `main` lance la CI, puis calcule la version à partir des [Conventional Commits](https://www.conventionalcommits.org/) depuis le dernier tag : `feat` → mineure, `fix` / `perf` → correctif, `!` ou `BREAKING CHANGE` → majeure (une mineure sous 1.0.0) ; `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` seuls ne publient rien. La section du changelog est générée, le tag poussé, l’image multi-architecture construite, puis `main` reçoit le commit de release, la GitHub Release est créée et un dernier job vérifie l’image publique, le validateur du store et le topic.

- Le titre de la pull request devient le commit squashé, puis la ligne du changelog : écrivez-le en anglais, pour l’utilisateur (`pr-title.yml` le vérifie). N’éditez jamais `CHANGELOG.md` à la main.
- La 1.0.0 est une décision : Actions → Release → Run workflow avec `release-as: 1.0.0`. `dry-run` affiche la version et les notes sans rien publier.
- **Branche protégée** : des rulesets imposent une pull request sur `main` et verrouillent les tags `v*` ; seuls le mainteneur et les deploy keys passent. La release pousse avec la deploy key de l’environnement `release` (secret `RELEASE_DEPLOY_KEY`, `main` seulement) : un run lancé depuis une autre branche ne l’obtient jamais. `build.yml` et `github-release.yml` ne démarrent pas sur un tag : la release les appelle, ou lancez-les à la main (Actions → Run workflow, avec `version` pour l’image) pour finir une release.
- Après la première release, rendez public le package `ghcr.io` (Package settings → Change visibility), sinon Gladys ne peut pas le télécharger.

## Dépannage

Voir [docs/fr.md](docs/fr.md#dépannage). Signalez un problème avec les versions de Gladys et de l’intégration, la région, l’arrêt ou la ligne concernés, et les lignes du bouton **Diagnostic**.

## Contribuer

Les issues et pull requests sont les bienvenues. Lancez `npm run format:check && npm run lint && npm test` avant d’ouvrir une pull request, et gardez inchangés tous les identifiants externes et les clés stockées (voir [CLAUDE.md](CLAUDE.md)). Une modification de requête doit continuer à passer la vérification du schéma.

## Sécurité

Voir [SECURITY.md](SECURITY.md) : signalez les vulnérabilités en privé. Le seul secret est votre clé Digitransit : gardée par Gladys, envoyée seulement dans l’en-tête `digitransit-subscription-key` à `api.digitransit.fi`, jamais écrite dans les journaux, le diagnostic ou `/data`. Le conteneur tourne en lecture seule, avec un utilisateur non root.

## Captures à venir

Les images ci-dessus sont des illustrations, pas des captures d’écran. Les vraies captures iront dans `docs/assets/screenshots/` (PNG, 1280 × 800) : `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licence

[Apache License 2.0](LICENSE) — voir aussi [NOTICE](NOTICE). Les départs, les perturbations, les arrêts et les lignes viennent de l’API Digitransit sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — © Digitransit : les widgets affichent la source et l’heure de chaque lecture. Merci à la documentation et au SDK de Gladys, et à HSL, Fintraffic et Waltti pour la plateforme Digitransit.
