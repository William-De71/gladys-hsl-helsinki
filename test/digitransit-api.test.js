// The client of the Digitransit API: every query is valid against the schema
// deployed by Digitransit (an extract of it), the requests carry the key and
// the language, the errors are sorted, the key never leaks.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, validate, NoDeprecatedCustomRule } from 'graphql';

import {
  QUERIES,
  departuresQuery,
  createDigitransitClient,
  kindOf,
  redact,
  STATION_DEPARTURES,
  STOP_DEPARTURES,
  MAX_TARGETS,
} from '../src/digitransit-api.js';
import { fakeDigitransit, SCHEMA, KEY, API_URL, NOW, KAMPPI } from './helpers/fixtures.js';

const client = (api = fakeDigitransit(), clock = { now: NOW }) => {
  const digitransit = createDigitransitClient({
    fetch: api,
    baseUrl: API_URL,
    now: () => clock.now,
  });
  digitransit.configure({ key: KEY, router: 'hsl', language: 'en' });
  return { digitransit, api, clock };
};

test('every query is valid against the schema of Digitransit; only `alerts` is deprecated', () => {
  const queries = {
    ...QUERIES,
    departures: departuresQuery([
      { id: 'HSL:1', station: false },
      { id: 'HSL:2', station: true },
    ]),
  };
  for (const [name, query] of Object.entries(queries)) {
    assert.deepEqual(
      validate(SCHEMA, parse(query)).map((error) => error.message),
      [],
      name,
    );
    const deprecated = validate(SCHEMA, parse(query), [NoDeprecatedCustomRule]).map(
      (error) => error.message,
    );
    // `alerts` is the query the documentation of Digitransit shows;
    // `alertsConnection` is too recent to rely on in production.
    assert.deepEqual(
      deprecated,
      name === 'alerts' ? [deprecated[0]] : [],
      `${name}: ${deprecated.join(', ')}`,
    );
    if (name === 'alerts') {
      assert.match(deprecated[0], /QueryType\.alerts is deprecated/);
    }
  }
});

test('the departures query: one alias per place, a stop or a station', () => {
  const query = departuresQuery([
    { id: 'HSL:1040601', station: false },
    { id: KAMPPI, station: true },
  ]);
  assert.match(query, /s0: stop\(id: \$id0\)/);
  assert.match(query, /s1: station\(id: \$id1\)/);
  assert.match(query, /omitCanceled: false/);
  assert.match(query, /omitNonPickups: true/);
});

test('a POST with the key, the JSON body and the language; answers kept 15 seconds', async () => {
  const { digitransit, api, clock } = client();
  const data = await digitransit.departures([{ id: KAMPPI, station: true }]);
  assert.equal(data.s0.name, 'Kamppi');
  assert.equal(data.s0.stoptimesWithoutPatterns.length, 5);
  const [call] = api.calls;
  assert.equal(call.method, 'POST');
  assert.equal(call.url, `${API_URL}/hsl/gtfs/v1`);
  assert.equal(call.key, KEY);
  assert.equal(call.language, 'en');
  assert.deepEqual(call.variables, { count: STATION_DEPARTURES, range: 7200, id0: KAMPPI });
  await digitransit.departures([{ id: KAMPPI, station: true }]);
  assert.equal(api.calls.length, 1, 'kept');
  clock.now += 16000;
  await digitransit.departures([{ id: KAMPPI, station: true }]);
  assert.equal(api.calls.length, 2, 'asked again');
  assert.deepEqual(digitransit.requests.cached, 1);
});

test('the region and the language change the endpoint and the header', async () => {
  const { digitransit, api } = client();
  digitransit.configure({ key: KEY, router: 'waltti', language: 'fi' });
  await digitransit.alerts();
  assert.equal(api.calls[0].url, `${API_URL}/waltti/gtfs/v1`);
  assert.equal(api.calls[0].language, 'fi');
  digitransit.configure({ key: KEY, router: 'nowhere', language: 'sv' });
  assert.equal(digitransit.router(), 'hsl');
});

test('a stop asks fewer departures than a station; at most MAX_TARGETS places', async () => {
  const { digitransit, api } = client();
  await digitransit.departures([{ id: 'HSL:1130446', station: false }]);
  assert.equal(api.calls[0].variables.count, STOP_DEPARTURES);
  const many = Array.from({ length: MAX_TARGETS + 5 }, (_, i) => ({
    id: `HSL:9${i}`,
    station: false,
  }));
  const data = await digitransit.departures(many);
  assert.equal(Object.keys(data).length, MAX_TARGETS);
  assert.equal(data.s0, null, 'an unknown id is null, without error');
});

test('errors: no key, refused key, quota, rate limit, busy, network, refused query', async () => {
  const api = fakeDigitransit();
  const digitransit = createDigitransitClient({ fetch: api, baseUrl: API_URL, now: () => NOW });
  await assert.rejects(digitransit.alerts(), { kind: 'nokey' });
  assert.equal(api.calls.length, 0, 'nothing sent without a key');
  digitransit.configure({ key: 'wrong-key-12345', router: 'hsl' });
  await assert.rejects(digitransit.alerts(), (err) => {
    assert.equal(err.kind, 'key');
    assert.equal(err.status, 401);
    assert.match(err.message, /invalid subscription key/);
    return true;
  });
  digitransit.configure({ key: KEY, router: 'hsl' });
  for (const [fail, kind] of [
    [429, 'throttled'],
    [403, 'throttled'],
    [503, 'busy'],
    [500, 'unreachable'],
    ['network', 'unreachable'],
    ['graphql', 'invalid'],
  ]) {
    api.state.fail = fail;
    digitransit.clear();
    await assert.rejects(digitransit.alerts(), { kind }, String(fail));
  }
  assert.match(digitransit.requests.lastError, /^invalid: Validation error/);
});

test('kindOf and redact', () => {
  assert.equal(kindOf(401, 'Access denied due to missing subscription key.'), 'key');
  assert.equal(kindOf(403, 'Access denied due to invalid subscription key.'), 'key');
  assert.equal(kindOf(403, 'Out of call volume quota.'), 'throttled');
  assert.equal(kindOf(400), 'invalid');
  assert.equal(
    redact('GET ?digitransit-subscription-key=abcdef', 'abcdef'),
    'GET ?digitransit-subscription-key=***',
  );
  assert.equal(redact('nothing', ''), 'nothing');
});

test('the key never appears in an error message', async () => {
  const leaky = async () =>
    Response.json({ message: `Bad key ${KEY} for this API` }, { status: 401 });
  const digitransit = createDigitransitClient({ fetch: leaky, baseUrl: API_URL, now: () => NOW });
  digitransit.configure({ key: KEY, router: 'hsl' });
  await assert.rejects(digitransit.alerts(), (err) => {
    assert.doesNotMatch(err.message, new RegExp(KEY));
    assert.match(err.message, /\*\*\*/);
    return true;
  });
  assert.doesNotMatch(digitransit.requests.lastError, new RegExp(KEY));
});
