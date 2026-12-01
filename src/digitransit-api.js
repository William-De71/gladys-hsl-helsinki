// -----------------------------------------------------------------------------
// HTTP client of the Digitransit routing API (OpenTripPlanner, GraphQL):
// https://digitransit.fi/en/developers/apis/1-routing-api/
//
// One endpoint per region ("router"), always POST with a JSON body:
//   https://api.digitransit.fi/routing/v2/hsl/gtfs/v1       Helsinki region (HSL)
//   https://api.digitransit.fi/routing/v2/waltti/gtfs/v1    Waltti cities (Tampere, Turku, Oulu…)
//   https://api.digitransit.fi/routing/v2/finland/gtfs/v1   the whole of Finland and Estonia
//   https://api.digitransit.fi/routing/v2/varely/gtfs/v1    Southwest Finland (ELY)
// A GET answers 404, a body without content type 415.
//
// Every request carries the user's subscription key in the
// `digitransit-subscription-key` header (free, from
// https://portal-api.digitransit.fi). Without it: 401 "Access denied due to
// missing subscription key" (checked on 2026-12-01); a wrong key 401 too; the
// quota or the rate limit: 403 or 429. Texts (stop names, alerts) come in the
// language of the `Accept-Language` header (fi, sv, en when translated).
//
// An answer is `{ data, errors }` (HTTP 200 even with errors): `data` null with
// `errors` is a refused query; an unknown id is a null field without error.
//
// The queries were written against the schema of the deployed OpenTripPlanner
// (HSLdevcom/OpenTripPlanner, branch v2) and are validated against an extract
// of it in test/digitransit-api.test.js. They were never sent with a real key
// before the first release: see CLAUDE.md.
//
// An answer is kept 15 seconds, so a widget and a timer asking together make
// one request.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

const BASE_URL = process.env.DIGITRANSIT_API_URL || 'https://api.digitransit.fi/routing/v2';
const ROUTERS = ['hsl', 'waltti', 'finland', 'varely'];
const DEFAULT_ROUTER = 'hsl';
const KEY_HEADER = 'digitransit-subscription-key';
const TIMEOUT_MS = 20000;
const MAX_AGE_MS = 15000;
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const USER_AGENT = `gladys-hsl-helsinki/${version} (+https://github.com/William-De71/gladys-hsl-helsinki)`;
// Departures asked per stop, per station (several platforms), and their
// horizon: the next two hours.
const STOP_DEPARTURES = 20;
const STATION_DEPARTURES = 40;
const TIME_RANGE_S = 2 * 3600;
// A request asks at most this many stops (aliases).
const MAX_TARGETS = 40;

const ROUTE_FIELDS = 'gtfsId shortName longName mode type color';

const BOARD_FRAGMENT = `fragment Board on Stop {
  gtfsId
  name
  code
  platformCode
  vehicleMode
  stoptimesWithoutPatterns(
    numberOfDepartures: $count
    timeRange: $range
    omitNonPickups: true
    omitCanceled: false
  ) {
    scheduledDeparture
    realtimeDeparture
    departureDelay
    realtime
    realtimeState
    serviceDay
    headsign
    stop {
      gtfsId
      code
      platformCode
    }
    trip {
      gtfsId
      route {
        ${ROUTE_FIELDS}
      }
    }
  }
}`;

const STOP_FIELDS = `gtfsId
    name
    code
    platformCode
    vehicleMode
    parentStation {
      gtfsId
      name
    }`;

const STATION_FIELDS = `gtfsId
    name
    code
    vehicleMode
    stops {
      gtfsId
      code
      platformCode
    }`;

const QUERIES = {
  // One stop or station by its GTFS id ("HSL:1040129", "HSL:1000202").
  place: `query Place($id: String!) {
  stop(id: $id) {
    ${STOP_FIELDS}
  }
  station(id: $id) {
    ${STATION_FIELDS}
  }
}`,
  // Stops and stations whose name starts with the words.
  search: `query Search($name: String!) {
  stations(name: $name) {
    ${STATION_FIELDS}
  }
  stops(name: $name) {
    ${STOP_FIELDS}
  }
}`,
  // Every stop of the region: only to find a stop by the code on its sign.
  codes: `query Codes {
  stops {
    gtfsId
    name
    code
    parentStation {
      gtfsId
    }
  }
}`,
  // Lines whose short or long name starts with the words.
  routes: `query Routes($name: String!) {
  routes(name: $name) {
    ${ROUTE_FIELDS}
  }
}`,
  // Every alert of the region, current and coming.
  alerts: `query Alerts {
  alerts {
    id
    alertHash
    feed
    alertHeaderText
    alertDescriptionText
    alertUrl
    alertSeverityLevel
    alertEffect
    alertCause
    activityPeriods {
      start
      end
    }
    entities {
      __typename
      ... on Agency {
        gtfsId
      }
      ... on Route {
        ${ROUTE_FIELDS}
      }
      ... on RouteType {
        routeType
      }
      ... on Stop {
        gtfsId
      }
      ... on StopOnRoute {
        stop {
          gtfsId
        }
        route {
          ${ROUTE_FIELDS}
        }
      }
      ... on StopOnTrip {
        stop {
          gtfsId
        }
        trip {
          route {
            ${ROUTE_FIELDS}
          }
        }
      }
      ... on Trip {
        route {
          ${ROUTE_FIELDS}
        }
      }
      ... on Pattern {
        route {
          ${ROUTE_FIELDS}
        }
      }
    }
  }
}`,
};

/**
 * @description The departures query for some stops and stations, one alias
 * each: `s0: stop(id: $id0)`, `s1: station(id: $id1)`.
 * @param {Array<{ id: string, station: boolean }>} targets - The places.
 * @returns {string} The query.
 */
function departuresQuery(targets) {
  const variables = targets.map((_, index) => `$id${index}: String!`).join(', ');
  const fields = targets
    .map(
      (target, index) =>
        `  s${index}: ${target.station ? 'station' : 'stop'}(id: $id${index}) {\n    ...Board\n  }`,
    )
    .join('\n');
  return `query Departures($count: Int!, $range: Int!, ${variables}) {\n${fields}\n}\n${BOARD_FRAGMENT}`;
}

class DigitransitError extends Error {
  /**
   * @param {string} kind - `nokey`, `key`, `throttled`, `busy`, `unreachable` or `invalid`.
   * @param {string} message - The detail.
   * @param {object} [extra] - `{ status }`.
   */
  constructor(kind, message, { status = null } = {}) {
    super(message);
    this.name = 'DigitransitError';
    this.kind = kind;
    this.status = status;
  }
}

/**
 * @description The kind of an HTTP error answer.
 * @param {number} status - The HTTP status.
 * @param {string} said - What the body says.
 * @returns {string} DigitransitError kind.
 * @example
 * kindOf(401, 'Access denied due to invalid subscription key.'); // -> 'key'
 */
function kindOf(status, said = '') {
  if (status === 401 || (status === 403 && /subscription key|access denied/i.test(said))) {
    return 'key';
  }
  if (status === 429 || status === 403) {
    return 'throttled';
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'busy';
  }
  return status >= 500 ? 'unreachable' : 'invalid';
}

/**
 * @description Hide a key in a text (an error message may quote the request).
 * @param {string} text - The text.
 * @param {string} key - The key.
 * @returns {string} The text without the key.
 */
function redact(text, key) {
  const value = String(text ?? '');
  return key && key.length >= 4 ? value.split(key).join('***') : value;
}

/**
 * @description A client of the API.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetch] - The fetch function (tests).
 * @param {Function} [options.now] - `() => number` in ms.
 * @param {string} [options.baseUrl] - The API root (tests).
 * @returns {object} `{ configure, place, search, codes, routes, alerts,
 * departures, requests, clear }`.
 */
function createDigitransitClient({
  fetch: fetchFn = globalThis.fetch,
  now = () => Date.now(),
  baseUrl = BASE_URL,
} = {}) {
  // Requests made, for the diagnostic.
  const requests = { total: 0, cached: 0, failed: 0, last: null, lastError: null };
  // body -> { data, until }: the answers still valid.
  const cache = new Map();
  let settings = { key: '', router: DEFAULT_ROUTER, language: 'en' };

  /**
   * @description POST a query, or its answer kept while still valid.
   * @param {string} query - The GraphQL query.
   * @param {object} [variables] - Its variables.
   * @param {object} [options] - `{ maxAgeMs }`.
   * @returns {Promise<object>} The `data` of the answer.
   */
  async function post(query, variables = {}, { maxAgeMs = MAX_AGE_MS } = {}) {
    const { key, router, language } = settings;
    if (!key) {
      throw new DigitransitError('nokey', 'no subscription key');
    }
    const url = `${baseUrl}/${router}/gtfs/v1`;
    const body = JSON.stringify({ query, variables });
    const cacheKey = `${url}|${language}|${body}`;
    const kept = cache.get(cacheKey);
    if (kept && kept.until > now()) {
      requests.cached += 1;
      return kept.data;
    }
    requests.total += 1;
    requests.last = now();
    const failure = (kind, message, extra) => {
      requests.failed += 1;
      const error = new DigitransitError(kind, redact(message, key), extra);
      requests.lastError = `${kind}: ${error.message}`;
      return error;
    };
    let response;
    try {
      response = await fetchFn(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'accept-language': language,
          'user-agent': USER_AGENT,
          [KEY_HEADER]: key,
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw failure('unreachable', err.cause?.code ?? err.message);
    }
    const text = await response.text().catch(() => '');
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    const said = String(json?.message ?? json?.errors?.[0]?.message ?? '').slice(0, 160);
    if (!response.ok) {
      const detail = [`HTTP ${response.status}`, said].filter(Boolean).join(' ');
      throw failure(kindOf(response.status, said), detail, { status: response.status });
    }
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      throw failure('unreachable', 'not a JSON object');
    }
    if (!json.data || typeof json.data !== 'object') {
      throw failure('invalid', said || 'no data in the answer', { status: response.status });
    }
    cache.set(cacheKey, { data: json.data, until: now() + maxAgeMs });
    for (const [address, entry] of cache) {
      if (entry.until <= now()) {
        cache.delete(address);
      }
    }
    return json.data;
  }

  return {
    requests,
    /**
     * @description Set the key, the region and the language of the texts.
     * @param {object} next - `{ key, router, language }`.
     */
    configure(next) {
      const router = ROUTERS.includes(next.router) ? next.router : DEFAULT_ROUTER;
      settings = { key: String(next.key ?? '').trim(), router, language: next.language || 'en' };
      cache.clear();
    },
    hasKey: () => Boolean(settings.key),
    router: () => settings.router,
    /**
     * @description One stop or station by its GTFS id.
     * @param {string} id - "HSL:1040129".
     * @returns {Promise<{ stop: object|null, station: object|null }>} What answers.
     */
    place: (id) => post(QUERIES.place, { id: String(id) }),
    /**
     * @description Stops and stations whose name starts with the words.
     * @param {string} name - The words.
     * @returns {Promise<{ stops: object[], stations: object[] }>} The places.
     */
    search: (name) => post(QUERIES.search, { name: String(name) }, { maxAgeMs: 10 * 60000 }),
    /**
     * @description Every stop of the region with its code.
     * @returns {Promise<{ stops: object[] }>} The stops.
     */
    codes: () => post(QUERIES.codes, {}, { maxAgeMs: 0 }),
    /**
     * @description Lines whose name starts with the words.
     * @param {string} name - "550".
     * @returns {Promise<{ routes: object[] }>} The lines.
     */
    routes: (name) => post(QUERIES.routes, { name: String(name) }, { maxAgeMs: 10 * 60000 }),
    /**
     * @description Every alert of the region.
     * @returns {Promise<{ alerts: object[] }>} The alerts.
     */
    alerts: () => post(QUERIES.alerts),
    /**
     * @description The departures of some stops and stations, in one request.
     * @param {Array<{ id: string, station: boolean }>} targets - The places.
     * @returns {Promise<object>} `{ s0: Stop|null, s1: … }`, in the order given.
     */
    departures(targets) {
      const list = targets.slice(0, MAX_TARGETS);
      const variables = {
        count: list.some((target) => target.station) ? STATION_DEPARTURES : STOP_DEPARTURES,
        range: TIME_RANGE_S,
      };
      list.forEach((target, index) => {
        variables[`id${index}`] = target.id;
      });
      return post(departuresQuery(list), variables);
    },
    clear: () => cache.clear(),
  };
}

export {
  BASE_URL,
  ROUTERS,
  DEFAULT_ROUTER,
  KEY_HEADER,
  USER_AGENT,
  MAX_AGE_MS,
  MAX_TARGETS,
  STOP_DEPARTURES,
  STATION_DEPARTURES,
  TIME_RANGE_S,
  QUERIES,
  BOARD_FRAGMENT,
  departuresQuery,
  DigitransitError,
  kindOf,
  redact,
  createDigitransitClient,
};
