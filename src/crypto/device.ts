// "Remember this device": keeps the master key usable after a reload without asking for the
// passphrase again. A non-extractable device key is created in this browser and kept in IndexedDB;
// the master key is stored only wrapped by it. The browser never exposes the device key's bytes,
// so copying the IndexedDB files to another machine is not enough to read the master key with a
// different browser profile's keys. It is still a convenience: anyone using this browser profile
// can open the cases, so the UI offers "Forget this device" and does not remember by default on
// shared computers.
import { wrap, unwrapMaster } from './keys';

const DB = 'folio-keys', STORE = 'devices', GCM = { name: 'AES-GCM', length: 256 } as const;
const label = (vaultId: string) => `mk|${vaultId}|device`;

interface Entry { deviceKey: CryptoKey; wrappedMK: Uint8Array; keyCheck: string }

function open(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(idb: IDBFactory, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open(idb);
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result as T);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Store the master key for this user on this device. Needs an extractable master key (setup or unlock). */
export async function rememberDevice(uid: string, keyCheck: string, extractableMasterKey: CryptoKey, idb: IDBFactory = indexedDB): Promise<void> {
  const deviceKey = await crypto.subtle.generateKey(GCM, false, ['wrapKey', 'unwrapKey']) as CryptoKey;
  const entry: Entry = { deviceKey, wrappedMK: await wrap(extractableMasterKey, deviceKey, label(keyCheck)), keyCheck };
  await run(idb, 'readwrite', s => s.put(entry, uid));
}

/** The remembered master key (not extractable), or null when this device has none for this vault. */
export async function loadDeviceKey(uid: string, keyCheck: string, idb: IDBFactory = indexedDB): Promise<CryptoKey | null> {
  const entry = await run<Entry | undefined>(idb, 'readonly', s => s.get(uid));
  if (!entry) return null;
  if (entry.keyCheck !== keyCheck) { await forgetDevice(uid, idb); return null; } // vault was replaced
  try {
    return await unwrapMaster(entry.wrappedMK, entry.deviceKey, label(keyCheck), false);
  } catch {
    await forgetDevice(uid, idb);
    return null;
  }
}

export const forgetDevice = (uid: string, idb: IDBFactory = indexedDB) => run<undefined>(idb, 'readwrite', s => s.delete(uid));
