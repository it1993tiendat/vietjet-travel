/* ==========================================================================
   Vietjet Travel — Client-Side SQLite Engine (sql.js + db/vietjet.db)
   Loads initial SQLite database directly from physical file `db/vietjet.db`,
   auto-detects edits made in external SQLite software (DB Browser / SQLiteStudio),
   and persists runtime cart & bookings in IndexedDB across reloads.
   ========================================================================== */

import {
  DB_SCHEMA_VERSION,
  SCHEMA_SQL,
  SEED_AIRLINES,
  SEED_FLIGHTS,
  SEED_TOURS,
} from './seed.js';

const DB_FILE_URL = 'db/vietjet.db';
const API_HEALTH_URL = '/api/health';
const API_SAVE_DB_URL = '/api/save-db';
const IDB_NAME = 'VietjetTravelSQLiteStore';
const IDB_STORE = 'databases';
const IDB_KEY = 'vietjet_sqlite_bin';
const VERSION_KEY = 'vietjet_sqlite_schema_version';
const DISK_SIG_KEY = 'vietjet_sqlite_disk_sig';
const LS_FALLBACK_KEY = 'vietjet_sqlite_base64_fallback';

let dbInstance = null;
let initPromise = null;
let linkedFileHandle = null;
let localSyncServerActive = false;
let localSyncDbPath = 'db/vietjet.db';

async function checkLocalSyncServer() {
  try {
    const res = await fetch(`${API_HEALTH_URL}?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json();
    if (data && data.ok && data.mode === 'local-db-sync') {
      localSyncServerActive = true;
      if (data.dbPath) localSyncDbPath = data.dbPath;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isLocalSyncServerActive() {
  return localSyncServerActive;
}

export function getLocalSyncDbPath() {
  return localSyncDbPath;
}

function computeBytesSignature(bytes) {
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return `${bytes.length}:${(hash >>> 0).toString(16)}`;
}

async function fetchPhysicalDBFile() {
  try {
    const res = await fetch(`${DB_FILE_URL}?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    // Validate SQLite 3 file magic header: "SQLite format 3\0"
    if (bytes.length < 16 || bytes[0] !== 0x53 || bytes[1] !== 0x51 || bytes[2] !== 0x4c) {
      return null;
    }
    return bytes;
  } catch {
    return null;
  }
}

function openIDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadBinaryFromStorage() {
  try {
    const savedVer = localStorage.getItem(VERSION_KEY);
    if (savedVer !== DB_SCHEMA_VERSION) {
      return null;
    }
    const idb = await openIDB();
    return await new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => resolve(req.result ? new Uint8Array(req.result) : null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const savedVer = localStorage.getItem(VERSION_KEY);
      if (savedVer !== DB_SCHEMA_VERSION) return null;
      const b64 = localStorage.getItem(LS_FALLBACK_KEY);
      if (!b64) return null;
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
      return arr;
    } catch {
      return null;
    }
  }
}

async function saveBinaryToStorage(uint8Array) {
  try {
    const idb = await openIDB();
    await new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(uint8Array, IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    localStorage.setItem(VERSION_KEY, DB_SCHEMA_VERSION);
  } catch {
    try {
      let bin = '';
      for (let i = 0; i < uint8Array.length; i += 1) {
        bin += String.fromCharCode(uint8Array[i]);
      }
      localStorage.setItem(LS_FALLBACK_KEY, btoa(bin));
      localStorage.setItem(VERSION_KEY, DB_SCHEMA_VERSION);
    } catch (err) {
      console.warn('Không thể lưu bản sao SQLite:', err);
    }
  }
}

function seedDatabase(db) {
  db.run(SCHEMA_SQL);

  const airlineStmt = db.prepare(
    'INSERT INTO airlines (code, name, logo_url, country) VALUES (?, ?, ?, ?)'
  );
  for (const a of SEED_AIRLINES) {
    airlineStmt.run([a.code, a.name, a.logo_url, a.country]);
  }
  airlineStmt.free();

  const airlineMap = {};
  const mapStmt = db.prepare('SELECT id, code FROM airlines');
  while (mapStmt.step()) {
    const row = mapStmt.getAsObject();
    airlineMap[row.code] = row.id;
  }
  mapStmt.free();

  const flightStmt = db.prepare(`
    INSERT INTO flights (
      flight_number, airline_id, origin_code, origin_city,
      destination_code, destination_city, departure_date, departure_time,
      arrival_time, duration_minutes, trip_type, is_direct, is_multi_city,
      aircraft_type, price_economy, price_business, has_economy, has_business,
      services_economy_json, services_business_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const f of SEED_FLIGHTS) {
    flightStmt.run([
      f.flight_number,
      airlineMap[f.airline_code],
      f.origin_code,
      f.origin_city,
      f.destination_code,
      f.destination_city,
      f.departure_date,
      f.departure_time,
      f.arrival_time,
      f.duration_minutes,
      f.trip_type,
      f.is_direct,
      f.is_multi_city,
      f.aircraft_type,
      f.price_economy,
      f.price_business,
      f.has_economy,
      f.has_business,
      JSON.stringify(f.services_economy),
      JSON.stringify(f.services_business),
    ]);
  }
  flightStmt.free();

  const tourStmt = db.prepare(`
    INSERT INTO tours (
      title, travel_agency, thumbnail_url, duration_text, days, nights,
      price, airline_id, origin_code, origin_city, destination_code,
      destination_city, departure_date, departure_time,
      flight_duration_minutes, aircraft_type, services_json,
      itinerary_json, is_featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const t of SEED_TOURS) {
    tourStmt.run([
      t.title,
      t.travel_agency,
      t.thumbnail_url,
      t.duration_text,
      t.days,
      t.nights,
      t.price,
      airlineMap[t.airline_code],
      t.origin_code,
      t.origin_city,
      t.destination_code,
      t.destination_city,
      t.departure_date,
      t.departure_time,
      t.flight_duration_minutes,
      t.aircraft_type,
      JSON.stringify(t.services),
      JSON.stringify(t.itinerary),
      t.is_featured,
    ]);
  }
  tourStmt.free();
}

function isValidVietjetDB(candidate) {
  try {
    const check = candidate.exec(
      "SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('airlines','flights','tours','cart_items','bookings')"
    );
    return check[0]?.values?.[0]?.[0] === 5;
  } catch {
    return false;
  }
}

function preserveCartIfEmpty(newDb, oldDb) {
  try {
    const newCount = newDb.exec('SELECT COUNT(*) FROM cart_items')[0]?.values?.[0]?.[0] || 0;
    if (newCount > 0) return;

    const stmt = oldDb.prepare(
      'SELECT item_type, item_id, fare_class, quantity, unit_price, created_at FROM cart_items'
    );
    const ins = newDb.prepare(
      'INSERT INTO cart_items (item_type, item_id, fare_class, quantity, unit_price, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    while (stmt.step()) {
      const r = stmt.getAsObject();
      ins.run([r.item_type, r.item_id, r.fare_class, r.quantity, r.unit_price, r.created_at]);
    }
    stmt.free();
    ins.free();
  } catch {
    // Ignore if old DB had incompatible schema
  }
}

export async function initDB() {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    if (typeof window.initSqlJs !== 'function') {
      throw new Error('Thư viện sql.js chưa được tải. Hãy kiểm tra kết nối mạng hoặc script sql-wasm.js.');
    }

    const SQL = await window.initSqlJs({
      locateFile: (file) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`,
    });

    const [syncActive, savedData, diskBytes] = await Promise.all([
      checkLocalSyncServer(),
      loadBinaryFromStorage(),
      fetchPhysicalDBFile(),
    ]);

    const savedDiskSig = localStorage.getItem(DISK_SIG_KEY);
    const currentDiskSig = diskBytes ? computeBytesSignature(diskBytes) : null;

    // 0. When server.py local auto-sync is running, db/vietjet.db on disk is ALWAYS the single source of truth
    if (syncActive && diskBytes) {
      try {
        const diskDb = new SQL.Database(diskBytes);
        if (isValidVietjetDB(diskDb)) {
          dbInstance = diskDb;
          localStorage.setItem(DISK_SIG_KEY, currentDiskSig);
          await saveBinaryToStorage(diskBytes);
          return dbInstance;
        }
      } catch (err) {
        console.warn('Lỗi mở db/vietjet.db từ server.py:', err);
      }
    }

    // 1. Static mode: if db/vietjet.db has not changed on disk and IndexedDB already has a valid copy, use IndexedDB
    if (savedData && (!currentDiskSig || currentDiskSig === savedDiskSig)) {
      try {
        const candidate = new SQL.Database(savedData);
        if (isValidVietjetDB(candidate)) {
          dbInstance = candidate;
          return dbInstance;
        }
      } catch {
        // Fall through to reload from db/vietjet.db
      }
    }

    // 2. Load directly from physical file db/vietjet.db (first load or edited in SQLite desktop app)
    if (diskBytes) {
      try {
        const diskDb = new SQL.Database(diskBytes);
        if (isValidVietjetDB(diskDb)) {
          if (savedData) {
            try {
              const prevDb = new SQL.Database(savedData);
              preserveCartIfEmpty(diskDb, prevDb);
              prevDb.close();
            } catch {
              // Ignore invalid previous snapshot
            }
          }
          dbInstance = diskDb;
          localStorage.setItem(DISK_SIG_KEY, currentDiskSig);
          await persistDB();
          return dbInstance;
        }
      } catch (err) {
        console.warn('Không thể mở db/vietjet.db, chuyển sang seed mặc định:', err);
      }
    }

    // 3. Fallback: create fresh from seed.js
    const freshDb = new SQL.Database();
    seedDatabase(freshDb);
    dbInstance = freshDb;
    await persistDB();
    return dbInstance;
  })();

  return initPromise;
}

export async function persistDB() {
  if (!dbInstance) return;
  const binary = dbInstance.export();
  await saveBinaryToStorage(binary);

  // 1. Auto-save directly to physical db/vietjet.db when server.py is active
  if (localSyncServerActive) {
    const res = await fetch(API_SAVE_DB_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: binary,
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Không thể ghi trực tiếp vào db/vietjet.db (HTTP ${res.status})`);
    }
    localStorage.setItem(DISK_SIG_KEY, computeBytesSignature(binary));
    return;
  }

  // 2. Fallback static mode: if user linked local db/vietjet.db via File System Access API
  if (linkedFileHandle) {
    try {
      const writable = await linkedFileHandle.createWritable();
      await writable.write(binary);
      await writable.close();
      localStorage.setItem(DISK_SIG_KEY, computeBytesSignature(binary));
    } catch (err) {
      console.warn('Không thể ghi trực tiếp xuống file đã liên kết:', err);
    }
  }
}

export function isLocalFileLinked() {
  return Boolean(linkedFileHandle);
}

export function getLinkedFileName() {
  return linkedFileHandle ? linkedFileHandle.name : '';
}

export async function linkLocalDatabaseFile() {
  if (typeof window.showOpenFilePicker !== 'function') {
    throw new Error('Trình duyệt hiện tại chưa hỗ trợ File System Access API. Hãy dùng Chrome/Edge hoặc dùng nút Tải file vietjet.db.');
  }
  const [handle] = await window.showOpenFilePicker({
    multiple: false,
    types: [
      {
        description: 'SQLite Database (.db, .sqlite)',
        accept: { 'application/x-sqlite3': ['.db', '.sqlite', '.sqlite3'] },
      },
    ],
  });
  const perm = await handle.requestPermission({ mode: 'readwrite' });
  if (perm !== 'granted') {
    throw new Error('Chưa được cấp quyền ghi vào file SQLite.');
  }
  linkedFileHandle = handle;
  await persistDB();
  return handle.name;
}

export function queryAll(sql, params = []) {
  if (!dbInstance) throw new Error('Database chưa khởi tạo');
  const stmt = dbInstance.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

export function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export async function runAndPersist(sql, params = []) {
  if (!dbInstance) throw new Error('Database chưa khởi tạo');
  dbInstance.run(sql, params);
  const lastIdRow = queryOne('SELECT last_insert_rowid() AS id');
  await persistDB();
  return lastIdRow ? lastIdRow.id : null;
}

export function getCartCount() {
  if (!dbInstance) return 0;
  const row = queryOne('SELECT COALESCE(SUM(quantity), 0) AS total FROM cart_items');
  return row ? Number(row.total) : 0;
}

export async function addToCart({ itemType, itemId, fareClass = null, quantity = 1, unitPrice }) {
  const existing = fareClass
    ? queryOne(
        'SELECT id, quantity FROM cart_items WHERE item_type = ? AND item_id = ? AND fare_class = ?',
        [itemType, itemId, fareClass]
      )
    : queryOne(
        'SELECT id, quantity FROM cart_items WHERE item_type = ? AND item_id = ? AND fare_class IS NULL',
        [itemType, itemId]
      );

  if (existing) {
    const newQty = Number(existing.quantity) + Number(quantity);
    await runAndPersist('UPDATE cart_items SET quantity = ?, unit_price = ? WHERE id = ?', [
      newQty,
      unitPrice,
      existing.id,
    ]);
    return existing.id;
  }

  return runAndPersist(
    'INSERT INTO cart_items (item_type, item_id, fare_class, quantity, unit_price) VALUES (?, ?, ?, ?, ?)',
    [itemType, itemId, fareClass, quantity, unitPrice]
  );
}

export function exportDatabaseFile(filename = 'vietjet.db') {
  if (!dbInstance) return;
  const binary = dbInstance.export();
  const blob = new Blob([binary], { type: 'application/x-sqlite3' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function importDatabaseFromFile(file) {
  if (!file) throw new Error('Chưa chọn file SQLite.');
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 16 || bytes[0] !== 0x53 || bytes[1] !== 0x51 || bytes[2] !== 0x4c) {
    throw new Error('File không đúng định dạng SQLite 3 (.db / .sqlite).');
  }
  const SQL = await window.initSqlJs({
    locateFile: (f) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${f}`,
  });
  const candidate = new SQL.Database(bytes);
  if (!isValidVietjetDB(candidate)) {
    candidate.close();
    throw new Error('File SQLite không chứa đủ các bảng của dự án Vietjet (airlines, flights, tours, cart_items, bookings).');
  }
  if (dbInstance) dbInstance.close();
  dbInstance = candidate;
  localStorage.setItem(DISK_SIG_KEY, computeBytesSignature(bytes));
  await persistDB();
  return true;
}
