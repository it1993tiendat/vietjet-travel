/* ==========================================================================
   Vietjet Travel — Pure Vanilla JS Supabase Auth & PostgREST Client
   Zero credentials in frontend: Admin authentication runs 100% on Supabase Auth
   backend (bcrypt + signed JWT with app_metadata.role = 'admin').
   ========================================================================== */

import { SUPABASE_CONFIG } from './supabase-config.js';

const SESSION_KEY = 'vietjet_cart_session_id';
const ADMIN_AUTH_STORAGE_KEY = 'vietjet_supabase_admin_session';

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

/* ---------- Supabase Auth Session Helpers (Backend-Verified JWT) ---------- */

function readStoredAdminSession() {
  try {
    const raw = sessionStorage.getItem(ADMIN_AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStoredAdminSession(session) {
  if (!session) {
    sessionStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
    return;
  }
  const expiresAt = session.expires_at
    ? Number(session.expires_at) * 1000
    : Date.now() + Number(session.expires_in || 3600) * 1000;

  sessionStorage.setItem(
    ADMIN_AUTH_STORAGE_KEY,
    JSON.stringify({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at_ms: expiresAt,
      user: session.user || null,
    })
  );
}

export function clearAdminSession() {
  sessionStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
}

function getActiveAccessToken() {
  const s = readStoredAdminSession();
  if (!s || !s.access_token) return null;
  if (s.expires_at_ms && Date.now() > s.expires_at_ms - 15000) return null;
  return s.access_token;
}

async function authFetch(path, { method = 'GET', body = null, bearerToken = null } = {}) {
  const base = SUPABASE_CONFIG.URL.replace(/\/+$/, '');
  const headers = {
    apikey: SUPABASE_CONFIG.PUBLISHABLE_KEY,
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${base}/auth/v1/${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });

  const text = await res.text().catch(() => '');
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const msg =
      data?.error_description ||
      data?.msg ||
      data?.message ||
      data?.error ||
      `Lỗi xác thực Supabase (HTTP ${res.status})`;
    throw new Error(msg);
  }
  return data;
}

const PORTAL_ROLES = new Set(['admin', 'staff']);

export async function sbAuthSignIn(email, password) {
  const data = await authFetch('token?grant_type=password', {
    method: 'POST',
    body: { email: String(email).trim(), password: String(password) },
  });

  const role = data?.user?.app_metadata?.role || 'customer';
  if (!PORTAL_ROLES.has(role)) {
    if (data?.access_token) {
      await authFetch('logout', { method: 'POST', bearerToken: data.access_token }).catch(() => {});
    }
    clearAdminSession();
    throw new Error('Tài khoản Khách hàng không có quyền truy cập trang Quản trị (chỉ dành cho Admin & Staff).');
  }

  saveStoredAdminSession(data);
  return data.user;
}

export async function sbAuthVerifyAdminSession() {
  let stored = readStoredAdminSession();
  if (!stored || !stored.access_token) return null;

  // Refresh JWT if expired or within 60 seconds of expiry
  if (stored.expires_at_ms && Date.now() >= stored.expires_at_ms - 60000) {
    if (!stored.refresh_token) {
      clearAdminSession();
      return null;
    }
    try {
      const refreshed = await authFetch('token?grant_type=refresh_token', {
        method: 'POST',
        body: { refresh_token: stored.refresh_token },
      });
      saveStoredAdminSession(refreshed);
      stored = readStoredAdminSession();
    } catch {
      clearAdminSession();
      return null;
    }
  }

  // Always verify token live against Supabase Auth server (handles revoked/deleted/banned users)
  try {
    const user = await authFetch('user', {
      method: 'GET',
      bearerToken: stored.access_token,
    });
    const role = user?.app_metadata?.role || 'customer';
    if (!PORTAL_ROLES.has(role)) {
      clearAdminSession();
      return null;
    }
    return user;
  } catch {
    clearAdminSession();
    return null;
  }
}

export async function sbAuthUpdatePassword(newPassword) {
  const token = getActiveAccessToken();
  if (!token) {
    throw new Error('Phiên đăng nhập Admin đã hết hạn. Vui lòng đăng nhập lại.');
  }
  if (!newPassword || String(newPassword).length < 8) {
    throw new Error('Mật khẩu mới phải có tối thiểu 8 ký tự.');
  }
  return authFetch('user', {
    method: 'PUT',
    bearerToken: token,
    body: { password: String(newPassword) },
  });
}

export async function sbAuthSignOut() {
  const token = getActiveAccessToken();
  if (token) {
    await authFetch('logout', { method: 'POST', bearerToken: token }).catch(() => {});
  }
  clearAdminSession();
}

/* ---------- PostgREST Data API Helpers ---------- */

async function sbFetch(
  tablePath,
  { method = 'GET', query = '', body = null, prefer = '', useAdminAuth = false } = {}
) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }

  const base = SUPABASE_CONFIG.URL.replace(/\/+$/, '');
  const url = `${base}/rest/v1/${tablePath}${query ? `?${query}` : ''}`;

  const bearer = useAdminAuth ? getActiveAccessToken() : null;
  if (useAdminAuth && !bearer) {
    throw new Error('Cần đăng nhập Quản trị viên để thực hiện thao tác này.');
  }

  const headers = {
    apikey: SUPABASE_CONFIG.PUBLISHABLE_KEY,
    Authorization: `Bearer ${bearer || SUPABASE_CONFIG.PUBLISHABLE_KEY}`,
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

export async function loadAllTablesFromSupabase({ includeAdminTables = false } = {}) {
  const sessionId = encodeURIComponent(getCartSessionId());
  const requests = [
    sbFetch('airlines', { query: 'select=*&order=id.asc', useAdminAuth: includeAdminTables }),
    sbFetch('flights', { query: 'select=*&order=id.asc', useAdminAuth: includeAdminTables }),
    sbFetch('tours', { query: 'select=*&order=id.asc', useAdminAuth: includeAdminTables }),
    sbFetch('cart_items', {
      query: `select=*&session_id=eq.${sessionId}&order=id.asc`,
      useAdminAuth: includeAdminTables,
    }),
  ];

  if (includeAdminTables) {
    requests.push(
      sbFetch('bookings', { query: 'select=*&order=id.asc', useAdminAuth: true }),
      sbFetch('booking_items', { query: 'select=*&order=id.asc', useAdminAuth: true })
    );
  }

  const results = await Promise.all(requests);

  return {
    airlines: results[0] || [],
    flights: results[1] || [],
    tours: results[2] || [],
    cartItems: results[3] || [],
    bookings: includeAdminTables ? results[4] || [] : [],
    bookingItems: includeAdminTables ? results[5] || [] : [],
  };
}

export async function sbInsertRow(table, payload, { useAdminAuth = false } = {}) {
  const rows = await sbFetch(table, {
    method: 'POST',
    body: payload,
    prefer: 'return=representation',
    useAdminAuth,
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

export async function sbUpdateById(table, id, payload, { useAdminAuth = false } = {}) {
  const rows = await sbFetch(table, {
    method: 'PATCH',
    query: `id=eq.${encodeURIComponent(id)}`,
    body: payload,
    prefer: 'return=representation',
    useAdminAuth,
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

export async function sbDeleteWhere(table, filterQuery, { useAdminAuth = false } = {}) {
  await sbFetch(table, {
    method: 'DELETE',
    query: filterQuery,
    prefer: 'return=minimal',
    useAdminAuth,
  });
}

export async function sbRpc(fnName, params, { useAdminAuth = false } = {}) {
  return sbFetch(`rpc/${fnName}`, {
    method: 'POST',
    body: params,
    useAdminAuth,
  });
}

/* ---------- Supabase Edge Function Client (Admin User Management) ---------- */

async function sbInvokeEdgeFunction(fnName, { method = 'GET', query = '', body = null } = {}) {
  const token = getActiveAccessToken();
  if (!token) {
    throw new Error('Phiên đăng nhập Quản trị đã hết hạn. Vui lòng đăng nhập lại.');
  }

  const base = SUPABASE_CONFIG.URL.replace(/\/+$/, '');
  const url = `${base}/functions/v1/${fnName}${query ? `?${query}` : ''}`;

  const headers = {
    apikey: SUPABASE_CONFIG.PUBLISHABLE_KEY,
    Authorization: `Bearer ${token}`,
  };
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });

  const text = await res.text().catch(() => '');
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Lỗi Edge Function (HTTP ${res.status})`);
  }
  return data;
}

export async function sbAdminListUsers() {
  const data = await sbInvokeEdgeFunction('admin-users', { method: 'GET' });
  return data?.users || [];
}

export async function sbAdminCreateUser(payload) {
  const data = await sbInvokeEdgeFunction('admin-users', { method: 'POST', body: payload });
  return data?.user;
}

export async function sbAdminUpdateUser(payload) {
  const data = await sbInvokeEdgeFunction('admin-users', { method: 'PATCH', body: payload });
  return data?.user;
}

export async function sbAdminDeleteUser(userId) {
  return sbInvokeEdgeFunction('admin-users', {
    method: 'DELETE',
    query: `id=${encodeURIComponent(userId)}`,
  });
}
