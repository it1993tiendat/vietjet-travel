/* ==========================================================================
   Vietjet Travel — Shared Utilities
   Currency formatting, date/time helpers, XSS escaping, URL sanitization
   ========================================================================== */

export function escapeHTML(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeSafeUrl(url, fallback = '') {
  if (url === null || url === undefined) return fallback;
  const trimmed = String(url).trim();
  if (!trimmed) return fallback;
  // Block control chars, protocol-relative URLs, and dangerous schemes
  if (/[\u0000-\u001F\u007F]/.test(trimmed) || trimmed.startsWith('//')) {
    return fallback;
  }
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (hasScheme) {
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return fallback;
  }
  return trimmed;
}

export function formatVND(amount) {
  const num = Number(amount) || 0;
  return `${num.toLocaleString('vi-VN')} ₫`;
}

export function formatDuration(minutes) {
  const total = Number(minutes) || 0;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h <= 0) return `${m}p`;
  if (m === 0) return `${h}g`;
  return `${h}g ${String(m).padStart(2, '0')}p`;
}

export function formatDateVN(isoDate) {
  if (!isoDate) return '';
  const str = String(isoDate).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (!match) return escapeHTML(str);
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function parseJSONSafe(str, fallback = []) {
  if (str === null || str === undefined || str === '') return fallback;
  if (typeof str !== 'string') {
    if (Array.isArray(fallback)) return Array.isArray(str) ? str : fallback;
    return str;
  }
  try {
    const parsed = JSON.parse(str);
    if (parsed === null || parsed === undefined) return fallback;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed;
  } catch {
    return fallback;
  }
}

export function getQueryParams() {
  return new URLSearchParams(window.location.search);
}

export function generateBookingCode() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    suffix = String(Math.floor(100000 + Math.random() * 900000));
  }
  return `VJ-${y}${m}${d}-${suffix}`;
}

export function getTimeSlotLabel(slot) {
  const map = {
    early: '00:00 - 06:00 (Sáng sớm)',
    morning: '06:00 - 12:00 (Buổi sáng)',
    afternoon: '12:00 - 18:00 (Buổi chiều)',
    evening: '18:00 - 24:00 (Buổi tối)',
  };
  return map[slot] || slot;
}

export function getTimeSlotSQL(columnName, slots) {
  const clauses = [];
  for (const slot of slots) {
    if (slot === 'early') clauses.push(`(${columnName} >= '00:00' AND ${columnName} < '06:00')`);
    if (slot === 'morning') clauses.push(`(${columnName} >= '06:00' AND ${columnName} < '12:00')`);
    if (slot === 'afternoon') clauses.push(`(${columnName} >= '12:00' AND ${columnName} < '18:00')`);
    if (slot === 'evening') clauses.push(`(${columnName} >= '18:00' AND ${columnName} < '24:00')`);
  }
  return clauses.length ? `(${clauses.join(' OR ')})` : '';
}

export const AIRPORTS = [
  { code: 'SGN', city: 'TP. Hồ Chí Minh', airport: 'Sân bay Tân Sơn Nhất' },
  { code: 'HAN', city: 'Hà Nội', airport: 'Sân bay Nội Bài' },
  { code: 'DAD', city: 'Đà Nẵng', airport: 'Sân bay Đà Nẵng' },
  { code: 'PQC', city: 'Phú Quốc', airport: 'Sân bay Phú Quốc' },
  { code: 'CXR', city: 'Nha Trang', airport: 'Sân bay Cam Ranh' },
  { code: 'DLI', city: 'Đà Lạt', airport: 'Sân bay Liên Khương' },
  { code: 'SIN', city: 'Singapore', airport: 'Sân bay Changi' },
  { code: 'BKK', city: 'Bangkok', airport: 'Sân bay Suvarnabhumi' },
  { code: 'KUL', city: 'Kuala Lumpur', airport: 'Sân bay KLIA' },
  { code: 'ICN', city: 'Seoul', airport: 'Sân bay Incheon' },
  { code: 'NRT', city: 'Tokyo', airport: 'Sân bay Narita' },
];
