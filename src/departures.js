// -----------------------------------------------------------------------------
// The answer of the departures query -> the passages of a stop.
//
// One alias per place asked (`s0`, `s1`…: a stop or a station), each a Stop
// with `stoptimesWithoutPatterns[]`:
//   `serviceDay`            the service date: a Unix time in seconds (its
//                           local "noon minus 12 h"), to which the times add;
//   `scheduledDeparture`    seconds since the service day: the timetable;
//   `realtimeDeparture`     the forecast (the timetable when not followed live);
//   `departureDelay`        seconds of delay of the forecast;
//   `realtime`              whether the forecast comes from a real-time feed;
//   `realtimeState`         SCHEDULED, UPDATED, CANCELED, ADDED, MODIFIED;
//   `headsign`              the destination shown;
//   `stop`                  the platform (`gtfsId`, `code`, `platformCode`);
//   `trip.route`            the line (`gtfsId`, `shortName`, `mode`…).
// The instant of a passage is thus `serviceDay + realtimeDeparture`: no time
// zone to read. A cancelled trip (real-time CANCELED) is kept and marked.
// -----------------------------------------------------------------------------

import { fold, modeOf, typedLine } from './network.js';

/**
 * @description A name as shown.
 * @param {unknown} value - The text.
 * @returns {string} One line, trimmed.
 */
const cleanName = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * @description Split a typed direction into the words to look for.
 * @param {string} direction - "Kamppi | Rautatientori".
 * @returns {string[]} The folded alternatives.
 */
function directionTerms(direction) {
  return String(direction ?? '')
    .split('|')
    .map(fold)
    .filter(Boolean);
}

/**
 * @description Whether a passage is of a line.
 * @param {object} passage - The passage (`lineId`, `line`, `mode`).
 * @param {object|null} line - The resolved line, null for every line; a mode
 * alone ("metro", "tram", "bus") as `{ modeOnly }`.
 * @returns {boolean} True when it is.
 */
function matchesLine(passage, line) {
  if (!line) {
    return true;
  }
  if (line.modeOnly) {
    return passage.mode === line.modeOnly;
  }
  if (Array.isArray(line.routeIds) && line.routeIds.includes(passage.lineId)) {
    return true;
  }
  return fold(passage.line).replace(/ /g, '') === typedLine(line.name);
}

/**
 * @description The passages of a stop or station of the answer.
 * @param {object|null} place - A Stop of the answer.
 * @returns {object[]} Its passages.
 */
function passagesOfPlace(place) {
  const passages = [];
  for (const time of Array.isArray(place?.stoptimesWithoutPatterns)
    ? place.stoptimesWithoutPatterns
    : []) {
    const day = Number(time?.serviceDay);
    const scheduled = Number(time?.scheduledDeparture);
    const forecast = Number(time?.realtimeDeparture);
    if (!Number.isFinite(day) || !Number.isFinite(scheduled)) {
      continue;
    }
    const route = time.trip?.route ?? {};
    const realtime = time.realtime === true;
    const planned = (day + scheduled) * 1000;
    const at = (day + (Number.isFinite(forecast) ? forecast : scheduled)) * 1000;
    const delaySeconds = Number(time.departureDelay);
    const side = time.stop ?? {};
    passages.push({
      lineId: String(route.gtfsId ?? ''),
      line: cleanName(route.shortName || route.longName),
      mode: modeOf(route.mode ?? place.vehicleMode),
      routeType: Number.isFinite(route.type) ? route.type : null,
      destination: cleanName(time.headsign),
      stopCode: String(side.gtfsId ?? place.gtfsId ?? ''),
      code: String(side.code ?? place.code ?? ''),
      stopName: cleanName(place.name),
      platform: cleanName(side.platformCode ?? place.platformCode),
      at,
      planned,
      delay: realtime
        ? Math.round((Number.isFinite(delaySeconds) ? delaySeconds : (at - planned) / 1000) / 60)
        : null,
      realtime,
      cancelled: String(time.realtimeState ?? '').toUpperCase() === 'CANCELED',
      trip: time.trip?.gtfsId ? `${time.trip.gtfsId}@${day}` : '',
    });
  }
  return passages;
}

/**
 * @description The passages of a followed stop, soonest first.
 * @param {object} answer - The data of the departures query.
 * @param {object} [filter] - `{ aliases, line, direction }`: the aliases of
 * the places of the stop (every alias when absent), the resolved line, the
 * typed direction.
 * @returns {object[]} The passages: `{ lineId, line, mode, routeType,
 * destination, stopCode, code, stopName, platform, at, planned, delay,
 * realtime, cancelled, trip }`.
 */
function parsePassages(answer, { aliases, line = null, direction = '' } = {}) {
  const terms = directionTerms(direction);
  const keys = aliases ?? Object.keys(answer ?? {});
  const seen = new Set();
  const passages = [];
  for (const alias of keys) {
    for (const passage of passagesOfPlace(answer?.[alias])) {
      // A platform asked twice (alone and in its station) lists a visit once.
      const id = `${passage.trip || `${passage.lineId}|${passage.destination}|${passage.planned}`}|${passage.stopCode}`;
      if (seen.has(id)) {
        continue;
      }
      seen.add(id);
      passages.push(passage);
    }
  }
  return passages
    .filter((passage) => matchesLine(passage, line))
    .filter((passage) => {
      if (terms.length === 0) {
        return true;
      }
      const target = fold(passage.destination);
      return terms.some((term) => target.includes(term));
    })
    .sort((a, b) => a.at - b.at);
}

/**
 * @description The minutes left before a passage.
 * @param {object} passage - The passage.
 * @param {number} now - Now (ms).
 * @returns {number} Whole minutes (rounded down, like the screens).
 */
function minutesLeft(passage, now) {
  return Math.max(0, Math.floor((passage.at - now) / 60000));
}

/**
 * @description The passages not gone yet.
 * @param {object[]} passages - The passages.
 * @param {number} now - Now (ms).
 * @param {object} [options] - `{ cancelled }`: keep the cancelled ones (the
 * widget shows them; a device, a reminder or a scene action does not).
 * @returns {object[]} The passages to come.
 */
const upcomingPassages = (passages, now, { cancelled = false } = {}) =>
  passages.filter((passage) => passage.at > now - 30000 && (cancelled || !passage.cancelled));

/**
 * @description Who a passage is, across readings: line and destination.
 * @param {object} passage - The passage.
 * @returns {string} "550|itakeskus m".
 */
const routeOf = (passage) => `${fold(passage.line)}|${fold(passage.destination)}`;

export {
  cleanName,
  directionTerms,
  matchesLine,
  passagesOfPlace,
  parsePassages,
  minutesLeft,
  upcomingPassages,
  routeOf,
};
