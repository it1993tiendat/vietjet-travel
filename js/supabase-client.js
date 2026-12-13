/* ==========================================================================
   Vietjet Travel — Pure Vanilla JS Supabase Auth, PostgREST & Edge Client
   Zero credentials in frontend: Admin/Staff auth runs 100% on Supabase Auth
   backend (bcrypt + signed JWT with app_metadata.role = 'admin' | 'staff').
   Public checkouts run via hardened server-side create-booking Edge Function.
   ========================================================================== */

import { SUPABASE_CONFIG } from './supabase-config.js';

const ADMIN_AUTH_STORAGE_KEY = 'vietjet_supabase_admin_session';
const PORTAL_ROLES = new Set(['admin', 'staff']);

let refreshInFlight = null;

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
      `Lỗi xác thực tài khoản (HTTP ${res.status})`;
    throw new Error(msg);
  }
  return data;
}

async function ensureValidAccessToken() {
  const stored = readStoredAdminSession();
  if (!stored || !stored.access_token) return null;

  // Token still fresh (> 45s remaining)
  if (!stored.expires_at_ms || Date.now() < stored.expires_at_ms - 45000) {
    return stored.access_token;
  }

  if (!stored.refresh_token) {
    clearAdminSession();
    return null;
  }

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const refreshed = await authFetch('token?grant_type=refresh_token', {
          method: 'POST',
          body: { refresh_token: stored.refresh_token },
        });
        saveStoredAdminSession(refreshed);
        return refreshed.access_token || null;
      } catch {
        clearAdminSession();
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }

  return refreshInFlight;
}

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
    throw new Error(
      'Tài khoản Khách hàng không có quyền truy cập trang Quản trị (chỉ dành cho Admin & Staff).'
    );
  }

  saveStoredAdminSession(data);
  return data.user;
}

export async function sbAuthVerifyAdminSession() {
  const token = await ensureValidAccessToken();
  if (!token) return null;

  // Always verify token live against Supabase Auth server (handles revoked/deleted/banned users)
  try {
    const user = await authFetch('user', {
      method: 'GET',
      bearerToken: token,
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
  const token = await ensureValidAccessToken();
  if (!token) {
    throw new Error('Phiên đăng nhập Quản trị đã hết hạn. Vui lòng đăng nhập lại.');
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
  const stored = readStoredAdminSession();
  const token = (await ensureValidAccessToken()) || stored?.access_token || null;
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
    throw new Error('Hệ thống dữ liệu chưa sẵn sàng.');
  }

  const base = SUPABASE_CONFIG.URL.replace(/\/+$/, '');
  const url = `${base}/rest/v1/${tablePath}${query ? `?${query}` : ''}`;

  const headers = {
    apikey: SUPABASE_CONFIG.PUBLISHABLE_KEY,
  };

  if (useAdminAuth) {
    const bearer = await ensureValidAccessToken();
    if (!bearer) {
      throw new Error('Phiên đăng nhập Quản trị đã hết hạn. Vui lòng đăng nhập lại.');
    }
    headers.Authorization = `Bearer ${bearer}`;
  }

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
    let msg = `Lỗi máy chủ dữ liệu (HTTP ${res.status})`;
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

async function sbFetchAllRows(
  tablePath,
  { query = 'select=*&order=id.asc', useAdminAuth = false, pageSize = 500 } = {}
) {
  const allRows = [];
  let offset = 0;

  while (true) {
    const batch = await sbFetch(tablePath, {
      query: `${query}&limit=${pageSize}&offset=${offset}`,
      useAdminAuth,
    });
    if (!Array.isArray(batch) || batch.length === 0) break;
    allRows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return allRows;
}

export async function loadAllTablesFromSupabase({ includeAdminTables = false } = {}) {
  const requests = [
    sbFetchAllRows('airlines', { query: 'select=*&order=id.asc', useAdminAuth: includeAdminTables }),
    sbFetchAllRows('flights', { query: 'select=*&order=id.asc', useAdminAuth: includeAdminTables }),
    sbFetchAllRows('tours', { query: 'select=*&order=id.asc', useAdminAuth: includeAdminTables }),
  ];

  if (includeAdminTables) {
    requests.push(
      sbFetchAllRows('bookings', { query: 'select=*&order=id.asc', useAdminAuth: true }),
      sbFetchAllRows('booking_items', { query: 'select=*&order=id.asc', useAdminAuth: true })
    );
  }

  const results = await Promise.all(requests);

  return {
    airlines: results[0] || [],
    flights: results[1] || [],
    tours: results[2] || [],
    bookings: includeAdminTables ? results[3] || [] : [],
    bookingItems: includeAdminTables ? results[4] || [] : [],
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

/* ---------- Supabase Edge Functions (Public Checkout & Admin Users) ---------- */

async function sbInvokeEdgeFunction(
  fnName,
  { method = 'GET', query = '', body = null, requireAdminAuth = true, customBearerToken = null } = {}
) {
  if (!isSupabaseConfigured()) {
    throw new Error('Hệ thống dữ liệu chưa sẵn sàng.');
  }

  const base = SUPABASE_CONFIG.URL.replace(/\/+$/, '');
  const url = `${base}/functions/v1/${fnName}${query ? `?${query}` : ''}`;

  const headers = {
    apikey: SUPABASE_CONFIG.PUBLISHABLE_KEY,
  };

  if (requireAdminAuth) {
    const token = await ensureValidAccessToken();
    if (!token) {
      throw new Error('Phiên đăng nhập Quản trị đã hết hạn. Vui lòng đăng nhập lại.');
    }
    headers.Authorization = `Bearer ${token}`;
  } else if (customBearerToken) {
    headers.Authorization = `Bearer ${customBearerToken}`;
  }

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
    throw new Error(data?.error || data?.message || `Không thể xử lý yêu cầu (HTTP ${res.status})`);
  }
  return data;
}

export async function sbCreateBookingOnline(payload, { customerToken = null } = {}) {
  return sbInvokeEdgeFunction('create-booking', {
    method: 'POST',
    body: payload,
    requireAdminAuth: false,
    customBearerToken: customerToken,
  });
}

export async function sbUpdateBookingEmailStatusOnline({
  id,
  booking_code,
  receipt_token,
  email_status,
}) {
  return sbInvokeEdgeFunction('create-booking', {
    method: 'PATCH',
    body: { id, booking_code, receipt_token, email_status },
    requireAdminAuth: false,
  });
}

export async function sbAdminListUsers() {
  const data = await sbInvokeEdgeFunction('admin-users', { method: 'GET', requireAdminAuth: true });
  return data?.users || [];
}

export async function sbAdminCreateUser(payload) {
  const data = await sbInvokeEdgeFunction('admin-users', {
    method: 'POST',
    body: payload,
    requireAdminAuth: true,
  });
  return data?.user;
}

export async function sbAdminUpdateUser(payload) {
  const data = await sbInvokeEdgeFunction('admin-users', {
    method: 'PATCH',
    body: payload,
    requireAdminAuth: true,
  });
  return data?.user;
}

export async function sbAdminDeleteUser(userId) {
  return sbInvokeEdgeFunction('admin-users', {
    method: 'DELETE',
    query: `id=${encodeURIComponent(userId)}`,
    requireAdminAuth: true,
  });
}
