// Scene triggers (transitions, once, baselines) and their payloads, and the
// outputs of the scene actions: flat scalars within the limits of the core.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  detectReminders,
  detectCancellations,
  detectLineChanges,
  detectStopMessages,
  reminderData,
  cancelledData,
  messageData,
  lineEvent,
  nextDeparturesOutputs,
  lineTrafficOutputs,
  pick,
  tolerance,
  TRIGGERS,
  NEXT_DEPARTURES_OUTPUTS,
  LINE_TRAFFIC_OUTPUTS,
  MESSAGE_KEEP_MS,
} from '../src/events.js';
import { parsePassages } from '../src/departures.js';
import { createDigitransitClient } from '../src/digitransit-api.js';
import { parseTraffic, lineTraffic, messagesFor } from '../src/traffic.js';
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
const PASSAGES = parsePassages(await digitransit.departures([{ id: KAMPPI, station: true }]));
const OOPPERA_PASSAGES = parsePassages(
  await digitransit.departures(OOPPERA.map((id) => ({ id, station: false }))),
);
const FOLLOWED = {
  name: 'Kamppi (M1)',
  deviceId: 'ext:hsl-helsinki:stop:hsl-1000201_m1',
  stop: { id: 'hsl-1000201', name: 'Kamppi' },
};
const OOPPERA_FOLLOWED = {
  name: 'Ooppera',
  deviceId: 'ext:hsl-helsinki:stop:hsl-1130446_hsl-1130447',
  stop: { id: 'hsl-1130446_hsl-1130447', name: 'Ooppera' },
};
const LINE_550 = {
  id: '550',
  name: '550',
  mode: 'bus',
  routeIds: ['HSL:2550'],
  deviceId: 'ext:hsl-helsinki:line:550',
};
const LINE_4 = {
  id: '4',
  name: '4',
  mode: 'tram',
  routeIds: ['HSL:1004'],
  deviceId: 'ext:hsl-helsinki:line:4',
};
const traffic = (alerts) => parseTraffic({ alerts });
const ACCIDENT = alert({
  id: 'accident-4',
  header: 'Tram 4: no service between Töölö and Munkkiniemi',
  description: 'Tram 4 does not run between Töölö and Munkkiniemi due to an accident.',
  severity: 'SEVERE',
  effect: 'NO_SERVICE',
  start: -5,
  end: null,
  entities: [route('4')],
});

/**
 * @description Assert a payload fits the scene events of the core.
 * @param {object} data - The payload.
 */
function assertFlat(data) {
  const entries = Object.entries(data);
  assert.ok(entries.length <= 30, `${entries.length} keys`);
  for (const [key, value] of entries) {
    const type = typeof value;
    assert.ok(
      value === null ||
        type === 'boolean' ||
        (type === 'number' && Number.isFinite(value)) ||
        (type === 'string' && value.length <= 1000),
      `${key}: ${JSON.stringify(value)}`,
    );
  }
}

test('reminders: the first reading is a baseline, then once per passage and mark', () => {
  const first = detectReminders({ passages: PASSAGES, fired: undefined, now: NOW });
  assert.deepEqual(first.due, []);
  // 10:30: the M1 in 3 min was due at the 3 mark; remembered, not fired.
  assert.ok(first.fired.some((entry) => entry.mark === 3));
  const later = detectReminders({ passages: PASSAGES, fired: first.fired, now: NOW + MINUTE });
  assert.deepEqual(
    later.due.map(({ passage, mark }) => [passage.line, passage.destination, mark]),
    [
      ['M1', 'Vuosaari', 2],
      ['M1', 'Kivenlahti', 3],
      ['M2', 'Mellunmäki', 5],
    ],
  );
  const again = detectReminders({
    passages: PASSAGES,
    fired: later.fired,
    now: NOW + MINUTE + 20000,
  });
  assert.deepEqual(again.due, []);
  assert.deepEqual([2, 3, 5, 10].map(tolerance), [1, 1, 1.5, 3]);
  // A cancelled trip never reminds.
  const cancelled = detectReminders({
    passages: OOPPERA_PASSAGES,
    fired: [],
    now: NOW + 13 * MINUTE,
  });
  assert.ok(cancelled.due.every(({ passage }) => !passage.cancelled));
});

test('cancellations: the first reading is a baseline, then once per trip, within 90 minutes', () => {
  const first = detectCancellations({ passages: OOPPERA_PASSAGES, fired: undefined, now: NOW });
  assert.deepEqual(first.due, []);
  assert.equal(first.fired.length, 1);
  const known = detectCancellations({ passages: OOPPERA_PASSAGES, fired: first.fired, now: NOW });
  assert.deepEqual(known.due, []);
  const fresh = detectCancellations({ passages: OOPPERA_PASSAGES, fired: [], now: NOW });
  assert.deepEqual(
    fresh.due.map((passage) => [passage.line, passage.destination]),
    [['4', 'Munkkiniemi']],
  );
  const far = detectCancellations({
    passages: OOPPERA_PASSAGES.map((passage) => ({ ...passage, at: passage.at + 100 * MINUTE })),
    fired: [],
    now: NOW,
  });
  assert.deepEqual(far.due, []);
});

test('lines: disrupted, back to normal, new messages; the first reading is a baseline', () => {
  const quiet = traffic([]);
  const lines = [LINE_550, LINE_4];
  const first = detectLineChanges({ lines, traffic: quiet, seen: {}, now: NOW });
  assert.deepEqual(first.changes, []);
  const busy = traffic([...ALERTS, ACCIDENT]);
  const second = detectLineChanges({ lines, traffic: busy, seen: first.seen, now: NOW + MINUTE });
  assert.deepEqual(
    second.changes.map((change) => [change.key, change.line.id, change.message?.id ?? null]),
    [
      [TRIGGERS.LINE_DISRUPTED, '550', 'QWxlcnQ6SFNMOjU1MC1kZXRvdXI='],
      [TRIGGERS.TRAFFIC_MESSAGE, '550', 'QWxlcnQ6SFNMOjU1MC1kZXRvdXI='],
      [TRIGGERS.LINE_DISRUPTED, '4', 'accident-4'],
      [TRIGGERS.TRAFFIC_MESSAGE, '4', 'QWxlcnQ6SFNMOk9vcHBlcmE='],
      [TRIGGERS.TRAFFIC_MESSAGE, '4', 'accident-4'],
    ],
  );
  // Read again: nothing new.
  const third = detectLineChanges({
    lines,
    traffic: busy,
    seen: second.seen,
    now: NOW + 2 * MINUTE,
  });
  assert.deepEqual(third.changes, []);
  // The accident on the 4 is over; the stop moved stays (information).
  const fourth = detectLineChanges({
    lines: [LINE_4],
    traffic: traffic(ALERTS),
    seen: third.seen,
    now: NOW + 3 * MINUTE,
  });
  assert.deepEqual(
    fourth.changes.map((change) => [change.key, change.traffic.state]),
    [[TRIGGERS.LINE_RESTORED, 'info']],
  );
});

test('a disruption fires again when its text changes; a stop notice never does', () => {
  const seen = detectStopMessages({ messages: [], seen: undefined, now: NOW }).seen;
  const of = (alerts) => messagesFor(traffic(alerts), [LINE_4], NOW, ['HSL:1130447']);
  const first = detectStopMessages({ messages: of([ACCIDENT]), seen, now: NOW });
  assert.equal(first.due.length, 1);
  // The same words (only the hash moved): silent.
  const touched = { ...ACCIDENT, alertHash: 1 };
  const second = detectStopMessages({
    messages: of([touched]),
    seen: first.seen,
    now: NOW + MINUTE,
  });
  assert.deepEqual(second.due, []);
  const reworded = { ...ACCIDENT, alertDescriptionText: 'Tram 4 runs only to Töölö.' };
  const third = detectStopMessages({
    messages: of([reworded]),
    seen: second.seen,
    now: NOW + 2 * MINUTE,
  });
  assert.deepEqual(
    third.due.map(({ message, updated }) => [message.id, updated, message.state]),
    [['accident-4', true, 'major']],
  );
  const notice = ALERTS[1];
  const withNotice = detectStopMessages({
    messages: of([reworded, notice]),
    seen: third.seen,
    now: NOW + 3 * MINUTE,
  });
  assert.deepEqual(
    withNotice.due.map(({ message, updated }) => [message.channel, updated]),
    [['notice', false]],
  );
  const renotice = detectStopMessages({
    messages: of([reworded, { ...notice, alertHeaderText: 'Moved again' }]),
    seen: withNotice.seen,
    now: NOW + 4 * MINUTE,
  });
  assert.deepEqual(renotice.due, [], 'a notice never fires as an update');
  // Forgotten a week after it disappeared.
  const later = detectStopMessages({
    messages: [],
    seen: renotice.seen,
    now: NOW + MESSAGE_KEEP_MS + 5 * MINUTE,
  });
  assert.deepEqual(later.seen, {});
});

test('payloads: flat scalars, a summary in every language', () => {
  setBrand('hsl');
  const [first] = PASSAGES;
  const busy = traffic(ALERTS);
  const bus = lineTraffic(busy, LINE_550, NOW);
  const cancelled = OOPPERA_PASSAGES.find((passage) => passage.cancelled);
  for (const language of LANGUAGES) {
    const soon = reminderData(FOLLOWED, first, 3, { language, timeZone: TZ });
    assertFlat(soon);
    assert.equal(soon.time, '10:33');
    assert.equal(soon.minutes, '3');
    assert.equal(soon.delay, 1);
    const gone = cancelledData(OOPPERA_FOLLOWED, cancelled, { language, timeZone: TZ });
    assertFlat(gone);
    assert.deepEqual(
      [gone.stop, gone.line, gone.destination, gone.time],
      [OOPPERA_FOLLOWED.deviceId, '4', 'Munkkiniemi', '10:45'],
    );
    const message = messageData({ deviceId: LINE_550.deviceId, name: 'Bus 550' }, bus.messages[0], {
      language,
      timeZone: TZ,
      lines: '550',
    });
    assertFlat(message);
    assert.deepEqual(
      [message.kind, message.state, message.updated, message.start, message.end],
      ['disruption', 'disrupted', false, '01/12 10:10', '01/12 11:30'],
    );
    const disrupted = lineEvent(
      { key: TRIGGERS.LINE_DISRUPTED, line: LINE_550, traffic: bus, message: bus.messages[0] },
      { language, timeZone: TZ },
    );
    assertFlat(disrupted.data);
    const restored = lineEvent(
      {
        key: TRIGGERS.LINE_RESTORED,
        line: LINE_550,
        traffic: lineTraffic(traffic([]), LINE_550, NOW),
      },
      { language, timeZone: TZ },
    );
    assert.deepEqual(Object.keys(restored.data), ['line', 'line_name', 'state', 'summary']);
  }
  const notice = busy.messages.find((message) => message.channel === 'notice');
  const fr = messageData({ deviceId: 'x', name: 'Ooppera' }, notice, {
    language: 'fr',
    timeZone: TZ,
    lines: '4',
  });
  assert.equal(
    fr.summary,
    'HSL Info à l’arrêt (4) : Ooppera: the stop of tram 4 towards Munkkiniemi has moved',
  );
  assert.equal(
    cancelledData(OOPPERA_FOLLOWED, cancelled, { language: 'fr', timeZone: TZ }).summary,
    '4 vers Munkkiniemi de 10:45 à Ooppera est supprimé.',
  );
  // The M2 runs 4 minutes late.
  const m2 = PASSAGES.find((passage) => passage.line === 'M2' && passage.delay === 4);
  assert.equal(
    reminderData(FOLLOWED, m2, 5, { language: 'de', timeZone: TZ }).summary,
    'M2 Richtung Mellunmäki fährt an Kamppi in 5 Min. ab (10:36, 4 Min. verspätet).',
  );
  const scheduled = OOPPERA_PASSAGES.find((passage) => !passage.realtime);
  assert.equal(
    reminderData(OOPPERA_FOLLOWED, scheduled, 10, { language: 'fr', timeZone: TZ }).summary,
    '10 vers Kirurgi passe à Ooppera dans 10 min (10:40, horaire théorique).',
  );
});

test('scene action outputs: only the declared keys; a cancelled trip is skipped', () => {
  const outputs = pick(
    nextDeparturesOutputs({
      followed: FOLLOWED,
      passages: PASSAGES,
      now: NOW,
      language: 'fr',
      timeZone: TZ,
    }),
    NEXT_DEPARTURES_OUTPUTS,
  );
  assert.deepEqual(outputs, {
    stop_name: 'Kamppi (M1)',
    found: true,
    line: 'M1',
    destination: 'Vuosaari',
    minutes: 3,
    time: '10:33',
    realtime: true,
    delay: 1,
    following_minutes: 4,
    summary: 'Prochain passage à Kamppi : M1 vers Vuosaari dans 3 min. Le suivant dans 4 min.',
  });
  const after = nextDeparturesOutputs({
    followed: OOPPERA_FOLLOWED,
    passages: OOPPERA_PASSAGES.filter((p) => p.cancelled),
    now: NOW,
    language: 'en',
    timeZone: TZ,
  });
  assert.equal(after.found, false);
  const none = nextDeparturesOutputs({
    followed: FOLLOWED,
    passages: [],
    now: NOW,
    language: 'en',
    timeZone: TZ,
  });
  assert.deepEqual(
    [none.found, none.minutes, none.following_minutes, none.delay],
    [false, -1, -1, 0],
  );
  const line = pick(
    lineTrafficOutputs({
      line: LINE_550,
      traffic: lineTraffic(traffic(ALERTS), LINE_550, NOW),
      language: 'fr',
    }),
    LINE_TRAFFIC_OUTPUTS,
  );
  assert.deepEqual(Object.keys(line), LINE_TRAFFIC_OUTPUTS);
  assert.equal(line.state, 'disrupted');
  assert.equal(line.disrupted, true);
  assert.equal(line.message_count, 1);
  assert.equal(line.summary, 'Bus 550 : Perturbé. Bus 550, diversion route');
});
