/**
 * IndexedDB storage for user-uploaded custom fonts.
 * Keeps raw binary font buffers persistent across restarts and offline,
 * without bloating config.json or localStorage.
 */

export interface StoredFont {
  name: string;
  fileName: string;
  format: string; // "truetype" | "opentype" | "woff" | "woff2"
  buffer: ArrayBuffer;
  createdAt: number;
}

const DB_NAME = "yoxium-fonts-db";
const DB_VERSION = 1;
const STORE_NAME = "custom_fonts";

let dbPromise: Promise<IDBDatabase> | null = null;

function getDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "name" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

export async function saveCustomFont(
  name: string,
  fileName: string,
  format: string,
  buffer: ArrayBuffer,
): Promise<StoredFont> {
  const db = await getDb();
  const fontRecord: StoredFont = {
    name,
    fileName,
    format,
    buffer,
    createdAt: Date.now(),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(fontRecord);
    req.onsuccess = () => resolve(fontRecord);
    req.onerror = () => reject(req.error);
  });
}

export async function getCustomFont(name: string): Promise<StoredFont | null> {
  const db = await getDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(name);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllCustomFonts(): Promise<StoredFont[]> {
  const db = await getDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteCustomFont(name: string): Promise<void> {
  const db = await getDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
