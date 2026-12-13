/* ==========================================================================
   Vietjet Travel — Shared Utilities
   Currency formatting, date/time helpers, XSS escaping, URL query params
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
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function parseJSONSafe(str, fallback = []) {
  try {
    return JSON.parse(str);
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
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `VJ-${y}${m}${d}-${rand}`;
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
    if (slot === 'evening') clauses.push(`(${columnName} >= '18:00' AND ${columnName} <= '23:59')`);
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
