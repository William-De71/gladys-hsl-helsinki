// -----------------------------------------------------------------------------
// Texts of the integration, in English, French, German and Spanish (English
// fallback).
//
// The manifest carries its own labels; these are the texts the code writes at
// runtime: device and feature names, widget contents, scene
// summaries, messages of the Configuration screen. Vocabulary of the Gladys
// interface (appareil / Gerät / dispositivo, scène / Szene / escena) and of
// public transport (arrêt, ligne, passage, info trafic). The names of stops
// and lines and the destinations stay as the API writes them; the alerts come
// in the data language chosen (English, Finnish or Swedish).
//
// `{brand}` in a text is the name of the network: "HSL" for the Helsinki
// region, "Digitransit" for the other regions (setBrand()).
// -----------------------------------------------------------------------------

import { minutesLeft } from './departures.js';

import { formatTime } from './time.js';

const BRANDS = { hsl: 'HSL' };
const DEFAULT_BRAND = 'Digitransit';
// The credit the data licence (CC BY 4.0) asks for.
const CREDIT = '© Digitransit';
let brand = BRANDS.hsl;
// A passage this many minutes behind its timetable is said late.
const LATE_MINUTES = 2;

const LANGUAGES = ['en', 'fr', 'de', 'es'];
const TEXTS = {
  stopDeviceName: {
    en: '{brand} {stop}',
    fr: '{brand} {stop}',
    de: '{brand} {stop}',
    es: '{brand} {stop}',
  },
  featureNext: {
    en: 'Next passage',
    fr: 'Prochain passage',
    de: 'Nächste Abfahrt',
    es: 'Próximo paso',
  },
  featureWait: {
    en: 'Wait',
    fr: 'Attente',
    de: 'Wartezeit',
    es: 'Espera',
  },
  featureFollowing: {
    en: 'Wait for the following one',
    fr: 'Attente du suivant',
    de: 'Wartezeit der folgenden',
    es: 'Espera del siguiente',
  },
  featureDelay: {
    en: 'Delay of the next passage',
    fr: 'Retard du prochain passage',
    de: 'Verspätung der nächsten Abfahrt',
    es: 'Retraso del próximo paso',
  },
  featureMessages: {
    en: 'Traffic messages of the stop',
    fr: 'Infos trafic de l’arrêt',
    de: 'Verkehrsmeldungen der Haltestelle',
    es: 'Avisos de tráfico de la parada',
  },
  featureStatus: {
    en: 'Traffic',
    fr: 'Trafic',
    de: 'Verkehr',
    es: 'Tráfico',
  },
  featureLineMessages: {
    en: 'Traffic messages',
    fr: 'Infos trafic',
    de: 'Verkehrsmeldungen',
    es: 'Avisos de tráfico',
  },
  tramLineLabel: {
    en: 'Tram {line}',
    fr: 'Tram {line}',
    de: 'Straßenbahn {line}',
    es: 'Tranvía {line}',
  },
  busLineLabel: {
    en: 'Bus {line}',
    fr: 'Bus {line}',
    de: 'Bus {line}',
    es: 'Autobús {line}',
  },
  metroLineLabel: {
    en: 'Metro {line}',
    fr: 'Métro {line}',
    de: 'Metro {line}',
    es: 'Metro {line}',
  },
  trainLineLabel: {
    en: 'Train {line}',
    fr: 'Train {line}',
    de: 'Zug {line}',
    es: 'Tren {line}',
  },
  tramDeviceName: {
    en: '{brand} tram {line}',
    fr: '{brand} tram {line}',
    de: '{brand} Straßenbahn {line}',
    es: '{brand} tranvía {line}',
  },
  busDeviceName: {
    en: '{brand} bus {line}',
    fr: '{brand} bus {line}',
    de: '{brand} Bus {line}',
    es: '{brand} autobús {line}',
  },
  metroDeviceName: {
    en: '{brand} metro {line}',
    fr: '{brand} métro {line}',
    de: '{brand} Metro {line}',
    es: '{brand} metro {line}',
  },
  trainDeviceName: {
    en: '{brand} train {line}',
    fr: '{brand} train {line}',
    de: '{brand} Zug {line}',
    es: '{brand} tren {line}',
  },
  state_unknown: {
    en: 'Unknown',
    fr: 'Inconnu',
    de: 'Unbekannt',
    es: 'Desconocido',
  },
  state_normal: {
    en: 'Normal service',
    fr: 'Trafic normal',
    de: 'Normaler Betrieb',
    es: 'Servicio normal',
  },
  state_info: {
    en: 'Information',
    fr: 'Information',
    de: 'Information',
    es: 'Información',
  },
  state_disrupted: {
    en: 'Disrupted',
    fr: 'Perturbé',
    de: 'Gestört',
    es: 'Alterado',
  },
  state_major: {
    en: 'Heavily disrupted',
    fr: 'Très perturbé',
    de: 'Stark gestört',
    es: 'Muy alterado',
  },
  kind_disruption: {
    en: 'Disruption',
    fr: 'Perturbation',
    de: 'Störung',
    es: 'Incidencia',
  },
  kind_notice: {
    en: 'Stop notice',
    fr: 'Info à l’arrêt',
    de: 'Haltestellenhinweis',
    es: 'Aviso de parada',
  },
  stateWithTitle: {
    en: '{state}: {title}',
    fr: '{state} : {title}',
    de: '{state}: {title}',
    es: '{state}: {title}',
  },
  upcomingState: {
    en: 'Coming',
    fr: 'À venir',
    de: 'Demnächst',
    es: 'Próximamente',
  },
  wholeNetwork: {
    en: 'the whole network',
    fr: 'tout le réseau',
    de: 'das gesamte Netz',
    es: 'toda la red',
  },
  wholeNetworkShort: {
    en: 'Network',
    fr: 'Réseau',
    de: 'Netz',
    es: 'Red',
  },
  noPassage: {
    en: 'No passage announced',
    fr: 'Aucun passage annoncé',
    de: 'Keine Abfahrt angekündigt',
    es: 'Ningún paso anunciado',
  },
  minutesValue: {
    en: '{n} min',
    fr: '{n} min',
    de: '{n} Min.',
    es: '{n} min',
  },
  approaching: {
    en: 'Approaching',
    fr: 'À l’approche',
    de: 'Fährt ein',
    es: 'Llegando',
  },
  inMinutes: {
    en: 'in {n} min',
    fr: 'dans {n} min',
    de: 'in {n} Min.',
    es: 'dentro de {n} min',
  },
  atTime: {
    en: 'at {time}',
    fr: 'à {time}',
    de: 'um {time}',
    es: 'a las {time}',
  },
  scheduledMark: {
    en: '(timetable)',
    fr: '(théorique)',
    de: '(Fahrplan)',
    es: '(teórico)',
  },
  delayMark: {
    en: '(+{n} min)',
    fr: '(+{n} min)',
    de: '(+{n} Min.)',
    es: '(+{n} min)',
  },
  summarySoon: {
    en: '{line} towards {destination} leaves {stop} in {minutes} min ({time}).',
    fr: '{line} vers {destination} passe à {stop} dans {minutes} min ({time}).',
    de: '{line} Richtung {destination} fährt an {stop} in {minutes} Min. ab ({time}).',
    es: '{line} hacia {destination} pasa por {stop} dentro de {minutes} min ({time}).',
  },
  summarySoonScheduled: {
    en: '{line} towards {destination} leaves {stop} in {minutes} min ({time}, timetable).',
    fr: '{line} vers {destination} passe à {stop} dans {minutes} min ({time}, horaire théorique).',
    de: '{line} Richtung {destination} fährt an {stop} in {minutes} Min. ab ({time}, laut Fahrplan).',
    es: '{line} hacia {destination} pasa por {stop} dentro de {minutes} min ({time}, horario teórico).',
  },
  summarySoonDelayed: {
    en: '{line} towards {destination} leaves {stop} in {minutes} min ({time}, {delay} min late).',
    fr: '{line} vers {destination} passe à {stop} dans {minutes} min ({time}, {delay} min de retard).',
    de: '{line} Richtung {destination} fährt an {stop} in {minutes} Min. ab ({time}, {delay} Min. verspätet).',
    es: '{line} hacia {destination} pasa por {stop} dentro de {minutes} min ({time}, {delay} min de retraso).',
  },
  summaryMessage: {
    en: '{brand} {kind} ({lines}): {title}',
    fr: '{brand} {kind} ({lines}) : {title}',
    de: '{brand} {kind} ({lines}): {title}',
    es: '{brand} {kind} ({lines}): {title}',
  },
  summaryMessageUpdated: {
    en: '{brand} {kind} updated ({lines}): {title}',
    fr: '{brand} {kind} mise à jour ({lines}) : {title}',
    de: '{brand} {kind} aktualisiert ({lines}): {title}',
    es: '{brand} {kind} actualizada ({lines}): {title}',
  },
  summaryDisrupted: {
    en: '{line}: {state}.',
    fr: '{line} : {state}.',
    de: '{line}: {state}.',
    es: '{line}: {state}.',
  },
  summaryDisruptedTitle: {
    en: '{line}: {state}. {title}',
    fr: '{line} : {state}. {title}',
    de: '{line}: {state}. {title}',
    es: '{line}: {state}. {title}',
  },
  summaryRestored: {
    en: '{line}: back to normal ({state}).',
    fr: '{line} : retour à la normale ({state}).',
    de: '{line}: wieder normal ({state}).',
    es: '{line}: vuelta a la normalidad ({state}).',
  },
  summaryLineState: {
    en: '{line}: {state}. {title}',
    fr: '{line} : {state}. {title}',
    de: '{line}: {state}. {title}',
    es: '{line}: {state}. {title}',
  },
  summaryLineStateOnly: {
    en: '{line}: {state}.',
    fr: '{line} : {state}.',
    de: '{line}: {state}.',
    es: '{line}: {state}.',
  },
  outputNext: {
    en: 'Next passage at {stop}: {line} towards {destination} {when}.',
    fr: 'Prochain passage à {stop} : {line} vers {destination} {when}.',
    de: 'Nächste Abfahrt an {stop}: {line} Richtung {destination} {when}.',
    es: 'Próximo paso en {stop}: {line} hacia {destination} {when}.',
  },
  outputFollowing: {
    en: 'The following one {when}.',
    fr: 'Le suivant {when}.',
    de: 'Die folgende {when}.',
    es: 'El siguiente {when}.',
  },
  outputNone: {
    en: 'No passage announced at {stop}.',
    fr: 'Aucun passage annoncé à {stop}.',
    de: 'Keine Abfahrt an {stop} angekündigt.',
    es: 'Ningún paso anunciado en {stop}.',
  },
  readAt: {
    en: 'read at {time}',
    fr: 'lu à {time}',
    de: 'gelesen um {time}',
    es: 'leído a las {time}',
  },
  updatedAt: {
    en: '{credit} · updated at {time}',
    fr: '{credit} · mis à jour à {time}',
    de: '{credit} · aktualisiert um {time}',
    es: '{credit} · actualizado a las {time}',
  },
  timetableStar: {
    en: '* timetable',
    fr: '* théorique',
    de: '* Fahrplan',
    es: '* teórico',
  },
  minutesShort: {
    en: 'min',
    fr: 'min',
    de: 'Min.',
    es: 'min',
  },
  trafficTitle: {
    en: '{brand} traffic',
    fr: 'Trafic {brand}',
    de: '{brand} Verkehrslage',
    es: 'Tráfico {brand}',
  },
  periodFromTo: {
    en: '{start} → {end}',
    fr: '{start} → {end}',
    de: '{start} → {end}',
    es: '{start} → {end}',
  },
  periodFrom: {
    en: 'from {start}',
    fr: 'depuis {start}',
    de: 'seit {start}',
    es: 'desde {start}',
  },
  noMessage: {
    en: 'No traffic message under way.',
    fr: 'Aucune info trafic en cours.',
    de: 'Keine aktuelle Verkehrsmeldung.',
    es: 'Ningún aviso de tráfico en curso.',
  },
  widgetNoStop: {
    en: 'No stop is followed: add one on the Configuration screen of the integration, or type one in the widget settings.',
    fr: 'Aucun arrêt n’est suivi : ajoutez-en un dans l’écran Configuration de l’intégration, ou saisissez-en un dans les réglages du widget.',
    de: 'Keine Haltestelle wird verfolgt: Füge eine im Konfigurationsbildschirm der Integration hinzu oder gib eine in den Widget-Einstellungen ein.',
    es: 'No se sigue ninguna parada: añade una en la pantalla Configuración de la integración, o escribe una en los ajustes del widget.',
  },
  widgetNoLine: {
    en: 'No line or stop is followed: add a line or a stop on the Configuration screen of the integration, or type lines in the widget settings.',
    fr: 'Aucune ligne ni aucun arrêt n’est suivi : ajoutez une ligne ou un arrêt dans l’écran Configuration de l’intégration, ou saisissez des lignes dans les réglages du widget.',
    de: 'Keine Linie und keine Haltestelle wird verfolgt: Füge im Konfigurationsbildschirm der Integration eine Linie oder Haltestelle hinzu oder gib Linien in den Widget-Einstellungen ein.',
    es: 'No se sigue ninguna línea ni parada: añade una línea o una parada en la pantalla Configuración de la integración, o escribe líneas en los ajustes del widget.',
  },
  statusThrottled: {
    en: 'The Digitransit API asks to slow down: readings resume at {time}.',
    fr: 'L’API Digitransit demande de ralentir : reprise des lectures à {time}.',
    de: 'Die Digitransit-API bittet um weniger Anfragen: Abfragen ab {time}.',
    es: 'La API de Digitransit pide reducir el ritmo: las lecturas se reanudan a las {time}.',
  },
  statusUnreachable: {
    en: 'The Digitransit API does not answer ({detail}). Next try in {minutes} min.',
    fr: 'L’API Digitransit ne répond pas ({detail}). Nouvel essai dans {minutes} min.',
    de: 'Die Digitransit-API antwortet nicht ({detail}). Neuer Versuch in {minutes} Min.',
    es: 'La API de Digitransit no responde ({detail}). Nuevo intento dentro de {minutes} min.',
  },
  statusConnected: {
    en: 'Connected to {brand}: {stops} stop(s) read every {interval} s, {lines} line(s) followed.',
    fr: 'Connecté à {brand} : {stops} arrêt(s) lus toutes les {interval} s, {lines} ligne(s) suivie(s).',
    de: 'Mit {brand} verbunden: {stops} Haltestelle(n) alle {interval} s gelesen, {lines} Linie(n) verfolgt.',
    es: 'Conectado a {brand}: {stops} parada(s) leídas cada {interval} s, {lines} línea(s) seguida(s).',
  },
  statusNotFound: {
    en: 'Unknown or ambiguous: {names}.',
    fr: 'Inconnu ou ambigu : {names}.',
    de: 'Unbekannt oder mehrdeutig: {names}.',
    es: 'Desconocido o ambiguo: {names}.',
  },
  statusNothing: {
    en: 'Ready. Add a stop or a line on the Configuration screen.',
    fr: 'Prêt. Ajoutez un arrêt ou une ligne dans l’écran Configuration.',
    de: 'Bereit. Füge im Konfigurationsbildschirm eine Haltestelle oder Linie hinzu.',
    es: 'Listo. Añade una parada o una línea en la pantalla Configuración.',
  },
  linesUnknown: {
    en: 'Lines unknown to {brand}: {names}.',
    fr: 'Lignes inconnues de {brand} : {names}.',
    de: 'Bei {brand} unbekannte Linien: {names}.',
    es: 'Líneas desconocidas para {brand}: {names}.',
  },
  testStopsError: {
    en: 'Stops: {error}',
    fr: 'Arrêts : {error}',
    de: 'Haltestellen: {error}',
    es: 'Paradas: {error}',
  },
  testTraffic: {
    en: 'traffic: {count} message(s) on the network',
    fr: 'trafic : {count} message(s) sur le réseau',
    de: 'Verkehr: {count} Meldung(en) im Netz',
    es: 'tráfico: {count} aviso(s) en la red',
  },
  testTrafficError: {
    en: 'traffic: {error}',
    fr: 'trafic : {error}',
    de: 'Verkehr: {error}',
    es: 'tráfico: {error}',
  },
  testStop: {
    en: '{stop}: {count} passage(s), next {next}',
    fr: '{stop} : {count} passage(s), prochain {next}',
    de: '{stop}: {count} Abfahrt(en), nächste {next}',
    es: '{stop}: {count} paso(s), próximo {next}',
  },
  testStopError: {
    en: '{stop}: {error}',
    fr: '{stop} : {error}',
    de: '{stop}: {error}',
    es: '{stop}: {error}',
  },
  testNoStop: {
    en: 'no stop followed yet',
    fr: 'aucun arrêt suivi pour l’instant',
    de: 'noch keine Haltestelle verfolgt',
    es: 'aún no se sigue ninguna parada',
  },
  unknownEntry: {
    en: 'unknown or ambiguous: {name}',
    fr: 'inconnu ou ambigu : {name}',
    de: 'unbekannt oder mehrdeutig: {name}',
    es: 'desconocido o ambiguo: {name}',
  },
  errorUnreachable: {
    en: 'the Digitransit API does not answer',
    fr: 'l’API Digitransit ne répond pas',
    de: 'die Digitransit-API antwortet nicht',
    es: 'la API de Digitransit no responde',
  },
  errorBusy: {
    en: 'the Digitransit server is busy, try again in a moment',
    fr: 'le serveur Digitransit est occupé, réessayez dans un instant',
    de: 'der Digitransit-Server ist ausgelastet, versuche es gleich noch einmal',
    es: 'el servidor de Digitransit está ocupado, inténtalo de nuevo en un momento',
  },
  errorThrottled: {
    en: 'the Digitransit API asks to slow down',
    fr: 'l’API Digitransit demande de ralentir',
    de: 'die Digitransit-API bittet um weniger Anfragen',
    es: 'la API de Digitransit pide reducir el ritmo',
  },
  errorInvalid: {
    en: 'the Digitransit API refuses the request',
    fr: 'l’API Digitransit refuse la requête',
    de: 'die Digitransit-API lehnt die Anfrage ab',
    es: 'la API de Digitransit rechaza la petición',
  },
  searchTooShort: {
    en: 'Type at least two letters of the stop name, or its code.',
    fr: 'Saisissez au moins deux lettres du nom de l’arrêt, ou son code.',
    de: 'Gib mindestens zwei Buchstaben des Haltestellennamens oder ihren Code ein.',
    es: 'Escribe al menos dos letras del nombre de la parada, o su código.',
  },
  searchNone: {
    en: 'No stop matches "{query}".',
    fr: 'Aucun arrêt ne correspond à « {query} ».',
    de: 'Keine Haltestelle passt zu „{query}“.',
    es: 'Ninguna parada coincide con «{query}».',
  },
  searchFound: {
    en: 'Type the name, the code (H1234) or the id in brackets (HSL:…; a station: every platform):\n{list}',
    fr: 'Saisissez le nom, le code (H1234) ou l’identifiant entre crochets (HSL:… ; une gare : tous ses quais) :\n{list}',
    de: 'Gib den Namen, den Code (H1234) oder die Kennung in Klammern ein (HSL:…; ein Bahnhof: alle Steige):\n{list}',
    es: 'Escribe el nombre, el código (H1234) o el identificador entre corchetes (HSL:…; una estación: todos sus andenes):\n{list}',
  },
  searchMore: {
    en: '… and {n} more: add words to the name.',
    fr: '… et {n} autres : ajoutez des mots au nom.',
    de: '… und {n} weitere: Füge dem Namen Wörter hinzu.',
    es: '… y {n} más: añade palabras al nombre.',
  },
  stopAdded: {
    en: 'Stop added: {name}. {count} stop(s) followed. Its device is offered in the Discover tab.',
    fr: 'Arrêt ajouté : {name}. {count} arrêt(s) suivi(s). Son appareil est proposé dans l’onglet Découvrir.',
    de: 'Haltestelle hinzugefügt: {name}. {count} Haltestelle(n) verfolgt. Ihr Gerät wird im Tab Entdecken angeboten.',
    es: 'Parada añadida: {name}. {count} parada(s) seguida(s). Su dispositivo se ofrece en la pestaña Descubrir.',
  },
  stopAlreadyFollowed: {
    en: '{name} is already followed.',
    fr: '{name} est déjà suivi.',
    de: '{name} wird bereits verfolgt.',
    es: '{name} ya se sigue.',
  },
  stopsFull: {
    en: 'Already {max} stops added: remove one first.',
    fr: 'Déjà {max} arrêts ajoutés : retirez-en un d’abord.',
    de: 'Bereits {max} Haltestellen hinzugefügt: entferne zuerst eine.',
    es: 'Ya hay {max} paradas añadidas: quita una primero.',
  },
  stopRemoved: {
    en: 'Stop removed: {name}. Delete its device in Gladys if you no longer want it.',
    fr: 'Arrêt retiré : {name}. Supprimez son appareil dans Gladys si vous n’en voulez plus.',
    de: 'Haltestelle entfernt: {name}. Lösche ihr Gerät in Gladys, wenn du es nicht mehr brauchst.',
    es: 'Parada quitada: {name}. Borra su dispositivo en Gladys si ya no lo quieres.',
  },
  stopRemoveUnknown: {
    en: 'No added stop matches "{query}": type its number given by "List the stops".',
    fr: 'Aucun arrêt ajouté ne correspond à « {query} » : saisissez son numéro donné par « Lister les arrêts ».',
    de: 'Keine hinzugefügte Haltestelle passt zu „{query}“: gib ihre Nummer aus „Haltestellen auflisten“ ein.',
    es: 'Ninguna parada añadida coincide con «{query}»: escribe su número dado por «Listar las paradas».',
  },
  stopRemoveAmbiguous: {
    en: 'Several added stops match "{query}": type the number given by "List the stops".',
    fr: 'Plusieurs arrêts ajoutés correspondent à « {query} » : saisissez le numéro donné par « Lister les arrêts ».',
    de: 'Mehrere hinzugefügte Haltestellen passen zu „{query}“: gib die Nummer aus „Haltestellen auflisten“ ein.',
    es: 'Varias paradas añadidas coinciden con «{query}»: escribe el número dado por «Listar las paradas».',
  },
  stopInForm: {
    en: '{name} is stop {slot} of the form: empty its field, then save the configuration.',
    fr: '{name} est l’arrêt {slot} du formulaire : videz son champ, puis enregistrez la configuration.',
    de: '{name} ist Haltestelle {slot} des Formulars: leere ihr Feld und speichere dann die Konfiguration.',
    es: '{name} es la parada {slot} del formulario: vacía su campo y guarda la configuración.',
  },
  stopsNone: {
    en: 'No stop followed yet: fill in a stop of the form or press "Add a stop".',
    fr: 'Aucun arrêt suivi pour l’instant : remplissez un arrêt du formulaire ou appuyez sur « Ajouter un arrêt ».',
    de: 'Noch keine Haltestelle verfolgt: fülle eine Haltestelle im Formular aus oder drücke „Haltestelle hinzufügen“.',
    es: 'Aún no se sigue ninguna parada: rellena una parada del formulario o pulsa «Añadir una parada».',
  },
  stopsList: {
    en: '{count} stop(s) followed:\n{list}',
    fr: '{count} arrêt(s) suivi(s) :\n{list}',
    de: '{count} Haltestelle(n) verfolgt:\n{list}',
    es: '{count} parada(s) seguida(s):\n{list}',
  },
  stopFromForm: {
    en: 'form, stop {slot}',
    fr: 'formulaire, arrêt {slot}',
    de: 'Formular, Haltestelle {slot}',
    es: 'formulario, parada {slot}',
  },
  stopUnknownMark: {
    en: 'unknown or ambiguous',
    fr: 'inconnu ou ambigu',
    de: 'unbekannt oder mehrdeutig',
    es: 'desconocido o ambiguo',
  },
  diagnosticDone: {
    en: 'Diagnostic written to the Logs tab ({count} line(s) starting with "HSL Helsinki diagnostic"). The key is never written there.',
    fr: 'Diagnostic écrit dans l’onglet Journaux ({count} ligne(s) commençant par « HSL Helsinki diagnostic »). La clé n’y figure jamais.',
    de: 'Diagnose in den Tab Protokolle geschrieben ({count} Zeile(n), beginnend mit „HSL Helsinki diagnostic“). Der Schlüssel steht nie darin.',
    es: 'Diagnóstico escrito en la pestaña Registros ({count} línea(s) que empiezan por «HSL Helsinki diagnostic»). La clave nunca aparece.',
  },
  statusNoKey: {
    en: 'Fill in your Digitransit subscription key (free, portal-api.digitransit.fi) on the Configuration screen.',
    fr: 'Saisissez votre clé d’abonnement Digitransit (gratuite, portal-api.digitransit.fi) dans l’écran Configuration.',
    de: 'Trage deinen Digitransit-Abonnementschlüssel (kostenlos, portal-api.digitransit.fi) im Konfigurationsbildschirm ein.',
    es: 'Introduce tu clave de suscripción de Digitransit (gratuita, portal-api.digitransit.fi) en la pantalla Configuración.',
  },
  statusKeyRefused: {
    en: 'Digitransit refuses the subscription key: check it on portal-api.digitransit.fi (Profile tab) and save it again.',
    fr: 'Digitransit refuse la clé d’abonnement : vérifiez-la sur portal-api.digitransit.fi (onglet Profile) et enregistrez-la à nouveau.',
    de: 'Digitransit lehnt den Abonnementschlüssel ab: prüfe ihn auf portal-api.digitransit.fi (Tab Profile) und speichere ihn erneut.',
    es: 'Digitransit rechaza la clave de suscripción: compruébala en portal-api.digitransit.fi (pestaña Profile) y guárdala de nuevo.',
  },
  testKeyOk: {
    en: 'Digitransit key accepted ({region})',
    fr: 'Clé Digitransit acceptée ({region})',
    de: 'Digitransit-Schlüssel akzeptiert ({region})',
    es: 'Clave de Digitransit aceptada ({region})',
  },
  errorKey: {
    en: 'Digitransit refuses the subscription key',
    fr: 'Digitransit refuse la clé d’abonnement',
    de: 'Digitransit lehnt den Abonnementschlüssel ab',
    es: 'Digitransit rechaza la clave de suscripción',
  },
  errorNoKey: {
    en: 'no Digitransit subscription key: fill it in on the Configuration screen',
    fr: 'aucune clé d’abonnement Digitransit : saisissez-la dans l’écran Configuration',
    de: 'kein Digitransit-Abonnementschlüssel: trage ihn im Konfigurationsbildschirm ein',
    es: 'ninguna clave de suscripción de Digitransit: introdúcela en la pantalla Configuración',
  },
  ferryLineLabel: {
    en: 'Ferry {line}',
    fr: 'Ferry {line}',
    de: 'Fähre {line}',
    es: 'Ferri {line}',
  },
  ferryDeviceName: {
    en: '{brand} ferry {line}',
    fr: '{brand} ferry {line}',
    de: '{brand} Fähre {line}',
    es: '{brand} ferri {line}',
  },
  kind_accessibility: {
    en: 'Accessibility',
    fr: 'Accessibilité',
    de: 'Barrierefreiheit',
    es: 'Accesibilidad',
  },
  cancelledMark: {
    en: '(cancelled)',
    fr: '(supprimé)',
    de: '(fällt aus)',
    es: '(cancelado)',
  },
  cancelledStar: {
    en: '✕ cancelled',
    fr: '✕ supprimé',
    de: '✕ fällt aus',
    es: '✕ cancelado',
  },
  summaryCancelled: {
    en: '{line} towards {destination} at {time} from {stop} is cancelled.',
    fr: '{line} vers {destination} de {time} à {stop} est supprimé.',
    de: '{line} Richtung {destination} um {time} ab {stop} fällt aus.',
    es: '{line} hacia {destination} de las {time} en {stop} está cancelado.',
  },
  stationMark: {
    en: 'station',
    fr: 'gare',
    de: 'Bahnhof',
    es: 'estación',
  },
};

/**
 * @description Set the name of the network from the region.
 * @param {string} region - hsl, waltti, finland, varely.
 */
function setBrand(region) {
  brand = BRANDS[region] ?? DEFAULT_BRAND;
}

/**
 * @description The name of the network.
 * @returns {string} "HSL" or "Digitransit".
 */
const brandName = () => brand;

/**
 * @description The credit the data licence asks for, with the network.
 * @returns {string} "HSL · © Digitransit", or "© Digitransit" outside HSL.
 */
const creditLine = () => (brand === DEFAULT_BRAND ? CREDIT : `${brand} · ${CREDIT}`);

/**
 * @description Whether a value is a supported language.
 * @param {unknown} value - The value.
 * @returns {boolean} True for en, fr, de, es.
 */
function isLanguage(value) {
  return LANGUAGES.includes(value);
}

/**
 * @description A text in a language, its placeholders filled.
 * @param {string} key - A TEXTS key.
 * @param {string} language - The language (English when unknown).
 * @param {object} [values] - The placeholder values.
 * @returns {string} The text.
 * @example
 * t('inMinutes', 'fr', { n: 3 }); // -> 'dans 3 min'
 */
function t(key, language, values = {}) {
  const entry = TEXTS[key];
  if (!entry) {
    return key;
  }
  const template = entry[isLanguage(language) ? language : 'en'] ?? entry.en;
  const filled = { brand, credit: creditLine(), ...values };
  return template.replace(/\{(\w+)\}/g, (whole, name) =>
    filled[name] === undefined || filled[name] === null ? '' : String(filled[name]),
  );
}

/**
 * @description A text in the four languages.
 * @param {string} key - A TEXTS key.
 * @param {object|Function} [values] - The values, or `(language) => values`.
 * @returns {object} `{ en, fr, de, es }`.
 */
function all(key, values = {}) {
  return Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      t(key, language, typeof values === 'function' ? values(language) : values),
    ]),
  );
}

/**
 * @description When a passage comes, in a sentence: "in 3 min", "at 10:32".
 * @param {object} passage - The passage.
 * @param {object} options - `{ language, now, timeZone }`.
 * @returns {string} The words.
 */
function passageWhen(passage, { language, now, timeZone }) {
  const minutes = minutesLeft(passage, now);
  if (minutes >= 60) {
    return t('atTime', language, { time: formatTime(passage.at, timeZone) });
  }
  return minutes === 0
    ? t('approaching', language).toLowerCase()
    : t('inMinutes', language, { n: minutes });
}

/**
 * @description The short time of a passage, as on the screens of the stops:
 * "3 min", "10:32", "Approaching".
 * @param {object} passage - The passage.
 * @param {object} options - `{ language, now, timeZone }`.
 * @returns {string} The time.
 */
function passageShort(passage, { language, now, timeZone }) {
  const minutes = minutesLeft(passage, now);
  if (minutes >= 60) {
    return formatTime(passage.at, timeZone);
  }
  return minutes === 0 ? t('approaching', language) : t('minutesValue', language, { n: minutes });
}

/**
 * @description One line for a passage: "550 → Itäkeskus · 3 min", "(timetable)"
 * when it is not followed live, "(+4 min)" when it runs late, "(cancelled)".
 * @param {object|null} passage - The passage, null when none.
 * @param {object} options - `{ language, now, timeZone }`.
 * @returns {string} The text.
 */
function passageText(passage, options) {
  if (!passage) {
    return t('noPassage', options.language);
  }
  const head = passage.destination ? `${passage.line} → ${passage.destination}` : passage.line;
  let mark = '';
  if (passage.cancelled) {
    mark = ` ${t('cancelledMark', options.language)}`;
  } else if (!passage.realtime) {
    mark = ` ${t('scheduledMark', options.language)}`;
  } else if (passage.delay >= LATE_MINUTES) {
    mark = ` ${t('delayMark', options.language, { n: passage.delay })}`;
  }
  return `${head} · ${passageShort(passage, options)}${mark}`;
}

/**
 * @description The text key of a mode.
 * @param {{ mode: string }} line - The line.
 * @returns {string} metro, tram, train, ferry or bus.
 */
const modeKey = (line) =>
  ['metro', 'tram', 'train', 'ferry'].includes(line.mode) ? line.mode : 'bus';

/**
 * @description How a line reads: "Metro M1", "Tram 4", "Bus 550".
 * @param {{ name: string, mode: string }} line - The line.
 * @param {string} language - The language.
 * @returns {string} The label.
 */
function lineLabel(line, language) {
  return t(`${modeKey(line)}LineLabel`, language, { line: line.name });
}

/**
 * @description The name of the device of a line: "{brand} U1", "{brand} tram 18".
 * @param {{ name: string, mode: string }} line - The line.
 * @param {string} language - The language.
 * @returns {string} The name.
 */
function lineDeviceName(line, language) {
  return t(`${modeKey(line)}DeviceName`, language, { line: line.name });
}

/**
 * @description The label of a state of a line.
 * @param {string} state - unknown, normal, info, disrupted, major.
 * @param {string} language - The language.
 * @returns {string} The label.
 */
const lineStateText = (state, language) => t(`state_${state}`, language);

/**
 * @description The label of a kind of message.
 * @param {string} channel - disruption, notice, accessibility.
 * @param {string} language - The language.
 * @returns {string} The label.
 */
const kindText = (channel, language) => t(`kind_${channel}`, language);

export {
  CREDIT,
  setBrand,
  brandName,
  creditLine,
  LATE_MINUTES,
  LANGUAGES,
  TEXTS,
  isLanguage,
  t,
  all,
  passageWhen,
  passageShort,
  passageText,
  lineLabel,
  lineDeviceName,
  lineStateText,
  kindText,
};
