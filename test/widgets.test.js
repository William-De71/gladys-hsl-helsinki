// The widget contents pass the validator of the SDK (what the core would
// drop or truncate), in every language.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import {
  buildDeparturesWidget,
  buildTrafficWidget,
  messageContent,
  readCount,
  routeValue,
  shortDate,
  dateText,
  BOARD_COUNT,
} from '../src/widgets.js';
import { parsePassages } from '../src/departures.js';
import { createDigitransitClient } from '../src/digitransit-api.js';
import { parseTraffic, lineTraffic } from '../src/traffic.js';
import { LANGUAGES, setBrand } from '../src/i18n.js';
import {
  fakeDigitransit,
  alert,
  route,
  ALERTS,
  KEY,
  API_URL,
  NOW,
  TZ,
  KAMPPI,
  OOPPERA,
} from './helpers/fixtures.js';

const MINUTE = 60 * 1000;
const digitransit = createDigitransitClient({
  fetch: fakeDigitransit(),
  baseUrl: API_URL,
  now: () => NOW,
});
digitransit.configure({ key: KEY, router: 'hsl' });
const KAMPPI_PASSAGES = parsePassages(
  await digitransit.departures([{ id: KAMPPI, station: true }]),
);
const OOPPERA_PASSAGES = parsePassages(
  await digitransit.departures(OOPPERA.map((id) => ({ id, station: false }))),
);
const LINES = [
  { id: '550', name: '550', mode: 'bus', routeIds: ['HSL:2550'] },
  { id: '4', name: '4', mode: 'tram', routeIds: ['HSL:1004'] },
  { id: 'M2', name: 'M2', mode: 'metro', routeIds: ['HSL:31M2'] },
  { id: 'M1', name: 'M1', mode: 'metro', routeIds: ['HSL:31M1'] },
];

/**
 * @description Assert that the core would keep the content whole.
 * @param {object} content - The content.
 * @param {string} label - For the message.
 */
function assertValid(content, label) {
  assert.deepEqual(validateWidgetContent(content), [], label);
}

const departures = (options) =>
  buildDeparturesWidget({ count: 6, now: NOW, timeZone: TZ, readAt: NOW, ...options });
const passage = (minutes, extra = {}) => ({
  line: 'M1',
  destination: 'Vuosaari',
  at: NOW + minutes * MINUTE,
  realtime: true,
  cancelled: false,
  ...extra,
});

test('departures widget: one compact row per route, soonest first, in every language', () => {
  setBrand('hsl');
  for (const language of LANGUAGES) {
    assertValid(departures({ title: 'Kamppi', passages: KAMPPI_PASSAGES, language }), language);
  }
  const content = departures({ title: 'Kamppi', passages: KAMPPI_PASSAGES, language: 'fr' });
  const [heading, caption, status] = content.components;
  assert.equal(heading.text, 'Kamppi');
  assert.equal(caption.text, 'HSL · © Digitransit · mis à jour à 10:30');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value, item.color]),
    [
      ['M1 → Vuosaari', '3 · 9 min', 'success'],
      ['M1 → Kivenlahti', '4 min', 'success'],
      ['M2 → Mellunmäki', '6 min', 'success'],
      ['M2 → Tapiola', '8 min', 'success'],
    ],
  );
});

test('departures widget: the timetable starred, a cancelled trip crossed, in red when next', () => {
  const content = departures({ title: 'Ooppera', passages: OOPPERA_PASSAGES, language: 'en' });
  assertValid(content, 'ooppera');
  const [, caption, status] = content.components;
  assert.equal(caption.text, 'HSL · © Digitransit · 10:30 · * timetable · ✕ cancelled');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value, item.color]),
    [
      ['4 → Munkkiniemi', '5 · 15✕ min', 'success'],
      ['4 → Katajanokka', '7 min', 'success'],
      ['10 → Kirurgi', '10* min', 'neutral'],
      ['10 → Pikku Huopalahti', '11 min', 'success'],
    ],
  );
  const next = departures({
    title: 'Ooppera',
    passages: [passage(4, { cancelled: true }), passage(70)],
    language: 'en',
  });
  assert.deepEqual(
    [next.components[2].items[0].value, next.components[2].items[0].color],
    ['4✕ min · 11:40', 'danger'],
  );
});

test('departures widget: times beyond an hour, approaching, nothing announced', () => {
  const content = departures({
    title: 'Kamppi',
    passages: [passage(0.5), passage(65)],
    language: 'en',
  });
  assertValid(content, 'far');
  assert.equal(content.components[2].items[0].value, 'Approaching · 11:35');
  const empty = departures({ title: 'Kamppi', passages: [], language: 'de' });
  assertValid(empty, 'empty');
  assert.equal(
    empty.components[1].text,
    'Keine Abfahrt angekündigt. HSL · © Digitransit · aktualisiert um 10:30.',
  );
  assert.equal(routeValue([], { language: 'en', now: NOW, timeZone: TZ }), '');
});

test('departures widget: several stops in one list, a row per stop then its routes', () => {
  const content = buildDeparturesWidget({
    boards: [
      { title: 'Kamppi (M1)', label: 'Kamppi', passages: KAMPPI_PASSAGES, readAt: NOW },
      { title: 'Ooppera', passages: OOPPERA_PASSAGES, readAt: NOW - MINUTE },
    ],
    count: 6,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'several');
  const [heading, caption, status] = content.components;
  assert.equal(heading.text, 'Kamppi · Ooppera');
  assert.equal(caption.text, 'HSL · © Digitransit · * théorique · ✕ supprimé');
  assert.deepEqual(
    status.items.filter((item) => item.icon === 'map-pin').map((item) => item.value),
    ['lu à 10:30', 'lu à 10:29'],
  );
  assert.ok(status.items.some((item) => item.label === '4 → Katajanokka'));
  setBrand('finland');
  const elsewhere = buildDeparturesWidget({
    boards: [
      { title: 'A', passages: KAMPPI_PASSAGES, readAt: NOW },
      { title: 'B', passages: OOPPERA_PASSAGES, readAt: NOW },
    ],
    count: 2,
    language: 'en',
    now: NOW,
    timeZone: TZ,
  });
  assert.match(elsewhere.components[1].text, /^© Digitransit · /);
  setBrand('hsl');
});

test('traffic widget: a status row per line, one card per message, in every language', () => {
  const traffic = parseTraffic({
    alerts: [
      ...ALERTS,
      alert({
        id: 'accident-4',
        header: 'Tram 4: no service between Töölö and Munkkiniemi',
        description: 'Tram 4 does not run between Töölö and Munkkiniemi.',
        severity: 'SEVERE',
        effect: 'NO_SERVICE',
        start: -5,
        end: null,
        entities: [route('4')],
      }),
    ],
  });
  const lines = LINES.map((line) => ({ line, traffic: lineTraffic(traffic, line, NOW) }));
  for (const language of LANGUAGES) {
    assertValid(
      buildTrafficWidget({ lines, readAt: NOW, language, now: NOW, timeZone: TZ }),
      language,
    );
  }
  const content = buildTrafficWidget({
    lines,
    readAt: NOW,
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  const [heading, status, list, caption] = content.components;
  assert.equal(heading.text, 'Trafic HSL');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value, item.color]),
    [
      ['Bus 550', 'Perturbé', 'warning'],
      ['Tram 4', 'Très perturbé', 'danger'],
      ['Métro M2', 'Trafic normal', 'success'],
      ['Métro M1', 'Trafic normal', 'success'],
    ],
  );
  assert.deepEqual(
    list.items.map((item) => [item.title.slice(0, 30), item.subtitle, item.badge?.text]),
    [
      ['Tram 4: no service between Töö', 'Perturbation · depuis 10:25', '4'],
      ['Bus 550, diversion route', 'Perturbation · 10:10 → 11:30', '550'],
      ['Ooppera: the stop of tram 4 to', 'Info à l’arrêt · 00:30 → 20:30', '4'],
      ['Metro M2: no service between I', 'À venir · 02/12 06:30 → 02/12 10:30', 'M2'],
    ],
  );
  // The full text opens on a tap.
  assert.match(list.items[1].description, /road works/);
  assert.equal(caption.text, 'HSL · © Digitransit · mis à jour à 10:30');
});

test('traffic widget: nothing under way', () => {
  const quiet = parseTraffic({ alerts: [] });
  const content = buildTrafficWidget({
    lines: LINES.map((line) => ({ line, traffic: lineTraffic(quiet, line, NOW) })),
    readAt: NOW,
    language: 'en',
    now: NOW,
    timeZone: TZ,
  });
  assertValid(content, 'quiet');
  assert.equal(
    content.components[2].text,
    'No traffic message under way. HSL · © Digitransit · updated at 10:30.',
  );
});

test('messages and settings', () => {
  assertValid(messageContent('Hello'), 'message');
  assert.equal(readCount(undefined, BOARD_COUNT), BOARD_COUNT.default);
  assert.equal(readCount('99', BOARD_COUNT), BOARD_COUNT.max);
  assert.equal(readCount(0, BOARD_COUNT), BOARD_COUNT.min);
  assert.equal(shortDate(Date.parse('2026-12-31T21:59:00Z'), TZ), '31/12');
  assert.equal(shortDate(null, TZ), '');
  assert.equal(dateText(Date.parse('2026-12-01T06:48:00Z'), NOW, TZ), '08:48');
  assert.equal(dateText(Date.parse('2026-11-26T20:31:00Z'), NOW, TZ), '26/11 22:31');
  assert.equal(dateText(null, NOW, TZ), '');
});
