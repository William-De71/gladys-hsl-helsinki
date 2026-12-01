// The whole integration against the fake Gladys of the SDK
// (`@gladysassistant/integration-sdk/testing`), which checks the discovered
// devices, the states and the scene events like the host API does, and a
// fake Digitransit that executes every query against the schema of the real
// API (test/helpers/fixtures.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import {
  createApp,
  SCENE_ACTIONS,
  ACTIONS,
  IDLE_INTERVAL_MS,
  TRAFFIC_INTERVAL_MS,
} from '../src/app.js';
import { WIDGETS } from '../src/widgets.js';
import { TRIGGERS } from '../src/events.js';
import {
  fakeDigitransit,
  storePath,
  silent,
  departure,
  alert,
  route,
  stopEntity,
  NOW,
  TZ,
  API_URL,
  KEY,
} from './helpers/fixtures.js';

const CONFIG = {
  api_key: KEY,
  stop_1: 'Kamppi',
  stop_1_line: 'M1',
  stop_1_direction: 'Vuosaari',
  stop_2: 'Ooppera',
  stop_3: 'Nowhere',
  lines: '550, 4, Z9',
  interval: '60',
  language: 'fr',
};
const PREFIX = 'ext:test-integration';
const KAMPPI_M1 = `${PREFIX}:stop:hsl-1000201_m1_vuosaari`;
const OOP = `${PREFIX}:stop:hsl-1130446_hsl-1130447`;
const LINE_550 = `${PREFIX}:line:550`;
const LINE_4 = `${PREFIX}:line:4`;
const MINUTE = 60 * 1000;

/**
 * @description The integration, connected to a fake Gladys and a fake Digitransit.
 * @param {object} [options] - `{ config, path, logger, api }`.
 * @returns {Promise<object>} `{ gladys, app, api, clock, path }`.
 */
async function startApp({ config = CONFIG, path = storePath(), logger = silent, api } = {}) {
  const clock = { now: NOW };
  const digitransit = api ?? fakeDigitransit();
  const gladys = createFakeGladys({ config });
  const app = createApp(gladys, {
    fetch: digitransit,
    baseUrl: API_URL,
    storePath: path,
    now: () => clock.now,
    timeZone: TZ,
    timers: false,
    logger,
  });
  await gladys.connect();
  await app.whenReady();
  return { gladys, app, api: digitransit, clock, path };
}

const created = async (gladys, externalId) => {
  const device = gladys.fake.discoveredDevices.find((d) => d.external_id === externalId);
  assert.ok(device, `${externalId} is offered`);
  await gladys.fake.deviceCreated(device);
  return device;
};
const eventsOf = (gladys, key) => gladys.fake.sceneEvents.filter((event) => event.key === key);
const message = async (gladys, key, fields) => (await gladys.fake.action(key, fields)).data.message;
const widget = async (gladys, key, options) => {
  const answer = await gladys.fake.widgetGet(key, options);
  assert.equal(answer.success, true);
  assert.deepEqual(validateWidgetContent(answer.data.content), [], key);
  return answer.data.content;
};
const count = (api, operation) => api.operations().filter((op) => op === operation).length;
const place = (api, id) => api.state.places.find((entry) => entry.gtfsId === id);

test('stops and lines become devices; unknown names are reported; one request for every stop', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => [device.external_id, device.name]),
    [
      [KAMPPI_M1, 'HSL Kamppi (M1 → Vuosaari)'],
      [OOP, 'HSL Ooppera'],
      [LINE_550, 'HSL bus 550'],
      [LINE_4, 'HSL tram 4'],
    ],
  );
  // Resolved once, then ONE departures query for both stops, the alerts once.
  assert.deepEqual(api.operations().slice(-2), ['Departures', 'Alerts']);
  assert.equal(count(api, 'Departures'), 1);
  assert.deepEqual(api.calls.find((call) => call.operation === 'Departures').variables, {
    count: 40,
    range: 7200,
    id0: 'HSL:1000201',
    id1: 'HSL:1130446',
    id2: 'HSL:1130447',
  });
  assert.ok(api.calls.every((call) => call.key === KEY && call.language === 'en'));
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, true);
  assert.equal(
    status.message.fr,
    'Connecté à HSL : 2 arrêt(s) lus toutes les 60 s, 2 ligne(s) suivie(s). Inconnu ou ambigu : Nowhere. Lignes inconnues de HSL : Z9.',
  );
  // The first readings are a baseline: nothing fires.
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('created devices get their states, sent again after the creation', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, KAMPPI_M1);
  await created(gladys, OOP);
  await created(gladys, LINE_550);
  await created(gladys, LINE_4);
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:next`), 'M1 → Vuosaari · 3 min');
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:wait`), 3);
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:following`), 9);
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:delay`), 1);
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:messages`), 0);
  // The stop of the 4 towards Munkkiniemi has moved: Ooppera carries it.
  assert.equal(gladys.fake.lastState(`${OOP}:messages`), 1);
  assert.equal(gladys.fake.lastState(`${OOP}:next`), '4 → Munkkiniemi · 5 min');
  assert.equal(gladys.fake.lastState(`${LINE_550}:status`), 'Perturbé : Bus 550, diversion route');
  assert.equal(gladys.fake.lastState(`${LINE_550}:messages`), 1);
  assert.match(gladys.fake.lastState(`${LINE_4}:status`), /^Information : Ooppera/);
  // Later: the M1 runs 4 minutes late, then by the timetable only.
  clock.now += 2 * MINUTE;
  place(api, 'HSL:1040601').departures = [departure('M1', 'Vuosaari', 13, { delay: 4 })];
  await app.readStops();
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:wait`), 11);
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:delay`), 4);
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:next`), 'M1 → Vuosaari · 11 min (+4 min)');
  clock.now += 2 * MINUTE;
  place(api, 'HSL:1040601').departures = [departure('M1', 'Vuosaari', 13, { realtime: false })];
  await app.readStops();
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:next`), 'M1 → Vuosaari · 9 min (théorique)');
  // Without a forecast there is no delay: the last one stays.
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:delay`), 4);
  // Nothing more announced: the waits keep their last value.
  clock.now += 2 * MINUTE;
  place(api, 'HSL:1040601').departures = [];
  await app.readStops();
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:next`), 'Aucun passage annoncé');
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:wait`), 9);
});

test('departure soon fires once per passage and mark', async (t) => {
  const { gladys, app, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  clock.now += MINUTE;
  await app.readStops();
  await app.checkReminders();
  const soon = eventsOf(gladys, TRIGGERS.DEPARTURE_SOON);
  assert.deepEqual(
    soon.map((event) => [
      event.data.stop,
      event.data.minutes,
      event.data.line,
      event.data.time,
      event.data.delay,
    ]),
    [
      [KAMPPI_M1, '2', 'M1', '10:33', 1],
      // The 10 towards Pikku Huopalahti at 10:41 reaches its 10 minutes.
      [OOP, '10', '10', '10:41', 0],
    ],
  );
  assert.equal(soon[0].data.summary, 'M1 vers Vuosaari passe à Kamppi dans 2 min (10:33).');
  clock.now += 20 * 1000;
  await app.checkReminders();
  assert.equal(eventsOf(gladys, TRIGGERS.DEPARTURE_SOON).length, 2);
  // Ooppera: the 4 towards Katajanokka at 10:37, 5 minutes before; the 4
  // towards Munkkiniemi at 10:35, 3 minutes before.
  clock.now += 40 * 1000;
  await app.checkReminders();
  assert.deepEqual(
    eventsOf(gladys, TRIGGERS.DEPARTURE_SOON).map((event) => [event.data.stop, event.data.minutes]),
    [
      [KAMPPI_M1, '2'],
      [OOP, '10'],
      // The 4 towards Munkkiniemi at 10:35.
      [OOP, '3'],
      [OOP, '5'],
    ],
  );
});

test('a departure cancelled after the first reading fires once', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const ooppera = place(api, 'HSL:1130447');
  ooppera.departures[1] = departure('10', 'Pikku Huopalahti', 11, { state: 'CANCELED' });
  clock.now += MINUTE;
  await app.readStops();
  const cancelled = eventsOf(gladys, TRIGGERS.DEPARTURE_CANCELLED);
  assert.deepEqual(
    cancelled.map((event) => [
      event.data.stop,
      event.data.line,
      event.data.destination,
      event.data.time,
    ]),
    [[OOP, '10', 'Pikku Huopalahti', '10:41']],
  );
  assert.equal(
    cancelled[0].data.summary,
    '10 vers Pikku Huopalahti de 10:41 à Ooppera est supprimé.',
  );
  clock.now += MINUTE;
  await app.readStops();
  assert.equal(eventsOf(gladys, TRIGGERS.DEPARTURE_CANCELLED).length, 1);
  // The widget shows it crossed out.
  const content = await widget(gladys, WIDGETS.DEPARTURES, {
    language: 'en',
    settings: { stop: OOP },
  });
  assert.ok(content.components[2].items.some((item) => item.value.includes('✕')));
});

test('traffic: a line disrupted, a new message, back to normal; a stop gets its own', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, LINE_4);
  assert.match(gladys.fake.lastState(`${LINE_4}:status`), /^Information/);
  api.state.alerts.push(
    alert({
      id: 'accident-4',
      header: 'Tram 4: no service between Töölö and Munkkiniemi',
      severity: 'SEVERE',
      effect: 'NO_SERVICE',
      start: 2,
      end: null,
      entities: [route('4')],
    }),
    alert({
      id: 'ooppera-closed',
      header: 'Ooppera: stop towards Katajanokka closed',
      severity: 'WARNING',
      effect: 'OTHER_EFFECT',
      start: 2,
      entities: [stopEntity('HSL:1130446')],
    }),
  );
  clock.now += TRAFFIC_INTERVAL_MS;
  await app.readTraffic();
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => [
      event.key,
      event.data.line ?? event.data.device,
      event.data.title,
    ]),
    [
      [TRIGGERS.LINE_DISRUPTED, LINE_4, 'Tram 4: no service between Töölö and Munkkiniemi'],
      [TRIGGERS.TRAFFIC_MESSAGE, LINE_4, 'Tram 4: no service between Töölö and Munkkiniemi'],
      [TRIGGERS.TRAFFIC_MESSAGE, OOP, 'Ooppera: stop towards Katajanokka closed'],
    ],
  );
  const [disrupted, lineMessage, stopMessage] = gladys.fake.sceneEvents;
  assert.equal(disrupted.data.state, 'major');
  assert.equal(lineMessage.data.kind, 'disruption');
  assert.equal(
    lineMessage.data.summary,
    'HSL Perturbation (4) : Tram 4: no service between Töölö and Munkkiniemi',
  );
  assert.equal(stopMessage.data.kind, 'notice');
  assert.match(gladys.fake.lastState(`${LINE_4}:status`), /^Très perturbé : Tram 4/);
  // Read again: nothing new.
  clock.now += TRAFFIC_INTERVAL_MS;
  await app.readTraffic();
  assert.equal(gladys.fake.sceneEvents.length, 3);
  // Its text changes: the message fires again, as an update.
  api.state.alerts.find((entry) => entry.id === 'accident-4').alertDescriptionText =
    'Tram 4 runs only between Katajanokka and Töölö.';
  clock.now += TRAFFIC_INTERVAL_MS;
  await app.readTraffic();
  assert.deepEqual(
    eventsOf(gladys, TRIGGERS.TRAFFIC_MESSAGE)
      .slice(2)
      .map((event) => [event.data.device, event.data.updated, event.data.state]),
    [[LINE_4, true, 'major']],
  );
  // Then the alert is gone.
  api.state.alerts = api.state.alerts.filter((entry) => entry.id !== 'accident-4');
  clock.now += TRAFFIC_INTERVAL_MS;
  await app.readTraffic();
  assert.deepEqual(
    eventsOf(gladys, TRIGGERS.LINE_RESTORED).map((event) => [event.data.line, event.data.state]),
    [[LINE_4, 'info']],
  );
  // Within 5 minutes, not read again.
  const asked = count(api, 'Alerts');
  clock.now += MINUTE;
  await app.readTraffic();
  assert.equal(count(api, 'Alerts'), asked);
});

test('accessibility issues are counted only when followed', async (t) => {
  const followed = await startApp({ config: { ...CONFIG, accessibility: true } });
  t.after(() => followed.gladys.fake.shutdown());
  await created(followed.gladys, KAMPPI_M1);
  // The elevator of platform 1 of Kamppi.
  assert.equal(followed.gladys.fake.lastState(`${KAMPPI_M1}:messages`), 1);
  const ignored = await startApp();
  t.after(() => ignored.gladys.fake.shutdown());
  await created(ignored.gladys, KAMPPI_M1);
  assert.equal(ignored.gladys.fake.lastState(`${KAMPPI_M1}:messages`), 0);
});

test('a restart remembers what fired and what was resolved, even with the API down', async (t) => {
  const path = storePath();
  const first = await startApp({ path });
  first.clock.now += MINUTE;
  await first.app.readStops();
  await first.gladys.fake.shutdown();
  const second = await startApp({ path });
  t.after(() => second.gladys.fake.shutdown());
  assert.deepEqual(
    second.api.operations().filter((op) => op === 'Search' || op === 'Routes'),
    [],
    'nothing resolved again',
  );
  second.clock.now += MINUTE;
  await second.app.readStops();
  await second.app.readTraffic({ force: true });
  assert.deepEqual(second.gladys.fake.sceneEvents, []);
  const api = fakeDigitransit();
  api.state.fail = 'network';
  const third = await startApp({ path, api });
  t.after(() => third.gladys.fake.shutdown());
  assert.equal(third.gladys.fake.discoveredDevices.length, 4);
  assert.equal(third.gladys.fake.connectionStatus.connected, false);
});

test('without a key: the status says where to get one, nothing is asked', async (t) => {
  const { gladys, api } = await startApp({ config: { ...CONFIG, api_key: '' } });
  t.after(() => gladys.fake.shutdown());
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /portal-api\.digitransit\.fi/);
  assert.deepEqual(api.calls, []);
  const content = await widget(gladys, WIDGETS.TRAFFIC, { language: 'en', settings: {} });
  assert.match(content.components[0].text, /subscription key/);
  assert.match((await message(gladys, ACTIONS.SEARCH_STOP, { query: 'Kamppi' })).fr, /clé/);
  assert.match((await message(gladys, ACTIONS.TEST_CONNECTION)).en, /subscription key/);
});

test('a refused key: disconnected, said plainly, never retried in a loop', async (t) => {
  const { gladys, api } = await startApp({ config: { ...CONFIG, api_key: 'wrong-key-0000' } });
  t.after(() => gladys.fake.shutdown());
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /refuse la clé d’abonnement/);
  assert.ok(api.calls.every((call) => call.key === 'wrong-key-0000'));
});

test('the rate limit (HTTP 429): every request pauses for 5 minutes', async (t) => {
  const { gladys, app, clock, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  api.state.fail = 429;
  clock.now += MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(
    gladys.fake.connectionStatus.message.fr,
    /demande de ralentir : reprise des lectures à 10:36/,
  );
  const asked = api.calls.length;
  api.state.fail = null;
  clock.now += 2 * MINUTE;
  await app.readStops();
  await app.readTraffic({ force: true });
  assert.equal(api.calls.length, asked);
  clock.now += 4 * MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('the API out of reach: disconnected, the last readings stay, tried again at the next interval', async (t) => {
  const { gladys, app, clock, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, KAMPPI_M1);
  api.state.fail = 503;
  clock.now += MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /does not answer \(HTTP 503/);
  assert.equal(gladys.fake.lastState(`${KAMPPI_M1}:wait`), 3);
  const asked = count(api, 'Departures');
  clock.now += 20 * 1000;
  await app.readStops();
  assert.equal(count(api, 'Departures'), asked);
  api.state.fail = null;
  clock.now += 40 * 1000;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('at night (nothing announced within 45 minutes), the stops are read every 10 minutes', async (t) => {
  const api = fakeDigitransit();
  for (const entry of api.state.places) {
    entry.departures = entry.departures.map((item) => ({
      ...item,
      realtimeDeparture: item.realtimeDeparture + 65 * 60,
      scheduledDeparture: item.scheduledDeparture + 65 * 60,
    }));
  }
  const { gladys, app, clock } = await startApp({ api });
  t.after(() => gladys.fake.shutdown());
  const before = count(api, 'Departures');
  clock.now += 5 * MINUTE;
  await app.readStops();
  assert.equal(count(api, 'Departures'), before);
  clock.now += IDLE_INTERVAL_MS - 5 * MINUTE;
  await app.readStops();
  assert.equal(count(api, 'Departures'), before + 1);
});

test('widgets: departures of a followed, a typed and several stops; traffic of the followed lines', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const followed = await widget(gladys, WIDGETS.DEPARTURES, { language: 'fr', settings: {} });
  assert.equal(followed.components[0].text, 'Kamppi (M1 → Vuosaari)');
  assert.deepEqual(
    followed.components[2].items.map((item) => [item.label, item.value]),
    [['M1 → Vuosaari', '3 · 9 min']],
  );
  // A widget within a minute reuses the reading.
  assert.equal(count(api, 'Departures'), 1);
  const typed = await widget(gladys, WIDGETS.DEPARTURES, {
    language: 'en',
    settings: { stop_name: 'H0113' },
  });
  assert.equal(typed.components[0].text, 'Ooppera');
  assert.deepEqual(api.calls.at(-1).variables.id0, 'HSL:1130446');
  assert.deepEqual(
    typed.components[2].items.map((item) => [item.label, item.value]),
    [
      ['4 → Katajanokka', '7 min'],
      ['10 → Kirurgi', '10* min'],
    ],
  );
  assert.equal(typed.components[1].text, 'HSL · © Digitransit · 10:30 · * timetable');
  const several = await widget(gladys, WIDGETS.DEPARTURES, {
    language: 'fr',
    settings: { stops: [KAMPPI_M1, OOP] },
  });
  assert.equal(several.components[0].text, 'Kamppi · Ooppera');
  const unknown = await widget(gladys, WIDGETS.DEPARTURES, {
    language: 'fr',
    settings: { stop_name: 'Nowhere' },
  });
  assert.equal(unknown.components[0].text, 'Inconnu ou ambigu : Nowhere.');
  const traffic = await widget(gladys, WIDGETS.TRAFFIC, { language: 'fr', settings: {} });
  assert.deepEqual(
    traffic.components[1].items.map((item) => [item.label, item.value]),
    [
      ['Bus 550', 'Perturbé'],
      ['Tram 4', 'Information'],
    ],
  );
  assert.deepEqual(
    traffic.components[2].items.map((item) => item.badge.text),
    ['550', '4'],
  );
  const typedLines = await widget(gladys, WIDGETS.TRAFFIC, {
    language: 'de',
    settings: { lines: 'M2, 550' },
  });
  assert.deepEqual(
    typedLines.components[1].items.map((item) => [item.label, item.value]),
    [
      ['Metro M2', 'Normaler Betrieb'],
      ['Bus 550', 'Gestört'],
    ],
  );
});

test('the traffic widget without anything followed shows the lines of the stops, else the metro', async (t) => {
  const stopsOnly = await startApp({ config: { api_key: KEY, stop_1: 'Ooppera' } });
  t.after(() => stopsOnly.gladys.fake.shutdown());
  const ofStops = await widget(stopsOnly.gladys, WIDGETS.TRAFFIC, { language: 'en', settings: {} });
  assert.deepEqual(
    ofStops.components[1].items.map((item) => item.label),
    ['Tram 4', 'Tram 10'],
  );
  const nothing = await startApp({ config: { api_key: KEY } });
  t.after(() => nothing.gladys.fake.shutdown());
  assert.equal(nothing.gladys.fake.connectionStatus.connected, true);
  const metro = await widget(nothing.gladys, WIDGETS.TRAFFIC, { language: 'en', settings: {} });
  assert.deepEqual(
    metro.components[1].items.map((item) => item.label),
    ['Metro M1', 'Metro M2'],
  );
});

test('scene actions: the next passages of a stop, the traffic of a line', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const next = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_DEPARTURES, { stop: OOP });
  assert.equal(next.success, true);
  assert.deepEqual(next.data.outputs ?? next.data, {
    stop_name: 'Ooppera',
    found: true,
    line: '4',
    destination: 'Munkkiniemi',
    minutes: 5,
    time: '10:35',
    realtime: true,
    delay: 0,
    following_minutes: 7,
    summary: 'Prochain passage à Ooppera : 4 vers Munkkiniemi dans 5 min. Le suivant dans 7 min.',
  });
  const line = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_LINE_TRAFFIC, { line: LINE_550 });
  const outputs = line.data.outputs ?? line.data;
  assert.equal(outputs.line_name, 'Bus 550');
  assert.equal(outputs.state, 'disrupted');
  assert.equal(outputs.disrupted, true);
  assert.equal(outputs.title, 'Bus 550, diversion route');
  const other = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_LINE_TRAFFIC, { line_name: 'M2' });
  assert.equal((other.data.outputs ?? other.data).line_name, 'Métro M2');
});

test('find, add, list and remove stops', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const found = await message(gladys, ACTIONS.SEARCH_STOP, { query: 'Oop' });
  assert.equal(
    found.fr,
    'Saisissez le nom, le code (H1234) ou l’identifiant entre crochets (HSL:… ; une gare : tous ses quais) :\n• Ooppera (H0113) [HSL:1130446]\n• Ooppera (H0114) [HSL:1130447]',
  );
  const byCode = await message(gladys, ACTIONS.SEARCH_STOP, { query: 'H4321' });
  assert.match(byCode.en, /• Itäkeskus \(M\) \(H4321\) \[HSL:1453601\]/);
  const added = await message(gladys, ACTIONS.ADD_STOP, { stop: 'H4321', line: '550' });
  assert.match(added.en, /^Stop added: Itäkeskus \(M\) \(550\)\. 3 stop\(s\) followed/);
  assert.deepEqual(gladys.fake.config.added_stops, [
    { stop: 'HSL:1453601', line: '550', direction: '' },
  ]);
  assert.ok(
    gladys.fake.discoveredDevices.some((d) => d.external_id === `${PREFIX}:stop:hsl-1453601_550`),
  );
  // Only the new stop is read.
  assert.deepEqual(api.calls.filter((call) => call.operation === 'Departures').at(-1).variables, {
    count: 20,
    range: 7200,
    id0: 'HSL:1453601',
  });
  const again = await message(gladys, ACTIONS.ADD_STOP, { stop: 'HSL:1453601', line: '550' });
  assert.match(again.en, /already followed/);
  const list = await message(gladys, ACTIONS.LIST_STOPS);
  assert.equal(
    list.en,
    '4 stop(s) followed:\n1. Kamppi (M1 → Vuosaari) (form, stop 1)\n2. Ooppera (form, stop 2)\n3. Nowhere (form, stop 3, unknown or ambiguous)\n4. Itäkeskus (M) (550)',
  );
  const inForm = await message(gladys, ACTIONS.REMOVE_STOP, { stop: '1' });
  assert.match(inForm.en, /stop 1 of the form/);
  const removed = await message(gladys, ACTIONS.REMOVE_STOP, { stop: '4' });
  assert.match(removed.en, /^Stop removed: Itäkeskus \(M\) \(550\)/);
  assert.deepEqual(gladys.fake.config.added_stops, []);
});

test('test the connection: key, stops, alerts', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const answer = await message(gladys, ACTIONS.TEST_CONNECTION);
  assert.match(
    answer.fr,
    /^Clé Digitransit acceptée \(HSL\) · trafic : 4 message\(s\) sur le réseau · /,
  );
  assert.match(answer.fr, /Kamppi \(M1 → Vuosaari\) : 2 passage\(s\), prochain M1 dans 3 min/);
  assert.match(answer.fr, /inconnu ou ambigu : Nowhere · Lignes inconnues de HSL : Z9\.$/);
});

test('the diagnostic goes to the logs, never the key', async (t) => {
  const lines = [];
  const logger = {
    info: (...args) => lines.push(args.join(' ')),
    warn: (...args) => lines.push(args.join(' ')),
    error: (...args) => lines.push(args.map(String).join(' ')),
    debug() {},
  };
  const { gladys } = await startApp({ logger });
  t.after(() => gladys.fake.shutdown());
  const answer = await message(gladys, ACTIONS.DIAGNOSTIC);
  assert.match(answer.en, /HSL Helsinki diagnostic/);
  const report = lines.find((line) => line.includes('HSL Helsinki diagnostic 1/'));
  assert.ok(report);
  assert.match(report, /"key":"hsl-1000201_m1_vuosaari"/);
  assert.match(report, /"region":"hsl"/);
  assert.match(report, /"key":"set \(26 characters\)"/);
  assert.match(report, /M1>Vuosaari HSL:1040601 08:33Z \+1/);
  assert.match(
    report,
    /4>Munkkiniemi HSL:1130447 08:45Z sched CANCELED|4>Munkkiniemi HSL:1130447 08:45Z \+0 CANCELED/,
  );
  for (const line of lines) {
    assert.doesNotMatch(line, new RegExp(KEY), 'the key never goes to the logs');
  }
});

test('the data language and the region reach the API; a new region resolves again', async (t) => {
  const { gladys, api } = await startApp({
    config: { ...CONFIG, data_language: 'sv', lines: '' },
  });
  t.after(() => gladys.fake.shutdown());
  assert.ok(api.calls.every((call) => call.language === 'sv'));
  const resolved = count(api, 'Search');
  await gladys.fake.configUpdated({ ...CONFIG, lines: '', region: 'waltti' });
  assert.ok(count(api, 'Search') > resolved, 'resolved again in the new region');
  assert.equal(api.calls.at(-1).router, 'waltti');
  assert.match(gladys.fake.connectionStatus.message.en, /^Connected to Digitransit/);
});
