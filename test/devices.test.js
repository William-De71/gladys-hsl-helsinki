// The traps of the Gladys core that the fake Gladys does not catch
// (community feedback, thread 11005): a device is only polled with
// should_poll AND poll_frequency, every feature needs min / max / read_only /
// has_feedback, a wrong category / type pair shows no icon nor label, and a
// single invalid field rejects the whole discovery batch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import * as sdk from '@gladysassistant/integration-sdk';

import {
  stopKey,
  lineKey,
  followedName,
  parseExternalId,
  buildStopDevice,
  buildStopStates,
  buildLineDevice,
  buildLineStates,
  lineStatusText,
} from '../src/device.js';
import { stopOf } from '../src/network.js';
import { parseTraffic, lineTraffic } from '../src/traffic.js';
import { LANGUAGES, setBrand } from '../src/i18n.js';
import { fakeGladys, NOW, TZ, ALERTS, KAMPPI } from './helpers/fixtures.js';

const MINUTE = 60000;

/**
 * @description A followed stop.
 * @param {object} stop - stopOf().
 * @param {string} line - The typed line.
 * @param {string} direction - The typed direction.
 * @returns {object} The followed stop.
 */
function followed(stop, line, direction) {
  const entry = { stop, line, direction, key: stopKey(stop, line, direction) };
  return { ...entry, name: followedName(entry) };
}

/**
 * @description A passage.
 * @param {number} minutes - Minutes after NOW.
 * @param {object} [extra] - What differs from an M1 towards Vuosaari, live.
 * @returns {object} The passage.
 */
const passage = (minutes, extra = {}) => ({
  lineId: 'HSL:31M1',
  line: 'M1',
  mode: 'metro',
  destination: 'Vuosaari',
  stopCode: 'HSL:1040601',
  at: NOW + minutes * MINUTE,
  planned: NOW + minutes * MINUTE,
  delay: 0,
  realtime: true,
  cancelled: false,
  trip: `t${minutes}`,
  ...extra,
});

const KAMPPI_STOP = stopOf('Kamppi', [{ id: KAMPPI, station: true }]);
const OOPPERA_STOP = stopOf('Ooppera', [
  { id: 'HSL:1130446', station: false, code: 'H0113' },
  { id: 'HSL:1130447', station: false, code: 'H0114' },
]);
const KAMPPI_M1 = followed(KAMPPI_STOP, 'M1', 'Vuosaari');
const OOPPERA_ALL = followed(OOPPERA_STOP, '', '');
const LINE_M2 = { id: 'M2', name: 'M2', mode: 'metro', routeIds: ['HSL:31M2'], types: [1] };
const LINE_550 = { id: '550', name: '550', mode: 'bus', routeIds: ['HSL:2550'], types: [3] };
const LINE_4 = { id: '4', name: '4', mode: 'tram', routeIds: ['HSL:1004'], types: [0] };
const devices = (language) => [
  buildStopDevice(fakeGladys, KAMPPI_M1, language),
  buildStopDevice(fakeGladys, OOPPERA_ALL, language),
  buildLineDevice(fakeGladys, LINE_M2, language),
  buildLineDevice(fakeGladys, LINE_550, language),
];
const { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES, DEVICE_FEATURE_UNITS } = sdk;
const TEXT = [DEVICE_FEATURE_CATEGORIES.TEXT, DEVICE_FEATURE_TYPES.TEXT.TEXT, undefined];
const MINUTES = [
  DEVICE_FEATURE_CATEGORIES.DURATION,
  DEVICE_FEATURE_TYPES.DURATION.INTEGER,
  DEVICE_FEATURE_UNITS.MINUTES,
];
const COUNTER = [
  DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
  DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
  undefined,
];

test('external ids: the GTFS ids of the stop, the typed line and direction; the name of a line', () => {
  assert.equal(KAMPPI_M1.key, 'hsl-1000201_m1_vuosaari');
  assert.equal(OOPPERA_ALL.key, 'hsl-1130446_hsl-1130447');
  assert.equal(
    stopKey({ id: 'hsl-1453601' }, 'bus 550', 'Westendinasema | Matinkylä'),
    'hsl-1453601_550_westendinasema-matinkyla',
  );
  assert.equal(lineKey(LINE_550), '550');
  const [stop, , line] = devices('en');
  assert.equal(stop.external_id, 'ext:hsl-helsinki:stop:hsl-1000201_m1_vuosaari');
  assert.equal(line.external_id, 'ext:hsl-helsinki:line:m2');
  assert.deepEqual(parseExternalId(`${stop.external_id}:next`), {
    type: 'stop',
    key: 'hsl-1000201_m1_vuosaari',
  });
  assert.deepEqual(parseExternalId(line.external_id), { type: 'line', key: 'm2' });
  assert.equal(parseExternalId('ext:other:thing'), null);
});

test('devices are never polled by Gladys: the integration has its own timer', () => {
  for (const device of devices('en')) {
    assert.equal(device.should_poll, false, device.external_id);
    assert.equal(device.poll_frequency, undefined);
  }
});

test('every feature carries min, max, read_only and has_feedback, in every language', () => {
  for (const language of LANGUAGES) {
    for (const device of devices(language)) {
      for (const feature of device.features) {
        for (const key of ['min', 'max', 'read_only', 'has_feedback']) {
          assert.notEqual(feature[key], undefined, `${feature.external_id}.${key}`);
        }
        assert.equal(feature.read_only, true);
      }
    }
  }
});

test('category / type pairs and units come from the SDK', () => {
  const pairs = (device) =>
    device.features.map((feature) => [
      feature.external_id.split(':').pop(),
      feature.category,
      feature.type,
      feature.unit,
    ]);
  const [stop, , line] = devices('en');
  assert.deepEqual(pairs(stop), [
    ['next', ...TEXT],
    ['wait', ...MINUTES],
    ['following', ...MINUTES],
    ['delay', ...MINUTES],
    ['messages', ...COUNTER],
  ]);
  assert.deepEqual(pairs(line), [
    ['status', ...TEXT],
    ['messages', ...COUNTER],
  ]);
  for (const feature of stop.features.filter((entry) => entry.unit)) {
    assert.deepEqual([feature.min, feature.max], [0, 180], feature.external_id);
  }
  const table = sdk.DEVICE_FEATURE_UNITS_BY_CATEGORY;
  if (table) {
    assert.ok(table[DEVICE_FEATURE_CATEGORIES.DURATION].includes(DEVICE_FEATURE_UNITS.MINUTES));
  }
});

test('names in every language; "HSL" in the Helsinki region, "Digitransit" elsewhere', () => {
  setBrand('hsl');
  assert.equal(devices('fr')[0].name, 'HSL Kamppi (M1 → Vuosaari)');
  assert.equal(devices('fr')[2].name, 'HSL métro M2');
  assert.equal(devices('es')[3].name, 'HSL autobús 550');
  assert.equal(buildLineDevice(fakeGladys, LINE_4, 'de').name, 'HSL Straßenbahn 4');
  assert.equal(
    buildLineDevice(fakeGladys, { id: 'I', name: 'I', mode: 'train' }, 'en').name,
    'HSL train I',
  );
  assert.equal(
    buildLineDevice(fakeGladys, { id: '19', name: '19', mode: 'ferry' }, 'de').name,
    'HSL Fähre 19',
  );
  assert.deepEqual(devices('en')[0].params, [
    { name: 'HSL_STOP', value: KAMPPI },
    { name: 'HSL_LINE', value: 'M1' },
    { name: 'HSL_DIRECTION', value: 'Vuosaari' },
  ]);
  assert.deepEqual(devices('en')[1].params, [
    { name: 'HSL_STOP', value: 'HSL:1130446, HSL:1130447' },
    { name: 'HSL_STOP_CODE', value: 'H0113, H0114' },
  ]);
  assert.deepEqual(devices('en')[2].params, [
    { name: 'HSL_LINE', value: 'M2' },
    { name: 'HSL_ROUTE', value: 'HSL:31M2' },
  ]);
  assert.equal(devices('en')[0].model, 'HSL');
  setBrand('waltti');
  assert.equal(devices('en')[0].name, 'Digitransit Kamppi (M1 → Vuosaari)');
  assert.equal(devices('en')[0].model, 'Digitransit');
  setBrand('hsl');
});

test('the fake Gladys accepts the whole discovery batch and every state', async () => {
  const gladys = createFakeGladys({});
  await gladys.connect();
  const batch = [
    buildStopDevice(gladys, KAMPPI_M1, 'fr'),
    buildStopDevice(gladys, OOPPERA_ALL, 'fr'),
    buildLineDevice(gladys, LINE_M2, 'fr'),
    buildLineDevice(gladys, LINE_550, 'fr'),
  ];
  await gladys.publishDiscoveredDevices(batch);
  for (const device of batch) {
    await gladys.fake.deviceCreated(device);
  }
  const passages = [passage(3, { delay: 1, planned: NOW + 2 * MINUTE }), passage(9)];
  const states = [
    ...buildStopStates(
      gladys,
      KAMPPI_M1,
      { passages, messages: [{}, {}] },
      { language: 'fr', now: NOW, timeZone: TZ },
    ),
    ...buildLineStates(
      gladys,
      LINE_550,
      lineTraffic(parseTraffic({ alerts: ALERTS }), LINE_550, NOW),
      'fr',
    ),
  ];
  await gladys.publishStates(states);
  const id = (key) => `ext:test-integration:stop:hsl-1000201_m1_vuosaari:${key}`;
  assert.equal(gladys.fake.lastState(id('next')), 'M1 → Vuosaari · 3 min');
  assert.equal(gladys.fake.lastState(id('wait')), 3);
  assert.equal(gladys.fake.lastState(id('following')), 9);
  assert.equal(gladys.fake.lastState(id('delay')), 1);
  assert.equal(gladys.fake.lastState(id('messages')), 2);
  assert.equal(
    gladys.fake.lastState('ext:test-integration:line:550:status'),
    'Perturbé : Bus 550, diversion route',
  );
  await gladys.fake.shutdown();
});

test('without a passage the waits are left alone; without traffic, the count too', () => {
  const options = { language: 'en', now: NOW, timeZone: TZ };
  const states = buildStopStates(
    fakeGladys,
    OOPPERA_ALL,
    { passages: [], messages: null },
    options,
  );
  assert.deepEqual(states, [
    {
      device_feature_external_id: 'ext:hsl-helsinki:stop:hsl-1130446_hsl-1130447:next',
      text: 'No passage announced',
    },
  ]);
  // The timetable only: said so, and no delay published.
  const fromTimetable = buildStopStates(
    fakeGladys,
    OOPPERA_ALL,
    {
      passages: [passage(10, { line: '10', destination: 'Kirurgi', realtime: false, delay: null })],
      messages: [],
    },
    options,
  );
  assert.equal(fromTimetable[0].text, '10 → Kirurgi · 10 min (timetable)');
  assert.deepEqual(
    fromTimetable.map((state) => state.device_feature_external_id.split(':').pop()),
    ['next', 'wait', 'messages'],
  );
  assert.equal(lineStatusText({ state: 'normal', messages: [] }, 'es'), 'Servicio normal');
});

test('a cancelled trip is skipped: the next one is the next passage', () => {
  const states = buildStopStates(
    fakeGladys,
    OOPPERA_ALL,
    {
      passages: [
        passage(4, { line: '4', destination: 'Munkkiniemi', cancelled: true }),
        passage(7, { line: '4', destination: 'Katajanokka' }),
      ],
      messages: null,
    },
    { language: 'fr', now: NOW, timeZone: TZ },
  );
  assert.equal(states[0].text, '4 → Katajanokka · 7 min');
  assert.equal(states[1].state, 7);
});

test('the delay: said from 2 minutes; an early vehicle counts as on time', () => {
  const options = { language: 'de', now: NOW, timeZone: TZ };
  const states = (delay) =>
    buildStopStates(
      fakeGladys,
      KAMPPI_M1,
      { passages: [passage(5, { delay })], messages: null },
      options,
    );
  const late = states(4);
  assert.equal(late[0].text, 'M1 → Vuosaari · 5 Min. (+4 Min.)');
  assert.equal(late.at(-1).state, 4);
  const early = states(-1);
  assert.equal(early[0].text, 'M1 → Vuosaari · 5 Min.');
  assert.equal(early.at(-1).state, 0);
});
