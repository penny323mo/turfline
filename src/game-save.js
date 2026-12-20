import { newGame } from "./race.js";
import { syncCarryHistory } from "./carry-ticket.js";

// Post-race photography never creates a save, upgrades the database or
// performs the normal carry-ticket synchronisation.
export function readPhotoRace() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open("turfline-arcade");
    request.onupgradeneeded = () => request.transaction.abort();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const get = db.transaction("save","readonly").objectStore("save").get("player");
        get.onerror = () => reject(get.error);
        get.onsuccess = () => resolve(get.result?.race);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

// Updating the wallet and its race in one read/write transaction serializes tabs and settlement.
export async function openGameSave(key = "player", initial = newGame, report = () => {}) {
  let db;
  try {
    db = await new Promise((resolve, reject) => {
      // Older tabs must stop before settling a called square as a normal defence.
      const request = indexedDB.open("turfline-arcade", 14);
      request.onblocked = () => report("blocked");
      request.onupgradeneeded = event => {
        if (event.oldVersion === 0) request.result.createObjectStore("save");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await run(syncCarryHistory);
    report("saved");
  } catch {
    db?.close();
    report("temporary");
    let local = initial();
    return {
      temporary: true,
      channel: null,
      read: async () => structuredClone(local),
      update: async (fn) => {
        const g = structuredClone(local);
        fn(g);
        local = g;
        return structuredClone(g);
      },
    };
  }
  function run(fn) {
    return new Promise((resolve, reject) => {
      const mode = fn ? "readwrite" : "readonly";
      const tx = db.transaction("save", mode),
        store = tx.objectStore("save"),
      request = store.get(key);
      let result, error;
      request.onsuccess = () => {
        try {
          result = request.result ?? initial();
          if (fn) {
            fn(result);
            store.put(result, key);
          }
        } catch (e) {
          error = e;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(error ?? tx.error);
      tx.onabort = () => reject(error ?? tx.error);
    });
  }
  const channel =
    typeof BroadcastChannel === "function"
      ? new BroadcastChannel(key === "player" ? "turfline-game-v1" : "turfline-game-v1-" + key)
      : null;
  db.onversionchange = () => {
    db.close();
    channel?.close();
    report("outdated");
  };
  return {
    temporary: false,
    channel,
    read: () => run(),
    update: async (fn) => {
      const r = await run(fn);
      channel?.postMessage("saved");
      return r;
    },
  };
}
