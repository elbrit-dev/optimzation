// 29 Nov 2026 · the rep's files stay on this phone until Submit.
// A file the AI checks goes to the ERP first only as a temporary copy (deleted as soon as the check ends); the file
// itself is kept here (IndexedDB, keyed by that temporary copy's address) and sent for real when the rep submits.
// Without IndexedDB (a private window) the file is kept in memory for as long as the page is open.

const DB = 'elbrit-survey-files';
const STORE = 'files';
const mem = new Map();

function open() {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function run(mode, fn) {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => {
        resolve(req?.result);
        db.close();
      };
      tx.onerror = () => {
        resolve(undefined);
        db.close();
      };
    } catch {
      resolve(undefined);
    }
  });
}

/* 29 Nov 2026 · the key: the record, the question and the temporary copy's address (the ERP gives the same address to
   the same content, so the address alone is shared between two questions holding one file) */
export const fileKey = (response, question, url) => `${response || ''}|${question || ''}|${url || ''}`;

/* keep a file (its name and type with it) */
export async function keepFile(key, file) {
  const rec = { blob: file, name: file?.name || 'file', type: file?.type || '', at: Date.now() };
  mem.set(key, rec);
  await run('readwrite', (s) => s.put(rec, key));
}

/* the kept file, as a File again — null when this phone no longer has it */
export async function keptFile(key) {
  const rec = mem.get(key) || (await run('readonly', (s) => s.get(key)));
  if (!rec?.blob) return null;
  try {
    return new File([rec.blob], rec.name, { type: rec.type || rec.blob.type || '' });
  } catch {
    return rec.blob;
  }
}

export async function dropFile(key) {
  mem.delete(key);
  await run('readwrite', (s) => s.delete(key));
}

/* files kept longer than a month (a draft discarded long ago) are let go */
export async function tidyFiles(days = 30) {
  const old = Date.now() - days * 86400000;
  await run('readwrite', (s) => {
    const req = s.openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return;
      if (!c.value?.at || c.value.at < old) c.delete();
      c.continue();
    };
    return req;
  });
}
