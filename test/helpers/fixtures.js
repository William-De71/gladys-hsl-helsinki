// A fake Digitransit for the tests, served through the `fetch` option of the
// integration.
//
// It EXECUTES every GraphQL query it receives with graphql-js against the
// extract of the schema deployed by Digitransit
// (test/fixtures/digitransit-schema.graphql): a query that the real API would
// refuse (an unknown field, a wrong argument, a missing variable) fails here
// too. The data is a small Helsinki made up from the documentation of the API
// (ids, codes and names in the format of HSL): not a recording of the real
// API, which was never called with a key while writing the integration.
//
// Like the real API: POST only, the key in the `digitransit-subscription-key`
// header (401 without it), `{ data, errors }` answers. Tests never touch the
// network.

import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSchema, graphql } from 'graphql';

// 2026-12-01 10:30:00 in Helsinki: the time of the answers.
const NOW = Date.parse('2026-12-01T08:30:00Z');
const TZ = 'Europe/Helsinki';
const API_URL = 'https://api.digitransit.fi/routing/v2';
const KEY = 'test-subscription-key-0123';
// The service day of the departures: midnight in Helsinki, in Unix seconds.
const SERVICE_DAY = Date.parse('2026-11-30T22:00:00Z') / 1000;
const NOW_SECONDS = (NOW / 1000 - SERVICE_DAY) | 0;

const SCHEMA = buildSchema(
  readFileSync(new URL('../fixtures/digitransit-schema.graphql', import.meta.url), 'utf8'),
);

const clone = (value) => JSON.parse(JSON.stringify(value));
const silent = { info() {}, warn() {}, error() {}, debug() {} };

/**
 * @description A temporary path for the file kept in /data.
 * @returns {string} The path (its directory exists, the file does not).
 */
const storePath = () => join(mkdtempSync(join(tmpdir(), 'hsl-helsinki-')), 'hsl-helsinki.json');

const ROUTES = {
  M1: {
    gtfsId: 'HSL:31M1',
    shortName: 'M1',
    longName: 'Kivenlahti - Vuosaari',
    mode: 'SUBWAY',
    type: 1,
    color: 'FF6319',
  },
  M2: {
    gtfsId: 'HSL:31M2',
    shortName: 'M2',
    longName: 'Tapiola - Mellunmäki',
    mode: 'SUBWAY',
    type: 1,
    color: 'FF6319',
  },
  4: {
    gtfsId: 'HSL:1004',
    shortName: '4',
    longName: 'Munkkiniemi - Katajanokka',
    mode: 'TRAM',
    type: 0,
    color: '00985F',
  },
  10: {
    gtfsId: 'HSL:1010',
    shortName: '10',
    longName: 'Kirurgi - Pikku Huopalahti',
    mode: 'TRAM',
    type: 0,
    color: '00985F',
  },
  21: {
    gtfsId: 'HSL:1021',
    shortName: '21',
    longName: 'Kamppi - Lauttasaari',
    mode: 'BUS',
    type: 3,
    color: '007AC9',
  },
  550: {
    gtfsId: 'HSL:2550',
    shortName: '550',
    longName: 'Itäkeskus - Westendinasema',
    mode: 'BUS',
    type: 3,
    color: '007AC9',
  },
  // A night bus of another number starting the same way.
  '550N': {
    gtfsId: 'HSL:2550N',
    shortName: '550N',
    longName: 'Itäkeskus - Westendinasema',
    mode: 'BUS',
    type: 3,
    color: '007AC9',
  },
};

/**
 * @description A departure of a stop.
 * @param {string} line - A key of ROUTES.
 * @param {string} headsign - The destination.
 * @param {number} minutes - Minutes after NOW of its forecast.
 * @param {object} [options] - `{ delay, realtime, state, platform }`: minutes
 * behind the timetable, followed live or not, real-time state.
 * @returns {object} The departure (`stop` filled by the place).
 */
function departure(line, headsign, minutes, { delay = 0, realtime = true, state } = {}) {
  const forecast = NOW_SECONDS + minutes * 60;
  const scheduled = forecast - delay * 60;
  return {
    scheduledDeparture: scheduled,
    realtimeDeparture: realtime ? forecast : scheduled,
    departureDelay: realtime ? delay * 60 : 0,
    realtime,
    realtimeState: state ?? (realtime ? 'UPDATED' : 'SCHEDULED'),
    serviceDay: SERVICE_DAY,
    headsign,
    line,
  };
}

// The stops of the small Helsinki. Kamppi: a metro station (two platforms)
// and a bus stop of the same name. Ooppera: two stops of one name (both
// directions of the trams 4 and 10). A Kamppi bus stop: the 21.
const PLACES = [
  {
    gtfsId: 'HSL:1040601',
    name: 'Kamppi',
    code: 'H0064',
    platformCode: '1',
    vehicleMode: 'SUBWAY',
    parent: 'HSL:1000201',
    departures: [
      departure('M1', 'Vuosaari', 3, { delay: 1 }),
      departure('M2', 'Mellunmäki', 6, { delay: 4 }),
      departure('M1', 'Vuosaari', 9),
    ],
  },
  {
    gtfsId: 'HSL:1040602',
    name: 'Kamppi',
    code: 'H0065',
    platformCode: '2',
    vehicleMode: 'SUBWAY',
    parent: 'HSL:1000201',
    departures: [departure('M1', 'Kivenlahti', 4), departure('M2', 'Tapiola', 8)],
  },
  {
    gtfsId: 'HSL:1040283',
    name: 'Kampin terminaali',
    code: 'H1250',
    platformCode: null,
    vehicleMode: 'BUS',
    parent: null,
    departures: [departure('21', 'Lauttasaari', 2)],
  },
  {
    gtfsId: 'HSL:1130446',
    name: 'Ooppera',
    code: 'H0113',
    platformCode: null,
    vehicleMode: 'TRAM',
    parent: null,
    departures: [
      departure('4', 'Katajanokka', 7),
      departure('10', 'Kirurgi', 10, { realtime: false }),
    ],
  },
  {
    gtfsId: 'HSL:1130447',
    name: 'Ooppera',
    code: 'H0114',
    platformCode: null,
    vehicleMode: 'TRAM',
    parent: null,
    departures: [
      departure('4', 'Munkkiniemi', 5),
      departure('10', 'Pikku Huopalahti', 11),
      departure('4', 'Munkkiniemi', 15, { state: 'CANCELED' }),
    ],
  },
  {
    gtfsId: 'HSL:1453601',
    name: 'Itäkeskus (M)',
    code: 'H4321',
    platformCode: '21',
    vehicleMode: 'BUS',
    parent: null,
    departures: [departure('550', 'Westendinasema', 4, { delay: 3 })],
  },
];
const STATIONS = [{ gtfsId: 'HSL:1000201', name: 'Kamppi', code: null, vehicleMode: 'SUBWAY' }];

const KAMPPI = 'HSL:1000201';
const OOPPERA = ['HSL:1130446', 'HSL:1130447'];

/**
 * @description An RFC 3339 time, minutes after NOW, in Helsinki time.
 * @param {number} minutes - Minutes after NOW.
 * @returns {string} "2026-12-01T10:30:00+02:00".
 */
function at(minutes) {
  return `${new Date(NOW + 7200000 + minutes * 60000).toISOString().slice(0, 19)}+02:00`;
}

/**
 * @description An alert.
 * @param {object} options - Its fields.
 * @returns {object} The alert, as the API gives it.
 */
function alert({
  id,
  header,
  description = '',
  severity = 'WARNING',
  effect = 'DETOUR',
  cause = 'OTHER_CAUSE',
  start = -20,
  end = 60,
  entities = [],
  url = 'https://www.hsl.fi/en',
}) {
  return {
    id,
    alertHash: id.length * 7919,
    feed: 'HSL',
    alertHeaderText: header,
    alertDescriptionText: description || header,
    alertUrl: url,
    alertSeverityLevel: severity,
    alertEffect: effect,
    alertCause: cause,
    activityPeriods: [{ start: at(start), end: end === null ? null : at(end) }],
    entities,
  };
}

const route = (line) => ({ __typename: 'Route', ...ROUTES[line] });
const stopEntity = (gtfsId) => ({ __typename: 'Stop', gtfsId });

const ALERTS = [
  alert({
    id: 'QWxlcnQ6SFNMOjU1MC1kZXRvdXI=',
    header: 'Bus 550, diversion route',
    description:
      'Bus 550, diversion route between Itäkeskus and Viikki due to road works. Estimated duration 10:10 - 11:30.',
    entities: [route('550')],
  }),
  alert({
    id: 'QWxlcnQ6SFNMOk9vcHBlcmE=',
    header: 'Ooppera: the stop of tram 4 towards Munkkiniemi has moved',
    severity: 'INFO',
    effect: 'STOP_MOVED',
    start: -600,
    end: 600,
    entities: [{ __typename: 'StopOnRoute', stop: { gtfsId: 'HSL:1130447' }, route: ROUTES[4] }],
  }),
  alert({
    id: 'QWxlcnQ6SFNMOkthbXBwaUhpc3Np',
    header: 'Kamppi: elevator out of service',
    severity: 'INFO',
    effect: 'ACCESSIBILITY_ISSUE',
    start: -120,
    end: 1440,
    entities: [stopEntity('HSL:1040601')],
  }),
  alert({
    id: 'QWxlcnQ6SFNMOk0yLXRvbW9ycm93',
    header: 'Metro M2: no service between Itäkeskus and Mellunmäki tomorrow morning',
    severity: 'SEVERE',
    effect: 'NO_SERVICE',
    start: 60 * 20,
    end: 60 * 24,
    entities: [route('M2')],
  }),
];

/**
 * @description Whether a name starts with words, as OpenTripPlanner compares.
 * @param {string} name - The name.
 * @param {string} words - The words.
 * @returns {boolean} True when it does.
 */
const startsWith = (name, words) =>
  String(name ?? '')
    .toLowerCase()
    .startsWith(String(words).toLowerCase());

/**
 * @description The fake Digitransit.
 * @returns {Function} A fetch function, with `.calls` and `.state`.
 */
function fakeDigitransit() {
  const state = {
    places: clone(PLACES),
    stations: clone(STATIONS),
    alerts: clone(ALERTS),
    // 'network', an HTTP status, or 'graphql' (a refused query), for every request.
    fail: null,
  };
  const calls = [];

  const stoptimes = (place, departures) => () =>
    departures
      .filter((entry) => entry.serviceDay + entry.realtimeDeparture > NOW / 1000 - 60)
      .map((entry) => ({
        ...entry,
        stop: { gtfsId: place.gtfsId, code: place.code, platformCode: place.platformCode },
        trip: {
          gtfsId: `HSL:${ROUTES[entry.line].gtfsId.slice(4)}_20261201_Ti_1_${entry.scheduledDeparture}`,
          route: ROUTES[entry.line],
        },
      }));

  const stationOf = (station) => {
    const children = state.places.filter((place) => place.parent === station.gtfsId);
    return {
      ...station,
      platformCode: null,
      parentStation: null,
      stops: children.map(stopOf),
      stoptimesWithoutPatterns: () =>
        children
          .flatMap((child) => stoptimes(child, child.departures)())
          .sort((a, b) => a.realtimeDeparture - b.realtimeDeparture),
    };
  };
  function stopOf(place) {
    const parent = state.stations.find((station) => station.gtfsId === place.parent);
    return {
      ...place,
      parentStation: parent ? { gtfsId: parent.gtfsId, name: parent.name } : null,
      stops: null,
      stoptimesWithoutPatterns: stoptimes(place, place.departures),
    };
  }

  const root = {
    stop: ({ id }) => {
      const place = state.places.find((entry) => entry.gtfsId === id);
      return place ? stopOf(place) : null;
    },
    station: ({ id }) => {
      const station = state.stations.find((entry) => entry.gtfsId === id);
      return station ? stationOf(station) : null;
    },
    stops: ({ name }) =>
      state.places.filter((place) => !name || startsWith(place.name, name)).map(stopOf),
    stations: ({ name }) =>
      state.stations.filter((station) => !name || startsWith(station.name, name)).map(stationOf),
    routes: ({ name }) =>
      Object.values(ROUTES).filter(
        (entry) => !name || startsWith(entry.shortName, name) || startsWith(entry.longName, name),
      ),
    alerts: () => state.alerts,
  };

  /**
   * @description The fetch function.
   * @param {string} url - The URL.
   * @param {object} [init] - `{ method, headers, body }`.
   * @returns {Promise<Response>} The answer.
   */
  async function fetchFn(url, init = {}) {
    const parsed = new URL(url);
    const headers = init.headers ?? {};
    let body;
    try {
      body = JSON.parse(init.body ?? '{}');
    } catch {
      body = {};
    }
    const operation = /^\s*query\s+(\w+)/.exec(body.query ?? '')?.[1] ?? '';
    calls.push({
      url,
      router: parsed.pathname.split('/')[3],
      method: init.method ?? 'GET',
      operation,
      variables: body.variables ?? {},
      key: headers['digitransit-subscription-key'],
      language: headers['accept-language'],
    });
    if (!url.startsWith(API_URL) || init.method !== 'POST') {
      return Response.json({ statusCode: 404, message: 'Resource not found' }, { status: 404 });
    }
    if (headers['content-type'] !== 'application/json') {
      return new Response('', { status: 415 });
    }
    if (state.fail === 'network') {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    }
    const key = headers['digitransit-subscription-key'];
    if (!key) {
      return Response.json(
        {
          statusCode: 401,
          message:
            'Access denied due to missing subscription key. Make sure to include subscription key when making requests to an API.',
        },
        { status: 401 },
      );
    }
    if (key !== KEY) {
      return Response.json(
        {
          statusCode: 401,
          message:
            'Access denied due to invalid subscription key. Make sure to provide a valid key for an active subscription.',
        },
        { status: 401 },
      );
    }
    if (typeof state.fail === 'number') {
      return Response.json(
        { statusCode: state.fail, message: 'Rate limit is exceeded. Try again in 1 seconds.' },
        { status: state.fail },
      );
    }
    if (state.fail === 'graphql') {
      return Response.json({ errors: [{ message: 'Validation error' }], data: null });
    }
    const result = await graphql({
      schema: SCHEMA,
      source: body.query,
      variableValues: body.variables,
      rootValue: root,
    });
    if (result.errors && !result.data) {
      // A query the real API would refuse: the test must see it.
      throw new Error(`Invalid query ${operation}: ${result.errors.map((e) => e.message)}`);
    }
    if (result.errors) {
      throw new Error(`Query ${operation} failed: ${result.errors.map((e) => e.message)}`);
    }
    return Response.json(JSON.parse(JSON.stringify(result)));
  }
  fetchFn.calls = calls;
  fetchFn.state = state;
  fetchFn.operations = () => calls.map((call) => call.operation);
  return fetchFn;
}

/**
 * @description A minimal Gladys client for the pure builders.
 */
const fakeGladys = {
  externalIds: (type, id) => ({
    device: `ext:hsl-helsinki:${type}:${id}`,
    feature: (key) => `ext:hsl-helsinki:${type}:${id}:${key}`,
  }),
};

export {
  NOW,
  TZ,
  API_URL,
  KEY,
  SERVICE_DAY,
  NOW_SECONDS,
  SCHEMA,
  ROUTES,
  PLACES,
  STATIONS,
  ALERTS,
  KAMPPI,
  OOPPERA,
  silent,
  storePath,
  clone,
  at,
  departure,
  alert,
  route,
  stopEntity,
  fakeDigitransit,
  fakeGladys,
};
