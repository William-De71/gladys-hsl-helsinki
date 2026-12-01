# HSL Helsinki

## Présentation

Cette intégration amène dans Gladys les **transports en commun de la région d’Helsinki (HSL)** : métro, trams, bus, trains de banlieue et ferries d’Helsinki, Espoo, Vantaa et des communes voisines. Grâce aux autres régions de **Digitransit**, elle fonctionne aussi dans les villes Waltti (Tampere, Turku, Oulu, Jyväskylä, Kuopio, Lahti…), dans toute la Finlande et l’Estonie, et en Finlande du Sud-Ouest.

Elle donne les **prochains départs en temps réel** aux arrêts que vous choisissez (trois dans le formulaire, jusqu’à 7 de plus avec un bouton), filtrés par ligne et par direction, avec leur **retard** et les **départs supprimés**, ainsi que le **trafic des lignes** que vous suivez : trafic normal, information, perturbé, très perturbé, avec les messages de perturbation de HSL et des autres exploitants. Chaque arrêt et chaque ligne devient un appareil à afficher sur un tableau de bord et à utiliser dans les scènes.

Les données viennent de l’**API officielle Digitransit** (gérée par HSL, Fintraffic et Waltti), qui demande une **clé d’abonnement gratuite**. Données © Digitransit, CC BY 4.0.

Tous les arrêts suivis sont lus en **une seule requête**, toutes les minutes par défaut ; les perturbations sont lues toutes les 5 minutes. L’intégration fait une pause de 5 minutes si l’API dit que sa limite de débit est atteinte. La nuit, tant qu’aucun arrêt n’annonce rien dans les 45 minutes, les arrêts sont lus toutes les 10 minutes.

Un départ est **suivi en temps réel** quand le véhicule envoie sa position ; l’intégration connaît alors son **retard**. Sinon, c’est l’heure **théorique**, marquée « (théorique) » (une étoile dans le widget). Un départ **supprimé** en temps réel est ignoré par les appareils et barré d’une croix (✕) dans le widget.

C’est une intégration **cloud** : elle ne contacte que `api.digitransit.fi`, avec votre clé et les identifiants de vos arrêts. Rien d’autre ne quitte votre réseau.

> Cette intégration a été écrite d’après la documentation publique et le schéma de l’API Digitransit, sans clé de test : si quelque chose semble faux, un signalement avec le bouton **Diagnostic** aide beaucoup.

## Prérequis

- Gladys Assistant 5.3.0 ou plus récent.
- Un accès à Internet depuis le serveur Gladys.
- Une **clé d’abonnement Digitransit**, gratuite : créez un compte sur le [portail de l’API Digitransit](https://portal-api.digitransit.fi/) (une adresse e-mail et un code à deux facteurs), ouvrez **Products**, abonnez-vous au produit **Developer** (un court questionnaire), puis copiez la **clé principale** depuis l’onglet **Profile** (« Show »). Voir [comment obtenir une clé](https://digitransit.fi/en/developers/api-registration/).

## Configuration

| Champ                  | Que saisir                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Clé d’abonnement       | La clé principale de votre abonnement Digitransit. Jamais écrite dans les journaux.                                                         |
| Région                 | HSL (région d’Helsinki, par défaut), villes Waltti, Finlande et Estonie, ou Finlande du Sud-Ouest.                                          |
| Langue des données     | Anglais (par défaut), finnois ou suédois : les noms d’arrêts et les messages de perturbation, quand l’exploitant les traduit.               |
| Arrêt 1, 2, 3          | Le nom de l’arrêt (« Kamppi », « Rautatientori » : une gare prend tous ses quais), le code de son panneau (« H1234 ») ou son identifiant.   |
| Ligne                  | Seulement cette ligne : « 550 », « M1 », « 4 », « I », ou un mode seul : « metro », « tram », « bus », « train », « ferry ». Vide : toutes. |
| Direction              | Seulement les destinations contenant ces mots : « Itäkeskus », « Itäkeskus \| Vuosaari ». Vide : les deux sens.                             |
| Lignes suivies         | Les lignes dont vous suivez le trafic, séparées par des virgules : « 550, M1, 4, I » (jusqu’à 10). Un appareil par ligne.                   |
| Suivre l’accessibilité | Compte les problèmes d’accessibilité (un ascenseur en panne…) parmi les messages de vos arrêts. Désactivé par défaut.                       |
| Lecture des arrêts     | Toutes les 30 secondes, minutes (par défaut), 2 minutes ou 5 minutes.                                                                       |
| Langue des textes      | Noms des appareils, résumés et sorties des scènes.                                                                                          |

Le bouton **Chercher un arrêt** donne les arrêts et gares dont le nom commence par quelques mots (ou qui portent un code de panneau), avec leur code, leur quai et leur identifiant : « Kamppi (station) [HSL:1000201] », « Ooppera (H0113) [HSL:1130446] ». Une **gare** (station de métro ou de train) prend tous ses quais ; un nom porté par deux arrêts (les deux côtés d’une rue) les suit tous les deux. Pour n’en garder qu’un, saisissez son code ou son identifiant. **Tester la connexion** vérifie la clé, retrouve chaque arrêt suivi, lit tout de suite ses départs et les perturbations, et dit ce qui a répondu.

Plus d’arrêts que les trois du formulaire (domicile, travail, école…) : **Ajouter un arrêt** prend les trois mêmes champs — arrêt, ligne, direction — et suit jusqu’à 7 arrêts de plus. **Lister les arrêts** affiche tous les arrêts suivis, numérotés ; **Retirer un arrêt** prend ce numéro (ou le nom). Les arrêts ajoutés sont gardés dans la configuration de Gladys : ils suivent ses sauvegardes.

## Utilisation

### Appareils

Dans l’onglet **Découvrir**, créez les appareils voulus :

- **HSL \<arrêt\>** : le prochain départ en texte (« M1 → Vuosaari · 3 min », « (+4 min) » quand il a au moins 2 minutes de retard), l’attente du prochain départ et du suivant (minutes), le **retard** du prochain départ (minutes, 0 à l’heure) et le nombre de messages de perturbation en cours sur l’arrêt. Un départ supprimé est ignoré. La nuit, sans aucun départ, les attentes gardent leur dernière valeur.
- **HSL métro M1**, **HSL tram 4**, **HSL bus 550** : le trafic de la ligne en texte (« Perturbé : Bus 550, diversion route ») et son nombre de messages en cours.

Hors de la région d’Helsinki, les appareils s’appellent **Digitransit \<arrêt\>**.

### Trafic des lignes et des arrêts

HSL et les autres exploitants publient leurs perturbations dans l’API Digitransit, avec une gravité et un effet :

- une **perturbation** d’une ou plusieurs lignes, ou de tout le réseau : la ligne est perturbée (déviation, retards, service réduit), très perturbée quand elle ne circule pas ou que l’alerte est grave ;
- une **info à l’arrêt**, sur quelques arrêts seulement (un arrêt déplacé ou non desservi) : elle compte pour ces arrêts, et comme une information pour la ligne ;
- un problème d’**accessibilité** (un ascenseur en panne), seulement si **Suivre l’accessibilité** est activé : une information, le service reste normal.

Un appareil ligne affiche le message en cours le plus lourd. Un appareil arrêt compte les perturbations des lignes qui y passent (selon son filtre de ligne et de direction) et les infos de ses propres quais. Les messages arrivent dans la langue des données quand l’exploitant les traduit, en finnois sinon.

### Widgets du tableau de bord

![Le widget des départs HSL à Kamppi et le widget du trafic (illustration générée, pas une capture d’écran)](https://raw.githubusercontent.com/William-De71/gladys-hsl-helsinki/main/docs/assets/widgets.fr.png)

- **Départs** : les prochains départs d’un arrêt, en compact. Une ligne par ligne et destination, avec ses prochains départs à la suite (« 3 · 9 min ») ; une étoile marque une heure théorique, une croix un départ supprimé. Le réglage **Trajets affichés** fixe le nombre de lignes. Choisissez un arrêt suivi, ou saisissez n’importe quel arrêt (et une ligne) dans les réglages du widget : un tel arrêt coûte une requête de plus à chaque rafraîchissement, une par minute au plus. Avec **Plusieurs arrêts**, un seul widget affiche plusieurs appareils arrêts.
- **Trafic HSL** : l’état des lignes suivies (ou des lignes saisies dans les réglages ; les lignes des arrêts suivis, ou le métro, quand aucune n’est suivie), puis leurs messages en cours et à venir. Touchez une carte pour le texte complet.

### Scènes

Déclencheurs, une fois par changement (la première lecture sert seulement de référence) :

- **HSL : départ bientôt** : un véhicule d’un arrêt suivi part dans 2, 3, 5, 10, 15 ou 20 minutes.
- **HSL : départ supprimé** : un départ d’un arrêt suivi dans les 90 prochaines minutes est supprimé.
- **HSL : ligne perturbée** : une ligne suivie devient perturbée ou très perturbée.
- **HSL : fin de perturbation** : une ligne suivie qui était perturbée revient à la normale.
- **HSL : nouveau message trafic** : un nouveau message sur une ligne ou un arrêt suivi ; filtre par type (perturbation, info à l’arrêt, accessibilité). Une perturbation dont le texte change se déclenche à nouveau.

Chacun donne une phrase toute prête, `{{triggerEvent.data.summary}}`, et ses valeurs (ligne, destination, heure, retard, titre, texte…). Les actions **HSL : prochains départs** et **HSL : trafic d’une ligne** renvoient le même genre de valeurs, à mettre dans un message ou à tester dans une condition.

Exemples :

- Quand le M1 vers Vuosaari part de Kamppi dans 5 minutes → allumer la lampe de l’entrée en vert.
- Quand votre bus de 7 h 42 est supprimé → envoyer le résumé sur votre téléphone.
- Chaque jour de semaine à 7 h 30 → lire les prochains départs de votre arrêt et les faire annoncer par l’enceinte de la cuisine, avec le retard.

### Transport

Cloud uniquement : les données viennent d’Internet. Seuls les arrêts suivis sont demandés à l’API, en une requête, et les perturbations de la région toutes les 5 minutes. Un arrêt ou une ligne saisi n’est cherché qu’une fois puis gardé : un redémarrage ne demande rien de plus.

## Dépannage

- **« Saisissez votre clé d’abonnement Digitransit »** : pas encore de clé ; voir les prérequis.
- **« Digitransit refuse la clé d’abonnement »** : la clé est fausse ou son abonnement a été résilié ; recopiez-la depuis l’onglet Profile du portail et vérifiez l’abonnement au produit Developer.
- **« L’API Digitransit demande de ralentir »** : l’API a répondu que sa limite de débit est atteinte ; les lectures reprennent après 5 minutes. Choisissez un intervalle plus long.
- **« L’API Digitransit ne répond pas »** : le serveur est injoignable ou en maintenance ; les dernières lectures restent et l’intégration réessaie à l’intervalle suivant.
- **« Inconnu ou ambigu »** : utilisez **Chercher un arrêt**, puis copiez le nom exact, le code ou l’identifiant. Vérifiez la **Région** : un arrêt de Tampere n’est pas dans la région HSL.
- **« (théorique) » après un départ** : pas de prévision en temps réel pour ce véhicule ; l’heure est celle de l’horaire et aucun retard n’est connu.
- **Aucun départ** : l’intégration demande les deux prochaines heures ; la nuit, les arrêts sont lus toutes les 10 minutes.
- **Pour signaler un problème** : appuyez sur **Diagnostic** (la clé n’y est jamais écrite), puis copiez les lignes commençant par « HSL Helsinki diagnostic » de l’onglet Journaux dans une issue GitHub ou une réponse sur le forum, avec les versions de Gladys et de l’intégration.
