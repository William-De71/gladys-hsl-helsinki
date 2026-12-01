# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** for HSL, the public transport of
the Helsinki region (metro, trams, buses, commuter trains, ferries), and for
the other regions of Digitransit (Waltti cities, the whole of Finland and
Estonia, Southwest Finland): a Node.js service (Node 22+, ESM, no build step)
that runs in its own sandboxed Docker container and talks to Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
its only runtime dependency. It reads the official Digitransit routing API
(OpenTripPlanner, GraphQL, `https://api.digitransit.fi/routing/v2/<region>/gtfs/v1`),
which needs a **free subscription key** (`digitransit-subscription-key`
header, from https://portal-api.digitransit.fi): the departures of every
followed stop — three in the form, up to 7 more added with the "Add a stop"
button — in ONE query, and the alerts every 5 minutes. Data © Digitransit,
CC BY 4.0. Transport: cloud only.

**Never tried with a real key before 0.1.0** (the maintainer chose to write it
without one, on 2026-12-01). On that day, without a key, the API answered 401
"Access denied due to missing subscription key" to a POST and 404 to a GET.
Everything else comes from the public documentation of Digitransit and from
the schema of the deployed OpenTripPlanner: the queries are validated against
an extract of it (test/fixtures/digitransit-schema.graphql) and the fake API of
the tests executes them with graphql-js. The first user with a key confirms the
rest: the exact error bodies (403 of the quota, 429), the content of the
alerts, the translations.

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/widgets.test.js          # one file
DEBUG=gladys-integration-sdk npm test     # with the SDK debug logs
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
scripts/build-cover.sh                    # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh              # docs/assets/widgets.<lang>.png
node scripts/extract-schema.mjs …         # after a query changes (see the script)
node .github/scripts/release.mjs next     # the version the next release would get
```

## Architecture

```
index.js                SDK wiring only (new GladysIntegration + createApp)
src/app.js              every handler, registered before connect(); the timers
src/digitransit-api.js  GraphQL client: the queries, the key, the region, the language, answers kept 15 s, errors
src/network.js          typed stops (name, sign code, GTFS id) and lines -> places and routes, kept in /data
src/departures.js       departures query -> passages (line, mode, destination, forecast, delay, cancelled)
src/traffic.js          alerts -> messages (disruption, notice, accessibility), state of a line, messages of a stop
src/events.js           scene trigger transitions, payloads, scene action outputs
src/device.js           the stop and line devices and their states
src/widgets.js          departures and traffic dashboard widgets
src/store.js            /data/hsl-helsinki.json: resolved stops and lines, stop codes, `seen`
src/time.js             times of day (TZ of the instance)
src/config.js           configuration (key, region, data language, three stops + `added_stops`, lines, accessibility, interval, language)
src/i18n.js             runtime texts, en / fr / de / es; "HSL" or "Digitransit" (setBrand)
gladys-assistant-integration.json   manifest
docs/{en,fr,de,es}.md   user documentation, re-hosted by the store
docs/illustrations/     generated widget images (render.sh, gen.mjs, render.js)
scripts/extract-schema.mjs          the schema extract of the tests, from the full schema
test/fixtures/digitransit-schema.graphql   extract of the deployed schema (never by hand)
test/helpers/           the fake Digitransit: executes the queries on that schema
.github/scripts/release.mjs         version, changelog, bump (tested in test/)
```

## Rules

- **External ids are forever**, and so is every key users store: device and
  feature external ids (`stop:<GTFS ids slugged>_<line slug>_<direction slug>`,
  e.g. `stop:hsl-1000201_m1_vuosaari`: the GTFS id(s) of the stop or station,
  never its name; the line is the typed one without "bus", "tram", "line"…;
  `line:<short name>`, e.g. `line:m1`, `line:550`), feature `category` /
  `type` / `unit` / `min` / `max` / `step`, the keys of `config_schema`,
  `actions`, the widgets and their settings, scene triggers (fields, options,
  variables) and scene actions (fields, outputs), and the internal config keys
  `added_stops` (`[{ stop, line, direction }]`, the stop stored as its GTFS id
  when it is one place) and `last_language`. `test/structure.test.js`
  compares them to `test/fixtures/discovery.baseline.json`: never update the
  baseline to make a test pass without a documented migration.
- **Category / type pairs.** The next passage and the line status are `text` /
  `text`, the waits and the delay `duration` / `integer` in minutes (0-180),
  the counts of messages `counter-sensor` / `integer` (0-20). Without a
  passage the waits are not published (a 0 would announce a train now);
  without a forecast the delay is not published; before the alerts are read,
  the count of a stop is not published.
- **The key.** A `secret` field (`api_key`), sent only in the
  `digitransit-subscription-key` header, never in a URL, a log, the
  diagnostic, the store or an error message (`redact()`). Without a key
  nothing is asked and the status says where to get one; a refused key (401)
  is said plainly and not retried in a loop.
- **Queries.** Every query lives in `src/digitransit-api.js` and is checked
  against `test/fixtures/digitransit-schema.graphql`. After changing one, run
  `scripts/extract-schema.mjs` on the full schema of HSLdevcom/OpenTripPlanner
  (branch v2). Avoid deprecated fields, except `alerts`: it is the query the
  Digitransit documentation shows; `alertsConnection` is too recent to rely on
  in production. GraphQL errors come with HTTP 200: `data` null is a refusal,
  a null field an unknown id.
- **Politeness.** One departures query reads every followed stop (one alias
  per stop or station); an answer is kept 15 seconds; a 429 (or a 403 of the
  quota) pauses every request for 5 minutes. `should_poll` stays false: the
  integration reads on its own timer — the stops every interval (30 s to 5
  min, 1 min by default; 10 min while no stop announces anything in the next
  45 minutes), the alerts every 5 minutes. A widget or a scene action reuses a
  reading of less than a minute. Typed stops and lines are resolved once and
  kept seven days in /data (longer when the API is out of reach); the codes of
  the stop signs (a list of the whole region) only when a code is typed.
- **Stops.** A stop is a GTFS id ("HSL:1040129" a stop, "HSL:1000201" a
  station: every platform), the code on its sign ("H1234": the API no longer
  searches codes, hence the list) or a name: the station of that name, else
  every stop of that name (both sides of a street), at most 6; words fitting
  several names are ambiguous. `stops(name:)` and `stations(name:)` match the
  start of the name.
- **Times.** A departure is `serviceDay + realtimeDeparture` seconds (the
  timetable in `scheduledDeparture`): an instant, no time zone to guess. The
  alerts give RFC 3339 times with their offset: a time without an offset is
  ignored, never guessed.
- **Real time, delay, cancellations.** `realtime` says the forecast is live;
  the delay is `departureDelay`, said from 2 minutes (`LATE_MINUTES`); an
  early vehicle counts as on time. Without real time, say "(timetable)" (a
  star in the widget) and publish no delay. `realtimeState: CANCELED` is a
  cancelled trip: asked with `omitCanceled: false`, skipped by the devices,
  the reminders and the scene actions, crossed out in the widget, told once by
  `departure_cancelled`.
- **Traffic.** Three channels: `disruption` (about lines or the network),
  `notice` (about stops only, or a line at some stops) and `accessibility`
  (`ACCESSIBILITY_ISSUE`, counted on a stop only when followed). Weight:
  SEVERE or NO_SERVICE `major`, WARNING or an effect changing the journey
  `disrupted`, else `info`. On a line, a notice is `info` at most. A stop
  gets the disruptions of the lines calling there and the notices of its own
  platforms. An alert has several periods: under way in one, coming before
  the next, over after the last.
- **Events once.** `seen` (in /data) remembers the reminders and the
  cancellations fired per stop, the state and the messages (with their
  version) of each followed line and stop. The first reading is a baseline:
  nothing fires. The version of a message is its words, not `alertHash`: a
  disruption fires again only when its words change. A message of a followed
  line fires on the line, not again on a stop. A scene action or a widget
  never fires an event.
- **Data licence.** CC BY 4.0, "© Digitransit": keep the credit and the time
  of the reading visible in the widgets, and in the README, the docs and
  NOTICE.
- **The container rootfs is read-only.** Write only under `/data`.
- **Four languages.** Every user-facing text (manifest, runtime messages in
  `src/i18n.js`, `docs/*.md`, README) exists in English, French, German and
  Spanish. `test/i18n.test.js` checks it. Names of stops and destinations and
  the alerts stay as the API writes them, in the data language (en, fi, sv).
- **Widget images.** After any change to the content of a widget, run
  `docs/illustrations/render.sh` again and look at the four PNG files.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json`, the lockfile or the manifest, nor the `docker_image` tag.
  The version stays below 1.0.0 until the maintainer runs the Release workflow
  with `release-as: 1.0.0`.
- **Changelog.** Never edit CHANGELOG.md by hand, it is generated at the
  release. Write the PR title as the line the user will read.
- **Commits and PR titles** follow Conventional Commits, in English: `feat` ->
  minor, `fix` / `perf` -> patch, `!` or `BREAKING CHANGE:` -> major (minor
  below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build`
  release nothing.
- **Manifest.** Texts are objects `{ "en", "fr", "de", "es" }`; the catalog
  `description` holds 10 to 100 characters per language; the file stays under
  100 KB. `gladys_version` is `>=5.3.0` (widgets, scene triggers, catalog
  `keywords` and `countries`). Transport: `["cloud"]`. `countries`:
  `["FI", "EE"]`. No permission.
- **Forum drafts** (`.github/forum-*.md`) are never committed.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network (the fake Digitransit of
  `test/helpers/fixtures.js`); `graphql` is a dev dependency, never shipped.
