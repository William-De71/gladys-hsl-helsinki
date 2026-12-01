# Gladys HSL Helsinki

**English** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md)

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/William-De71/gladys-hsl-helsinki?sort=semver)](https://github.com/William-De71/gladys-hsl-helsinki/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-hsl-helsinki/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-hsl-helsinki/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![HSL Helsinki for Gladys Assistant](cover.jpg)

[Gladys Assistant](https://gladysassistant.com) external integration for **HSL**, the public transport of the Helsinki region, and for the rest of Finland through **Digitransit**: the next departures in real time at your stops, with their delay and the cancelled trips, and the disruptions of your lines, with scenes and dashboard widgets. It reads the official Digitransit API with your free subscription key.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community integration, not affiliated with nor endorsed by HSL (Helsinki Region Transport), Fintraffic, Waltti or the Digitransit team.

> Data © Digitransit, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

> Written from the public documentation and the GraphQL schema of the Digitransit API, without a key of its own: the queries are checked against the schema deployed by Digitransit, but the integration was not tried against the live API before its first release. Reports are welcome.

## Features

- **One device per followed stop** (three in the form, up to 7 more with the **Add a stop** button), typed by name ("Kamppi": a metro station takes every platform), by the code on its sign ("H1234") or by id ("HSL:1040129"), and filtered by **line** ("550", "M1", "4", "I", or "metro", "tram", "bus", "train", "ferry") and **direction**: next departure, wait of the next two departures, **delay** of the next one, number of disruption messages about the stop.
- **One device per followed line**: its traffic state (normal, information, disrupted, heavily disrupted) and its number of messages.
- **Real time, delay and cancellations**: the forecast when the vehicle is followed live, with its delay; the timetable otherwise (marked as such); a cancelled trip skipped by the devices and crossed out in the widget.
- **Four Digitransit regions**: HSL (Helsinki, Espoo, Vantaa…), the Waltti cities (Tampere, Turku, Oulu…), the whole of Finland and Estonia, Southwest Finland. Data in English, Finnish or Swedish.
- **Accessibility issues** (elevators), counted among the messages of the stops when you ask for it.
- **5 scene triggers**, **2 scene actions** and **2 dashboard widgets** (below).
- **Polite with the API**: one request for all the stops, answers kept 15 seconds, a pause of 5 minutes when the rate limit is reached, fewer readings at night, stops and lines looked up once and kept in `/data`.
- Configuration buttons: test the connection, find a stop, add / remove / list stops, diagnostic (never the key).
- Four languages everywhere: English, French, German, Spanish.

## How it works

![Architecture: Gladys talks to the integration container, which asks the Digitransit API with the subscription key over the internet (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[gladys-hsl-helsinki container]
  I -->|HTTPS POST GraphQL<br/>digitransit-subscription-key| A[api.digitransit.fi/routing/v2/hsl/gtfs/v1<br/>departures, alerts, stops, routes]
  I --- D[(/data<br/>stops and lines found, events seen)]
```

At start, the integration looks up what you typed — a station or stops of that name, a sign code, a GTFS id, a line by its short name — once, and keeps the answer in `/data`. It then reads **all the followed stops in one GraphQL query** (one alias per stop or station, `stoptimesWithoutPatterns` with the cancelled trips) on its own timer, and the alerts of the region every 5 minutes. Each reading is compared with the previous one to fire the scene triggers.

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant A as Digitransit API
  I->>A: stops(name) / stations(name) / routes(name), once
  I->>G: discovered devices (stops, lines)
  U->>G: creates "HSL Kamppi (M1 → Vuosaari)"
  G->>I: device-created
  loop every minute (10 min at night)
    I->>A: departures of all the followed stops (one query)
    A-->>I: forecast, timetable, delay, cancelled trips
    I->>G: states (next departure, waits, delay)
    I->>G: scene events (leaving soon, cancelled)
  end
  loop every 5 minutes
    I->>A: alerts
    A-->>I: disruptions, stop notices, accessibility
    I->>G: states of the lines, events (disrupted, back to normal, new message)
  end
  G->>I: widget-get / scene action
  I-->>G: content from the last reading (read again if older than a minute)
```

### Transport

Cloud only (`"transports": ["cloud"]`): the catalog shows the cloud badge. The integration contacts `api.digitransit.fi` only, with your key and the ids of your stops. There is no local alternative, so there is no "prefer the local connection" button.

## Devices and features

| Device                        | Feature                      | Category / type              | Values                                |
| ----------------------------- | ---------------------------- | ---------------------------- | ------------------------------------- |
| HSL \<stop\>                  | Next passage                 | `text` / `text`              | "M1 → Vuosaari · 3 min (+4 min)"      |
| HSL \<stop\>                  | Wait, wait for the following | `duration` / `integer`       | 0 … 180 min                           |
| HSL \<stop\>                  | Delay of the next passage    | `duration` / `integer`       | 0 … 180 min                           |
| HSL \<stop\>                  | Traffic messages of the stop | `counter-sensor` / `integer` | 0 … 20                                |
| HSL metro M1, tram 4, bus 550 | Traffic                      | `text` / `text`              | "Disrupted: Bus 550, diversion route" |
| HSL metro M1, tram 4, bus 550 | Traffic messages             | `counter-sensor` / `integer` | 0 … 20                                |

Outside the Helsinki region, the devices are called "Digitransit …". At night, without any departure, the waits keep their last value (a 0 would announce a train now). The delay is published only for a departure followed live. A cancelled trip is never the next departure.

## Scene triggers, actions and widgets

![The two widgets: the next departures at Kamppi and the traffic of the followed lines (generated illustration, not a screenshot)](docs/assets/widgets.en.png)

**Scene triggers** (once per transition; the first reading is a reference and fires nothing):

- **Departure soon**: a vehicle at a followed stop leaves in 2, 3, 5, 10, 15 or 20 minutes. Filters: stop, minutes. Variables: line, destination, time, real time, delay, summary.
- **Departure cancelled**: a trip from a followed stop leaving in the next 90 minutes is cancelled in real time. Filter: stop.
- **Line disrupted**: a followed line becomes disrupted or heavily disrupted. Filter: line.
- **Back to normal**: a followed line that was disrupted is back to normal. Filter: line.
- **New traffic message**: a new message about a followed line or stop — a disruption, a stop notice, an accessibility issue when followed; a disruption whose text changes fires again. Filters: line or stop, kind.

**Scene actions**: **next departures** of a stop (line, destination, wait, time, real time or not, delay, the following one, a sentence) and **traffic of a line** (state, disrupted or not, number of messages, latest message, a sentence).

**Widgets**: **Departures** (a followed stop, several in one list, or any stop typed in the settings) and **HSL traffic** (the followed lines, the lines typed, or the lines of the followed stops; the metro when nothing is followed).

Examples:

- When **the M1 towards Vuosaari leaves Kamppi in 5 minutes** → light the hall lamp in green.
- When **your 7:42 bus is cancelled** → send `{{triggerEvent.data.summary}}` to your phone.
- Every weekday at 7:30 → **read the next departures** of your stop and have the `summary` spoken by the kitchen speaker.

## Requirements

- Gladys Assistant **5.3.0** or later (widgets and scene triggers of external integrations, catalog keywords and countries of Gladys 5.3). Older instances cannot install the integration.
- Internet access from the Gladys server.
- A free **Digitransit subscription key**: an account on the [Digitransit API portal](https://portal-api.digitransit.fi/), a subscription to the **Developer** product, then the primary key of the **Profile** tab ([details](https://digitransit.fi/en/developers/api-registration/)).

## Installation

- **From the store** of Gladys (Integrations → External integrations), in one click, once indexed.
- **From the repository URL**: `https://github.com/William-De71/gladys-hsl-helsinki`.
- **Developer mode**: build the image locally (`docker build -t gladys-hsl-helsinki .`) and install it from Gladys.

## Configuration

| Field                       | Description                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------- |
| Subscription key            | Your Digitransit key (secret, never logged).                                           |
| Region                      | HSL (default), Waltti cities, Finland and Estonia, Southwest Finland.                  |
| Language of the data        | English (default), Finnish, Swedish: stop names and disruption messages.               |
| Stop (1 to 3)               | A name ("Kamppi", "Ooppera"), a sign code ("H1234") or an id ("HSL:1040129").          |
| Line                        | "550", "M1", "4", "I", or "metro", "tram", "bus", "train", "ferry". Empty: every line. |
| Direction                   | Words of the destination: "Itäkeskus", "Itäkeskus \| Vuosaari". Empty: both.           |
| Followed lines              | "550, M1, 4, I" (up to 10): one device per line with its traffic.                      |
| Follow accessibility issues | Counts the accessibility issues among the messages of the stops. Off by default.       |
| Reading of the stops        | 30 s, 1 min (default), 2 min or 5 min; 10 min at night.                                |
| Language of the texts       | Device names, scene summaries and outputs.                                             |

Buttons: **Test the connection** (the key, the stops, the alerts), **Find a stop** (by name or code, with the ids), **Add a stop**, **Remove a stop**, **List the stops** (the stops beyond the three of the form, kept in the Gladys configuration) and **Diagnostic** (writes the stops, lines, last departures, messages, errors and requests to the Logs tab, never the key).

## Usage

1. Get a Digitransit key, enter it with one to three stops — more with **Add a stop** — (with their line and direction if you wish) and the lines to follow, then save.
2. In the **Discover** tab, create the "HSL …" devices.
3. Add the **Departures** and **HSL traffic** widgets to a dashboard, and build scenes with the triggers above.

## Development

```bash
npm install
npm test                       # node --test, never touches the network
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node scripts/extract-schema.mjs schema.graphqls src/digitransit-api.js test/fixtures/digitransit-schema.graphql
node .github/scripts/release.mjs next
```

Locally, the SDK reads `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` and `GLADYS_INTEGRATION_SELECTOR`; `DIGITRANSIT_API_URL` points the integration to another root (a mock); `DEBUG=gladys-integration-sdk` shows the SDK logs and checks every widget content. The tests run a fake Digitransit that **executes every query with graphql-js** against an extract of the schema deployed by Digitransit (`test/fixtures/digitransit-schema.graphql`, regenerated by `scripts/extract-schema.mjs`): a field or an argument the real API would refuse fails the tests. The rules of the project are in [CLAUDE.md](CLAUDE.md).

## Release process

![Release pipeline (illustration)](docs/assets/release-pipeline.svg)

Every merge on `main` runs the CI, then computes the version from the [Conventional Commits](https://www.conventionalcommits.org/) since the last tag: `feat` → minor, `fix` / `perf` → patch, `!` or `BREAKING CHANGE` → major (a minor below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` alone publish nothing. The changelog section is generated, the tag pushed, the multi-architecture image built, then `main` receives the release commit, the GitHub Release is created and a last job checks the public image, the store validator and the topic.

- The pull request title becomes the squash commit, then the changelog line: write it in English, for the user (`pr-title.yml` checks it). Never edit `CHANGELOG.md` by hand.
- 1.0.0 is a decision: Actions → Release → Run workflow with `release-as: 1.0.0`. `dry-run` shows the version and the notes without publishing.
- **Protected branch**: rulesets require a pull request on `main` and lock the `v*` tags; only the maintainer and deploy keys get through. The release pushes with the deploy key of the `release` environment (secret `RELEASE_DEPLOY_KEY`, `main` only): a run from another branch never gets it. `build.yml` and `github-release.yml` do not start on a tag: the release calls them, or run them by hand (Actions → Run workflow, with `version` for the image) to finish a release.
- After the first release, make the `ghcr.io` package public (Package settings → Change visibility), or Gladys cannot pull it.

## Troubleshooting

See [docs/en.md](docs/en.md#troubleshooting). Report issues with the versions of Gladys and of the integration, the region, the stop or line concerned, and the lines of the **Diagnostic** button.

## Contributing

Issues and pull requests are welcome. Run `npm run format:check && npm run lint && npm test` before opening a pull request, and keep every external id and stored key unchanged (see [CLAUDE.md](CLAUDE.md)). A change to a query must keep passing the schema check.

## Security

See [SECURITY.md](SECURITY.md): report vulnerabilities privately. The only secret is your Digitransit key: kept by Gladys, sent only in the `digitransit-subscription-key` header to `api.digitransit.fi`, never written to the logs, the diagnostic or `/data`. The container runs read-only, as a non-root user.

## Screenshots to come

The images above are illustrations, not screenshots. Real screenshots will go in `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## License

[Apache License 2.0](LICENSE) — see also [NOTICE](NOTICE). The departures, the disruptions, the stops and the lines come from the Digitransit API under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — © Digitransit: the widgets show the source and the time of each reading. Thanks to the Gladys documentation and SDK, and to HSL, Fintraffic and Waltti for the Digitransit platform.
