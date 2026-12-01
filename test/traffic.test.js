// The alerts of Digitransit -> messages, the state of a line, the messages of a stop.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseTraffic,
  messageOf,
  messageState,
  instantOf,
  targetsOf,
  messageAt,
  lineTraffic,
  messagesFor,
  concerns,
  onLine,
  plainText,
  titleOf,
} from '../src/traffic.js';
import { ALERTS, NOW, at, alert, route, stopEntity, ROUTES } from './helpers/fixtures.js';

const MINUTE = 60000;
const traffic = parseTraffic({ alerts: ALERTS });
const byTitle = (title) => traffic.messages.find((m) => m.title.startsWith(title));
const LINE_550 = { id: '550', name: '550', routeIds: ['HSL:2550'], types: [3] };
const LINE_4 = { id: '4', name: '4', routeIds: ['HSL:1004'], types: [0] };
const LINE_M2 = { id: 'M2', name: 'M2', routeIds: ['HSL:31M2'], types: [1] };

test('an alert becomes a message: channel, weight, targets, period', () => {
  assert.equal(traffic.messages.length, 4);
  const detour = byTitle('Bus 550');
  assert.equal(detour.channel, 'disruption');
  assert.equal(detour.state, 'disrupted');
  assert.deepEqual(detour.routeIds, ['HSL:2550']);
  assert.deepEqual(detour.lineIds, ['550']);
  assert.equal(detour.network, false);
  assert.equal(detour.start, NOW - 20 * MINUTE);
  assert.equal(detour.end, NOW + 60 * MINUTE);
  assert.match(detour.text, /road works/);
  assert.equal(detour.url, 'https://www.hsl.fi/en');
  const moved = byTitle('Ooppera');
  assert.equal(moved.channel, 'notice');
  assert.equal(moved.state, 'disrupted', 'a stop moved changes the journey');
  assert.deepEqual(moved.stopIds, ['HSL:1130447']);
  assert.equal(byTitle('Kamppi').channel, 'accessibility');
  assert.equal(byTitle('Kamppi').state, 'info');
  assert.equal(byTitle('Metro M2').state, 'major');
});

test('weights from severity and effect', () => {
  const state = (severity, effect) =>
    messageState({ alertSeverityLevel: severity, alertEffect: effect }, 'disruption');
  assert.equal(state('SEVERE', 'OTHER_EFFECT'), 'major');
  assert.equal(state('WARNING', 'NO_SERVICE'), 'major');
  assert.equal(state('INFO', 'NO_SERVICE'), 'disrupted');
  assert.equal(state('WARNING', 'OTHER_EFFECT'), 'disrupted');
  assert.equal(state('INFO', 'SIGNIFICANT_DELAYS'), 'disrupted');
  assert.equal(state('INFO', 'ADDITIONAL_SERVICE'), 'info');
  assert.equal(state('UNKNOWN_SEVERITY', null), 'info');
});

test('targets: the whole network, a route type, trips and patterns', () => {
  assert.equal(targetsOf([]).network, true);
  assert.equal(targetsOf([{ __typename: 'Agency', gtfsId: 'HSL:HSL' }]).network, true);
  const types = targetsOf([{ __typename: 'RouteType', routeType: 0 }]);
  assert.deepEqual([types.types, types.network, types.stopOnly], [[0], false, false]);
  const trip = targetsOf([{ __typename: 'Trip', route: ROUTES[4] }]);
  assert.deepEqual(trip.routeIds, ['HSL:1004']);
  const onTrip = targetsOf([
    { __typename: 'StopOnTrip', stop: { gtfsId: 'HSL:1' }, trip: { route: ROUTES[550] } },
  ]);
  assert.deepEqual(
    [onTrip.stopIds, onTrip.routeIds, onTrip.stopOnly],
    [['HSL:1'], ['HSL:2550'], true],
  );
  assert.equal(targetsOf([{ __typename: 'Unknown', description: 'x' }]).network, false);
});

test('times: RFC 3339 only, never a local time guessed', () => {
  assert.equal(instantOf('2026-12-01T10:30:00+02:00'), NOW);
  assert.equal(instantOf('2026-12-01T08:30:00Z'), NOW);
  assert.equal(instantOf('2026-12-01T10:30:00'), null);
  assert.equal(instantOf(NOW / 1000), NOW);
  assert.equal(instantOf(null), null);
});

test('a message with several periods: under way, coming, over', () => {
  const nightly = messageOf({
    ...alert({ id: 'n', header: 'Tram 4: nightly works', entities: [route('4')] }),
    activityPeriods: [
      { start: at(-120), end: at(-60) },
      { start: at(600), end: at(720) },
    ],
  });
  const now = messageAt(nightly, NOW);
  assert.equal(now.coming, true);
  assert.equal(now.start, NOW + 600 * MINUTE);
  assert.equal(messageAt(nightly, NOW - 90 * MINUTE).coming, false);
  assert.equal(messageAt(nightly, NOW + 800 * MINUTE), null);
  const always = messageOf({ ...alert({ id: 'a', header: 'x' }), activityPeriods: [] });
  assert.equal(messageAt(always, NOW).coming, false);
});

test('the state of a line: heaviest under way, coming ones apart, a notice is information', () => {
  const bus = lineTraffic(traffic, LINE_550, NOW);
  assert.equal(bus.state, 'disrupted');
  assert.equal(bus.since, NOW - 20 * MINUTE);
  const tram = lineTraffic(traffic, LINE_4, NOW);
  assert.equal(tram.state, 'info', 'a stop moved does not disrupt the line');
  const metro = lineTraffic(traffic, LINE_M2, NOW);
  assert.equal(metro.state, 'normal');
  assert.equal(metro.upcoming.length, 1);
  assert.equal(lineTraffic(null, LINE_M2, NOW).state, 'unknown');
  assert.equal(lineTraffic(traffic, LINE_M2, NOW + 21 * 60 * MINUTE).state, 'major');
  assert.equal(onLine({ channel: 'disruption', stopIds: ['HSL:1'], state: 'major' }), 'disrupted');
});

test('concerns: route ids, route types, the name of a line not checked', () => {
  const typeWide = messageOf(
    alert({ id: 't', header: 'All trams', entities: [{ __typename: 'RouteType', routeType: 0 }] }),
  );
  assert.ok(concerns(typeWide, LINE_4));
  assert.ok(!concerns(typeWide, LINE_550));
  const detour = byTitle('Bus 550');
  assert.ok(concerns(detour, { name: '550', routeIds: [] }), 'by name');
  assert.ok(!concerns(detour, { name: '550N', routeIds: ['HSL:2550N'] }));
});

test('the messages of a stop: its lines, its platforms, accessibility when followed', () => {
  const lines = [LINE_550];
  const itakeskus = messagesFor(traffic, lines, NOW, ['HSL:1453601']);
  assert.deepEqual(
    itakeskus.map((m) => [m.title, m.lines]),
    [['Bus 550, diversion route', ['550']]],
  );
  const ooppera = messagesFor(traffic, [LINE_4], NOW, ['HSL:1130446', 'HSL:1130447']);
  assert.deepEqual(
    ooppera.map((m) => [m.channel, m.lines]),
    [['notice', ['4']]],
  );
  // Elsewhere on the line 4: not this stop's notice.
  assert.deepEqual(messagesFor(traffic, [LINE_4], NOW, ['HSL:9']), []);
  const kamppi = ['HSL:1000201', 'HSL:1040601'];
  assert.deepEqual(messagesFor(traffic, [], NOW, kamppi), []);
  assert.equal(messagesFor(traffic, [], NOW, kamppi, { accessibility: true }).length, 1);
  const network = parseTraffic({ alerts: [alert({ id: 'w', header: 'Strike', entities: [] })] });
  assert.equal(messagesFor(network, [], NOW, ['HSL:9'])[0].network, true);
  assert.equal(messagesFor(network, [], NOW, ['HSL:9']).length, 1);
  assert.deepEqual(messagesFor(null, lines, NOW), []);
});

test('texts: no tags, a short title, an empty alert dropped, one message per id', () => {
  assert.equal(
    plainText('<p>Line 6</p><p>Detour&nbsp;&amp; delays</p>'),
    'Line 6\nDetour & delays',
  );
  assert.equal(titleOf('', 'First sentence. Second one.'), 'First sentence.');
  assert.equal(titleOf('x'.repeat(200), '').length, 140);
  assert.equal(messageOf({ id: 'e', alertHeaderText: '', alertDescriptionText: '' }), null);
  const twice = parseTraffic({ alerts: [ALERTS[0], ALERTS[0], null] });
  assert.equal(twice.messages.length, 1);
  const stop = messageOf(
    alert({ id: 's', header: 'Stop closed', entities: [stopEntity('HSL:1')] }),
  );
  assert.equal(stop.channel, 'notice');
  assert.equal(stop.notifyUpdates, false);
});
