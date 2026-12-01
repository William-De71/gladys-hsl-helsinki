// The departures query -> passages.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  parsePassages,
  passagesOfPlace,
  matchesLine,
  minutesLeft,
  upcomingPassages,
  routeOf,
  directionTerms,
} from '../src/departures.js';
import { createDigitransitClient } from '../src/digitransit-api.js';
import { fakeDigitransit, KEY, API_URL, NOW, KAMPPI, OOPPERA, ROUTES } from './helpers/fixtures.js';

const MINUTE = 60000;

/**
 * @description The data of the departures query for some places, from the fake API.
 * @param {Array<{ id: string, station: boolean }>} targets - The places.
 * @returns {Promise<object>} The data.
 */
async function answerOf(targets) {
  const digitransit = createDigitransitClient({
    fetch: fakeDigitransit(),
    baseUrl: API_URL,
    now: () => NOW,
  });
  digitransit.configure({ key: KEY, router: 'hsl' });
  return digitransit.departures(targets);
}

test('a station: every platform, soonest first; times from the service day', async () => {
  const answer = await answerOf([{ id: KAMPPI, station: true }]);
  const passages = parsePassages(answer);
  assert.deepEqual(
    passages.map((p) => [p.line, p.destination, p.platform, (p.at - NOW) / MINUTE]),
    [
      ['M1', 'Vuosaari', '1', 3],
      ['M1', 'Kivenlahti', '2', 4],
      ['M2', 'Mellunmäki', '1', 6],
      ['M2', 'Tapiola', '2', 8],
      ['M1', 'Vuosaari', '1', 9],
    ],
  );
  const [first] = passages;
  assert.equal(first.lineId, 'HSL:31M1');
  assert.equal(first.mode, 'metro');
  assert.equal(first.routeType, 1);
  assert.equal(first.stopCode, 'HSL:1040601');
  assert.equal(first.code, 'H0064');
  assert.equal(first.delay, 1);
  assert.equal(first.planned, NOW + 2 * MINUTE);
  assert.equal(first.realtime, true);
  assert.equal(first.cancelled, false);
  assert.match(first.trip, /^HSL:31M1_20261201_Ti_1_\d+@\d+$/);
});

test('two stops of one name; the timetable only; a cancelled trip kept and marked', async () => {
  const answer = await answerOf(OOPPERA.map((id) => ({ id, station: false })));
  const passages = parsePassages(answer, { aliases: ['s0', 's1'] });
  assert.equal(passages.length, 5);
  const scheduled = passages.find((p) => p.line === '10' && p.destination === 'Kirurgi');
  assert.equal(scheduled.realtime, false);
  assert.equal(scheduled.delay, null);
  const cancelled = passages.filter((p) => p.cancelled);
  assert.deepEqual(
    cancelled.map((p) => [p.line, p.destination, (p.at - NOW) / MINUTE]),
    [['4', 'Munkkiniemi', 15]],
  );
  assert.equal(parsePassages(answer, { aliases: ['s0'] }).length, 2, 'one alias only');
});

test('filters: a line (by route id or name), a mode, a direction', async () => {
  const answer = await answerOf([{ id: KAMPPI, station: true }]);
  const line = { id: 'M2', name: 'M2', routeIds: ['HSL:31M2'] };
  assert.deepEqual(
    parsePassages(answer, { line }).map((p) => p.destination),
    ['Mellunmäki', 'Tapiola'],
  );
  assert.equal(parsePassages(answer, { line: { name: 'm 1', routeIds: [] } }).length, 3);
  assert.equal(parsePassages(answer, { line: { modeOnly: 'metro' } }).length, 5);
  assert.equal(parsePassages(answer, { line: { modeOnly: 'tram' } }).length, 0);
  assert.deepEqual(
    parsePassages(answer, { direction: 'vuosaari | mellunmaki' }).map((p) => p.line),
    ['M1', 'M2', 'M1'],
  );
  assert.deepEqual(directionTerms(' Itäkeskus | '), ['itakeskus']);
});

test('a place unknown to the API, an empty or broken answer', () => {
  assert.deepEqual(parsePassages({ s0: null }), []);
  assert.deepEqual(parsePassages(null), []);
  assert.deepEqual(passagesOfPlace({ stoptimesWithoutPatterns: [{ serviceDay: null }] }), []);
  // A forecast missing: the timetable.
  const [passage] = passagesOfPlace({
    gtfsId: 'HSL:1',
    name: 'X',
    vehicleMode: 'TRAM',
    stoptimesWithoutPatterns: [
      {
        serviceDay: NOW / 1000,
        scheduledDeparture: 60,
        realtime: false,
        trip: { route: ROUTES[4] },
      },
    ],
  });
  assert.equal(passage.at, NOW + MINUTE);
  assert.equal(passage.mode, 'tram');
  assert.equal(passage.stopCode, 'HSL:1');
});

test('minutes left, passages to come, routes', () => {
  const soon = { at: NOW + 3.9 * MINUTE, cancelled: false, line: 'M1', destination: 'Vuosaari' };
  const gone = { at: NOW - MINUTE, cancelled: false };
  const cancelled = { at: NOW + 5 * MINUTE, cancelled: true };
  assert.equal(minutesLeft(soon, NOW), 3);
  assert.equal(minutesLeft(gone, NOW), 0);
  assert.deepEqual(upcomingPassages([gone, soon, cancelled], NOW), [soon]);
  assert.deepEqual(upcomingPassages([gone, soon, cancelled], NOW, { cancelled: true }), [
    soon,
    cancelled,
  ]);
  assert.equal(routeOf(soon), 'm1|vuosaari');
  assert.ok(matchesLine(soon, null));
});
