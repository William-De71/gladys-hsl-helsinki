// Builds the widget contents of the illustrations with the integration's own
// code: node gen.mjs <repo> <out.json> (run by render.sh)
//
// The two widgets on a Tuesday morning at Kamppi: departures and alerts in the
// shape of the Digitransit API (test/helpers/fixtures.js, made up from its
// documentation) go through the real parsers (src/departures.js,
// src/traffic.js) and the real widget builders (src/widgets.js). The alerts
// stay in English, the default language of the data.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [repo, out] = process.argv.slice(2);
const load = (path) => import(pathToFileURL(`${repo}/${path}`).href);
const { buildDeparturesWidget, buildTrafficWidget } = await load('src/widgets.js');
const { passagesOfPlace } = await load('src/departures.js');
const { parseTraffic, lineTraffic } = await load('src/traffic.js');
const { LANGUAGES, setBrand } = await load('src/i18n.js');
const { NOW, TZ, ROUTES, departure, alert, route } = await load('test/helpers/fixtures.js');
const manifest = JSON.parse(readFileSync(`${repo}/gladys-assistant-integration.json`, 'utf8'));

setBrand('hsl');
const platform = (gtfsId, platformCode, departures) => ({
  gtfsId,
  name: 'Kamppi',
  platformCode,
  vehicleMode: 'SUBWAY',
  stoptimesWithoutPatterns: departures.map((entry) => ({
    ...entry,
    stop: { gtfsId, platformCode },
    trip: {
      gtfsId: `${ROUTES[entry.line].gtfsId}_${entry.scheduledDeparture}`,
      route: ROUTES[entry.line],
    },
  })),
});
const passages = [
  ...passagesOfPlace(
    platform('HSL:1040601', '1', [
      departure('M1', 'Vuosaari', 3, { delay: 1 }),
      departure('M2', 'Mellunmäki', 6, { delay: 3 }),
      departure('M1', 'Vuosaari', 9),
      departure('M2', 'Mellunmäki', 14, { state: 'CANCELED' }),
      departure('M1', 'Vuosaari', 15),
    ]),
  ),
  ...passagesOfPlace(
    platform('HSL:1040602', '2', [
      departure('M1', 'Kivenlahti', 4),
      departure('M2', 'Tapiola', 8),
      departure('M1', 'Kivenlahti', 12, { realtime: false }),
    ]),
  ),
].sort((a, b) => a.at - b.at);

const traffic = parseTraffic({
  alerts: [
    alert({
      id: 'detour-550',
      header: 'Bus 550, diversion route',
      description:
        'Bus 550, diversion route between Itäkeskus and Viikki due to road works. Estimated duration 10:10 - 11:30.',
      entities: [route('550')],
    }),
    alert({
      id: 'accident-4',
      header: 'Tram 4: no service between Töölö and Munkkiniemi',
      description:
        'Tram 4 does not run between Töölö and Munkkiniemi due to an accident. Use bus 14.',
      severity: 'SEVERE',
      effect: 'NO_SERVICE',
      start: -15,
      end: 45,
      entities: [route('4')],
    }),
    alert({
      id: 'works-m2',
      header: 'Metro M2: no service between Itäkeskus and Mellunmäki tomorrow morning',
      severity: 'SEVERE',
      effect: 'NO_SERVICE',
      start: 60 * 20,
      end: 60 * 24,
      entities: [route('M2')],
    }),
  ],
});
const followed = [
  { id: 'M1', name: 'M1', mode: 'metro', routeIds: ['HSL:31M1'] },
  { id: 'M2', name: 'M2', mode: 'metro', routeIds: ['HSL:31M2'] },
  { id: '550', name: '550', mode: 'bus', routeIds: ['HSL:2550'] },
  { id: '4', name: '4', mode: 'tram', routeIds: ['HSL:1004'] },
];

const contents = {};
for (const language of LANGUAGES) {
  contents[language] = {
    departures: buildDeparturesWidget({
      title: 'Kamppi',
      passages,
      readAt: NOW,
      count: 6,
      language,
      now: NOW,
      timeZone: TZ,
    }),
    traffic: buildTrafficWidget({
      lines: followed.map((line) => ({ line, traffic: lineTraffic(traffic, line, NOW) })),
      readAt: NOW,
      language,
      now: NOW,
      timeZone: TZ,
    }),
  };
}
const widgets = Object.fromEntries(
  manifest.widgets.map((w) => [w.key, { icon: w.icon, label: w.label }]),
);
writeFileSync(out, JSON.stringify({ now: NOW, widgets, contents }));
