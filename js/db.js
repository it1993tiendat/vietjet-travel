/* ==========================================================================
   Vietjet Travel — Hybrid Database Engine
   Primary Online Store: Supabase PostgreSQL (geopvieetgkrpkdoevgb.supabase.co)
   Fast Client Query Layer: sql.js (SQLite WASM) hydrated live from Supabase
   Guest Cart Storage: Isolated browser localStorage (Zero-IDOR)
   Local Offline Fallback: db/vietjet.db (via server.py) + IndexedDB
   ========================================================================== */

import {
  DB_SCHEMA_VERSION,
  SCHEMA_SQL,
  SEED_AIRLINES,
  SEED_FLIGHTS,
  SEED_TOURS,
} from './seed.js';
import {
  getSupabaseProjectUrl,
  isSupabaseConfigured,
  loadAllTablesFromSupabase,
  sbCreateBookingOnline,
  sbDeleteWhere,
  sbInsertRow,
  sbUpdateBookingEmailStatusOnline,
  sbUpdateById,
} from './supabase-client.js';
import { generateBookingCode } from './utils.js';

const DB_FILE_URL = 'db/vietjet.db';
const API_HEALTH_URL = '/api/health';
const API_SAVE_DB_URL = '/api/save-db';
const IDB_NAME = 'VietjetTravelSQLiteStore';
const IDB_STORE = 'databases';
const IDB_KEY = 'vietjet_sqlite_bin';
const VERSION_KEY = 'vietjet_sqlite_schema_version';
const DISK_SIG_KEY = 'vietjet_sqlite_disk_sig';
const LS_FALLBACK_KEY = 'vietjet_sqlite_base64_fallback';
const LOCAL_CART_KEY = 'vietjet_local_cart_v1';

const MAX_FLIGHT_QTY = 9;
const MAX_TOUR_QTY = 15;
const MAX_CART_LINES = 10;
const SENDER_EMAIL = 'it93tiendat@gmail.com';

let dbInstance = null;
let initPromise = null;
let linkedFileHandle = null;
let localSyncServerActive = false;
let localSyncDbPath = 'db/vietjet.db';
let supabaseOnlineActive = false;

export function isSupabaseOnline() {
  return supabaseOnlineActive;
}

export function getSupabaseUrl() {
  return getSupabaseProjectUrl();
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

async function checkLocalSyncServer() {
  const host = window.location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') {
    return false;
  }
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

async function fetchPhysicalDBFile() {
  try {
    const res = await fetch(`${DB_FILE_URL}?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);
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
    if (savedVer !== DB_SCHEMA_VERSION) return null;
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

export async function clearLocalDBCache() {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // Ignore close errors
    }
    dbInstance = null;
  }
  initPromise = null;
  try {
    localStorage.removeItem(LS_FALLBACK_KEY);
  } catch {
    // Ignore
  }
  try {
    const idb = await openIDB();
    await new Promise((resolve) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.delete(IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore if IDB unavailable
  }
}

/* ---------- Isolated Browser Cart Persistence (Zero-IDOR) ---------- */

function readLocalCart() {
  try {
    const raw = localStorage.getItem(LOCAL_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          (item.item_type === 'flight' || item.item_type === 'tour') &&
          Number.isInteger(Number(item.item_id)) &&
          Number(item.item_id) > 0 &&
          Number.isInteger(Number(item.quantity)) &&
          Number(item.quantity) > 0
      )
      .slice(0, MAX_CART_LINES);
  } catch {
    return [];
  }
}

function writeLocalCart(items) {
  try {
    localStorage.setItem(LOCAL_CART_KEY, JSON.stringify(items));
  } catch (err) {
    console.warn('Không thể lưu giỏ hàng cục bộ:', err);
  }
}

function syncLocalCartFromDB() {
  if (!dbInstance) return;
  const rows = queryAll(
    'SELECT id, item_type, item_id, fare_class, quantity, unit_price, created_at FROM cart_items ORDER BY id ASC'
  );
  writeLocalCart(rows);
}

function formatIsoToLocalTimestamp(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  } catch {
    return String(isoStr);
  }
}

function hydrateSQLiteFromSupabaseSnapshot(db, snapshot) {
  db.run(SCHEMA_SQL);

  const airlineStmt = db.prepare(
    'INSERT INTO airlines (id, code, name, logo_url, country) VALUES (?, ?, ?, ?, ?)'
  );
  try {
    for (const a of snapshot.airlines) {
      airlineStmt.run([a.id, a.code, a.name, a.logo_url, a.country]);
    }
  } finally {
    airlineStmt.free();
  }

  const flightById = new Map();
  const flightStmt = db.prepare(`
    INSERT INTO flights (
      id, flight_number, airline_id, origin_code, origin_city,
      destination_code, destination_city, departure_date, departure_time,
      arrival_time, duration_minutes, trip_type, is_direct, is_multi_city,
      aircraft_type, price_economy, price_business, has_economy, has_business,
      services_economy_json, services_business_json, seats_available
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  try {
    for (const f of snapshot.flights) {
      flightById.set(Number(f.id), f);
      flightStmt.run([
        f.id,
        f.flight_number,
        f.airline_id,
        f.origin_code,
        f.origin_city,
        f.destination_code,
        f.destination_city,
        f.departure_date,
        f.departure_time,
        f.arrival_time,
        f.duration_minutes,
        f.trip_type,
        f.is_direct ? 1 : 0,
        f.is_multi_city ? 1 : 0,
        f.aircraft_type,
        f.price_economy,
        f.price_business,
        f.has_economy ? 1 : 0,
        f.has_business ? 1 : 0,
        typeof f.services_economy === 'string'
          ? f.services_economy
          : JSON.stringify(f.services_economy || []),
        typeof f.services_business === 'string'
          ? f.services_business
          : JSON.stringify(f.services_business || []),
        f.seats_available ?? 24,
      ]);
    }
  } finally {
    flightStmt.free();
  }

  const tourById = new Map();
  const tourStmt = db.prepare(`
    INSERT INTO tours (
      id, title, travel_agency, thumbnail_url, duration_text, days, nights,
      price, airline_id, origin_code, origin_city, destination_code,
      destination_city, departure_date, departure_time,
      flight_duration_minutes, aircraft_type, services_json,
      itinerary_json, is_featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  try {
    for (const t of snapshot.tours) {
      tourById.set(Number(t.id), t);
      tourStmt.run([
        t.id,
        t.title,
        t.travel_agency,
        t.thumbnail_url,
        t.duration_text,
        t.days,
        t.nights,
        t.price,
        t.airline_id,
        t.origin_code,
        t.origin_city,
        t.destination_code,
        t.destination_city,
        t.departure_date,
        t.departure_time,
        t.flight_duration_minutes,
        t.aircraft_type,
        typeof t.services === 'string' ? t.services : JSON.stringify(t.services || []),
        typeof t.itinerary === 'string' ? t.itinerary : JSON.stringify(t.itinerary || []),
        t.is_featured ? 1 : 0,
      ]);
    }
  } finally {
    tourStmt.free();
  }

  // Hydrate guest cart strictly from local browser storage & refresh authoritative prices
  const localCart = readLocalCart();
  const cleanedCart = [];
  const cartStmt = db.prepare(`
    INSERT INTO cart_items (item_type, item_id, fare_class, quantity, unit_price, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  try {
    for (const c of localCart) {
      const itemId = Number(c.item_id);
      if (c.item_type === 'flight') {
        const f = flightById.get(itemId);
        if (!f) continue;
        const fareClass = c.fare_class === 'business' && f.has_business ? 'business' : 'economy';
        const qty = Math.min(Math.max(1, Number(c.quantity)), MAX_FLIGHT_QTY);
        const unitPrice = Number(fareClass === 'business' ? f.price_business : f.price_economy);
        const createdAt = c.created_at || formatIsoToLocalTimestamp(new Date().toISOString());
        cartStmt.run(['flight', itemId, fareClass, qty, unitPrice, createdAt]);
        cleanedCart.push({ item_type: 'flight', item_id: itemId, fare_class: fareClass, quantity: qty, unit_price: unitPrice, created_at: createdAt });
      } else if (c.item_type === 'tour') {
        const t = tourById.get(itemId);
        if (!t) continue;
        const qty = Math.min(Math.max(1, Number(c.quantity)), MAX_TOUR_QTY);
        const unitPrice = Number(t.price);
        const createdAt = c.created_at || formatIsoToLocalTimestamp(new Date().toISOString());
        cartStmt.run(['tour', itemId, null, qty, unitPrice, createdAt]);
        cleanedCart.push({ item_type: 'tour', item_id: itemId, fare_class: null, quantity: qty, unit_price: unitPrice, created_at: createdAt });
      }
    }
  } finally {
    cartStmt.free();
  }
  if (cleanedCart.length !== localCart.length) {
    writeLocalCart(cleanedCart);
  }

  const bookingStmt = db.prepare(`
    INSERT INTO bookings (
      id, booking_code, customer_name, customer_email, customer_phone,
      customer_id_number, notes, total_amount, sender_email, email_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  try {
    for (const b of snapshot.bookings) {
      bookingStmt.run([
        b.id,
        b.booking_code,
        b.customer_name,
        b.customer_email,
        b.customer_phone,
        b.customer_id_number,
        b.notes ?? '',
        b.total_amount,
        b.sender_email || SENDER_EMAIL,
        b.email_status || 'pending',
        formatIsoToLocalTimestamp(b.created_at),
      ]);
    }
  } finally {
    bookingStmt.free();
  }

  const biStmt = db.prepare(`
    INSERT INTO booking_items (id, booking_id, item_type, item_id, title_snapshot, fare_class, quantity, unit_price)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  try {
    for (const bi of snapshot.bookingItems) {
      biStmt.run([
        bi.id,
        bi.booking_id,
        bi.item_type,
        bi.item_id,
        bi.title_snapshot,
        bi.fare_class ?? null,
        bi.quantity,
        bi.unit_price,
      ]);
    }
  } finally {
    biStmt.free();
  }
}

function seedDatabase(db) {
  db.run(SCHEMA_SQL);

  const airlineStmt = db.prepare(
    'INSERT INTO airlines (code, name, logo_url, country) VALUES (?, ?, ?, ?)'
  );
  try {
    for (const a of SEED_AIRLINES) {
      airlineStmt.run([a.code, a.name, a.logo_url, a.country]);
    }
  } finally {
    airlineStmt.free();
  }

  const airlineMap = {};
  const mapStmt = db.prepare('SELECT id, code FROM airlines');
  try {
    while (mapStmt.step()) {
      const row = mapStmt.getAsObject();
      airlineMap[row.code] = row.id;
    }
  } finally {
    mapStmt.free();
  }

  const flightStmt = db.prepare(`
    INSERT INTO flights (
      flight_number, airline_id, origin_code, origin_city,
      destination_code, destination_city, departure_date, departure_time,
      arrival_time, duration_minutes, trip_type, is_direct, is_multi_city,
      aircraft_type, price_economy, price_business, has_economy, has_business,
      services_economy_json, services_business_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  try {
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
  } finally {
    flightStmt.free();
  }

  const tourStmt = db.prepare(`
    INSERT INTO tours (
      title, travel_agency, thumbnail_url, duration_text, days, nights,
      price, airline_id, origin_code, origin_city, destination_code,
      destination_city, departure_date, departure_time,
      flight_duration_minutes, aircraft_type, services_json,
      itinerary_json, is_featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  try {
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
  } finally {
    tourStmt.free();
  }
}

function isValidVietjetDB(candidate) {
  try {
    const check = candidate.exec(
      "SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('airlines','flights','tours','cart_items','bookings','booking_items')"
    );
    if (check[0]?.values?.[0]?.[0] !== 6) return false;
    candidate.run('PRAGMA foreign_keys = ON;');
    return true;
  } catch {
    return false;
  }
}

export async function initDB({ includeAdminTables = false, forceReload = false } = {}) {
  if (forceReload) {
    if (dbInstance) {
      dbInstance.close();
      dbInstance = null;
    }
    initPromise = null;
  }
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      if (typeof window.initSqlJs !== 'function') {
        throw new Error(
          'Không thể tải dữ liệu hệ thống. Vui lòng kiểm tra kết nối mạng và tải lại trang.'
        );
      }

      const [SQL, syncActive] = await Promise.all([
        window.initSqlJs({
          locateFile: (file) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`,
        }),
        checkLocalSyncServer(),
      ]);

      // 1. Primary Source of Truth: Live Online Supabase PostgreSQL
      if (isSupabaseConfigured()) {
        try {
          const snapshot = await loadAllTablesFromSupabase({ includeAdminTables });
          const freshDb = new SQL.Database();
          hydrateSQLiteFromSupabaseSnapshot(freshDb, snapshot);
          dbInstance = freshDb;
          supabaseOnlineActive = true;
          return dbInstance;
        } catch (err) {
          console.warn('Không thể kết nối Supabase online, tự động dùng bản SQLite cục bộ:', err);
          supabaseOnlineActive = false;
        }
      }

      // 2. Offline Fallback: Local physical db/vietjet.db or IndexedDB
      const [savedData, diskBytes] = await Promise.all([
        loadBinaryFromStorage(),
        fetchPhysicalDBFile(),
      ]);

      const savedDiskSig = localStorage.getItem(DISK_SIG_KEY);
      const currentDiskSig = diskBytes ? computeBytesSignature(diskBytes) : null;

      if (syncActive && diskBytes) {
        try {
          const diskDb = new SQL.Database(diskBytes);
          if (isValidVietjetDB(diskDb)) {
            dbInstance = diskDb;
            localStorage.setItem(DISK_SIG_KEY, currentDiskSig);
            await saveBinaryToStorage(diskBytes);
            return dbInstance;
          }
          diskDb.close();
        } catch (err) {
          console.warn('Lỗi mở db/vietjet.db từ server.py:', err);
        }
      }

      if (savedData && (!currentDiskSig || currentDiskSig === savedDiskSig)) {
        try {
          const candidate = new SQL.Database(savedData);
          if (isValidVietjetDB(candidate)) {
            dbInstance = candidate;
            return dbInstance;
          }
          candidate.close();
        } catch {
          // Fall through
        }
      }

      if (diskBytes) {
        try {
          const diskDb = new SQL.Database(diskBytes);
          if (isValidVietjetDB(diskDb)) {
            dbInstance = diskDb;
            localStorage.setItem(DISK_SIG_KEY, currentDiskSig);
            await persistLocalMirror();
            return dbInstance;
          }
          diskDb.close();
        } catch {
          // Fall through
        }
      }

      const freshDb = new SQL.Database();
      seedDatabase(freshDb);
      dbInstance = freshDb;
      await persistLocalMirror();
      return dbInstance;
    } catch (err) {
      initPromise = null;
      throw err;
    }
  })();

  return initPromise;
}

async function persistLocalMirror() {
  // Never overwrite local db/vietjet.db or cache PII into IndexedDB when Supabase Online is active
  if (!dbInstance || supabaseOnlineActive) return;

  const binary = dbInstance.export();
  await saveBinaryToStorage(binary);

  if (localSyncServerActive) {
    try {
      const res = await fetch(API_SAVE_DB_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Vietjet-Sync': '1',
        },
        body: binary,
      });
      if (res.ok) {
        localStorage.setItem(DISK_SIG_KEY, computeBytesSignature(binary));
      }
    } catch (err) {
      console.warn('Không thể ghi bản mirror db/vietjet.db:', err);
    }
    return;
  }

  if (linkedFileHandle) {
    try {
      const writable = await linkedFileHandle.createWritable();
      await writable.write(binary);
      await writable.close();
      localStorage.setItem(DISK_SIG_KEY, computeBytesSignature(binary));
    } catch (err) {
      console.warn('Không thể ghi xuống file đã liên kết:', err);
    }
  }
}

export function queryAll(sql, params = []) {
  if (!dbInstance) throw new Error('Database chưa khởi tạo');
  const stmt = dbInstance.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return rows;
  } finally {
    stmt.free();
  }
}

export function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

async function runAndPersist(sql, params = []) {
  if (!dbInstance) throw new Error('Database chưa khởi tạo');
  dbInstance.run(sql, params);
  const lastIdRow = queryOne('SELECT last_insert_rowid() AS id');
  await persistLocalMirror();
  return lastIdRow ? lastIdRow.id : null;
}

export function getCartCount() {
  if (!dbInstance) return 0;
  const row = queryOne('SELECT COALESCE(SUM(quantity), 0) AS total FROM cart_items');
  return row ? Number(row.total) : 0;
}

/* ==========================================================================
   Guest Cart Operations (Browser-Isolated localStorage + sql.js — Zero IDOR)
   ========================================================================== */

export async function addToCart({ itemType, itemId, fareClass = null, quantity = 1, unitPrice }) {
  if (itemType !== 'flight' && itemType !== 'tour') {
    throw new Error('Loại dịch vụ không hợp lệ.');
  }
  const maxQty = itemType === 'flight' ? MAX_FLIGHT_QTY : MAX_TOUR_QTY;
  const safeQty = Math.max(1, Math.min(Number(quantity) || 1, maxQty));
  const normalizedFare = itemType === 'flight' ? (fareClass === 'business' ? 'business' : 'economy') : null;

  const existing = normalizedFare
    ? queryOne(
        'SELECT id, quantity FROM cart_items WHERE item_type = ? AND item_id = ? AND fare_class = ?',
        [itemType, Number(itemId), normalizedFare]
      )
    : queryOne(
        'SELECT id, quantity FROM cart_items WHERE item_type = ? AND item_id = ? AND fare_class IS NULL',
        [itemType, Number(itemId)]
      );

  if (existing) {
    const newQty = Number(existing.quantity) + safeQty;
    if (newQty > maxQty) {
      throw new Error(
        itemType === 'flight'
          ? `Mỗi chuyến bay chỉ đặt tối đa ${MAX_FLIGHT_QTY} hành khách trong một đơn.`
          : `Mỗi tour chỉ đặt tối đa ${MAX_TOUR_QTY} khách trong một đơn.`
      );
    }
    await runAndPersist('UPDATE cart_items SET quantity = ?, unit_price = ? WHERE id = ?', [
      newQty,
      Number(unitPrice),
      existing.id,
    ]);
    syncLocalCartFromDB();
    return existing.id;
  }

  const lineCount = queryOne('SELECT COUNT(*) AS c FROM cart_items')?.c || 0;
  if (lineCount >= MAX_CART_LINES) {
    throw new Error(`Giỏ hàng chỉ hỗ trợ tối đa ${MAX_CART_LINES} dịch vụ trong một đơn đăng ký.`);
  }

  const insertedId = await runAndPersist(
    'INSERT INTO cart_items (item_type, item_id, fare_class, quantity, unit_price) VALUES (?, ?, ?, ?, ?)',
    [itemType, Number(itemId), normalizedFare, safeQty, Number(unitPrice)]
  );
  syncLocalCartFromDB();
  return insertedId;
}

export async function updateCartItemQty(cartId, newQty) {
  const row = queryOne('SELECT id, item_type FROM cart_items WHERE id = ?', [Number(cartId)]);
  if (!row) return;

  const qty = Number(newQty);
  if (qty <= 0) {
    return removeCartItem(cartId);
  }

  const maxQty = row.item_type === 'flight' ? MAX_FLIGHT_QTY : MAX_TOUR_QTY;
  if (qty > maxQty) {
    throw new Error(
      row.item_type === 'flight'
        ? `Số hành khách tối đa cho mỗi chuyến bay là ${MAX_FLIGHT_QTY}.`
        : `Số lượng khách tối đa cho mỗi tour là ${MAX_TOUR_QTY}.`
    );
  }

  await runAndPersist('UPDATE cart_items SET quantity = ? WHERE id = ?', [qty, Number(cartId)]);
  syncLocalCartFromDB();
}

export async function removeCartItem(cartId) {
  await runAndPersist('DELETE FROM cart_items WHERE id = ?', [Number(cartId)]);
  syncLocalCartFromDB();
}

export async function clearCartItems() {
  await runAndPersist('DELETE FROM cart_items');
  writeLocalCart([]);
}

/* ==========================================================================
   Server-Verified Checkout & Admin CRUD Mutations
   ========================================================================== */

export async function createBookingOrder({
  customerName,
  customerEmail,
  customerPhone,
  customerIdNumber,
  notes,
  items,
  customerToken = null,
}) {
  if (supabaseOnlineActive) {
    // Prices & titles are ALWAYS calculated authoritatively on the Supabase server
    const result = await sbCreateBookingOnline(
      {
        customer_name: customerName,
        customer_email: customerEmail,
        customer_phone: customerPhone,
        customer_id_number: customerIdNumber,
        notes: notes || '',
        items: items.map((item) => ({
          item_type: item.item_type,
          item_id: Number(item.item_id),
          fare_class: item.fare_class ?? null,
          quantity: Number(item.quantity),
        })),
      },
      { customerToken }
    );

    const bookingId = result?.id;
    const serverItems = Array.isArray(result?.items) ? result.items : items;
    if (bookingId && dbInstance) {
      dbInstance.run(
        `INSERT OR REPLACE INTO bookings (
          id, booking_code, customer_name, customer_email, customer_phone,
          customer_id_number, notes, total_amount, sender_email, email_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          bookingId,
          result.booking_code,
          customerName,
          customerEmail,
          customerPhone,
          customerIdNumber,
          notes || '',
          Number(result.total_amount),
          result.sender_email || SENDER_EMAIL,
          formatIsoToLocalTimestamp(result.created_at),
        ]
      );

      for (const it of serverItems) {
        dbInstance.run(
          `INSERT INTO booking_items (
            booking_id, item_type, item_id, title_snapshot, fare_class, quantity, unit_price
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            bookingId,
            it.item_type,
            Number(it.item_id),
            it.title_snapshot,
            it.fare_class ?? null,
            Number(it.quantity),
            Number(it.unit_price),
          ]
        );
      }
    }

    return {
      id: bookingId,
      bookingCode: result.booking_code,
      totalAmount: Number(result.total_amount),
      senderEmail: result.sender_email || SENDER_EMAIL,
      items: serverItems,
      receiptToken: result.receipt_token || '',
      createdAt: result.created_at || '',
    };
  }

  // Offline / Local SQLite fallback — recalculate prices locally from catalog tables
  let computedTotal = 0;
  const verifiedItems = items.map((item) => {
    let unitPrice = Number(item.unit_price) || 0;
    let titleSnapshot = item.title_snapshot;
    if (item.item_type === 'flight') {
      const f = queryOne(
        'SELECT f.*, a.name AS airline_name FROM flights f JOIN airlines a ON f.airline_id = a.id WHERE f.id = ?',
        [Number(item.item_id)]
      );
      if (f) {
        unitPrice = Number(item.fare_class === 'business' ? f.price_business : f.price_economy);
        titleSnapshot = `${f.airline_name} ${f.flight_number}: ${f.origin_city} (${f.origin_code}) → ${f.destination_city} (${f.destination_code})`;
      }
    } else if (item.item_type === 'tour') {
      const t = queryOne('SELECT * FROM tours WHERE id = ?', [Number(item.item_id)]);
      if (t) {
        unitPrice = Number(t.price);
        titleSnapshot = t.title;
      }
    }
    computedTotal += unitPrice * Number(item.quantity);
    return {
      item_type: item.item_type,
      item_id: Number(item.item_id),
      title_snapshot: titleSnapshot,
      fare_class: item.fare_class ?? null,
      quantity: Number(item.quantity),
      unit_price: unitPrice,
    };
  });

  const bookingCode = generateBookingCode();
  const bookingId = await runAndPersist(
    `INSERT INTO bookings (
      booking_code, customer_name, customer_email, customer_phone,
      customer_id_number, notes, total_amount, sender_email, email_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [
      bookingCode,
      customerName,
      customerEmail,
      customerPhone,
      customerIdNumber,
      notes || '',
      computedTotal,
      SENDER_EMAIL,
    ]
  );

  for (const item of verifiedItems) {
    await runAndPersist(
      `INSERT INTO booking_items (
        booking_id, item_type, item_id, title_snapshot, fare_class, quantity, unit_price
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        bookingId,
        item.item_type,
        item.item_id,
        item.title_snapshot,
        item.fare_class ?? null,
        item.quantity,
        item.unit_price,
      ]
    );
  }

  return {
    id: bookingId,
    bookingCode,
    totalAmount: computedTotal,
    senderEmail: SENDER_EMAIL,
    items: verifiedItems,
    receiptToken: '',
    createdAt: '',
  };
}

export async function updateBookingEmailStatus(
  bookingId,
  status,
  { bookingCode = '', receiptToken = '' } = {}
) {
  if (supabaseOnlineActive) {
    if (bookingCode && receiptToken) {
      await sbUpdateBookingEmailStatusOnline({
        id: Number(bookingId),
        booking_code: bookingCode,
        receipt_token: receiptToken,
        email_status: status,
      });
    } else {
      await sbUpdateById('bookings', bookingId, { email_status: status }, { useAdminAuth: true });
    }
  }
  await runAndPersist('UPDATE bookings SET email_status = ? WHERE id = ?', [
    status,
    Number(bookingId),
  ]);
}

export async function deleteBookingOrder(bookingId) {
  if (supabaseOnlineActive) {
    await sbDeleteWhere('booking_items', `booking_id=eq.${encodeURIComponent(bookingId)}`, {
      useAdminAuth: true,
    });
    await sbDeleteWhere('bookings', `id=eq.${encodeURIComponent(bookingId)}`, {
      useAdminAuth: true,
    });
  }
  await runAndPersist('DELETE FROM booking_items WHERE booking_id = ?', [Number(bookingId)]);
  await runAndPersist('DELETE FROM bookings WHERE id = ?', [Number(bookingId)]);
}

export async function saveFlightRecord(data, existingId = null) {
  const sbPayload = {
    flight_number: data.flightNumber,
    airline_id: Number(data.airlineId),
    origin_code: data.originCode,
    origin_city: data.originCity,
    destination_code: data.destinationCode,
    destination_city: data.destinationCity,
    departure_date: data.departureDate,
    departure_time: data.departureTime,
    arrival_time: data.arrivalTime,
    duration_minutes: Number(data.durationMinutes),
    trip_type: data.tripType,
    is_direct: Boolean(data.isDirect),
    is_multi_city: Boolean(data.isMultiCity),
    aircraft_type: data.aircraftType,
    price_economy: Number(data.priceEconomy),
    price_business: Number(data.priceBusiness),
    has_economy: true,
    has_business: Boolean(data.hasBusiness),
  };

  if (existingId) {
    if (supabaseOnlineActive) {
      await sbUpdateById('flights', existingId, sbPayload, { useAdminAuth: true });
    }
    await runAndPersist(
      `UPDATE flights SET
        flight_number = ?, airline_id = ?, origin_code = ?, origin_city = ?,
        destination_code = ?, destination_city = ?, departure_date = ?,
        departure_time = ?, arrival_time = ?, duration_minutes = ?,
        trip_type = ?, is_direct = ?, is_multi_city = ?, aircraft_type = ?,
        price_economy = ?, price_business = ?, has_business = ?
       WHERE id = ?`,
      [
        data.flightNumber, data.airlineId, data.originCode, data.originCity,
        data.destinationCode, data.destinationCity, data.departureDate,
        data.departureTime, data.arrivalTime, data.durationMinutes,
        data.tripType, data.isDirect ? 1 : 0, data.isMultiCity ? 1 : 0, data.aircraftType,
        data.priceEconomy, data.priceBusiness, data.hasBusiness ? 1 : 0, Number(existingId),
      ]
    );
    return Number(existingId);
  }

  sbPayload.services_economy = data.servicesEconomy;
  sbPayload.services_business = data.servicesBusiness;

  if (supabaseOnlineActive) {
    const inserted = await sbInsertRow('flights', sbPayload, { useAdminAuth: true });
    await runAndPersist(
      `INSERT INTO flights (
        id, flight_number, airline_id, origin_code, origin_city,
        destination_code, destination_city, departure_date,
        departure_time, arrival_time, duration_minutes,
        trip_type, is_direct, is_multi_city, aircraft_type,
        price_economy, price_business, has_economy, has_business,
        services_economy_json, services_business_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      [
        inserted.id, data.flightNumber, data.airlineId, data.originCode, data.originCity,
        data.destinationCode, data.destinationCity, data.departureDate,
        data.departureTime, data.arrivalTime, data.durationMinutes,
        data.tripType, data.isDirect ? 1 : 0, data.isMultiCity ? 1 : 0, data.aircraftType,
        data.priceEconomy, data.priceBusiness, data.hasBusiness ? 1 : 0,
        JSON.stringify(data.servicesEconomy), JSON.stringify(data.servicesBusiness),
      ]
    );
    return inserted.id;
  }

  return runAndPersist(
    `INSERT INTO flights (
      flight_number, airline_id, origin_code, origin_city,
      destination_code, destination_city, departure_date,
      departure_time, arrival_time, duration_minutes,
      trip_type, is_direct, is_multi_city, aircraft_type,
      price_economy, price_business, has_economy, has_business,
      services_economy_json, services_business_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    [
      data.flightNumber, data.airlineId, data.originCode, data.originCity,
      data.destinationCode, data.destinationCity, data.departureDate,
      data.departureTime, data.arrivalTime, data.durationMinutes,
      data.tripType, data.isDirect ? 1 : 0, data.isMultiCity ? 1 : 0, data.aircraftType,
      data.priceEconomy, data.priceBusiness, data.hasBusiness ? 1 : 0,
      JSON.stringify(data.servicesEconomy), JSON.stringify(data.servicesBusiness),
    ]
  );
}

export async function deleteFlightRecord(flightId) {
  if (supabaseOnlineActive) {
    await sbDeleteWhere('flights', `id=eq.${encodeURIComponent(flightId)}`, {
      useAdminAuth: true,
    });
  }
  await runAndPersist("DELETE FROM cart_items WHERE item_type = 'flight' AND item_id = ?", [
    Number(flightId),
  ]);
  syncLocalCartFromDB();
  await runAndPersist('DELETE FROM flights WHERE id = ?', [Number(flightId)]);
}

export async function saveTourRecord(data, existingId = null) {
  const sbPayload = {
    title: data.title,
    travel_agency: data.travelAgency,
    thumbnail_url: data.thumbnailUrl,
    duration_text: data.durationText,
    days: Number(data.days),
    nights: Number(data.nights),
    price: Number(data.price),
    airline_id: Number(data.airlineId),
    origin_code: data.originCode,
    origin_city: data.originCity,
    destination_code: data.destinationCode,
    destination_city: data.destinationCity,
    departure_date: data.departureDate,
    departure_time: data.departureTime,
    flight_duration_minutes: Number(data.flightDurationMinutes),
    aircraft_type: data.aircraftType,
    services: data.services,
    itinerary: data.itinerary,
    is_featured: Boolean(data.isFeatured),
  };

  if (existingId) {
    if (supabaseOnlineActive) {
      await sbUpdateById('tours', existingId, sbPayload, { useAdminAuth: true });
    }
    await runAndPersist(
      `UPDATE tours SET
        title = ?, travel_agency = ?, thumbnail_url = ?, duration_text = ?,
        days = ?, nights = ?, price = ?, airline_id = ?,
        origin_code = ?, origin_city = ?, destination_code = ?, destination_city = ?,
        departure_date = ?, departure_time = ?, flight_duration_minutes = ?,
        aircraft_type = ?, services_json = ?, itinerary_json = ?, is_featured = ?
       WHERE id = ?`,
      [
        data.title, data.travelAgency, data.thumbnailUrl, data.durationText,
        data.days, data.nights, data.price, data.airlineId,
        data.originCode, data.originCity, data.destinationCode, data.destinationCity,
        data.departureDate, data.departureTime, data.flightDurationMinutes,
        data.aircraftType, JSON.stringify(data.services), JSON.stringify(data.itinerary),
        data.isFeatured ? 1 : 0, Number(existingId),
      ]
    );
    return Number(existingId);
  }

  if (supabaseOnlineActive) {
    const inserted = await sbInsertRow('tours', sbPayload, { useAdminAuth: true });
    await runAndPersist(
      `INSERT INTO tours (
        id, title, travel_agency, thumbnail_url, duration_text, days, nights,
        price, airline_id, origin_code, origin_city, destination_code, destination_city,
        departure_date, departure_time, flight_duration_minutes, aircraft_type,
        services_json, itinerary_json, is_featured
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        inserted.id, data.title, data.travelAgency, data.thumbnailUrl, data.durationText,
        data.days, data.nights, data.price, data.airlineId,
        data.originCode, data.originCity, data.destinationCode, data.destinationCity,
        data.departureDate, data.departureTime, data.flightDurationMinutes, data.aircraftType,
        JSON.stringify(data.services), JSON.stringify(data.itinerary), data.isFeatured ? 1 : 0,
      ]
    );
    return inserted.id;
  }

  return runAndPersist(
    `INSERT INTO tours (
      title, travel_agency, thumbnail_url, duration_text, days, nights,
      price, airline_id, origin_code, origin_city, destination_code, destination_city,
      departure_date, departure_time, flight_duration_minutes, aircraft_type,
      services_json, itinerary_json, is_featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.title, data.travelAgency, data.thumbnailUrl, data.durationText,
      data.days, data.nights, data.price, data.airlineId,
      data.originCode, data.originCity, data.destinationCode, data.destinationCity,
      data.departureDate, data.departureTime, data.flightDurationMinutes, data.aircraftType,
      JSON.stringify(data.services), JSON.stringify(data.itinerary), data.isFeatured ? 1 : 0,
    ]
  );
}

export async function toggleTourFeaturedStatus(tourId, isFeatured) {
  if (supabaseOnlineActive) {
    await sbUpdateById('tours', tourId, { is_featured: Boolean(isFeatured) }, { useAdminAuth: true });
  }
  await runAndPersist('UPDATE tours SET is_featured = ? WHERE id = ?', [
    isFeatured ? 1 : 0,
    Number(tourId),
  ]);
}

export async function deleteTourRecord(tourId) {
  if (supabaseOnlineActive) {
    await sbDeleteWhere('tours', `id=eq.${encodeURIComponent(tourId)}`, {
      useAdminAuth: true,
    });
  }
  await runAndPersist("DELETE FROM cart_items WHERE item_type = 'tour' AND item_id = ?", [
    Number(tourId),
  ]);
  syncLocalCartFromDB();
  await runAndPersist('DELETE FROM tours WHERE id = ?', [Number(tourId)]);
}

export async function addAirlineRecord({ code, name, logoUrl, country }) {
  if (supabaseOnlineActive) {
    const inserted = await sbInsertRow(
      'airlines',
      {
        code,
        name,
        logo_url: logoUrl,
        country,
      },
      { useAdminAuth: true }
    );
    await runAndPersist(
      'INSERT INTO airlines (id, code, name, logo_url, country) VALUES (?, ?, ?, ?, ?)',
      [inserted.id, code, name, logoUrl, country]
    );
    return inserted.id;
  }

  return runAndPersist(
    'INSERT INTO airlines (code, name, logo_url, country) VALUES (?, ?, ?, ?)',
    [code, name, logoUrl, country]
  );
}

/* ==========================================================================
   Local File Utilities (Export / Offline Import / File System Access API)
   ========================================================================== */

export async function linkLocalDatabaseFile() {
  if (typeof window.showOpenFilePicker !== 'function') {
    throw new Error(
      'Trình duyệt hiện tại chưa hỗ trợ File System Access API. Hãy dùng Chrome/Edge hoặc dùng nút Tải file vietjet.db.'
    );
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
  await persistLocalMirror();
  return handle.name;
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
  if (supabaseOnlineActive) {
    throw new Error(
      'Đang chạy chế độ đồng bộ trực tuyến Supabase PostgreSQL — không nạp file SQLite cục bộ đè lên bộ nhớ.'
    );
  }
  if (!file) throw new Error('Chưa chọn file SQLite.');

  // Anti-malware upload guards: strict extension, size cap (20MB), and exact 16-byte SQLite header
  const allowedExt = /\.(db|sqlite|sqlite3)$/i;
  if (!allowedExt.test(String(file.name || ''))) {
    throw new Error('Từ chối tệp tải lên: chỉ chấp nhận định dạng .db, .sqlite hoặc .sqlite3.');
  }
  const MAX_BYTES = 20 * 1024 * 1024;
  if (file.size < 100 || file.size > MAX_BYTES) {
    throw new Error('Kích thước tệp SQLite không hợp lệ (tối thiểu 100 bytes, tối đa 20 MB).');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const SQLITE_HEADER = [
    0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66,
    0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00,
  ];
  const validMagic =
    bytes.length >= SQLITE_HEADER.length &&
    SQLITE_HEADER.every((b, idx) => bytes[idx] === b);
  if (!validMagic) {
    throw new Error('Từ chối tệp không hợp lệ: chữ ký nhị phân không phải SQLite 3 chuẩn.');
  }
  const SQL = await window.initSqlJs({
    locateFile: (f) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${f}`,
  });
  const candidate = new SQL.Database(bytes);
  if (!isValidVietjetDB(candidate)) {
    candidate.close();
    throw new Error(
      'File SQLite không chứa đủ 6 bảng bắt buộc của dự án Vietjet (airlines, flights, tours, cart_items, bookings, booking_items).'
    );
  }
  if (dbInstance) dbInstance.close();
  dbInstance = candidate;
  localStorage.setItem(DISK_SIG_KEY, computeBytesSignature(bytes));
  await persistLocalMirror();
  return true;
}
