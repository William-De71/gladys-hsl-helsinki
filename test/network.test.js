// Typed stops and lines -> places and routes of the API.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  fold,
  slug,
  isGtfsId,
  isStopCode,
  modeOf,
  parseTypedLine,
  typedMode,
  splitLines,
  stopOf,
  stopOfSearch,
  searchResults,
  lineOfSearch,
  modeOfName,
  createNetwork,
  MAX_PLACES,
} from '../src/network.js';
import { createDigitransitClient } from '../src/digitransit-api.js';
import { createStore } from '../src/store.js';
import {
  fakeDigitransit,
  storePath,
  silent,
  KEY,
  API_URL,
  NOW,
  KAMPPI,
  OOPPERA,
  ROUTES,
} from './helpers/fixtures.js';

/**
 * @description A network on the fake Digitransit.
 * @param {object} [options] - `{ api, path }`.
 * @returns {object} `{ network, api, store, digitransit, clock }`.
 */
function setup({ api = fakeDigitransit(), path = storePath() } = {}) {
  const clock = { now: NOW };
  const digitransit = createDigitransitClient({
    fetch: api,
    baseUrl: API_URL,
    now: () => clock.now,
  });
  digitransit.configure({ key: KEY, router: 'hsl', language: 'en' });
  const store = createStore({ path });
  const network = createNetwork({ api: digitransit, store, now: () => clock.now, logger: silent });
  return { network, api, store, digitransit, clock };
}

test('fold, slug, ids and codes', () => {
  assert.equal(fold('Itäkeskus (M)'), 'itakeskus m');
  assert.equal(slug('HSL:1040129'), 'hsl-1040129');
  assert.ok(isGtfsId('HSL:1040129'));
  assert.ok(isGtfsId('tampere:0001'));
  assert.ok(!isGtfsId('Kamppi'));
  for (const code of ['H1234', 'E2246', 'Ki1503', 'V 6201', '0001']) {
    assert.ok(isStopCode(code), code);
  }
  for (const name of ['Kamppi', 'Itäkeskus (M)', 'HSL:1040129']) {
    assert.ok(!isStopCode(name), name);
  }
});

test('modes of the API and of typed lines', () => {
  assert.equal(modeOf('SUBWAY'), 'metro');
  assert.equal(modeOf('RAIL'), 'train');
  assert.equal(modeOf('FERRY'), 'ferry');
  assert.equal(modeOf('TROLLEYBUS'), 'bus');
  assert.deepEqual(parseTypedLine('bus 550'), { name: '550', mode: 'bus' });
  assert.deepEqual(parseTypedLine('Ratikka 4'), { name: '4', mode: 'tram' });
  assert.deepEqual(parseTypedLine('M 1'), { name: 'm1', mode: null });
  assert.deepEqual(parseTypedLine('Linja I'), { name: 'i', mode: null });
  assert.equal(typedMode('metro'), 'metro');
  assert.equal(typedMode('juna'), 'train');
  assert.equal(typedMode('M1'), null);
  assert.deepEqual(splitLines('550, M1 ,4'), ['550', 'M1', '4']);
  assert.deepEqual(splitLines('550 M1 4'), ['550', 'M1', '4']);
  assert.deepEqual(splitLines('tram 4, bus 550'), ['tram 4', 'bus 550']);
  assert.equal(modeOfName('M2'), 'metro');
  assert.equal(modeOfName('I'), 'train');
  assert.equal(modeOfName('4'), 'tram');
  assert.equal(modeOfName('550'), 'bus');
});

test('a station of the name wins over a stop; two stops of one name are one stop', () => {
  const answer = {
    stations: [{ gtfsId: KAMPPI, name: 'Kamppi', stops: [{ gtfsId: 'HSL:1040601' }] }],
    stops: [
      { gtfsId: 'HSL:1040601', name: 'Kamppi', code: 'H0064', parentStation: { gtfsId: KAMPPI } },
      { gtfsId: 'HSL:1040283', name: 'Kampin terminaali', code: 'H1250' },
    ],
  };
  assert.deepEqual(stopOfSearch(answer, 'kamppi'), {
    id: 'hsl-1000201',
    name: 'Kamppi',
    targets: [{ id: KAMPPI, station: true }],
    sides: [KAMPPI, 'HSL:1040601'],
    codes: [],
  });
  const ooppera = stopOfSearch(
    {
      stations: [],
      stops: OOPPERA.map((gtfsId, i) => ({ gtfsId, name: 'Ooppera', code: `H011${3 + i}` })),
    },
    'Ooppera',
  );
  assert.equal(ooppera.id, 'hsl-1130446_hsl-1130447');
  assert.deepEqual(ooppera.codes, ['H0113', 'H0114']);
  // Words fitting several names: ambiguous.
  assert.equal(stopOfSearch(answer, 'Kamp'), null);
  // Words the API matched on one name only: that one.
  const kampin = { stations: [], stops: answer.stops.slice(1) };
  assert.equal(stopOfSearch(kampin, 'Kampin').name, 'Kampin terminaali');
});

test('platforms of one station make the station; too many places are ambiguous', () => {
  const platforms = ['HSL:1', 'HSL:2'].map((gtfsId) => ({
    gtfsId,
    name: 'Pasila',
    parentStation: { gtfsId: 'HSL:1000002', name: 'Pasila' },
  }));
  const pasila = stopOfSearch({ stations: [], stops: platforms }, 'Pasila');
  assert.deepEqual(pasila.targets, [{ id: 'HSL:1000002', station: true }]);
  const many = Array.from({ length: MAX_PLACES + 1 }, (_, i) => ({
    gtfsId: `HSL:${i}`,
    name: 'Keskusta',
  }));
  assert.equal(stopOfSearch({ stations: [], stops: many }, 'Keskusta'), null);
  assert.equal(stopOf('X', [{ id: 'HSL:9', station: false }]).id, 'hsl-9');
});

test('search results: the name typed first, stations before stops', () => {
  const result = searchResults(
    {
      stations: [{ gtfsId: KAMPPI, name: 'Kamppi', vehicleMode: 'SUBWAY' }],
      stops: [
        { gtfsId: 'HSL:1040283', name: 'Kampin terminaali', code: 'H1250', vehicleMode: 'BUS' },
        { gtfsId: 'HSL:1040601', name: 'Kamppi', code: 'H0064', platformCode: '1' },
      ],
    },
    'Kamppi',
    2,
  );
  assert.equal(result.total, 3);
  assert.deepEqual(
    result.found.map((place) => [place.name, place.id, place.station]),
    [
      ['Kamppi', KAMPPI, true],
      ['Kamppi', 'HSL:1040601', false],
    ],
  );
});

test('a line of routes: its short name, its mode, all its routes', () => {
  const routes = Object.values(ROUTES);
  assert.deepEqual(lineOfSearch(routes, '550'), {
    id: '550',
    name: '550',
    mode: 'bus',
    routeIds: ['HSL:2550'],
    types: [3],
    color: '007AC9',
  });
  assert.equal(lineOfSearch(routes, 'metro m1').routeIds[0], 'HSL:31M1');
  assert.equal(lineOfSearch(routes, 'tram 550'), null, 'no tram 550');
  assert.equal(lineOfSearch(routes, '999'), null);
});

test('resolveStop: by name, id, code; kept; the API out of reach uses what was kept', async () => {
  const { network, api, store, clock } = setup();
  const kamppi = await network.resolveStop('Kamppi');
  assert.deepEqual(kamppi.targets, [{ id: KAMPPI, station: true }]);
  assert.deepEqual(api.operations(), ['Search']);
  assert.deepEqual(await network.resolveStop('kamppi '), kamppi, 'kept');
  assert.equal(api.calls.length, 1);
  const byId = await network.resolveStop('HSL:1130447');
  assert.deepEqual(byId.targets, [{ id: 'HSL:1130447', station: false }]);
  assert.deepEqual(byId.codes, ['H0114']);
  const byStationId = await network.resolveStop(KAMPPI);
  assert.equal(byStationId.targets[0].station, true);
  assert.equal(await network.resolveStop('HSL:404'), null);
  const byCode = await network.resolveStop('h1250');
  assert.equal(byCode.name, 'Kampin terminaali');
  assert.ok(api.operations().includes('Codes'));
  await network.resolveStop('H0064');
  assert.equal(api.operations().filter((op) => op === 'Codes').length, 1, 'codes read once');
  assert.equal(store.data.codes.list.length, 6);
  // A week later, the API down: the old answer.
  clock.now += 8 * 24 * 3600 * 1000;
  api.state.fail = 'network';
  assert.deepEqual(await network.resolveStop('Kamppi'), kamppi);
  await assert.rejects(network.resolveStop('Ooppera'), { kind: 'unreachable' });
});

test('resolveLine: checked against the API, unknown, unverified when out of reach', async () => {
  const { network, api } = setup();
  const m2 = await network.resolveLine('M2');
  assert.deepEqual(m2.routeIds, ['HSL:31M2']);
  assert.equal(m2.mode, 'metro');
  const z9 = await network.resolveLine('Z9');
  assert.equal(z9.unknown, true);
  assert.equal(await network.resolveLine(''), null);
  api.state.fail = 'network';
  const i = await network.resolveLine('I');
  assert.deepEqual(
    { name: i.name, mode: i.mode, unverified: i.unverified, routes: i.routeIds },
    { name: 'I', mode: 'train', unverified: true, routes: [] },
  );
  assert.deepEqual(await network.resolveLine('M2'), m2, 'kept');
});

test('searchStops: by words or by code', async () => {
  const { network } = setup();
  const words = await network.searchStops('Oop');
  assert.deepEqual(
    words.found.map((place) => place.id),
    OOPPERA,
  );
  const code = await network.searchStops('H0113');
  assert.deepEqual(
    code.found.map((place) => [place.id, place.code]),
    [['HSL:1130446', 'H0113']],
  );
});

test('forget(): a new region resolves again', async () => {
  const { network, api, digitransit } = setup();
  await network.resolveStop('Kamppi');
  network.forget();
  // The app configures the client again, which empties its answers.
  digitransit.clear();
  await network.resolveStop('Kamppi');
  assert.deepEqual(api.operations(), ['Search', 'Search']);
});
