// -----------------------------------------------------------------------------
// What the integration keeps across restarts, in /data/hsl-helsinki.json (the
// only writable place of the container):
//   - `resolved`  what the typed stops and lines stood for, per region (kept
//                 seven days, used longer when the API is out of reach), so a
//                 restart reads nothing but the departures and the alerts;
//   - `codes`     the codes on the stop signs of the region, read only when a
//                 code is typed (seven days);
//   - `seen`      what the scene triggers already know: the reminders and the
//                 cancellations fired per stop, the state and the messages
//                 seen of each followed line and stop. A restart never fires
//                 the same event twice.
// The passages and the alerts themselves are not kept: they are read again at
// start. The key is never written here: Gladys keeps it.
// -----------------------------------------------------------------------------

import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const DEFAULT_PATH = '/data/hsl-helsinki.json';
const EMPTY = () => ({
  resolved: { stops: {}, lines: {} },
  codes: null,
  seen: { reminders: {}, cancelled: {}, lines: {}, stops: {} },
});

/**
 * @description The store.
 * @param {object} [options] - `{ path, logger }`.
 * @returns {object} `{ data, load, save }`.
 */
function createStore({ path = DEFAULT_PATH, logger } = {}) {
  // Writes one after the other: two at once would share the temporary file.
  let writing = Promise.resolve();
  const store = {
    data: EMPTY(),
    /**
     * @description Read the file; an absent or broken file is an empty store.
     * @returns {Promise<void>}
     */
    async load() {
      try {
        const raw = JSON.parse(await readFile(path, 'utf8'));
        const base = EMPTY();
        const value = raw && typeof raw === 'object' ? raw : {};
        const part = (name) => (value[name] && typeof value[name] === 'object' ? value[name] : {});
        store.data = {
          resolved: { ...base.resolved, ...part('resolved') },
          codes: value.codes && Array.isArray(value.codes.list) ? value.codes : null,
          seen: { ...base.seen, ...part('seen') },
        };
      } catch (err) {
        if (err.code !== 'ENOENT') {
          logger?.warn(`Unable to read ${path}: ${err.message}`);
        }
        store.data = EMPTY();
      }
    },
    /**
     * @description Write the file (atomically: a temporary file, then a rename).
     * @returns {Promise<void>}
     */
    save() {
      writing = writing.then(async () => {
        try {
          await mkdir(dirname(path), { recursive: true });
          const temporary = `${path}.tmp`;
          await writeFile(temporary, JSON.stringify(store.data));
          await rename(temporary, path);
        } catch (err) {
          logger?.warn(`Unable to write ${path}: ${err.message}`);
        }
      });
      return writing;
    },
  };
  return store;
}

export { DEFAULT_PATH, createStore };
