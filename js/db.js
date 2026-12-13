/* ==========================================================================
   Vietjet Travel — Hybrid Database Engine
   Primary Online Store: Supabase PostgreSQL (geopvieetgkrpkdoevgb.supabase.co)
   Fast Client Query Layer: sql.js (SQLite WASM) hydrated live from Supabase
   Local Mirror & Offline Fallback: db/vietjet.db (via server.py) + IndexedDB
   ========================================================================== */

import {
  DB_SCHEMA_VERSION,
  SCHEMA_SQL,
  SEED_AIRLINES,
  SEED_FLIGHTS,
  SEED_TOURS,
} from './seed.js';
import {
  getCartSessionId,
  getSupabaseProjectUrl,
  isSupabaseConfigured,
  loadAllTablesFromSupabase,
  sbDeleteWhere,
  sbInsertRow,
  sbRpc,
  sbUpdateById,
} from './supabase-client.js';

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
  // Only probe local server.py when running on localhost / 127.0.0.1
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
  for (const a of snapshot.airlines) {
    airlineStmt.run([a.id, a.code, a.name, a.logo_url, a.country]);
  }
  airlineStmt.free();

  const flightStmt = db.prepare(`
    INSERT INTO flights (
      id, flight_number, airline_id, origin_code, origin_city,
      destination_code, destination_city, departure_date, departure_time,
      arrival_time, duration_minutes, trip_type, is_direct, is_multi_city,
      aircraft_type, price_economy, price_business, has_economy, has_business,
      services_economy_json, services_business_json, seats_available
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const f of snapshot.flights) {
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
      typeof f.services_economy === 'string' ? f.services_economy : JSON.stringify(f.services_economy || []),
      typeof f.services_business === 'string' ? f.services_business : JSON.stringify(f.services_business || []),
      f.seats_available ?? 24,
    ]);
  }
  flightStmt.free();

  const tourStmt = db.prepare(`
    INSERT INTO tours (
      id, title, travel_agency, thumbnail_url, duration_text, days, nights,
      price, airline_id, origin_code, origin_city, destination_code,
      destination_city, departure_date, departure_time,
      flight_duration_minutes, aircraft_type, services_json,
      itinerary_json, is_featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const t of snapshot.tours) {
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
  tourStmt.free();

  const cartStmt = db.prepare(`
    INSERT INTO cart_items (id, item_type, item_id, fare_class, quantity, unit_price, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const c of snapshot.cartItems) {
    cartStmt.run([
      c.id,
      c.item_type,
      c.item_id,
      c.fare_class ?? null,
      c.quantity,
      c.unit_price,
      formatIsoToLocalTimestamp(c.created_at),
    ]);
  }
  cartStmt.free();

  const bookingStmt = db.prepare(`
    INSERT INTO bookings (
      id, booking_code, customer_name, customer_email, customer_phone,
      customer_id_number, notes, total_amount, sender_email, email_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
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
      b.sender_email || 'nvhai061993@gmail.com',
      b.email_status || 'pending',
      formatIsoToLocalTimestamp(b.created_at),
    ]);
  }
  bookingStmt.free();

  const biStmt = db.prepare(`
    INSERT INTO booking_items (id, booking_id, item_type, item_id, title_snapshot, fare_class, quantity, unit_price)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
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
  biStmt.free();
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
    if (typeof window.initSqlJs !== 'function') {
      throw new Error('Thư viện sql.js chưa được tải. Hãy kiểm tra kết nối mạng hoặc script sql-wasm.js.');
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
        // Mirror local snapshot only when we have full tables (avoid overwriting local bookings from anon view)
        if (includeAdminTables) {
          persistLocalMirror().catch(() => {});
        }
        return dbInstance;
      } catch (err) {
        console.warn('Không thể kết nối Supabase online, tự động dùng bản SQLite cục bộ:', err);
        supabaseOnlineActive = false;
      }
    }

    // 2. Fallback: Local physical db/vietjet.db or IndexedDB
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
      } catch {
        // Fall through
      }
    }

    const freshDb = new SQL.Database();
    seedDatabase(freshDb);
    dbInstance = freshDb;
    await persistLocalMirror();
    return dbInstance;
  })();

  return initPromise;
}

async function persistLocalMirror() {
  if (!dbInstance) return;
  const binary = dbInstance.export();
  await saveBinaryToStorage(binary);

  if (localSyncServerActive) {
    try {
      const res = await fetch(API_SAVE_DB_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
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

export async function persistDB() {
  await persistLocalMirror();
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
  await persistLocalMirror();
  return lastIdRow ? lastIdRow.id : null;
}

export function getCartCount() {
  if (!dbInstance) return 0;
  const row = queryOne('SELECT COALESCE(SUM(quantity), 0) AS total FROM cart_items');
  return row ? Number(row.total) : 0;
}

/* ==========================================================================
   High-Level Mutations (Write Directly to Supabase Online + Update Local SQLite)
   ========================================================================== */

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
    if (supabaseOnlineActive) {
      await sbUpdateById('cart_items', existing.id, { quantity: newQty, unit_price: unitPrice });
    }
    await runAndPersist('UPDATE cart_items SET quantity = ?, unit_price = ? WHERE id = ?', [
      newQty,
      unitPrice,
      existing.id,
    ]);
    return existing.id;
  }

  if (supabaseOnlineActive) {
    const inserted = await sbInsertRow('cart_items', {
      session_id: getCartSessionId(),
      item_type: itemType,
      item_id: Number(itemId),
      fare_class: fareClass,
      quantity: Number(quantity),
      unit_price: Number(unitPrice),
    });
    await runAndPersist(
      'INSERT INTO cart_items (id, item_type, item_id, fare_class, quantity, unit_price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        inserted.id,
        itemType,
        itemId,
        fareClass,
        quantity,
        unitPrice,
        formatIsoToLocalTimestamp(inserted.created_at),
      ]
    );
    return inserted.id;
  }

  return runAndPersist(
    'INSERT INTO cart_items (item_type, item_id, fare_class, quantity, unit_price) VALUES (?, ?, ?, ?, ?)',
    [itemType, itemId, fareClass, quantity, unitPrice]
  );
}

export async function updateCartItemQty(cartId, newQty) {
  if (Number(newQty) <= 0) {
    return removeCartItem(cartId);
  }
  if (supabaseOnlineActive) {
    await sbUpdateById('cart_items', cartId, { quantity: Number(newQty) });
  }
  await runAndPersist('UPDATE cart_items SET quantity = ? WHERE id = ?', [Number(newQty), Number(cartId)]);
}

export async function removeCartItem(cartId) {
  if (supabaseOnlineActive) {
    await sbDeleteWhere('cart_items', `id=eq.${encodeURIComponent(cartId)}`);
  }
  await runAndPersist('DELETE FROM cart_items WHERE id = ?', [Number(cartId)]);
}

export async function clearCartItems() {
  if (supabaseOnlineActive) {
    await sbDeleteWhere('cart_items', `session_id=eq.${encodeURIComponent(getCartSessionId())}`);
  }
  await runAndPersist('DELETE FROM cart_items');
}

export async function createBookingOrder({
  bookingCode,
  customerName,
  customerEmail,
  customerPhone,
  customerIdNumber,
  notes,
  totalAmount,
  emailStatus = 'pending',
  items,
}) {
  if (supabaseOnlineActive) {
    const result = await sbRpc('submit_public_booking', {
      p_booking_code: bookingCode,
      p_customer_name: customerName,
      p_customer_email: customerEmail,
      p_customer_phone: customerPhone,
      p_customer_id_number: customerIdNumber,
      p_notes: notes || '',
      p_total_amount: Number(totalAmount),
      p_email_status: emailStatus,
      p_items: items.map((item) => ({
        item_type: item.item_type,
        item_id: Number(item.item_id),
        title_snapshot: item.title_snapshot,
        fare_class: item.fare_class ?? null,
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price),
      })),
    });

    const bookingId = result?.id;
    if (bookingId) {
      dbInstance.run(
        `INSERT OR REPLACE INTO bookings (
          id, booking_code, customer_name, customer_email, customer_phone,
          customer_id_number, notes, total_amount, sender_email, email_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'nvhai061993@gmail.com', ?, ?)`,
        [
          bookingId,
          bookingCode,
          customerName,
          customerEmail,
          customerPhone,
          customerIdNumber,
          notes || '',
          Number(totalAmount),
          emailStatus,
          formatIsoToLocalTimestamp(result.created_at),
        ]
      );
    }

    return bookingId;
  }

  // Offline / Local SQLite fallback
  const bookingId = await runAndPersist(
    `INSERT INTO bookings (
      booking_code, customer_name, customer_email, customer_phone,
      customer_id_number, notes, total_amount, sender_email, email_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'nvhai061993@gmail.com', ?)`,
    [
      bookingCode,
      customerName,
      customerEmail,
      customerPhone,
      customerIdNumber,
      notes || '',
      Number(totalAmount),
      emailStatus,
    ]
  );

  for (const item of items) {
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
  return bookingId;
}

export async function updateBookingEmailStatus(bookingId, status) {
  if (supabaseOnlineActive) {
    await sbUpdateById('bookings', bookingId, { email_status: status }, { useAdminAuth: true });
  }
  await runAndPersist('UPDATE bookings SET email_status = ? WHERE id = ?', [status, Number(bookingId)]);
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
    await sbDeleteWhere('cart_items', `item_type=eq.flight&item_id=eq.${encodeURIComponent(flightId)}`, {
      useAdminAuth: true,
    });
    await sbDeleteWhere('flights', `id=eq.${encodeURIComponent(flightId)}`, {
      useAdminAuth: true,
    });
  }
  await runAndPersist("DELETE FROM cart_items WHERE item_type = 'flight' AND item_id = ?", [Number(flightId)]);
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
  await runAndPersist('UPDATE tours SET is_featured = ? WHERE id = ?', [isFeatured ? 1 : 0, Number(tourId)]);
}

export async function deleteTourRecord(tourId) {
  if (supabaseOnlineActive) {
    await sbDeleteWhere('cart_items', `item_type=eq.tour&item_id=eq.${encodeURIComponent(tourId)}`, {
      useAdminAuth: true,
    });
    await sbDeleteWhere('tours', `id=eq.${encodeURIComponent(tourId)}`, {
      useAdminAuth: true,
    });
  }
  await runAndPersist("DELETE FROM cart_items WHERE item_type = 'tour' AND item_id = ?", [Number(tourId)]);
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
   Local File Utilities (Export / Import / File System Access API)
   ========================================================================== */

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
  await persistLocalMirror();
  return true;
}
