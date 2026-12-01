import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeConfig,
  readLanguage,
  readInterval,
  parseAddedStops,
  MAX_ADDED_STOPS,
} from '../src/config.js';

test('key, region, data language, stops, lines, accessibility, interval and language', () => {
  const config = normalizeConfig({
    api_key: ' abc123 ',
    region: 'waltti',
    data_language: 'fi',
    stop_1: ' Kamppi ',
    stop_1_line: 'M1',
    stop_1_direction: 'Vuosaari',
    stop_3: 'H0113',
    lines: '550, M1, 4, 550',
    accessibility: true,
    interval: '120',
    language: 'de',
  });
  assert.deepEqual(config, {
    apiKey: 'abc123',
    region: 'waltti',
    dataLanguage: 'fi',
    stops: [
      { slot: 1, stop: 'Kamppi', line: 'M1', direction: 'Vuosaari' },
      { slot: 3, stop: 'H0113', line: '', direction: '' },
    ],
    addedStops: [],
    lines: ['550', 'M1', '4'],
    accessibility: true,
    interval: 120,
    language: 'de',
  });
});

test('defaults and bounds', () => {
  const config = normalizeConfig({ region: 'mars', data_language: 'de', interval: '7' });
  assert.equal(config.apiKey, '');
  assert.equal(config.region, 'hsl');
  assert.equal(config.dataLanguage, 'en');
  assert.equal(config.interval, 60);
  assert.equal(config.language, 'auto');
  assert.equal(config.accessibility, false);
  assert.equal(normalizeConfig({ accessibility: 'true' }).accessibility, true);
  assert.deepEqual(normalizeConfig(null).stops, []);
  assert.equal(readInterval(30), 30);
  assert.equal(readLanguage({ last_language: 'fr' }, 'en'), 'fr');
  assert.equal(readLanguage({ last_language: 'french' }, 'en'), 'en');
});

test('the stops added with the buttons follow the three of the form', () => {
  const added = [
    { stop: 'HSL:1130446', line: '4', direction: '' },
    { stop: '' },
    'junk',
    ...Array.from({ length: 10 }, (_, i) => ({ stop: `HSL:${i}` })),
  ];
  const config = normalizeConfig({ stop_2: 'Kamppi', added_stops: added });
  assert.deepEqual(config.stops.slice(0, 2), [
    { slot: 2, stop: 'Kamppi', line: '', direction: '' },
    { slot: null, added: 1, stop: 'HSL:1130446', line: '4', direction: '' },
  ]);
  assert.equal(config.addedStops.length, MAX_ADDED_STOPS);
  assert.deepEqual(parseAddedStops(JSON.stringify([{ stop: 'X' }])), [
    { stop: 'X', line: '', direction: '' },
  ]);
  assert.deepEqual(parseAddedStops('{broken'), []);
});
