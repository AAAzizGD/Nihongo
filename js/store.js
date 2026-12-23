// The only file that touches the phone's database (IndexedDB).

const DB_NAME = 'nihongo';
const DB_VERSION = 1;
const STORES = { entries: 'id', stats: 'key', meta: 'name' };

let opening = null;

function openDatabase() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      for (const [name, keyPath] of Object.entries(STORES)) request.result.createObjectStore(name, { keyPath });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opening = null; reject(request.error); };
  });
  return opening;
}

async function readAll(storeName) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Writes everything in one transaction: either all of it is saved or none of it. */
async function write(recordsByStore) {
  const db = await openDatabase();
  const names = Object.keys(recordsByStore);
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(names, 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    try {
      for (const name of names) for (const record of recordsByStore[name]) transaction.objectStore(name).put(record);
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

export const loadEntries = () => readAll('entries');
export const loadStats = () => readAll('stats');
export const saveEntry = (entry) => write({ entries: [entry] });
export const saveStat = (stat) => write({ stats: [stat] });
export const saveDatabase = ({ entries, stats }) => write({ entries, stats });

export async function loadDatabase() {
  const [entries, stats] = await Promise.all([loadEntries(), loadStats()]);
  return { entries, stats };
}

export async function loadMeta(name, fallback) {
  const records = await readAll('meta');
  return records.find((record) => record.name === name)?.value ?? fallback;
}
export const saveMeta = (name, value) => write({ meta: [{ name, value }] });

/** Asks the phone not to clear our storage when space runs low. Returns whether it agreed. */
export async function requestSafeStorage() {
  if (!navigator.storage?.persist) return false;
  return (await navigator.storage.persisted()) || navigator.storage.persist();
}
