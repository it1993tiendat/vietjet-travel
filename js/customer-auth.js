/* ==========================================================================
   Vietjet Travel — Customer Member Authentication Client
   Completely isolated from the Admin portal (separate storage, strict role = 'customer')
   ========================================================================== */

import { SUPABASE_CONFIG } from './supabase-config.js';

const CUSTOMER_STORAGE_KEY = 'vietjet_customer_session';
let customerRefreshInFlight = null;

function getBaseUrl() {
  return SUPABASE_CONFIG.URL.replace(/\/+$/, '');
}

function normalizeCustomerUser(rawUser) {
  if (!rawUser) return null;
  const meta = rawUser.user_metadata || {};
  return {
    id: rawUser.id,
    email: rawUser.email || '',
    full_name: meta.full_name || '',
    phone: meta.phone || '',
    id_number: meta.id_number || '',
    role: rawUser.app_metadata?.role || 'customer',
    created_at: rawUser.created_at || '',
  };
}

function readStoredCustomerSession() {
  try {
    const raw = localStorage.getItem(CUSTOMER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStoredCustomerSession(session) {
  if (!session) {
    localStorage.removeItem(CUSTOMER_STORAGE_KEY);
    return;
  }
  const expiresAt = session.expires_at
    ? Number(session.expires_at) * 1000
    : Date.now() + Number(session.expires_in || 3600) * 1000;

  localStorage.setItem(
    CUSTOMER_STORAGE_KEY,
    JSON.stringify({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at_ms: expiresAt,
      user: normalizeCustomerUser(session.user),
    })
  );
}

export function clearCustomerSession() {
  localStorage.removeItem(CUSTOMER_STORAGE_KEY);
}

export function getStoredCustomerUser() {
  const s = readStoredCustomerSession();
  if (!s || !s.access_token || !s.user) return null;
  if (s.user.role !== 'customer') return null;
  return s.user;
}

async function customerAuthFetch(path, { method = 'GET', body = null, bearerToken = null } = {}) {
  const headers = {
    apikey: SUPABASE_CONFIG.PUBLISHABLE_KEY,
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${getBaseUrl()}/auth/v1/${path}`, {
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
    const rawMsg =
      data?.error_description || data?.msg || data?.message || data?.error || '';
    if (String(rawMsg).toLowerCase().includes('invalid login credentials')) {
      throw new Error('Email hoặc mật khẩu không chính xác.');
    }
    if (String(rawMsg).toLowerCase().includes('banned')) {
      throw new Error('Tài khoản của bạn hiện đang tạm khóa. Vui lòng liên hệ tổng đài 1900 1886.');
    }
    throw new Error(rawMsg || 'Không thể kết nối máy chủ. Vui lòng thử lại sau.');
  }
  return data;
}

export async function ensureCustomerAccessToken() {
  const stored = readStoredCustomerSession();
  if (!stored || !stored.access_token) return null;

  if (!stored.expires_at_ms || Date.now() < stored.expires_at_ms - 45000) {
    return stored.access_token;
  }

  if (!stored.refresh_token) {
    clearCustomerSession();
    return null;
  }

  if (!customerRefreshInFlight) {
    customerRefreshInFlight = (async () => {
      try {
        const refreshed = await customerAuthFetch('token?grant_type=refresh_token', {
          method: 'POST',
          body: { refresh_token: stored.refresh_token },
        });
        const role = refreshed?.user?.app_metadata?.role || 'customer';
        if (role !== 'customer') {
          clearCustomerSession();
          return null;
        }
        saveStoredCustomerSession(refreshed);
        return refreshed.access_token || null;
      } catch {
        clearCustomerSession();
        return null;
      } finally {
        customerRefreshInFlight = null;
      }
    })();
  }

  return customerRefreshInFlight;
}

export async function customerSignIn(email, password) {
  const data = await customerAuthFetch('token?grant_type=password', {
    method: 'POST',
    body: {
      email: String(email).trim().toLowerCase(),
      password: String(password),
    },
  });

  const role = data?.user?.app_metadata?.role || 'customer';
  if (role !== 'customer') {
    if (data?.access_token) {
      await customerAuthFetch('logout', {
        method: 'POST',
        bearerToken: data.access_token,
      }).catch(() => {});
    }
    clearCustomerSession();
    throw new Error(
      'Tài khoản quản trị / nhân viên vui lòng đăng nhập tại Cổng Quản trị nội bộ.'
    );
  }

  saveStoredCustomerSession(data);
  return normalizeCustomerUser(data.user);
}

export async function customerRegister({ email, password, fullName, phone = '', idNumber = '' }) {
  const res = await fetch(`${getBaseUrl()}/functions/v1/customer-register`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_CONFIG.PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: String(email).trim().toLowerCase(),
      password: String(password),
      full_name: String(fullName).trim(),
      phone: String(phone).trim(),
      id_number: String(idNumber).trim(),
    }),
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
    throw new Error(data?.error || 'Không thể đăng ký tài khoản lúc này. Vui lòng thử lại.');
  }

  // Auto sign-in right after registration
  return customerSignIn(email, password);
}

export async function customerVerifySession() {
  const token = await ensureCustomerAccessToken();
  if (!token) return null;

  try {
    const rawUser = await customerAuthFetch('user', {
      method: 'GET',
      bearerToken: token,
    });
    const role = rawUser?.app_metadata?.role || 'customer';
    if (role !== 'customer') {
      clearCustomerSession();
      return null;
    }
    const normalized = normalizeCustomerUser(rawUser);
    const stored = readStoredCustomerSession();
    if (stored) {
      stored.user = normalized;
      localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(stored));
    }
    return normalized;
  } catch {
    clearCustomerSession();
    return null;
  }
}

export async function customerUpdateProfile({ fullName, phone = '', idNumber = '' }) {
  const token = await ensureCustomerAccessToken();
  if (!token) {
    throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  }

  const updated = await customerAuthFetch('user', {
    method: 'PUT',
    bearerToken: token,
    body: {
      data: {
        full_name: String(fullName).trim(),
        phone: String(phone).trim(),
        id_number: String(idNumber).trim(),
      },
    },
  });

  const normalized = normalizeCustomerUser(updated);
  const stored = readStoredCustomerSession();
  if (stored) {
    stored.user = normalized;
    localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(stored));
  }
  return normalized;
}

export async function customerUpdatePassword(newPassword) {
  const token = await ensureCustomerAccessToken();
  if (!token) {
    throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  }
  if (!newPassword || String(newPassword).length < 8) {
    throw new Error('Mật khẩu mới phải có tối thiểu 8 ký tự.');
  }

  return customerAuthFetch('user', {
    method: 'PUT',
    bearerToken: token,
    body: { password: String(newPassword) },
  });
}

export async function customerSignOut() {
  const stored = readStoredCustomerSession();
  const token = (await ensureCustomerAccessToken()) || stored?.access_token || null;
  if (token) {
    await customerAuthFetch('logout', {
      method: 'POST',
      bearerToken: token,
    }).catch(() => {});
  }
  clearCustomerSession();
}

export async function fetchCustomerBookings() {
  const token = await ensureCustomerAccessToken();
  if (!token) {
    throw new Error('Vui lòng đăng nhập để xem lịch sử đặt chỗ.');
  }

  const res = await fetch(
    `${getBaseUrl()}/rest/v1/bookings?select=id,booking_code,customer_name,customer_email,customer_phone,customer_id_number,notes,total_amount,sender_email,email_status,created_at,booking_items(id,item_type,item_id,title_snapshot,fare_class,quantity,unit_price)&order=id.desc&limit=100`,
    {
      method: 'GET',
      headers: {
        apikey: SUPABASE_CONFIG.PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    }
  );

  if (!res.ok) {
    throw new Error('Không thể tải danh sách đơn đặt chỗ. Vui lòng thử lại.');
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}
