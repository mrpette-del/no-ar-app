// Rascunho do modo manual: o texto e as escolhas ficam no localStorage; o ficheiro fica no IndexedDB.
const DB = "nuar-manual-draft";
const STORE = "files";
const metaKey = (uid) => `noar.manual.draft.v1.${uid}`;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idb(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveManualDraft(uid, meta, file) {
  try {
    localStorage.setItem(metaKey(uid), JSON.stringify({ ...meta, savedAt: Date.now(), hasFile: Boolean(file) }));
    if (file) await idb("readwrite", (s) => s.put({ blob: file, name: file.name, type: file.type }, uid));
    else await idb("readwrite", (s) => s.delete(uid));
  } catch { /* sem espaço ou modo privado: o rascunho não é guardado */ }
}

export async function loadManualDraft(uid) {
  try {
    const raw = localStorage.getItem(metaKey(uid));
    if (!raw) return null;
    const meta = JSON.parse(raw);
    let file = null;
    if (meta.hasFile) {
      const rec = await idb("readonly", (s) => s.get(uid));
      if (rec?.blob) file = new File([rec.blob], rec.name || "ficheiro", { type: rec.type || rec.blob.type });
    }
    return { meta, file };
  } catch {
    return null;
  }
}

export async function clearManualDraft(uid) {
  try {
    localStorage.removeItem(metaKey(uid));
    await idb("readwrite", (s) => s.delete(uid));
  } catch { /* nada a limpar */ }
}
