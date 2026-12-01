# Gladys HSL Helsinki

[English](README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md)

[![Lizenz: Apache-2.0](https://img.shields.io/badge/Lizenz-Apache--2.0-blue.svg)](LICENSE)
[![Neueste Version](https://img.shields.io/github/v/release/William-De71/gladys-hsl-helsinki?sort=semver)](https://github.com/William-De71/gladys-hsl-helsinki/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-hsl-helsinki/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-hsl-helsinki/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![HSL Helsinki für Gladys Assistant](cover.jpg)

Externe [Gladys Assistant](https://gladysassistant.com)-Integration für **HSL**, den Nahverkehr der Region Helsinki, und über **Digitransit** für das übrige Finnland: die nächsten Abfahrten in Echtzeit an deinen Haltestellen, mit Verspätung und ausgefallenen Fahrten, und die Störungen deiner Linien, mit Szenen und Dashboard-Widgets. Sie liest die offizielle Digitransit-API mit deinem kostenlosen Abonnementschlüssel.

Benutzerdokumentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community-Integration, weder verbunden mit noch unterstützt von HSL (Helsinki Region Transport), Fintraffic, Waltti oder dem Digitransit-Team.

> Daten © Digitransit, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

> Geschrieben nach der öffentlichen Dokumentation und dem GraphQL-Schema der Digitransit-API, ohne eigenen Testschlüssel: Die Abfragen werden gegen das von Digitransit eingesetzte Schema geprüft, die Integration wurde vor ihrer ersten Version aber nicht gegen die echte API getestet. Rückmeldungen sind willkommen.

## Funktionen

- **Ein Gerät pro verfolgter Haltestelle** (drei im Formular, bis zu 7 weitere über **Haltestelle hinzufügen**), eingegeben per Name („Kamppi“: eine Metrostation umfasst alle Steige), per Code auf dem Schild („H1234“) oder per Kennung („HSL:1040129“), gefiltert nach **Linie** („550“, „M1“, „4“, „I“ oder „metro“, „tram“, „bus“, „train“, „ferry“) und **Richtung**: nächste Abfahrt, Wartezeit der nächsten zwei Abfahrten, **Verspätung** der nächsten, Zahl der Störungsmeldungen zur Haltestelle.
- **Ein Gerät pro verfolgter Linie**: ihr Verkehrszustand (normal, Information, gestört, stark gestört) und die Zahl ihrer Meldungen.
- **Echtzeit, Verspätung und Ausfälle**: die Prognose, wenn das Fahrzeug live verfolgt wird, mit Verspätung; sonst der Fahrplan (so gekennzeichnet); eine ausgefallene Fahrt wird von den Geräten übersprungen und im Widget durchgekreuzt.
- **Vier Digitransit-Regionen**: HSL (Helsinki, Espoo, Vantaa …), die Waltti-Städte (Tampere, Turku, Oulu …), ganz Finnland und Estland, Südwestfinnland. Daten auf Englisch, Finnisch oder Schwedisch.
- **Probleme der Barrierefreiheit** (Aufzüge), auf Wunsch zu den Meldungen der Haltestellen gezählt.
- **5 Szenen-Auslöser**, **2 Szenen-Aktionen** und **2 Dashboard-Widgets** (siehe unten).
- **Schonend für die API**: eine Anfrage für alle Haltestellen, Antworten 15 Sekunden gespeichert, 5 Minuten Pause bei erreichtem Anfragelimit, nachts seltener, Haltestellen und Linien einmal nachgeschlagen und in `/data` gespeichert.
- Konfigurationsschaltflächen: Verbindung testen, Haltestelle suchen, Haltestellen hinzufügen / entfernen / auflisten, Diagnose (nie der Schlüssel).
- Vier Sprachen überall: Englisch, Französisch, Deutsch, Spanisch.

## Funktionsweise

![Architektur: Gladys spricht mit dem Container der Integration, der die Digitransit-API mit dem Abonnementschlüssel über das Internet abfragt (Illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[Container gladys-hsl-helsinki]
  I -->|HTTPS POST GraphQL<br/>digitransit-subscription-key| A[api.digitransit.fi/routing/v2/hsl/gtfs/v1<br/>Abfahrten, Meldungen, Haltestellen, Linien]
  I --- D[(/data<br/>gefundene Haltestellen und Linien, gesehene Ereignisse)]
```

Beim Start schlägt die Integration nach, was du eingegeben hast — einen Bahnhof oder Haltestellen dieses Namens, einen Schildcode, eine GTFS-Kennung, eine Linie nach ihrem Kurznamen —, einmal, und speichert die Antwort in `/data`. Dann liest sie **alle verfolgten Haltestellen in einer GraphQL-Abfrage** (ein Alias pro Haltestelle oder Bahnhof, `stoptimesWithoutPatterns` mit den ausgefallenen Fahrten) nach eigenem Takt, und die Meldungen der Region alle 5 Minuten. Jede Abfrage wird mit der vorigen verglichen, um die Szenen-Auslöser zu feuern.

```mermaid
sequenceDiagram
  participant U as Benutzer
  participant G as Gladys
  participant I as Integration
  participant A as Digitransit-API
  I->>A: stops(name) / stations(name) / routes(name), einmal
  I->>G: entdeckte Geräte (Haltestellen, Linien)
  U->>G: erstellt „HSL Kamppi (M1 → Vuosaari)“
  G->>I: device-created
  loop jede Minute (nachts 10 Min.)
    I->>A: Abfahrten aller verfolgten Haltestellen (eine Abfrage)
    A-->>I: Prognose, Fahrplan, Verspätung, Ausfälle
    I->>G: Zustände (nächste Abfahrt, Wartezeiten, Verspätung)
    I->>G: Szenen-Ereignisse (Abfahrt bald, fällt aus)
  end
  loop alle 5 Minuten
    I->>A: alerts
    A-->>I: Störungen, Haltestellenhinweise, Barrierefreiheit
    I->>G: Zustände der Linien, Ereignisse (gestört, wieder normal, neue Meldung)
  end
  G->>I: widget-get / Szenen-Aktion
  I-->>G: Inhalt der letzten Abfrage (neu gelesen, wenn älter als eine Minute)
```

### Transport

Nur Cloud (`"transports": ["cloud"]`): Der Katalog zeigt das Cloud-Abzeichen. Die Integration kontaktiert nur `api.digitransit.fi`, mit deinem Schlüssel und den Kennungen deiner Haltestellen. Es gibt keine lokale Alternative, daher keine Schaltfläche „lokale Verbindung bevorzugen“.

## Geräte und Funktionen

| Gerät                                | Funktion                           | Kategorie / Typ              | Werte                               |
| ------------------------------------ | ---------------------------------- | ---------------------------- | ----------------------------------- |
| HSL \<Haltestelle\>                  | Nächste Abfahrt                    | `text` / `text`              | „M1 → Vuosaari · 3 Min. (+4 Min.)“  |
| HSL \<Haltestelle\>                  | Wartezeit, Wartezeit der folgenden | `duration` / `integer`       | 0 … 180 Min.                        |
| HSL \<Haltestelle\>                  | Verspätung der nächsten Abfahrt    | `duration` / `integer`       | 0 … 180 Min.                        |
| HSL \<Haltestelle\>                  | Verkehrsmeldungen der Haltestelle  | `counter-sensor` / `integer` | 0 … 20                              |
| HSL Metro M1, Straßenbahn 4, Bus 550 | Verkehr                            | `text` / `text`              | „Gestört: Bus 550, diversion route“ |
| HSL Metro M1, Straßenbahn 4, Bus 550 | Verkehrsmeldungen                  | `counter-sensor` / `integer` | 0 … 20                              |

Außerhalb der Region Helsinki heißen die Geräte „Digitransit …“. Nachts, ohne Abfahrt, behalten die Wartezeiten ihren letzten Wert (eine 0 würde einen Zug jetzt ankündigen). Die Verspätung wird nur für eine live verfolgte Abfahrt veröffentlicht. Eine ausgefallene Fahrt ist nie die nächste Abfahrt.

## Szenen-Auslöser, Aktionen und Widgets

![Die beiden Widgets: die nächsten Abfahrten in Kamppi und die Verkehrslage der verfolgten Linien (generierte Illustration, kein Bildschirmfoto)](docs/assets/widgets.de.png)

**Szenen-Auslöser** (einmal pro Übergang; die erste Abfrage ist der Ausgangsstand und löst nichts aus):

- **Abfahrt bald**: ein Fahrzeug an einer verfolgten Haltestelle fährt in 2, 3, 5, 10, 15 oder 20 Minuten ab. Filter: Haltestelle, Minuten. Variablen: Linie, Ziel, Uhrzeit, Echtzeit, Verspätung, Zusammenfassung.
- **Abfahrt fällt aus**: eine Fahrt ab einer verfolgten Haltestelle in den nächsten 90 Minuten fällt laut Echtzeitdaten aus. Filter: Haltestelle.
- **Linie gestört**: eine verfolgte Linie wird gestört oder stark gestört. Filter: Linie.
- **Wieder normal**: eine verfolgte Linie, die gestört war, ist wieder normal. Filter: Linie.
- **Neue Verkehrsmeldung**: eine neue Meldung zu einer verfolgten Linie oder Haltestelle — eine Störung, ein Haltestellenhinweis, ein Problem der Barrierefreiheit, wenn verfolgt; eine Störung mit geändertem Text löst erneut aus. Filter: Linie oder Haltestelle, Art.

**Szenen-Aktionen**: **nächste Abfahrten** einer Haltestelle (Linie, Ziel, Wartezeit, Uhrzeit, Echtzeit oder nicht, Verspätung, die folgende, ein Satz) und **Verkehrslage einer Linie** (Zustand, gestört oder nicht, Zahl der Meldungen, letzte Meldung, ein Satz).

**Widgets**: **Abfahrten** (eine verfolgte Haltestelle, mehrere in einer Liste oder eine beliebige in den Einstellungen eingegebene) und **HSL-Verkehrslage** (die verfolgten Linien, die eingegebenen oder die Linien der verfolgten Haltestellen; die Metro, wenn nichts verfolgt wird).

Beispiele:

- Wenn **die M1 Richtung Vuosaari in 5 Minuten in Kamppi abfährt** → die Flurlampe grün schalten.
- Wenn **dein Bus um 7:42 ausfällt** → `{{triggerEvent.data.summary}}` an dein Handy senden.
- Jeden Werktag um 7:30 → **die nächsten Abfahrten** deiner Haltestelle lesen und die `summary` vom Küchenlautsprecher sprechen lassen.

## Voraussetzungen

- Gladys Assistant **5.3.0** oder neuer (Widgets und Szenen-Auslöser externer Integrationen, Katalog-Stichwörter und -Länder von Gladys 5.3). Ältere Instanzen können die Integration nicht installieren.
- Internetzugang vom Gladys-Server.
- Ein kostenloser **Digitransit-Abonnementschlüssel**: ein Konto im [Digitransit-API-Portal](https://portal-api.digitransit.fi/), ein Abonnement des Produkts **Developer**, dann der Primärschlüssel aus dem Tab **Profile** ([Details](https://digitransit.fi/en/developers/api-registration/)).

## Installation

- **Aus dem Store** von Gladys (Integrationen → Externe Integrationen), mit einem Klick, sobald indexiert.
- **Über die Repository-URL**: `https://github.com/William-De71/gladys-hsl-helsinki`.
- **Entwicklermodus**: das Image lokal bauen (`docker build -t gladys-hsl-helsinki .`) und in Gladys installieren.

## Konfiguration

| Feld                       | Beschreibung                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| Abonnementschlüssel        | Dein Digitransit-Schlüssel (geheim, nie in den Protokollen).                                |
| Region                     | HSL (Standard), Waltti-Städte, Finnland und Estland, Südwestfinnland.                       |
| Sprache der Daten          | Englisch (Standard), Finnisch, Schwedisch: Haltestellennamen und Störungsmeldungen.         |
| Haltestelle (1 bis 3)      | Ein Name („Kamppi“, „Ooppera“), ein Schildcode („H1234“) oder eine Kennung („HSL:1040129“). |
| Linie                      | „550“, „M1“, „4“, „I“ oder „metro“, „tram“, „bus“, „train“, „ferry“. Leer: alle Linien.     |
| Richtung                   | Wörter des Ziels: „Itäkeskus“, „Itäkeskus \| Vuosaari“. Leer: beide.                        |
| Verfolgte Linien           | „550, M1, 4, I“ (bis zu 10): ein Gerät pro Linie mit ihrer Verkehrslage.                    |
| Barrierefreiheit verfolgen | Zählt Probleme der Barrierefreiheit zu den Meldungen der Haltestellen. Standardmäßig aus.   |
| Abfrage der Haltestellen   | 30 s, 1 Min. (Standard), 2 Min. oder 5 Min.; nachts 10 Min.                                 |
| Sprache der Texte          | Gerätenamen, Zusammenfassungen und Ausgaben der Szenen.                                     |

Schaltflächen: **Verbindung testen** (Schlüssel, Haltestellen, Meldungen), **Haltestelle suchen** (nach Name oder Code, mit den Kennungen), **Haltestelle hinzufügen**, **Haltestelle entfernen**, **Haltestellen auflisten** (die Haltestellen über die drei des Formulars hinaus, in der Gladys-Konfiguration gespeichert) und **Diagnose** (schreibt Haltestellen, Linien, letzte Abfahrten, Meldungen, Fehler und Anfragen in den Tab Protokolle, nie den Schlüssel).

## Verwendung

1. Besorge einen Digitransit-Schlüssel, trage ihn mit einer bis drei Haltestellen ein — mehr über **Haltestelle hinzufügen** — (auf Wunsch mit Linie und Richtung) sowie die zu verfolgenden Linien, dann speichern.
2. Erstelle im Tab **Entdecken** die Geräte „HSL …“.
3. Füge die Widgets **Abfahrten** und **HSL-Verkehrslage** einem Dashboard hinzu und baue Szenen mit den obigen Auslösern.

## Entwicklung

```bash
npm install
npm test                       # node --test, berührt nie das Netzwerk
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg aus docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<Sprache>.png
node scripts/extract-schema.mjs schema.graphqls src/digitransit-api.js test/fixtures/digitransit-schema.graphql
node .github/scripts/release.mjs next
```

Lokal liest das SDK `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` und `GLADYS_INTEGRATION_SELECTOR`; `DIGITRANSIT_API_URL` lenkt die Integration auf eine andere Wurzel (eine Attrappe); `DEBUG=gladys-integration-sdk` zeigt die SDK-Protokolle und prüft jeden Widget-Inhalt. Die Tests betreiben ein falsches Digitransit, das **jede Abfrage mit graphql-js** gegen einen Auszug des von Digitransit eingesetzten Schemas **ausführt** (`test/fixtures/digitransit-schema.graphql`, erzeugt von `scripts/extract-schema.mjs`): Ein Feld oder Argument, das die echte API ablehnen würde, lässt die Tests scheitern. Die Regeln des Projekts stehen in [CLAUDE.md](CLAUDE.md).

## Release-Prozess

![Release-Pipeline (Illustration)](docs/assets/release-pipeline.svg)

Jeder Merge auf `main` startet die CI und berechnet dann die Version aus den [Conventional Commits](https://www.conventionalcommits.org/) seit dem letzten Tag: `feat` → Minor, `fix` / `perf` → Patch, `!` oder `BREAKING CHANGE` → Major (unter 1.0.0 ein Minor); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` allein veröffentlichen nichts. Der Changelog-Abschnitt wird erzeugt, das Tag gepusht, das Multi-Architektur-Image gebaut, dann erhält `main` den Release-Commit, die GitHub Release wird erstellt und ein letzter Job prüft das öffentliche Image, den Store-Validator und das Topic.

- Der Titel des Pull Requests wird zum Squash-Commit und dann zur Changelog-Zeile: auf Englisch, für den Nutzer schreiben (`pr-title.yml` prüft ihn). `CHANGELOG.md` nie von Hand bearbeiten.
- 1.0.0 ist eine Entscheidung: Actions → Release → Run workflow mit `release-as: 1.0.0`. `dry-run` zeigt Version und Notizen, ohne zu veröffentlichen.
- **Geschützter Branch**: Rulesets verlangen einen Pull Request auf `main` und sperren die Tags `v*`; nur der Maintainer und Deploy Keys kommen durch. Die Release pusht mit dem Deploy Key der Umgebung `release` (Secret `RELEASE_DEPLOY_KEY`, nur `main`): Ein Lauf von einem anderen Branch erhält ihn nie. `build.yml` und `github-release.yml` starten nicht bei einem Tag: Die Release ruft sie auf, oder du startest sie von Hand (Actions → Run workflow, mit `version` für das Image), um eine Release abzuschließen.
- Nach der ersten Release das Paket `ghcr.io` öffentlich machen (Package settings → Change visibility), sonst kann Gladys es nicht laden.

## Fehlerbehebung

Siehe [docs/de.md](docs/de.md#fehlerbehebung). Melde Probleme mit den Versionen von Gladys und der Integration, der Region, der betroffenen Haltestelle oder Linie und den Zeilen der Schaltfläche **Diagnose**.

## Mitwirken

Issues und Pull Requests sind willkommen. Führe `npm run format:check && npm run lint && npm test` aus, bevor du einen Pull Request öffnest, und lass alle externen Kennungen und gespeicherten Schlüssel unverändert (siehe [CLAUDE.md](CLAUDE.md)). Eine geänderte Abfrage muss die Schemaprüfung weiter bestehen.

## Sicherheit

Siehe [SECURITY.md](SECURITY.md): Schwachstellen bitte privat melden. Das einzige Geheimnis ist dein Digitransit-Schlüssel: von Gladys aufbewahrt, nur im Header `digitransit-subscription-key` an `api.digitransit.fi` gesendet, nie in die Protokolle, die Diagnose oder `/data` geschrieben. Der Container läuft schreibgeschützt, als Benutzer ohne Root-Rechte.

## Kommende Screenshots

Die Bilder oben sind Illustrationen, keine Bildschirmfotos. Echte Screenshots kommen nach `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Lizenz

[Apache License 2.0](LICENSE) — siehe auch [NOTICE](NOTICE). Die Abfahrten, Störungen, Haltestellen und Linien stammen aus der Digitransit-API unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — © Digitransit: Die Widgets zeigen die Quelle und die Uhrzeit jeder Abfrage. Danke an die Dokumentation und das SDK von Gladys sowie an HSL, Fintraffic und Waltti für die Digitransit-Plattform.
