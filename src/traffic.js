// -----------------------------------------------------------------------------
// The traffic of the lines and stops, read every 5 minutes from the alerts of
// the Digitransit API (the disruption info of HSL and the other operators).
//
// An alert has a header and a description (in the language asked, Finnish
// otherwise), a severity (`alertSeverityLevel`: INFO, WARNING, SEVERE), an
// effect (`alertEffect`: NO_SERVICE, REDUCED_SERVICE, DETOUR, SIGNIFICANT_DELAYS,
// STOP_MOVED, ACCESSIBILITY_ISSUE…), its periods (`activityPeriods`, RFC 3339
// times) and the entities it concerns:
//   Route, Trip, Pattern          a line            -> its routes;
//   RouteType                     every line of a GTFS route type;
//   Agency, none                  the whole network;
//   Stop                          a stop or platform;
//   StopOnRoute, StopOnTrip       a line at one stop.
// Channel of a message:
//   - `accessibility`  an accessibility issue (an elevator, a ramp);
//   - `notice`         about stops only (a stop moved, closed at one place);
//   - `disruption`     about lines or the network.
// Weight: SEVERE or NO_SERVICE -> `major`; WARNING or an effect changing the
// journey -> `disrupted`; else `info` (an accessibility issue is `info`).
// States of a line, from the mildest: `unknown` (nothing read yet), `normal`,
// `info`, `disrupted`, `major`: the heaviest message under way. A notice about
// a line at some stops is only `info` for the line (onLine()).
// -----------------------------------------------------------------------------

import { MINUTE_MS } from './time.js';
import { fold, modeOf } from './network.js';

const STATES = ['unknown', 'normal', 'info', 'disrupted', 'major'];
const SERIOUS = ['disrupted', 'major'];
const CHANNELS = ['disruption', 'notice', 'accessibility'];
// A message starting this soon is shown as coming.
const UPCOMING_MS = 3 * 24 * 60 * MINUTE_MS;
const TEXT_MAX = 2000;
const TITLE_MAX = 140;
const DISRUPTING_EFFECTS = [
  'REDUCED_SERVICE',
  'SIGNIFICANT_DELAYS',
  'DETOUR',
  'MODIFIED_SERVICE',
  'STOP_MOVED',
];

/**
 * @description A plain text: no tags, blank lines dropped.
 * @param {unknown} value - The text.
 * @param {number} [max] - Its longest length.
 * @returns {string} The text.
 */
function plainText(value, max = TEXT_MAX) {
  return String(value ?? '')
    .replace(/\r/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, max);
}

/**
 * @description A short title.
 * @param {string} title - The header of the alert.
 * @param {string} text - Its description.
 * @returns {string} The header, or the first sentence of the text, at most TITLE_MAX characters.
 */
function titleOf(title, text) {
  const [firstLine = ''] = text.split('\n');
  const sentence = title || (/^(.+?[.!?])(\s|$)/.exec(firstLine)?.[1] ?? firstLine);
  return sentence.length > TITLE_MAX ? `${sentence.slice(0, TITLE_MAX - 1)}…` : sentence;
}

/**
 * @description The weight of an alert.
 * @param {object} raw - The alert (`alertSeverityLevel`, `alertEffect`).
 * @param {string} channel - Its channel.
 * @returns {string} `info`, `disrupted` or `major`.
 * @example
 * messageState({ alertSeverityLevel: 'SEVERE' }, 'disruption'); // -> 'major'
 */
function messageState(raw, channel) {
  if (channel === 'accessibility') {
    return 'info';
  }
  const severity = String(raw?.alertSeverityLevel ?? '').toUpperCase();
  const effect = String(raw?.alertEffect ?? '').toUpperCase();
  if (severity === 'SEVERE' || (effect === 'NO_SERVICE' && severity !== 'INFO')) {
    return 'major';
  }
  if (severity === 'WARNING' || effect === 'NO_SERVICE' || DISRUPTING_EFFECTS.includes(effect)) {
    return 'disrupted';
  }
  return 'info';
}

/**
 * @description An instant of an RFC 3339 time, or of Unix seconds.
 * @param {unknown} value - "2026-12-01T10:00:00+02:00" or 1764576000.
 * @returns {number|null} The instant (ms).
 */
function instantOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value * 1000;
  }
  const text = String(value ?? '').trim();
  // Only a full date and time with its offset: never a local time guessed.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(text)) {
    return null;
  }
  const instant = Date.parse(text);
  return Number.isFinite(instant) ? instant : null;
}

/**
 * @description The periods of an alert, soonest first.
 * @param {object} raw - The alert.
 * @returns {Array<{ start: number|null, end: number|null }>} The periods
 * (none: always).
 */
function periodsOf(raw) {
  const periods = (Array.isArray(raw?.activityPeriods) ? raw.activityPeriods : [])
    .filter(Boolean)
    .map((period) => ({ start: instantOf(period.start), end: instantOf(period.end) }))
    .filter((period) => period.start !== null || period.end !== null);
  return periods.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
}

/**
 * @description What an alert concerns.
 * @param {unknown} entities - Its entities.
 * @returns {{ routeIds: string[], lineIds: string[], types: number[], stopIds:
 * string[], network: boolean, stopOnly: boolean }} The routes (GTFS ids and
 * names), the route types, the stops, whether it is the whole network,
 * whether it speaks of stops only.
 */
function targetsOf(entities) {
  const list = (Array.isArray(entities) ? entities : []).filter(Boolean);
  const routeIds = new Set();
  const lineIds = new Set();
  const modes = new Set();
  const types = new Set();
  const stopIds = new Set();
  let network = list.length === 0;
  let lineWide = false;
  const addRoute = (route) => {
    if (route?.gtfsId) {
      routeIds.add(route.gtfsId);
    }
    if (route?.shortName) {
      lineIds.add(String(route.shortName).trim().toUpperCase());
    }
    if (route?.mode) {
      modes.add(modeOf(route.mode));
    }
  };
  for (const entity of list) {
    switch (entity.__typename) {
      case 'Agency':
        network = true;
        break;
      case 'Route':
        addRoute(entity);
        lineWide = true;
        break;
      case 'Trip':
      case 'Pattern':
        addRoute(entity.route);
        lineWide = true;
        break;
      case 'RouteType':
        if (Number.isFinite(entity.routeType)) {
          types.add(entity.routeType);
          lineWide = true;
        }
        break;
      case 'Stop':
        if (entity.gtfsId) {
          stopIds.add(entity.gtfsId);
        }
        break;
      case 'StopOnRoute':
        addRoute(entity.route);
        if (entity.stop?.gtfsId) {
          stopIds.add(entity.stop.gtfsId);
        }
        break;
      case 'StopOnTrip':
        addRoute(entity.trip?.route);
        if (entity.stop?.gtfsId) {
          stopIds.add(entity.stop.gtfsId);
        }
        break;
      default:
        break;
    }
  }
  return {
    routeIds: [...routeIds],
    lineIds: [...lineIds],
    modes: [...modes],
    types: [...types],
    stopIds: [...stopIds],
    network,
    stopOnly: !network && !lineWide && stopIds.size > 0,
  };
}

/**
 * @description What is kept of an alert.
 * @param {object} raw - The alert.
 * @returns {object|null} `{ id, version, channel, state, routeIds, lineIds,
 * types, stopIds, network, title, text, url, periods, start, end,
 * notifyUpdates }`, null when empty.
 */
function messageOf(raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const text = plainText(raw.alertDescriptionText);
  const header = plainText(raw.alertHeaderText, TITLE_MAX * 2).replace(/\n/g, ' ');
  const title = titleOf(header, text);
  const id = String(raw.id ?? raw.alertHash ?? '').slice(0, 120);
  if (!id || (!title && !text)) {
    return null;
  }
  const targets = targetsOf(raw.entities);
  let channel = 'disruption';
  if (String(raw.alertEffect ?? '').toUpperCase() === 'ACCESSIBILITY_ISSUE') {
    channel = 'accessibility';
  } else if (targets.stopOnly) {
    channel = 'notice';
  }
  const periods = periodsOf(raw);
  return {
    id,
    // The words, not the hash: a message fires again only when they change.
    version: fold(`${header} ${text}`).slice(0, 300),
    channel,
    state: messageState(raw, channel),
    ...targets,
    title,
    text: text === title ? '' : text,
    url: typeof raw.alertUrl === 'string' ? raw.alertUrl.slice(0, 300) : '',
    periods,
    start: periods[0]?.start ?? null,
    end: periods.length ? (periods[periods.length - 1].end ?? null) : null,
    notifyUpdates: channel === 'disruption',
  };
}

/**
 * @description Read the traffic.
 * @param {object} answer - The data of the alerts query.
 * @returns {{ messages: object[] }} The messages, one per alert.
 */
function parseTraffic(answer) {
  const byId = new Map();
  for (const raw of Array.isArray(answer?.alerts) ? answer.alerts : []) {
    const message = messageOf(raw);
    if (message && !byId.has(message.id)) {
      byId.set(message.id, message);
    }
  }
  return { messages: [...byId.values()] };
}

/**
 * @description The rank of a state, for comparisons.
 * @param {string} state - A state.
 * @returns {number} Its position in STATES.
 */
const rank = (state) => STATES.indexOf(state);

/**
 * @description A message as it stands at an instant: under way (in one of its
 * periods), coming (a period later) or over.
 * @param {object} message - The message.
 * @param {number} now - Now (ms).
 * @returns {object|null} The message with `coming`, `start` and `end` of the
 * period that counts, null when over.
 */
function messageAt(message, now) {
  const periods = message.periods?.length
    ? message.periods
    : [{ start: message.start, end: message.end }];
  const current = periods.find(
    (period) =>
      (!Number.isFinite(period.start) || period.start <= now) &&
      (!Number.isFinite(period.end) || period.end > now),
  );
  if (current) {
    return { ...message, start: current.start, end: current.end, coming: false };
  }
  const next = periods.find((period) => Number.isFinite(period.start) && period.start > now);
  return next ? { ...message, start: next.start, end: next.end, coming: true } : null;
}

/**
 * @description Whether a message concerns a line.
 * @param {object} message - The message.
 * @param {{ id: string, name: string, routeIds?: string[], types?: number[] }} line - The line.
 * @returns {boolean} True when it does.
 */
function concerns(message, line) {
  if (message.network) {
    return true;
  }
  if ((line.routeIds ?? []).some((id) => message.routeIds.includes(id))) {
    return true;
  }
  if ((line.types ?? []).some((type) => message.types.includes(type))) {
    return true;
  }
  // A line not checked yet (no route id) is matched by its name.
  return (
    (line.routeIds ?? []).length === 0 && message.lineIds.some((id) => fold(id) === fold(line.name))
  );
}

/**
 * @description The weight of a message on a whole line: a notice about the
 * line at some stops (a stop moved, not served) is information for the line;
 * a disruption naming some stops never says the whole line stops.
 * @param {object} message - The message.
 * @returns {string} Its state on the line.
 */
function onLine(message) {
  if (message.channel === 'notice') {
    return rank(message.state) > rank('info') ? 'info' : message.state;
  }
  if (message.stopIds.length > 0 && !message.network && message.state === 'major') {
    return 'disrupted';
  }
  return message.state;
}

/**
 * @description The traffic of one line.
 * @param {object|null} traffic - parseTraffic().
 * @param {object} line - The line.
 * @param {number} now - Now (ms).
 * @returns {{ state: string, since: number|null, messages: object[], upcoming: object[] }}
 * Its state, the messages under way (heaviest, then latest start first) and
 * the ones coming in the next three days (soonest first).
 */
function lineTraffic(traffic, line, now) {
  if (!traffic) {
    return { state: 'unknown', since: null, messages: [], upcoming: [] };
  }
  const own = traffic.messages
    .filter((message) => message.channel !== 'accessibility' && concerns(message, line))
    .map((message) => messageAt(message, now))
    .filter(Boolean)
    .map((message) => ({ ...message, state: onLine(message) }));
  const messages = own
    .filter((message) => !message.coming)
    .sort((a, b) => rank(b.state) - rank(a.state) || (b.start ?? 0) - (a.start ?? 0));
  const upcoming = own
    .filter((message) => message.coming && message.start - now <= UPCOMING_MS)
    .sort((a, b) => a.start - b.start);
  const state = messages[0]?.state ?? 'normal';
  return {
    state,
    since: SERIOUS.includes(state) ? (messages[0].start ?? null) : null,
    messages,
    upcoming,
  };
}

/**
 * @description The messages under way about a stop, heaviest first: the
 * disruptions of the lines calling there (and of the whole network), the
 * notices of its platforms and, when followed, their accessibility issues.
 * @param {object|null} traffic - parseTraffic().
 * @param {object[]} lines - The lines of the stop.
 * @param {number} now - Now (ms).
 * @param {Iterable<string>} [sides] - The GTFS ids of its platforms.
 * @param {object} [options] - `{ accessibility }`: count those issues.
 * @returns {object[]} The messages, with `lines`: the names of those concerned.
 */
function messagesFor(traffic, lines, now, sides = [], { accessibility = false } = {}) {
  if (!traffic) {
    return [];
  }
  const platforms = new Set([...sides].map(String));
  return traffic.messages
    .filter((message) => accessibility || message.channel !== 'accessibility')
    .map((message) => messageAt(message, now))
    .filter((message) => message && !message.coming)
    .map((message) => {
      const here = message.stopIds.some((id) => platforms.has(id));
      if (message.stopIds.length > 0 && !message.network) {
        // About some stops: only when this one is among them.
        return { ...message, here, lines: here ? message.lineIds : [] };
      }
      return {
        ...message,
        here: false,
        lines: message.network
          ? []
          : lines.filter((line) => concerns(message, line)).map((line) => line.name),
      };
    })
    .filter((message) => message.network || message.here || message.lines.length > 0)
    .sort((a, b) => rank(b.state) - rank(a.state) || (b.start ?? 0) - (a.start ?? 0));
}

/**
 * @description The messages of a line about a disruption under way.
 * @param {{ messages: object[] }} line - lineTraffic().
 * @returns {object[]} The messages.
 */
const seriousMessages = (line) => line.messages.filter((m) => SERIOUS.includes(m.state));

export {
  STATES,
  SERIOUS,
  CHANNELS,
  UPCOMING_MS,
  plainText,
  titleOf,
  messageState,
  instantOf,
  periodsOf,
  targetsOf,
  messageOf,
  parseTraffic,
  rank,
  messageAt,
  onLine,
  concerns,
  lineTraffic,
  messagesFor,
  seriousMessages,
};
