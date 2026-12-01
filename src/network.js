// -----------------------------------------------------------------------------
// Typed stops and lines -> places and routes of the Digitransit API, kept in
// /data.
//
// A stop is typed:
//   - by its GTFS id ("HSL:1040129" a stop, "HSL:1000202" a station: every
//     platform of a metro or train station), as "Find a stop" gives it;
//   - by the code on its sign ("H1234", "E2246", "0001" in Waltti cities): the
//     API no longer searches codes, so the stops of the region are read once
//     (only when a code is typed) and kept seven days;
//   - by its name ("Kamppi", "Rautatientori"): a station of that name, else
//     every stop of that name (the two sides of a street, at most
//     MAX_PLACES): the departures of both directions. A name the words fit
//     several of is ambiguous: type the GTFS id.
// A stop resolved is kept (per region) and used again when the API is out of
// reach: a restart without network still follows its stops.
//
// A stop is `{ id, name, targets: [{ id, station }], sides, codes }`: `id` the
// GTFS ids slugged for the external ids ("hsl-1040129"), `targets` what the
// departures query asks, `sides` the GTFS ids of its platforms (the alerts of
// a stop name them), `codes` the codes on the signs.
//
// A line is `{ id, name, mode, routeIds, types, color }`: `id` its short name
// in capitals ("550", "M1", "I"), `routeIds` the GTFS ids of the routes of
// that name ("HSL:2550"), `types` their GTFS route types (alerts may target a
// whole type). Names are compared folded: no case, no accent, no punctuation.
// -----------------------------------------------------------------------------

const RESOLVED_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const CODES_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
// A name standing for more places than this is ambiguous.
const MAX_PLACES = 6;
const MODES = {
  METRO: 'metro',
  TRAM: 'tram',
  TRAIN: 'train',
  BUS: 'bus',
  FERRY: 'ferry',
};
const MODE_ORDER = [MODES.METRO, MODES.TRAIN, MODES.TRAM, MODES.BUS, MODES.FERRY];
// Words a typed line may hold around its name, and the mode they say.
const MODE_WORDS = {
  metro: MODES.METRO,
  subway: MODES.METRO,
  tram: MODES.TRAM,
  tramway: MODES.TRAM,
  ratikka: MODES.TRAM,
  raitiovaunu: MODES.TRAM,
  sparvagn: MODES.TRAM,
  bus: MODES.BUS,
  bussi: MODES.BUS,
  autobus: MODES.BUS,
  buss: MODES.BUS,
  train: MODES.TRAIN,
  juna: MODES.TRAIN,
  tag: MODES.TRAIN,
  ferry: MODES.FERRY,
  lautta: MODES.FERRY,
  farja: MODES.FERRY,
};
const OTHER_LINE_WORDS = ['line', 'ligne', 'linie', 'linea', 'linja', 'lines', 'lignes', 'linien'];

/**
 * @description Fold a text for comparisons.
 * @param {unknown} value - The text.
 * @returns {string} Lower case, no accent, words separated by one space.
 * @example
 * fold('Itäkeskus (M)'); // -> 'itakeskus m'
 */
function fold(value) {
  return String(value ?? '')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * @description A slug for an external id.
 * @param {unknown} value - The text.
 * @param {number} [max] - The longest slug.
 * @returns {string} "hsl-1040129".
 */
function slug(value, max = 40) {
  return fold(value).replace(/ /g, '-').slice(0, max).replace(/-+$/, '');
}

/**
 * @description Whether a typed text is a GTFS id: "HSL:1040129", "tampere:0001".
 * @param {string} typed - The text.
 * @returns {boolean} True for a GTFS id.
 */
const isGtfsId = (typed) => /^[A-Za-z0-9_-]+:\S+$/.test(String(typed ?? '').trim());

/**
 * @description Whether a typed text is the code on a stop sign: a few letters
 * then digits ("H1234", "E2246", "Ki1503", "V6201") or digits only ("0001").
 * @param {string} typed - The text.
 * @returns {boolean} True for a code.
 */
const isStopCode = (typed) => /^[A-Za-zÄÖÅäöå]{0,3}\s?\d{1,6}$/.test(String(typed ?? '').trim());

/**
 * @description The mode of a route or a stop of the API.
 * @param {unknown} mode - TransitMode: SUBWAY, TRAM, RAIL, BUS, FERRY…
 * @returns {string} MODES ('bus' when unknown).
 * @example
 * modeOf('SUBWAY'); // -> 'metro'
 */
function modeOf(mode) {
  switch (String(mode ?? '').toUpperCase()) {
    case 'SUBWAY':
      return MODES.METRO;
    case 'TRAM':
      return MODES.TRAM;
    case 'RAIL':
    case 'MONORAIL':
      return MODES.TRAIN;
    case 'FERRY':
      return MODES.FERRY;
    default:
      return MODES.BUS;
  }
}

/**
 * @description A typed line, folded, without the words around its name, and
 * the mode those words say.
 * @param {string} typed - "bus 550", "Tram 4", "M1", "juna I".
 * @returns {{ name: string, mode: string|null }} `{ name: '550', mode: 'bus' }`.
 */
function parseTypedLine(typed) {
  const words = fold(typed).split(' ').filter(Boolean);
  let mode = null;
  const rest = words.filter((word) => {
    if (MODE_WORDS[word]) {
      mode ??= MODE_WORDS[word];
      return false;
    }
    return !OTHER_LINE_WORDS.includes(word);
  });
  // "M 1" for "M1": the name of a line has no space.
  return { name: (rest.length ? rest : words).join(''), mode };
}

/**
 * @description A typed line, folded, without the words around its name.
 * @param {string} typed - "bus 550", "Tram 4".
 * @returns {string} "550", "4".
 */
const typedLine = (typed) => parseTypedLine(typed).name;

/**
 * @description A typed mode alone ("metro", "tram", "bus"…), keeping every
 * line of that mode.
 * @param {string} typed - The text.
 * @returns {string|null} The mode, null when it is not a mode.
 */
function typedMode(typed) {
  const words = fold(typed).split(' ').filter(Boolean);
  return words.length === 1 && MODE_WORDS[words[0]] ? MODE_WORDS[words[0]] : null;
}

/**
 * @description Split a typed list of lines: "550, M1, 4" or "550 M1 4".
 * @param {string} raw - The list.
 * @returns {string[]} The lines typed.
 */
function splitLines(raw) {
  return String(raw ?? '')
    .split(/[,;|]+/)
    .flatMap((part) => {
      const trimmed = part.trim();
      // "550 M1 4" without commas: each word is a line, unless it reads "tram 4".
      const named = fold(trimmed)
        .split(' ')
        .some((word) => MODE_WORDS[word] || OTHER_LINE_WORDS.includes(word));
      return /\s/.test(trimmed) && !named ? trimmed.split(/\s+/) : [trimmed];
    })
    .filter(Boolean);
}

/**
 * @description A stop made of some places.
 * @param {string} name - Its name.
 * @param {Array<{ id: string, station: boolean, sides: string[], code: string }>} places
 * - The stops or stations.
 * @returns {object} The stop.
 */
function stopOf(name, places) {
  const ids = places.map((place) => place.id);
  return {
    id: ids.map((id) => slug(id, 40)).join('_'),
    name,
    targets: places.map((place) => ({ id: place.id, station: place.station })),
    sides: [...new Set(places.flatMap((place) => [place.id, ...(place.sides ?? [])]))],
    codes: [...new Set(places.map((place) => place.code).filter(Boolean))],
  };
}

/**
 * @description A station of the API as a place.
 * @param {object} station - `{ gtfsId, name, code, stops }`.
 * @returns {object} The place.
 */
const stationPlace = (station) => ({
  id: station.gtfsId,
  name: String(station.name ?? station.gtfsId),
  station: true,
  sides: (station.stops ?? []).map((stop) => stop?.gtfsId).filter(Boolean),
  code: station.code ?? '',
  mode: modeOf(station.vehicleMode),
});

/**
 * @description A stop of the API as a place.
 * @param {object} stop - `{ gtfsId, name, code, platformCode, parentStation }`.
 * @returns {object} The place.
 */
const stopPlace = (stop) => ({
  id: stop.gtfsId,
  name: String(stop.name ?? stop.gtfsId),
  station: false,
  sides: [],
  code: stop.code ?? '',
  platform: stop.platformCode ?? '',
  parent: stop.parentStation?.gtfsId ?? null,
  parentName: stop.parentStation?.name ?? '',
  mode: modeOf(stop.vehicleMode),
});

/**
 * @description The stop that a name stands for, among the places the search
 * found: the stations of that name, else its stops; their station when they
 * all belong to one.
 * @param {object[]} stations - Station places.
 * @param {object[]} stops - Stop places.
 * @param {string} wanted - The folded name.
 * @returns {object|null} The stop, null when nothing or too many.
 */
function placesOfName(stations, stops, wanted) {
  const ownStations = stations.filter((place) => fold(place.name) === wanted);
  if (ownStations.length > 0) {
    return ownStations.length <= MAX_PLACES ? stopOf(ownStations[0].name, ownStations) : null;
  }
  const ownStops = stops.filter((place) => fold(place.name) === wanted);
  if (ownStops.length === 0) {
    return null;
  }
  const parents = new Set(ownStops.map((place) => place.parent));
  if (parents.size === 1 && ownStops[0].parent) {
    const [first] = ownStops;
    return stopOf(first.parentName || first.name, [
      { id: first.parent, station: true, sides: ownStops.map((p) => p.id), code: '' },
    ]);
  }
  return ownStops.length <= MAX_PLACES ? stopOf(ownStops[0].name, ownStops) : null;
}

/**
 * @description Find the stop a name stands for in a search answer: its own
 * name first, else the one name all the places found carry.
 * @param {object} answer - `{ stations, stops }` of the search query.
 * @param {string} typed - The name typed.
 * @returns {object|null} The stop.
 */
function stopOfSearch(answer, typed) {
  const stations = (answer?.stations ?? []).filter(Boolean).map(stationPlace);
  const stops = (answer?.stops ?? []).filter(Boolean).map(stopPlace);
  const wanted = fold(typed);
  const exact = placesOfName(stations, stops, wanted);
  if (exact) {
    return exact;
  }
  const names = new Set([...stations, ...stops].map((place) => fold(place.name)));
  return names.size === 1 ? placesOfName(stations, stops, [...names][0]) : null;
}

/**
 * @description The places a search found, for the "Find a stop" button:
 * stations first, then stops, the name typed first.
 * @param {object} answer - `{ stations, stops }` of the search query.
 * @param {string} query - The words.
 * @param {number} [max] - The longest list.
 * @returns {{ found: object[], total: number }} `{ name, id, code, platform,
 * station, mode }` per place, and how many there were.
 */
function searchResults(answer, query, max = 12) {
  const wanted = fold(query);
  const places = [
    ...(answer?.stations ?? []).filter(Boolean).map(stationPlace),
    ...(answer?.stops ?? []).filter(Boolean).map(stopPlace),
  ]
    .map((place) => ({ ...place, score: fold(place.name) === wanted ? 0 : 1 }))
    .sort(
      (a, b) =>
        a.score - b.score ||
        Number(b.station) - Number(a.station) ||
        a.name.localeCompare(b.name, 'fi') ||
        String(a.code).localeCompare(String(b.code), 'fi', { numeric: true }),
    );
  return {
    found: places.slice(0, max).map(({ name, id, code, platform, station, mode }) => ({
      name,
      id,
      code,
      platform: platform ?? '',
      station,
      mode,
    })),
    total: places.length,
  };
}

/**
 * @description A line of the API routes of one name.
 * @param {object[]} routes - The routes (`gtfsId`, `shortName`, `mode`, `type`, `color`).
 * @param {string} [shown] - The name shown when the routes have none.
 * @returns {object} The line.
 */
function lineOfRoutes(routes, shown = '') {
  const [first] = routes;
  const name = String(first?.shortName || shown || first?.longName || '').trim();
  return {
    id: name.toUpperCase(),
    name,
    mode: modeOf(first?.mode),
    routeIds: [...new Set(routes.map((route) => route.gtfsId).filter(Boolean))],
    types: [...new Set(routes.map((route) => route.type).filter(Number.isFinite))],
    color: typeof first?.color === 'string' ? first.color : '',
  };
}

/**
 * @description The line a typed name stands for, among routes.
 * @param {object[]} routes - The routes the API found.
 * @param {string} typed - "550", "bus 550", "Tram 4".
 * @returns {object|null} The line, null when no route carries that name.
 */
function lineOfSearch(routes, typed) {
  const { name, mode } = parseTypedLine(typed);
  if (!name) {
    return null;
  }
  const own = (routes ?? [])
    .filter(Boolean)
    .filter((route) => fold(route.shortName).replace(/ /g, '') === name)
    .filter((route) => !mode || modeOf(route.mode) === mode);
  if (own.length === 0) {
    return null;
  }
  // One name, several modes (a bus and a tram 7): the first mode, unless typed.
  const [firstMode] = [...new Set(own.map((route) => modeOf(route.mode)))].sort(
    (a, b) => MODE_ORDER.indexOf(a) - MODE_ORDER.indexOf(b),
  );
  return lineOfRoutes(own.filter((route) => modeOf(route.mode) === firstMode));
}

/**
 * @description The mode a line name suggests, for a line not checked yet.
 * @param {string} name - "M1", "I", "550", "4".
 * @returns {string} MODES.
 */
function modeOfName(name) {
  const text = String(name ?? '')
    .trim()
    .toUpperCase();
  if (/^M\d$/.test(text)) {
    return MODES.METRO;
  }
  if (/^[A-Z]$/.test(text)) {
    return MODES.TRAIN;
  }
  return /^\d{1,2}[A-Z]?$/.test(text) && Number.parseInt(text, 10) <= 15 ? MODES.TRAM : MODES.BUS;
}

/**
 * @description The stops and lines resolved through the API, kept in the store.
 * @param {object} options - Options.
 * @param {object} options.api - The Digitransit client.
 * @param {object} options.store - The store (`data.resolved`, `data.codes`, `save()`).
 * @param {Function} options.now - `() => number` in ms.
 * @param {object} [options.logger] - Logger.
 * @returns {object} `{ resolveStop, searchStops, resolveLine }`.
 */
function createNetwork({ api, store, now, logger }) {
  let pendingCodes = null;

  const region = () => api.router();
  const memory = (kind) => {
    store.data.resolved ??= { stops: {}, lines: {} };
    store.data.resolved[kind] ??= {};
    return store.data.resolved[kind];
  };
  const keyOf = (typed) => `${region()}|${String(typed).trim().toLowerCase()}`;

  /**
   * @description Remember what a typed text resolved to.
   * @param {string} kind - stops or lines.
   * @param {string} typed - The text.
   * @param {object|null} value - The stop or line, null when unknown.
   */
  function remember(kind, typed, value) {
    memory(kind)[keyOf(typed)] = { value, at: now() };
    store.save().catch(() => {});
  }

  /**
   * @description What a typed text resolved to, when kept.
   * @param {string} kind - stops or lines.
   * @param {string} typed - The text.
   * @param {boolean} [anyAge] - Even when old (the API out of reach).
   * @returns {{ value: object|null }|null} The kept answer.
   */
  function recall(kind, typed, anyAge = false) {
    const kept = memory(kind)[keyOf(typed)];
    if (!kept || (!anyAge && now() - kept.at > RESOLVED_MAX_AGE_MS)) {
      return null;
    }
    return kept;
  }

  /**
   * @description The codes of the stops of the region, read when needed.
   * @returns {Promise<Array<[string, string, string, string|null]>>}
   * `[code, gtfsId, name, station]` per stop.
   */
  async function codes() {
    const kept = store.data.codes;
    if (kept?.region === region() && now() - kept.readAt < CODES_MAX_AGE_MS) {
      return kept.list;
    }
    pendingCodes ??= api
      .codes()
      .then(async (answer) => {
        const list = (answer?.stops ?? [])
          .filter((stop) => stop?.code && stop.gtfsId)
          .map((stop) => [
            String(stop.code),
            stop.gtfsId,
            String(stop.name ?? ''),
            stop.parentStation?.gtfsId ?? null,
          ]);
        store.data.codes = { region: region(), readAt: now(), list };
        await store.save();
        logger?.info(`${list.length} stop codes read`);
        return list;
      })
      .finally(() => {
        pendingCodes = null;
      });
    try {
      return await pendingCodes;
    } catch (err) {
      if (kept?.region === region() && Array.isArray(kept.list)) {
        return kept.list;
      }
      throw err;
    }
  }

  /**
   * @description Resolve a typed stop through the API.
   * @param {string} text - Its GTFS id, code or name.
   * @returns {Promise<object|null>} The stop.
   */
  async function lookupStop(text) {
    if (isGtfsId(text)) {
      const answer = await api.place(text);
      if (answer?.station) {
        const place = stationPlace(answer.station);
        return stopOf(place.name, [place]);
      }
      if (answer?.stop) {
        const place = stopPlace(answer.stop);
        return stopOf(place.name, [place]);
      }
      return null;
    }
    if (isStopCode(text)) {
      const wanted = text.replace(/\s/g, '').toUpperCase();
      const rows = (await codes()).filter(([code]) => code.toUpperCase() === wanted);
      const names = new Set(rows.map(([, , name]) => fold(name)));
      if (rows.length > 0 && rows.length <= MAX_PLACES && names.size === 1) {
        return stopOf(
          rows[0][2],
          rows.map(([code, id]) => ({ id, station: false, sides: [], code })),
        );
      }
      if (rows.length > 0) {
        return null;
      }
      // Digits only may also be a name ("1"): searched below.
    }
    return stopOfSearch(await api.search(text), text);
  }

  return {
    /**
     * @description Resolve a typed stop. Kept seven days; when the API is out
     * of reach, an older answer is used.
     * @param {string} typed - Its GTFS id, code or name.
     * @returns {Promise<object|null>} The stop, null when unknown or ambiguous.
     */
    async resolveStop(typed) {
      const text = String(typed ?? '').trim();
      if (!text) {
        return null;
      }
      const kept = recall('stops', text);
      if (kept) {
        return kept.value;
      }
      try {
        const stop = await lookupStop(text);
        remember('stops', text, stop);
        return stop;
      } catch (err) {
        const old = recall('stops', text, true);
        if (old && err.kind !== 'nokey') {
          return old.value;
        }
        throw err;
      }
    },
    /**
     * @description Search stops by name, for the "Find a stop" button.
     * @param {string} query - Words of the name, or a code.
     * @param {number} [max] - The longest list.
     * @returns {Promise<{ found: object[], total: number }>} The places.
     */
    async searchStops(query, max) {
      const text = String(query ?? '').trim();
      if (isStopCode(text)) {
        const wanted = text.replace(/\s/g, '').toUpperCase();
        const rows = (await codes()).filter(([code]) => code.toUpperCase() === wanted);
        if (rows.length > 0) {
          return {
            found: rows.slice(0, max ?? 12).map(([code, id, name]) => ({
              name,
              id,
              code,
              platform: '',
              station: false,
              mode: '',
            })),
            total: rows.length,
          };
        }
      }
      return searchResults(await api.search(text), text, max);
    },
    /**
     * @description Resolve a typed line. When the API is out of reach and
     * nothing is kept: the line as typed, `unverified`, its mode guessed.
     * @param {string} typed - "550", "bus 550", "Tram 4", "M1".
     * @returns {Promise<object|null>} The line (`unknown` when the API knows
     * no route of that name), null when nothing was typed.
     */
    async resolveLine(typed) {
      const { name, mode } = parseTypedLine(typed);
      if (!name) {
        return null;
      }
      const shown = name.toUpperCase();
      const unknown = {
        id: shown,
        name: shown,
        mode: mode ?? modeOfName(shown),
        routeIds: [],
        types: [],
        color: '',
      };
      const kept = recall('lines', typed);
      if (kept) {
        return kept.value ?? { ...unknown, unknown: true };
      }
      try {
        const answer = await api.routes(name);
        const line = lineOfSearch(answer?.routes, typed);
        remember('lines', typed, line);
        return line ?? { ...unknown, unknown: true };
      } catch (err) {
        const old = recall('lines', typed, true);
        if (old?.value) {
          return old.value;
        }
        logger?.warn(`Line ${shown} not checked (${err.kind ?? 'error'}): ${err.message}`);
        return { ...unknown, unverified: true };
      }
    },
    /**
     * @description Forget what was resolved (a new region, a new key).
     */
    forget() {
      store.data.resolved = { stops: {}, lines: {} };
    },
  };
}

export {
  MAX_PLACES,
  MODES,
  MODE_ORDER,
  fold,
  slug,
  isGtfsId,
  isStopCode,
  modeOf,
  parseTypedLine,
  typedLine,
  typedMode,
  splitLines,
  stopOf,
  stationPlace,
  stopPlace,
  placesOfName,
  stopOfSearch,
  searchResults,
  lineOfRoutes,
  lineOfSearch,
  modeOfName,
  createNetwork,
};
