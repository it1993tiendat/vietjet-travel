/* ==========================================================================
   Vietjet Travel — Pure Vanilla JS Supabase PostgREST Client
   Zero build step, zero npm dependencies — works on localhost & GitHub Pages
   ========================================================================== */

import { SUPABASE_CONFIG } from './supabase-config.js';

const SESSION_KEY = 'vietjet_cart_session_id';

export function isSupabaseConfigured() {
  return Boolean(
    SUPABASE_CONFIG.ENABLED &&
      SUPABASE_CONFIG.URL &&
      SUPABASE_CONFIG.PUBLISHABLE_KEY &&
      !SUPABASE_CONFIG.PUBLISHABLE_KEY.startsWith('YOUR_')
  );
}

export function getSupabaseProjectUrl() {
  return SUPABASE_CONFIG.URL;
}

export function getCartSessionId() {
  let sid = localStorage.getItem(SESSION_KEY);
  if (!sid || sid.length < 8) {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      sid = `vj-${crypto.randomUUID()}`;
    } else {
      sid = `vj-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    localStorage.setItem(SESSION_KEY, sid);
  }
  return sid;
}

async function sbFetch(tablePath, { method = 'GET', query = '', body = null, prefer = '' } = {}) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }

  const base = SUPABASE_CONFIG.URL.replace(/\/+$/, '');
  const url = `${base}/rest/v1/${tablePath}${query ? `?${query}` : ''}`;

  const headers = {
    apikey: SUPABASE_CONFIG.PUBLISHABLE_KEY,
    Authorization: `Bearer ${SUPABASE_CONFIG.PUBLISHABLE_KEY}`,
  };

  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }
  if (prefer) {
    headers.Prefer = prefer;
  }

  const res = await fetch(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = `Supabase HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(errText);
      msg = parsed.message || parsed.error || parsed.details || msg;
    } catch {
      if (errText) msg = `${msg}: ${errText}`;
    }
    throw new Error(msg);
  }

  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function loadAllTablesFromSupabase() {
  const sessionId = encodeURIComponent(getCartSessionId());
  const [airlines, flights, tours, cartItems, bookings, bookingItems] = await Promise.all([
    sbFetch('airlines', { query: 'select=*&order=id.asc' }),
    sbFetch('flights', { query: 'select=*&order=id.asc' }),
    sbFetch('tours', { query: 'select=*&order=id.asc' }),
    sbFetch('cart_items', { query: `select=*&session_id=eq.${sessionId}&order=id.asc` }),
    sbFetch('bookings', { query: 'select=*&order=id.asc' }),
    sbFetch('booking_items', { query: 'select=*&order=id.asc' }),
  ]);

  return {
    airlines: airlines || [],
    flights: flights || [],
    tours: tours || [],
    cartItems: cartItems || [],
    bookings: bookings || [],
    bookingItems: bookingItems || [],
  };
}

export async function sbInsertRow(table, payload) {
  const rows = await sbFetch(table, {
    method: 'POST',
    body: payload,
    prefer: 'return=representation',
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

export async function sbInsertRows(table, payloads) {
  if (!payloads.length) return [];
  const rows = await sbFetch(table, {
    method: 'POST',
    body: payloads,
    prefer: 'return=representation',
  });
  return Array.isArray(rows) ? rows : [rows];
}

export async function sbUpdateById(table, id, payload) {
  const rows = await sbFetch(table, {
    method: 'PATCH',
    query: `id=eq.${encodeURIComponent(id)}`,
    body: payload,
    prefer: 'return=representation',
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

export async function sbDeleteWhere(table, filterQuery) {
  await sbFetch(table, {
    method: 'DELETE',
    query: filterQuery,
    prefer: 'return=minimal',
  });
}
