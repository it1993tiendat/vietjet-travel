/* ==========================================================================
   Vietjet Travel — Admin Control Panel Logic (admin.html)
   Pure Vanilla JS + Client-Side SQLite (sql.js + db/vietjet.db)
   Dashboard KPIs, Bookings Management, Flights CRUD, Tours CRUD, Airlines
   ========================================================================== */

import {
  addAirlineRecord,
  clearLocalDBCache,
  deleteBookingOrder,
  deleteFlightRecord,
  deleteTourRecord,
  exportDatabaseFile,
  getLocalSyncDbPath,
  getSupabaseUrl,
  importDatabaseFromFile,
  initDB,
  isLocalSyncServerActive,
  isSupabaseOnline,
  linkLocalDatabaseFile,
  queryAll,
  queryOne,
  saveFlightRecord,
  saveTourRecord,
  toggleTourFeaturedStatus,
} from '../db.js';
import {
  sbAdminCreateUser,
  sbAdminDeleteUser,
  sbAdminListUsers,
  sbAdminUpdateUser,
  sbAuthSignIn,
  sbAuthSignOut,
  sbAuthUpdatePassword,
  sbAuthVerifyAdminSession,
} from '../supabase-client.js';
import { showToast } from '../layout.js';
import {
  AIRPORTS,
  escapeHTML,
  formatDateVN,
  formatDuration,
  formatVND,
  parseJSONSafe,
  sanitizeSafeUrl,
} from '../utils.js';

const TAB_TITLES = {
  dashboard: 'Tổng Quan Hệ Thống',
  bookings: 'Quản Lý Đơn Đăng Ký',
  flights: 'Quản Lý Chuyến Bay',
  tours: 'Quản Lý Tour Du Lịch',
  airlines: 'Quản Lý Hãng Hàng Không',
  users: 'Quản Lý Tài Khoản & Phân Quyền',
};

const DEFAULT_ECO_SERVICES = [
  'Hành lý xách tay 7kg miễn phí',
  'Chọn chỗ ngồi tiêu chuẩn',
  'Làm thủ tục trực tuyến nhanh',
  'Đổi vé có thu phí theo quy định',
];

const DEFAULT_BIZ_SERVICES = [
  'Hành lý xách tay 18kg miễn phí',
  'Hành lý ký gửi 40kg miễn phí',
  'Ưu tiên làm thủ tục & lên máy bay',
  'Sử dụng Phòng chờ Thương gia VIP',
  'Suất ăn nóng cao cấp & đồ uống không giới hạn',
  'Ghế rộng rãi, đổi lịch bay linh hoạt miễn phí',
];

let currentTab = 'dashboard';
let currentAuthUser = null;
let cachedUsersList = [];

function getCurrentRole() {
  return currentAuthUser?.app_metadata?.role || 'customer';
}

function isAdminRole() {
  return getCurrentRole() === 'admin';
}

function renderRoleBadge(role) {
  if (role === 'admin') return '<span class="badge badge--solid-red">👑 Admin</span>';
  if (role === 'staff') return '<span class="badge badge--gold">🧑‍💼 Staff</span>';
  return '<span class="badge badge--blue">👤 Khách hàng</span>';
}

function formatDateTimeShort(isoStr) {
  if (!isoStr) return 'Chưa đăng nhập';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return escapeHTML(String(isoStr));
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return escapeHTML(String(isoStr));
  }
}

function setMobileSidebarOpen(isOpen) {
  document.getElementById('admin-sidebar')?.classList.toggle('is-open', isOpen);
  document.getElementById('admin-sidebar-backdrop')?.classList.toggle('hidden', !isOpen);
}

/* ---------- Helpers ---------- */
function getAirportCity(code) {
  const found = AIRPORTS.find((a) => a.code === code);
  return found ? found.city : code;
}

function populateSelectOptions() {
  const airportOpts = AIRPORTS.map(
    (a) => `<option value="${a.code}">${escapeHTML(a.city)} (${a.code})</option>`
  ).join('');

  ['f-origin', 'f-dest', 't-origin', 't-dest'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = airportOpts;
  });

  const airlines = queryAll('SELECT id, code, name FROM airlines ORDER BY id ASC');
  const airlineOpts = airlines
    .map((a) => `<option value="${a.id}">${escapeHTML(a.name)} (${escapeHTML(a.code)})</option>`)
    .join('');

  ['f-airline', 't-airline'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = airlineOpts;
  });
}

function openModal(id) {
  document.getElementById(id)?.classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

function renderEmailStatusBadge(status) {
  if (status === 'sent') return '<span class="badge badge--green">✓ Đã gửi mail</span>';
  if (status === 'simulated') return '<span class="badge badge--blue">✉ Xem trước</span>';
  if (status === 'failed') return '<span class="badge badge--red">✕ Lỗi gửi</span>';
  return '<span class="badge badge--neutral">Chờ gửi</span>';
}

/* ---------- Sidebar Counts & Navigation ---------- */
function refreshNavCounts() {
  const bookingsCount = queryOne('SELECT COUNT(*) AS c FROM bookings')?.c || 0;
  const flightsCount = queryOne('SELECT COUNT(*) AS c FROM flights')?.c || 0;
  const toursCount = queryOne('SELECT COUNT(*) AS c FROM tours')?.c || 0;
  const airlinesCount = queryOne('SELECT COUNT(*) AS c FROM airlines')?.c || 0;

  document.getElementById('nav-count-bookings').textContent = String(bookingsCount);
  document.getElementById('nav-count-flights').textContent = String(flightsCount);
  document.getElementById('nav-count-tours').textContent = String(toursCount);
  document.getElementById('nav-count-airlines').textContent = String(airlinesCount);
}

function switchTab(tabName) {
  if (tabName === 'users' && !isAdminRole()) {
    showToast({
      title: 'Không có quyền truy cập',
      message: 'Chỉ tài khoản Quản trị viên (Admin) mới được quản lý danh sách người dùng.',
      type: 'error',
    });
    return;
  }
  currentTab = tabName;
  document.getElementById('admin-page-title').textContent = TAB_TITLES[tabName] || 'Quản Trị';

  document.querySelectorAll('.admin-nav-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-tab') === tabName);
  });

  document.querySelectorAll('.admin-tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
  });

  setMobileSidebarOpen(false);
  renderActiveTab();
}

function renderActiveTab() {
  refreshNavCounts();
  populateSelectOptions();
  if (currentTab === 'dashboard') renderDashboard();
  if (currentTab === 'bookings') renderBookingsTable();
  if (currentTab === 'flights') renderFlightsTable();
  if (currentTab === 'tours') renderToursTable();
  if (currentTab === 'airlines') renderAirlinesTable();
  if (currentTab === 'users') loadAndRenderUsers();
}

/* ---------- TAB 1: DASHBOARD ---------- */
function renderDashboard() {
  const revenue = queryOne('SELECT COALESCE(SUM(total_amount), 0) AS total FROM bookings')?.total || 0;
  const bookingCount = queryOne('SELECT COUNT(*) AS c FROM bookings')?.c || 0;
  const flightCount = queryOne('SELECT COUNT(*) AS c FROM flights')?.c || 0;
  const tourCount = queryOne('SELECT COUNT(*) AS c FROM tours')?.c || 0;
  const featuredCount = queryOne('SELECT COUNT(*) AS c FROM tours WHERE is_featured = 1')?.c || 0;
  const itemsSold = queryOne('SELECT COALESCE(SUM(quantity), 0) AS q FROM booking_items')?.q || 0;

  document.getElementById('admin-kpi-grid').innerHTML = `
    <article class="kpi-card">
      <div class="kpi-card__top">
        <span class="kpi-card__label">Tổng doanh thu</span>
        <span class="kpi-card__icon">💰</span>
      </div>
      <div class="kpi-card__value kpi-card__value--red">${formatVND(revenue)}</div>
      <span class="kpi-card__sub">Từ ${bookingCount} đơn đặt chỗ đã xác nhận</span>
    </article>

    <article class="kpi-card">
      <div class="kpi-card__top">
        <span class="kpi-card__label">Đơn đăng ký</span>
        <span class="kpi-card__icon">🧾</span>
      </div>
      <div class="kpi-card__value">${bookingCount}</div>
      <span class="kpi-card__sub">Tổng cộng ${itemsSold} vé/suất tour đã đặt</span>
    </article>

    <article class="kpi-card">
      <div class="kpi-card__top">
        <span class="kpi-card__label">Chuyến bay đang mở</span>
        <span class="kpi-card__icon">✈</span>
      </div>
      <div class="kpi-card__value">${flightCount}</div>
      <span class="kpi-card__sub">Nội địa & Quốc tế đa hạng vé</span>
    </article>

    <article class="kpi-card">
      <div class="kpi-card__top">
        <span class="kpi-card__label">Tour du lịch</span>
        <span class="kpi-card__icon">🗺</span>
      </div>
      <div class="kpi-card__value">${tourCount}</div>
      <span class="kpi-card__sub">${featuredCount} tour nổi bật trên Trang chủ</span>
    </article>
  `;

  // Recent bookings
  const recentBookings = queryAll('SELECT * FROM bookings ORDER BY id DESC LIMIT 6');
  const recentBody = document.getElementById('dashboard-recent-bookings');
  if (recentBookings.length === 0) {
    recentBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 28px; color: var(--color-text-muted);">
          Chưa có đơn đăng ký nào trong cơ sở dữ liệu.
        </td>
      </tr>
    `;
  } else {
    recentBody.innerHTML = recentBookings
      .map(
        (b) => `
        <tr>
          <td><strong style="color: var(--color-primary);">${escapeHTML(b.booking_code)}</strong></td>
          <td>
            <div style="font-weight: 700;">${escapeHTML(b.customer_name)}</div>
            <div class="text-muted" style="font-size: 0.78rem;">${escapeHTML(b.customer_email)}</div>
          </td>
          <td><strong class="price-text">${formatVND(b.total_amount)}</strong></td>
          <td>${renderEmailStatusBadge(b.email_status)}</td>
          <td>
            <button type="button" class="btn btn--outline btn--sm view-booking-btn" data-id="${b.id}">Chi tiết</button>
          </td>
        </tr>
      `
      )
      .join('');
  }

  recentBody.querySelectorAll('.view-booking-btn').forEach((btn) => {
    btn.addEventListener('click', () => openBookingDetailModal(Number(btn.getAttribute('data-id'))));
  });

  // Airline breakdown
  const airlineStats = queryAll(`
    SELECT
      a.id, a.code, a.name, a.logo_url,
      (SELECT COUNT(*) FROM flights f WHERE f.airline_id = a.id) AS flight_cnt,
      (SELECT COUNT(*) FROM tours t WHERE t.airline_id = a.id) AS tour_cnt
    FROM airlines a
    ORDER BY flight_cnt DESC, a.id ASC
  `);

  document.getElementById('dashboard-airline-stats').innerHTML = airlineStats
    .map(
      (a) => `
      <tr>
        <td>
          <div style="display: flex; align-items: center; gap: 10px;">
            <img src="${escapeHTML(sanitizeSafeUrl(a.logo_url, 'images/vietjet-logo.jpg'))}" alt="${escapeHTML(a.name)}" class="table-logo" />
            <div>
              <strong>${escapeHTML(a.name)}</strong>
              <span class="text-muted" style="font-size: 0.76rem; margin-left: 4px;">(${escapeHTML(a.code)})</span>
            </div>
          </div>
        </td>
        <td><span class="badge badge--neutral">${a.flight_cnt} chuyến</span></td>
        <td><span class="badge badge--red">${a.tour_cnt} tour</span></td>
      </tr>
    `
    )
    .join('');
}

/* ---------- TAB 2: BOOKINGS ---------- */
function openBookingDetailModal(bookingId) {
  const b = queryOne('SELECT * FROM bookings WHERE id = ?', [bookingId]);
  if (!b) return;
  const items = queryAll('SELECT * FROM booking_items WHERE booking_id = ? ORDER BY id ASC', [bookingId]);

  document.getElementById('booking-detail-modal-body').innerHTML = `
    <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; background: var(--color-bg-muted); padding: 14px 16px; border-radius: 10px; border: 1px solid var(--color-border); margin-bottom: 16px; font-size: 0.88rem;">
      <div><span class="text-muted">Mã đặt chỗ:</span> <strong style="color: var(--color-primary);">${escapeHTML(b.booking_code)}</strong></div>
      <div><span class="text-muted">Thời gian đặt:</span> <strong>${escapeHTML(b.created_at)}</strong></div>
      <div><span class="text-muted">Khách hàng:</span> <strong>${escapeHTML(b.customer_name)}</strong></div>
      <div><span class="text-muted">Điện thoại:</span> <strong>${escapeHTML(b.customer_phone)}</strong></div>
      <div><span class="text-muted">Email khách:</span> <strong>${escapeHTML(b.customer_email)}</strong></div>
      <div><span class="text-muted">CCCD / Hộ chiếu:</span> <strong>${escapeHTML(b.customer_id_number)}</strong></div>
      <div><span class="text-muted">Email gửi đi:</span> <strong>${escapeHTML(b.sender_email)}</strong></div>
      <div><span class="text-muted">Trạng thái mail:</span> ${renderEmailStatusBadge(b.email_status)}</div>
      <div style="grid-column: span 2;"><span class="text-muted">Ghi chú:</span> <span>${escapeHTML(b.notes || 'Không có')}</span></div>
    </div>

    <h3 style="font-size: 0.95rem; font-weight: 800; margin-bottom: 10px;">Chi tiết dịch vụ đã đặt (${items.length})</h3>
    <div class="table-wrap" style="border: 1px solid var(--color-border); border-radius: 8px; margin-bottom: 14px;">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Loại</th>
            <th>Tên hành trình / Tour</th>
            <th>Hạng vé</th>
            <th>SL</th>
            <th>Đơn giá</th>
            <th>Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map(
              (it) => `
              <tr>
                <td>
                  <span class="badge ${it.item_type === 'flight' ? 'badge--red' : 'badge--blue'}">
                    ${it.item_type === 'flight' ? 'Chuyến bay' : 'Tour'}
                  </span>
                </td>
                <td><strong>${escapeHTML(it.title_snapshot)}</strong></td>
                <td>${it.fare_class === 'business' ? 'Thương Gia' : it.fare_class === 'economy' ? 'Phổ Thông' : '—'}</td>
                <td>${it.quantity}</td>
                <td>${formatVND(it.unit_price)}</td>
                <td><strong class="price-text">${formatVND(Number(it.quantity) * Number(it.unit_price))}</strong></td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; background: var(--color-primary-soft); border-radius: 8px;">
      <strong>Tổng thanh toán đơn hàng:</strong>
      <strong class="price-text" style="font-size: 1.25rem;">${formatVND(b.total_amount)}</strong>
    </div>
  `;

  openModal('modal-booking-detail');
}

function renderBookingsTable() {
  const search = (document.getElementById('search-bookings-input')?.value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('filter-booking-email-status')?.value || '';

  const conditions = ['1 = 1'];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      '(LOWER(b.booking_code) LIKE ? OR LOWER(b.customer_name) LIKE ? OR LOWER(b.customer_email) LIKE ? OR LOWER(b.customer_phone) LIKE ?)'
    );
    params.push(like, like, like, like);
  }
  if (statusFilter) {
    conditions.push('b.email_status = ?');
    params.push(statusFilter);
  }

  const rows = queryAll(
    `SELECT b.*, (SELECT COUNT(*) FROM booking_items bi WHERE bi.booking_id = b.id) AS item_cnt
     FROM bookings b
     WHERE ${conditions.join(' AND ')}
     ORDER BY b.id DESC`,
    params
  );

  const tbody = document.getElementById('admin-bookings-tbody');
  if (rows.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align: center; padding: 32px; color: var(--color-text-muted);">
          Không tìm thấy đơn đăng ký nào khớp điều kiện lọc.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = rows
    .map(
      (b) => `
      <tr>
        <td><strong style="color: var(--color-primary);">${escapeHTML(b.booking_code)}</strong></td>
        <td>
          <div style="font-weight: 700;">${escapeHTML(b.customer_name)}</div>
          <div class="text-muted" style="font-size: 0.78rem;">${escapeHTML(b.customer_email)} · ${escapeHTML(b.customer_phone)}</div>
        </td>
        <td>${escapeHTML(b.customer_id_number)}</td>
        <td><span class="badge badge--neutral">${b.item_cnt} mục</span></td>
        <td><strong class="price-text">${formatVND(b.total_amount)}</strong></td>
        <td>${renderEmailStatusBadge(b.email_status)}</td>
        <td style="font-size: 0.8rem; color: var(--color-text-secondary);">${escapeHTML(b.created_at)}</td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn btn--outline btn--sm booking-view-btn" data-id="${b.id}">Xem</button>
            ${
              isAdminRole()
                ? `<button type="button" class="btn btn--danger-outline btn--sm booking-del-btn" data-id="${b.id}" data-code="${escapeHTML(b.booking_code)}">Xóa</button>`
                : ''
            }
          </div>
        </td>
      </tr>
    `
    )
    .join('');

  tbody.querySelectorAll('.booking-view-btn').forEach((btn) => {
    btn.addEventListener('click', () => openBookingDetailModal(Number(btn.getAttribute('data-id'))));
  });

  tbody.querySelectorAll('.booking-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-id'));
      const code = btn.getAttribute('data-code');
      if (!window.confirm(`Bạn có chắc chắn muốn xóa vĩnh viễn đơn đặt chỗ ${code}?`)) return;
      try {
        await deleteBookingOrder(id);
        showToast({
          title: 'Đã xóa đơn đăng ký',
          message: `Đơn ${code} đã được xóa khỏi cơ sở dữ liệu.`,
          type: 'info',
        });
        renderActiveTab();
      } catch (err) {
        showToast({ title: 'Lỗi xóa đơn đăng ký', message: err.message, type: 'error' });
      }
    });
  });
}

/* ---------- TAB 3: FLIGHTS CRUD ---------- */
function openFlightModal(flight = null) {
  populateSelectOptions();
  const titleEl = document.getElementById('flight-modal-title');
  const form = document.getElementById('admin-flight-form');
  form.reset();

  if (flight) {
    titleEl.textContent = `Chỉnh Sửa Chuyến Bay ${flight.flight_number}`;
    document.getElementById('f-id').value = String(flight.id);
    document.getElementById('f-number').value = flight.flight_number;
    document.getElementById('f-airline').value = String(flight.airline_id);
    document.getElementById('f-origin').value = flight.origin_code;
    document.getElementById('f-dest').value = flight.destination_code;
    document.getElementById('f-date').value = flight.departure_date;
    document.getElementById('f-aircraft').value = flight.aircraft_type;
    document.getElementById('f-depart-time').value = flight.departure_time;
    document.getElementById('f-arrive-time').value = flight.arrival_time;
    document.getElementById('f-duration').value = String(flight.duration_minutes);
    document.getElementById('f-trip-type').value = flight.trip_type;
    document.getElementById('f-price-eco').value = String(flight.price_economy);
    document.getElementById('f-price-biz').value = String(flight.price_business);
    document.getElementById('f-is-direct').checked = Number(flight.is_direct) === 1;
    document.getElementById('f-is-multi').checked = Number(flight.is_multi_city) === 1;
    document.getElementById('f-has-biz').checked = Number(flight.has_business) === 1;
  } else {
    titleEl.textContent = 'Thêm Chuyến Bay Mới';
    document.getElementById('f-id').value = '';
    document.getElementById('f-origin').value = 'SGN';
    document.getElementById('f-dest').value = 'HAN';
    document.getElementById('f-date').value = '2026-12-25';
    document.getElementById('f-depart-time').value = '08:00';
    document.getElementById('f-arrive-time').value = '10:10';
    document.getElementById('f-duration').value = '130';
    document.getElementById('f-aircraft').value = 'Airbus A321neo';
    document.getElementById('f-price-eco').value = '1690000';
    document.getElementById('f-price-biz').value = '4290000';
    document.getElementById('f-is-direct').checked = true;
    document.getElementById('f-is-multi').checked = false;
    document.getElementById('f-has-biz').checked = true;
  }

  openModal('modal-flight-form');
}

function renderFlightsTable() {
  const search = (document.getElementById('search-flights-input')?.value || '').trim().toLowerCase();
  const conditions = ['1 = 1'];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      '(LOWER(f.flight_number) LIKE ? OR LOWER(a.name) LIKE ? OR LOWER(f.origin_code) LIKE ? OR LOWER(f.destination_code) LIKE ? OR LOWER(f.aircraft_type) LIKE ?)'
    );
    params.push(like, like, like, like, like);
  }

  const flights = queryAll(
    `SELECT f.*, a.name AS airline_name, a.logo_url AS airline_logo
     FROM flights f
     JOIN airlines a ON f.airline_id = a.id
     WHERE ${conditions.join(' AND ')}
     ORDER BY f.id DESC`,
    params
  );

  const tbody = document.getElementById('admin-flights-tbody');
  if (flights.length === 0) {
    tbody.innerHTML = `
      <tr><td colspan="8" style="text-align:center; padding: 28px; color: var(--color-text-muted);">Không tìm thấy chuyến bay nào.</td></tr>
    `;
    return;
  }

  tbody.innerHTML = flights
    .map(
      (f) => `
      <tr>
        <td>
          <div style="display: flex; align-items: center; gap: 9px;">
            <img src="${escapeHTML(sanitizeSafeUrl(f.airline_logo, 'images/vietjet-logo.jpg'))}" alt="${escapeHTML(f.airline_name)}" class="table-logo" />
            <div>
              <strong>${escapeHTML(f.flight_number)}</strong>
              <div class="text-muted" style="font-size: 0.77rem;">${escapeHTML(f.airline_name)}</div>
            </div>
          </div>
        </td>
        <td>
          <strong>${escapeHTML(f.origin_code)} → ${escapeHTML(f.destination_code)}</strong>
          <div class="text-muted" style="font-size: 0.77rem;">${escapeHTML(f.origin_city)} → ${escapeHTML(f.destination_city)}</div>
        </td>
        <td>
          <div>${formatDateVN(f.departure_date)}</div>
          <div class="text-muted" style="font-size: 0.78rem;">${escapeHTML(f.departure_time)} - ${escapeHTML(f.arrival_time)} (${formatDuration(f.duration_minutes)})</div>
        </td>
        <td>
          <div style="display: flex; gap: 4px; flex-wrap: wrap;">
            <span class="badge ${f.trip_type === 'round-trip' ? 'badge--red' : 'badge--blue'}">
              ${f.trip_type === 'round-trip' ? 'Khứ hồi' : 'Một chiều'}
            </span>
            <span class="badge badge--neutral">
              ${f.is_direct ? 'Bay thẳng' : f.is_multi_city ? 'Nhiều TP' : 'Quá cảnh'}
            </span>
          </div>
        </td>
        <td style="font-size: 0.84rem;">${escapeHTML(f.aircraft_type)}</td>
        <td><strong class="price-text">${formatVND(f.price_economy)}</strong></td>
        <td>
          ${Number(f.has_business) === 1 ? `<strong>${formatVND(f.price_business)}</strong>` : '<span class="text-muted">Không mở</span>'}
        </td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn btn--outline btn--sm flight-edit-btn" data-id="${f.id}">Sửa</button>
            ${
              isAdminRole()
                ? `<button type="button" class="btn btn--danger-outline btn--sm flight-del-btn" data-id="${f.id}" data-num="${escapeHTML(f.flight_number)}">Xóa</button>`
                : ''
            }
          </div>
        </td>
      </tr>
    `
    )
    .join('');

  tbody.querySelectorAll('.flight-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = queryOne('SELECT * FROM flights WHERE id = ?', [Number(btn.getAttribute('data-id'))]);
      if (f) openFlightModal(f);
    });
  });

  tbody.querySelectorAll('.flight-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-id'));
      const num = btn.getAttribute('data-num');
      if (!window.confirm(`Bạn có chắc chắn muốn xóa chuyến bay ${num}?`)) return;
      try {
        await deleteFlightRecord(id);
        showToast({ title: 'Đã xóa chuyến bay', message: `Chuyến bay ${num} đã được xóa.`, type: 'info' });
        renderActiveTab();
      } catch (err) {
        showToast({ title: 'Lỗi xóa chuyến bay', message: err.message, type: 'error' });
      }
    });
  });
}

/* ---------- TAB 4: TOURS CRUD ---------- */
function openTourModal(tour = null) {
  populateSelectOptions();
  const titleEl = document.getElementById('tour-modal-title');
  const form = document.getElementById('admin-tour-form');
  form.reset();

  const thumbSelect = document.getElementById('t-thumb');
  thumbSelect.querySelectorAll('option[data-custom-thumb="1"]').forEach((opt) => opt.remove());

  if (tour) {
    titleEl.textContent = `Chỉnh Sửa Tour #${tour.id}`;
    document.getElementById('t-id').value = String(tour.id);
    document.getElementById('t-title').value = tour.title;
    document.getElementById('t-agency').value = tour.travel_agency;
    const hasThumbOption = [...thumbSelect.options].some((o) => o.value === tour.thumbnail_url);
    if (!hasThumbOption && tour.thumbnail_url) {
      const customOpt = document.createElement('option');
      customOpt.value = tour.thumbnail_url;
      customOpt.textContent = `Ảnh hiện tại (${tour.thumbnail_url})`;
      customOpt.setAttribute('data-custom-thumb', '1');
      thumbSelect.appendChild(customOpt);
    }
    thumbSelect.value = tour.thumbnail_url;
    document.getElementById('t-days').value = String(tour.days);
    document.getElementById('t-nights').value = String(tour.nights);
    document.getElementById('t-price').value = String(tour.price);
    document.getElementById('t-airline').value = String(tour.airline_id);
    document.getElementById('t-origin').value = tour.origin_code;
    document.getElementById('t-dest').value = tour.destination_code;
    document.getElementById('t-date').value = tour.departure_date;
    document.getElementById('t-time').value = tour.departure_time;
    document.getElementById('t-flight-dur').value = String(tour.flight_duration_minutes);
    document.getElementById('t-aircraft').value = tour.aircraft_type;
    document.getElementById('t-featured').checked = Number(tour.is_featured) === 1;

    const services = parseJSONSafe(tour.services_json, []);
    document.getElementById('t-services').value = services.join('\n');

    const itinerary = parseJSONSafe(tour.itinerary_json, []);
    document.getElementById('t-itinerary').value = itinerary
      .map((s) => `${s.title} | ${s.description}`)
      .join('\n');
  } else {
    titleEl.textContent = 'Thêm Tour Du Lịch Mới';
    document.getElementById('t-id').value = '';
    document.getElementById('t-origin').value = 'SGN';
    document.getElementById('t-dest').value = 'PQC';
    document.getElementById('t-agency').value = 'Vietjet Holidays';
    document.getElementById('t-days').value = '3';
    document.getElementById('t-nights').value = '2';
    document.getElementById('t-price').value = '5990000';
    document.getElementById('t-date').value = '2026-12-26';
    document.getElementById('t-time').value = '08:30';
    document.getElementById('t-flight-dur').value = '80';
    document.getElementById('t-aircraft').value = 'Airbus A321neo';
    document.getElementById('t-featured').checked = true;
  }

  openModal('modal-tour-form');
}

function renderToursTable() {
  const search = (document.getElementById('search-tours-input')?.value || '').trim().toLowerCase();
  const conditions = ['1 = 1'];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    conditions.push(
      '(LOWER(t.title) LIKE ? OR LOWER(t.travel_agency) LIKE ? OR LOWER(t.destination_city) LIKE ? OR LOWER(a.name) LIKE ?)'
    );
    params.push(like, like, like, like);
  }

  const tours = queryAll(
    `SELECT t.*, a.name AS airline_name, a.logo_url AS airline_logo
     FROM tours t
     JOIN airlines a ON t.airline_id = a.id
     WHERE ${conditions.join(' AND ')}
     ORDER BY t.is_featured DESC, t.id DESC`,
    params
  );

  const tbody = document.getElementById('admin-tours-tbody');
  if (tours.length === 0) {
    tbody.innerHTML = `
      <tr><td colspan="6" style="text-align:center; padding: 28px; color: var(--color-text-muted);">Không tìm thấy tour du lịch nào.</td></tr>
    `;
    return;
  }

  tbody.innerHTML = tours
    .map(
      (t) => `
      <tr>
        <td>
          <div style="display: flex; align-items: center; gap: 12px;">
            <img src="${escapeHTML(sanitizeSafeUrl(t.thumbnail_url, 'assets/images/tours/tour-phu-quoc.jpg'))}" alt="${escapeHTML(t.title)}" class="table-thumb" />
            <div>
              <strong>${escapeHTML(t.title)}</strong>
              <div class="text-muted" style="font-size: 0.78rem;">🏢 ${escapeHTML(t.travel_agency)}</div>
            </div>
          </div>
        </td>
        <td><span class="badge badge--neutral">${escapeHTML(t.duration_text)}</span></td>
        <td>
          <div style="display: flex; align-items: center; gap: 7px;">
            <img src="${escapeHTML(sanitizeSafeUrl(t.airline_logo, 'images/vietjet-logo.jpg'))}" alt="${escapeHTML(t.airline_name)}" class="table-logo" style="width: 24px; height: 24px;" />
            <strong>${escapeHTML(t.airline_name)}</strong>
          </div>
          <div class="text-muted" style="font-size: 0.78rem; margin-top: 2px;">
            ${escapeHTML(t.origin_code)} → ${escapeHTML(t.destination_code)} · ${formatDateVN(t.departure_date)} (${escapeHTML(t.departure_time)})
          </div>
        </td>
        <td><strong class="price-text">${formatVND(t.price)}</strong></td>
        <td>
          <button
            type="button"
            class="featured-toggle ${Number(t.is_featured) === 1 ? 'is-on' : ''}"
            data-tour-id="${t.id}"
            data-featured="${t.is_featured}"
          >
            ${Number(t.is_featured) === 1 ? '★ Nổi bật' : '☆ Thường'}
          </button>
        </td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn btn--outline btn--sm tour-edit-btn" data-id="${t.id}">Sửa</button>
            ${
              isAdminRole()
                ? `<button type="button" class="btn btn--danger-outline btn--sm tour-del-btn" data-id="${t.id}" data-title="${escapeHTML(t.title)}">Xóa</button>`
                : ''
            }
          </div>
        </td>
      </tr>
    `
    )
    .join('');

  tbody.querySelectorAll('.featured-toggle').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-tour-id'));
      const nextVal = Number(btn.getAttribute('data-featured')) === 1 ? 0 : 1;
      try {
        await toggleTourFeaturedStatus(id, nextVal === 1);
        showToast({
          title: 'Đã cập nhật Tour nổi bật',
          message: nextVal === 1 ? 'Tour đã được bật hiển thị trên Trang chủ.' : 'Đã tắt trạng thái nổi bật Trang chủ.',
          type: 'success',
        });
        renderActiveTab();
      } catch (err) {
        showToast({ title: 'Lỗi cập nhật Tour', message: err.message, type: 'error' });
      }
    });
  });

  tbody.querySelectorAll('.tour-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = queryOne('SELECT * FROM tours WHERE id = ?', [Number(btn.getAttribute('data-id'))]);
      if (t) openTourModal(t);
    });
  });

  tbody.querySelectorAll('.tour-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-id'));
      const title = btn.getAttribute('data-title');
      if (!window.confirm(`Bạn có chắc chắn muốn xóa tour "${title}"?`)) return;
      try {
        await deleteTourRecord(id);
        showToast({ title: 'Đã xóa tour', message: title, type: 'info' });
        renderActiveTab();
      } catch (err) {
        showToast({ title: 'Lỗi xóa Tour', message: err.message, type: 'error' });
      }
    });
  });
}

/* ---------- TAB 5: AIRLINES ---------- */
function renderAirlinesTable() {
  const rows = queryAll(`
    SELECT
      a.*,
      (SELECT COUNT(*) FROM flights f WHERE f.airline_id = a.id) AS flight_cnt,
      (SELECT COUNT(*) FROM tours t WHERE t.airline_id = a.id) AS tour_cnt
    FROM airlines a
    ORDER BY a.id ASC
  `);

  document.getElementById('admin-airlines-tbody').innerHTML = rows
    .map(
      (a) => `
      <tr>
        <td><img src="${escapeHTML(sanitizeSafeUrl(a.logo_url, 'images/vietjet-logo.jpg'))}" alt="${escapeHTML(a.name)}" class="table-logo" /></td>
        <td><strong>${escapeHTML(a.code)}</strong></td>
        <td><strong>${escapeHTML(a.name)}</strong></td>
        <td>${escapeHTML(a.country)}</td>
        <td><span class="badge badge--neutral">${a.flight_cnt} chuyến</span></td>
        <td><span class="badge badge--red">${a.tour_cnt} tour</span></td>
      </tr>
    `
    )
    .join('');
}

/* ---------- TAB 6: USERS MANAGEMENT (Admin Only) ---------- */
function openUserModal(user = null) {
  const titleEl = document.getElementById('user-modal-title');
  const form = document.getElementById('admin-user-form');
  const emailInput = document.getElementById('u-email');
  const passInput = document.getElementById('u-password');
  const passLabel = document.getElementById('u-password-label');
  const errEl = document.getElementById('u-form-error');
  form.reset();
  errEl.textContent = '';

  if (user) {
    titleEl.textContent = `Cập Nhật Tài Khoản`;
    document.getElementById('u-id').value = user.id;
    emailInput.value = user.email;
    emailInput.disabled = true;
    document.getElementById('u-fullname').value = user.full_name || '';
    document.getElementById('u-phone').value = user.phone || '';
    document.getElementById('u-role').value = user.role || 'customer';
    document.getElementById('u-role').disabled = user.id === currentAuthUser?.id;
    passInput.required = false;
    passInput.value = '';
    passInput.placeholder = 'Để trống nếu giữ nguyên mật khẩu hiện tại';
    passLabel.textContent = 'Đặt lại mật khẩu mới (tùy chọn, tối thiểu 8 ký tự)';
  } else {
    titleEl.textContent = 'Tạo Tài Khoản Mới (Admin / Staff / Khách hàng)';
    document.getElementById('u-id').value = '';
    emailInput.disabled = false;
    document.getElementById('u-role').value = 'customer';
    document.getElementById('u-role').disabled = false;
    passInput.required = true;
    passInput.placeholder = 'Nhập mật khẩu bảo mật (tối thiểu 8 ký tự)';
    passLabel.textContent = 'Mật khẩu (tối thiểu 8 ký tự) *';
  }

  openModal('modal-user-form');
}

function renderUsersKpis(users) {
  const adminCnt = users.filter((u) => u.role === 'admin').length;
  const staffCnt = users.filter((u) => u.role === 'staff').length;
  const custCnt = users.filter((u) => u.role === 'customer').length;

  const grid = document.getElementById('users-role-kpi-grid');
  if (!grid) return;

  grid.innerHTML = `
    <article class="kpi-card">
      <div class="kpi-card__top">
        <span class="kpi-card__label">Tổng tài khoản</span>
        <span class="kpi-card__icon">👥</span>
      </div>
      <div class="kpi-card__value">${users.length}</div>
      <span class="kpi-card__sub">Lưu trữ bảo mật trên Supabase Auth</span>
    </article>

    <article class="kpi-card">
      <div class="kpi-card__top">
        <span class="kpi-card__label">Quản trị viên (Admin)</span>
        <span class="kpi-card__icon">👑</span>
      </div>
      <div class="kpi-card__value kpi-card__value--red">${adminCnt}</div>
      <span class="kpi-card__sub">Toàn quyền dữ liệu &amp; tài khoản</span>
    </article>

    <article class="kpi-card">
      <div class="kpi-card__top">
        <span class="kpi-card__label">Nhân viên (Staff)</span>
        <span class="kpi-card__icon">🧑‍💼</span>
      </div>
      <div class="kpi-card__value">${staffCnt}</div>
      <span class="kpi-card__sub">Xem đơn, thêm/sửa chuyến bay &amp; tour</span>
    </article>

    <article class="kpi-card">
      <div class="kpi-card__top">
        <span class="kpi-card__label">Khách hàng (Customer)</span>
        <span class="kpi-card__icon">👤</span>
      </div>
      <div class="kpi-card__value">${custCnt}</div>
      <span class="kpi-card__sub">Tài khoản khách đặt vé &amp; tour</span>
    </article>
  `;
}

function renderUsersTable() {
  const search = (document.getElementById('search-users-input')?.value || '').trim().toLowerCase();
  const roleFilter = document.getElementById('filter-users-role')?.value || '';

  const filtered = cachedUsersList.filter((u) => {
    if (roleFilter && u.role !== roleFilter) return false;
    if (search) {
      const hay = `${u.email} ${u.full_name} ${u.phone}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  renderUsersKpis(cachedUsersList);
  const countBadge = document.getElementById('nav-count-users');
  if (countBadge) countBadge.textContent = String(cachedUsersList.length);

  const tbody = document.getElementById('admin-users-tbody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 32px; color: var(--color-text-muted);">
          Không tìm thấy tài khoản nào khớp bộ lọc.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((u) => {
      const isSelf = u.id === currentAuthUser?.id;
      return `
        <tr>
          <td>
            <div style="font-weight: 700;">
              ${escapeHTML(u.email)}
              ${isSelf ? '<span class="badge badge--red" style="margin-left: 6px;">Bạn</span>' : ''}
            </div>
            <div class="text-muted" style="font-size: 0.8rem;">${escapeHTML(u.full_name || 'Chưa cập nhật tên')}</div>
          </td>
          <td>${escapeHTML(u.phone || '—')}</td>
          <td>${renderRoleBadge(u.role)}</td>
          <td>
            ${
              u.is_banned
                ? '<span class="badge badge--red">🔒 Đã khóa</span>'
                : '<span class="badge badge--green">✓ Hoạt động</span>'
            }
          </td>
          <td style="font-size: 0.78rem; color: var(--color-text-secondary);">
            <div>Tạo: ${formatDateTimeShort(u.created_at)}</div>
            <div>Đăng nhập: ${formatDateTimeShort(u.last_sign_in_at)}</div>
          </td>
          <td>
            <div class="table-actions">
              <button type="button" class="btn btn--outline btn--sm user-edit-btn" data-id="${escapeHTML(u.id)}">Sửa</button>
              ${
                !isSelf
                  ? `<button type="button" class="btn btn--ghost btn--sm user-ban-btn" data-id="${escapeHTML(u.id)}" data-banned="${u.is_banned ? '1' : '0'}">${u.is_banned ? 'Mở khóa' : 'Khóa'}</button>
                     <button type="button" class="btn btn--danger-outline btn--sm user-del-btn" data-id="${escapeHTML(u.id)}" data-email="${escapeHTML(u.email)}">Xóa</button>`
                  : ''
              }
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('.user-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = cachedUsersList.find((x) => x.id === btn.getAttribute('data-id'));
      if (found) openUserModal(found);
    });
  });

  tbody.querySelectorAll('.user-ban-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const nextBan = btn.getAttribute('data-banned') !== '1';
      const userObj = cachedUsersList.find((x) => x.id === id);
      const label = userObj ? userObj.email : id;
      const confirmMsg = nextBan
        ? `Bạn có chắc chắn muốn KHÓA tài khoản ${label}? Người dùng sẽ không thể đăng nhập.`
        : `Bạn có chắc chắn muốn MỞ KHÓA tài khoản ${label}?`;
      if (!window.confirm(confirmMsg)) return;
      try {
        await sbAdminUpdateUser({ id, is_banned: nextBan });
        showToast({
          title: nextBan ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản',
          message: 'Trạng thái tài khoản đã cập nhật trực tiếp trên Supabase Auth.',
          type: 'info',
        });
        await loadAndRenderUsers();
      } catch (err) {
        showToast({ title: 'Lỗi cập nhật trạng thái', message: err.message, type: 'error' });
      }
    });
  });

  tbody.querySelectorAll('.user-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const email = btn.getAttribute('data-email');
      if (!window.confirm(`Bạn có chắc chắn muốn XÓA VĨNH VIỄN tài khoản ${email}? Hành động này không thể hoàn tác.`)) {
        return;
      }
      try {
        await sbAdminDeleteUser(id);
        showToast({
          title: 'Đã xóa tài khoản',
          message: `${email} đã được xóa khỏi Supabase Auth.`,
          type: 'info',
        });
        await loadAndRenderUsers();
      } catch (err) {
        showToast({ title: 'Lỗi xóa tài khoản', message: err.message, type: 'error' });
      }
    });
  });
}

async function loadAndRenderUsers() {
  if (!isAdminRole()) return;
  const tbody = document.getElementById('admin-users-tbody');
  if (tbody && cachedUsersList.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 28px; color: var(--color-text-muted);">
          Đang tải danh sách tài khoản từ Supabase Auth...
        </td>
      </tr>
    `;
  }
  try {
    cachedUsersList = await sbAdminListUsers();
    renderUsersTable();
  } catch (err) {
    console.error(err);
    showToast({ title: 'Lỗi tải danh sách tài khoản', message: err.message, type: 'error' });
  }
}

/* ---------- Event Binding ---------- */
function bindAdminEvents() {
  // Sidebar navigation
  document.querySelectorAll('.admin-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  document.querySelectorAll('[data-goto-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-goto-tab')));
  });

  document.getElementById('admin-mobile-menu-btn')?.addEventListener('click', () => {
    const sidebar = document.getElementById('admin-sidebar');
    setMobileSidebarOpen(!sidebar?.classList.contains('is-open'));
  });

  document.getElementById('admin-sidebar-close-btn')?.addEventListener('click', () => {
    setMobileSidebarOpen(false);
  });

  document.getElementById('admin-sidebar-backdrop')?.addEventListener('click', () => {
    setMobileSidebarOpen(false);
  });

  document.getElementById('admin-logout-btn')?.addEventListener('click', async () => {
    await sbAuthSignOut();
    currentAuthUser = null;
    cachedUsersList = [];
    currentTab = 'dashboard';
    setMobileSidebarOpen(false);

    // Wipe sensitive PII from DOM & browser DB cache immediately on sign out
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
    [
      'dashboard-recent-bookings',
      'admin-bookings-tbody',
      'admin-users-tbody',
      'users-role-kpi-grid',
      'admin-current-email',
      'booking-detail-modal-body',
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '';
    });
    ['nav-count-bookings', 'nav-count-users'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '0';
    });
    await clearLocalDBCache();

    document.getElementById('admin-shell').classList.add('hidden');
    document.getElementById('admin-login-screen').classList.remove('hidden');
    document.getElementById('admin-password').value = '';
    showToast({ title: 'Đã đăng xuất', message: 'Phiên đăng nhập Quản trị và dữ liệu tạm đã được dọn sạch an toàn.', type: 'info' });
  });

  document.getElementById('open-change-password-btn')?.addEventListener('click', () => {
    document.getElementById('admin-change-password-form')?.reset();
    document.getElementById('change-pass-error').textContent = '';
    openModal('modal-change-password');
  });

  document.getElementById('admin-change-password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pass1 = document.getElementById('new-admin-password').value;
    const pass2 = document.getElementById('confirm-admin-password').value;
    const errEl = document.getElementById('change-pass-error');
    const saveBtn = document.getElementById('save-new-password-btn');

    if (pass1.length < 8) {
      errEl.textContent = 'Mật khẩu mới phải có tối thiểu 8 ký tự.';
      return;
    }
    if (pass1 !== pass2) {
      errEl.textContent = 'Mật khẩu nhập lại không khớp.';
      return;
    }

    errEl.textContent = '';
    saveBtn.disabled = true;
    saveBtn.textContent = 'Đang cập nhật...';

    try {
      await sbAuthUpdatePassword(pass1);
      closeModal('modal-change-password');
      showToast({
        title: 'Đã đổi mật khẩu thành công!',
        message: 'Mật khẩu mới đã được mã hóa lưu trực tiếp trên Supabase Auth.',
        type: 'success',
      });
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Cập nhật mật khẩu';
    }
  });

  // Close modal buttons, backdrop click & Escape key
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => m.classList.add('hidden'));
      setMobileSidebarOpen(false);
    }
  });

  // Live search inputs
  document.getElementById('search-bookings-input')?.addEventListener('input', renderBookingsTable);
  document.getElementById('filter-booking-email-status')?.addEventListener('change', renderBookingsTable);
  document.getElementById('search-flights-input')?.addEventListener('input', renderFlightsTable);
  document.getElementById('search-tours-input')?.addEventListener('input', renderToursTable);
  document.getElementById('search-users-input')?.addEventListener('input', renderUsersTable);
  document.getElementById('filter-users-role')?.addEventListener('change', renderUsersTable);

  // Open add modals
  document.getElementById('open-add-flight-btn')?.addEventListener('click', () => openFlightModal(null));
  document.getElementById('open-add-tour-btn')?.addEventListener('click', () => openTourModal(null));
  document.getElementById('open-add-user-btn')?.addEventListener('click', () => openUserModal(null));

  // Submit User Form (Create / Update via Supabase Edge Function)
  document.getElementById('admin-user-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('u-id').value;
    const email = document.getElementById('u-email').value.trim();
    const fullName = document.getElementById('u-fullname').value.trim();
    const phone = document.getElementById('u-phone').value.trim();
    const role = document.getElementById('u-role').value;
    const password = document.getElementById('u-password').value;
    const errEl = document.getElementById('u-form-error');
    const submitBtn = document.getElementById('save-user-submit-btn');

    errEl.textContent = '';
    if (!id && password.length < 8) {
      errEl.textContent = 'Mật khẩu khi tạo mới phải có tối thiểu 8 ký tự.';
      return;
    }
    if (id && password && password.length < 8) {
      errEl.textContent = 'Mật khẩu đặt lại phải có tối thiểu 8 ký tự.';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang lưu lên Supabase...';

    try {
      if (id) {
        const payload = { id, full_name: fullName, phone, role };
        if (password) payload.password = password;
        await sbAdminUpdateUser(payload);
        showToast({
          title: 'Đã cập nhật tài khoản!',
          message: `${email} (${role}) đã lưu trên Supabase Auth.`,
          type: 'success',
        });
      } else {
        await sbAdminCreateUser({
          email,
          password,
          full_name: fullName,
          phone,
          role,
        });
        showToast({
          title: 'Đã tạo tài khoản mới!',
          message: `${email} (${role}) đã được tạo thành công trên Supabase Auth.`,
          type: 'success',
        });
      }
      closeModal('modal-user-form');
      await loadAndRenderUsers();
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Lưu tài khoản';
    }
  });

  // Submit Flight Form (Insert / Update)
  document.getElementById('admin-flight-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('f-id').value;
    const flightNumber = document.getElementById('f-number').value.trim().toUpperCase();
    const airlineId = Number(document.getElementById('f-airline').value);
    const originCode = document.getElementById('f-origin').value;
    const destCode = document.getElementById('f-dest').value;
    const departureDate = document.getElementById('f-date').value;
    const aircraftType = document.getElementById('f-aircraft').value.trim();
    const departureTime = document.getElementById('f-depart-time').value;
    const arrivalTime = document.getElementById('f-arrive-time').value;
    const durationMinutes = Number(document.getElementById('f-duration').value);
    const tripType = document.getElementById('f-trip-type').value;
    const priceEco = Number(document.getElementById('f-price-eco').value);
    const priceBiz = Number(document.getElementById('f-price-biz').value);
    const isDirect = document.getElementById('f-is-direct').checked ? 1 : 0;
    const isMulti = document.getElementById('f-is-multi').checked ? 1 : 0;
    const hasBiz = document.getElementById('f-has-biz').checked ? 1 : 0;

    if (originCode === destCode) {
      showToast({ title: 'Chặng bay không hợp lệ', message: 'Điểm đi và điểm đến phải khác nhau.', type: 'error' });
      return;
    }

    try {
      await saveFlightRecord(
        {
          flightNumber,
          airlineId,
          originCode,
          originCity: getAirportCity(originCode),
          destinationCode: destCode,
          destinationCity: getAirportCity(destCode),
          departureDate,
          departureTime,
          arrivalTime,
          durationMinutes,
          tripType,
          isDirect: Boolean(isDirect),
          isMultiCity: Boolean(isMulti),
          aircraftType,
          priceEconomy: priceEco,
          priceBusiness: priceBiz,
          hasBusiness: Boolean(hasBiz),
          servicesEconomy: DEFAULT_ECO_SERVICES,
          servicesBusiness: DEFAULT_BIZ_SERVICES,
        },
        id ? Number(id) : null
      );
      showToast({
        title: id ? 'Đã cập nhật chuyến bay!' : 'Đã thêm chuyến bay mới!',
        message: `${flightNumber} đã lưu đồng bộ lên ${isSupabaseOnline() ? 'Supabase Online' : 'SQLite'}.`,
        type: 'success',
      });
      closeModal('modal-flight-form');
      renderActiveTab();
    } catch (err) {
      showToast({ title: 'Lỗi lưu chuyến bay', message: err.message, type: 'error' });
    }
  });

  // Submit Tour Form (Insert / Update)
  document.getElementById('admin-tour-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('t-id').value;
    const title = document.getElementById('t-title').value.trim();
    const agency = document.getElementById('t-agency').value.trim();
    const thumb = document.getElementById('t-thumb').value;
    const days = Number(document.getElementById('t-days').value);
    const nights = Number(document.getElementById('t-nights').value);
    const durationText = `${days} Ngày ${nights} Đêm`;
    const price = Number(document.getElementById('t-price').value);
    const airlineId = Number(document.getElementById('t-airline').value);
    const originCode = document.getElementById('t-origin').value;
    const destCode = document.getElementById('t-dest').value;
    const date = document.getElementById('t-date').value;
    const time = document.getElementById('t-time').value;
    const flightDur = Number(document.getElementById('t-flight-dur').value);
    const aircraft = document.getElementById('t-aircraft').value.trim();
    const isFeatured = document.getElementById('t-featured').checked ? 1 : 0;

    if (originCode === destCode) {
      showToast({ title: 'Chặng bay tour không hợp lệ', message: 'Điểm đi và điểm đến phải khác nhau.', type: 'error' });
      return;
    }
    if (!Number.isInteger(days) || !Number.isInteger(nights) || days < 1 || nights < 0 || nights > days) {
      showToast({ title: 'Thời lượng tour không hợp lệ', message: 'Số ngày phải lớn hơn hoặc bằng số đêm.', type: 'error' });
      return;
    }

    const services = document
      .getElementById('t-services')
      .value.split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const itinerary = document
      .getElementById('t-itinerary')
      .value.split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const [stepTitle, ...rest] = line.split('|');
        return {
          day: idx + 1,
          title: (stepTitle || `Ngày ${idx + 1}`).trim(),
          description: rest.join('|').trim() || 'Tham quan theo chương trình hướng dẫn viên.',
        };
      });

    try {
      await saveTourRecord(
        {
          title,
          travelAgency: agency,
          thumbnailUrl: thumb,
          durationText,
          days,
          nights,
          price,
          airlineId,
          originCode,
          originCity: getAirportCity(originCode),
          destinationCode: destCode,
          destinationCity: getAirportCity(destCode),
          departureDate: date,
          departureTime: time,
          flightDurationMinutes: flightDur,
          aircraftType: aircraft,
          services,
          itinerary,
          isFeatured: Boolean(isFeatured),
        },
        id ? Number(id) : null
      );
      showToast({
        title: id ? 'Đã cập nhật Tour!' : 'Đã thêm Tour du lịch mới!',
        message: `${title} đã lưu lên ${isSupabaseOnline() ? 'Supabase Online' : 'SQLite'}.`,
        type: 'success',
      });
      closeModal('modal-tour-form');
      renderActiveTab();
    } catch (err) {
      showToast({ title: 'Lỗi lưu Tour', message: err.message, type: 'error' });
    }
  });

  // Add Airline Form
  document.getElementById('admin-add-airline-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('airline-code').value.trim().toUpperCase();
    const name = document.getElementById('airline-name').value.trim();
    const country = document.getElementById('airline-country').value.trim();
    const logoInput = document.getElementById('airline-logo').value.trim() || 'images/vietjet-logo.jpg';
    const logo = sanitizeSafeUrl(logoInput, '');
    if (!logo) {
      showToast({
        title: 'Đường dẫn Logo không hợp lệ',
        message: 'Chỉ chấp nhận đường dẫn tương đối hoặc URL http(s) hợp lệ.',
        type: 'error',
      });
      return;
    }

    try {
      await addAirlineRecord({ code, name, logoUrl: logo, country });
      e.target.reset();
      document.getElementById('airline-logo').value = 'images/vietjet-logo.jpg';
      showToast({ title: 'Đã thêm hãng hàng không!', message: `${name} (${code})`, type: 'success' });
      renderActiveTab();
    } catch (err) {
      showToast({ title: 'Không thể thêm hãng bay', message: 'Mã hãng có thể đã tồn tại: ' + err.message, type: 'error' });
    }
  });

  // SQLite Sync Controls
  document.getElementById('admin-link-db-btn')?.addEventListener('click', async () => {
    try {
      const fileName = await linkLocalDatabaseFile();
      document.getElementById('admin-db-status').innerHTML =
        `<strong style="color: var(--color-success);">✓ Đã liên kết file ${escapeHTML(fileName)}</strong> — mọi thao tác Thêm/Sửa/Xóa sẽ tự động ghi thẳng vào file trên ổ cứng!`;
      showToast({
        title: 'Đã liên kết file SQLite!',
        message: `Tự động ghi trực tiếp xuống ${fileName}.`,
        type: 'success',
      });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showToast({ title: 'Không thể liên kết file', message: err.message, type: 'error' });
    }
  });

  document.getElementById('admin-export-db-btn')?.addEventListener('click', () => {
    exportDatabaseFile('vietjet.db');
    showToast({
      title: 'Đã tải file vietjet.db',
      message: 'Mở file bằng phần mềm SQLite để kiểm tra dữ liệu mới nhất.',
      type: 'info',
    });
  });

  document.getElementById('admin-import-db-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await importDatabaseFromFile(file);
      showToast({
        title: 'Đã nạp file SQLite thành công!',
        message: `Dữ liệu từ ${file.name} đã được đồng bộ vào website.`,
        type: 'success',
      });
      renderActiveTab();
    } catch (err) {
      showToast({ title: 'Lỗi nạp file SQLite', message: err.message, type: 'error' });
    } finally {
      e.target.value = '';
    }
  });
}

/* ---------- Bootstrap & Backend Supabase Auth Gate ---------- */
async function enterAdminShell(adminUser) {
  currentAuthUser = adminUser;
  const role = getCurrentRole();

  document.getElementById('admin-login-screen').classList.add('hidden');
  document.getElementById('admin-shell').classList.remove('hidden');

  const emailLabel = document.getElementById('admin-current-email');
  if (emailLabel && adminUser?.email) {
    emailLabel.innerHTML = `${renderRoleBadge(role)}<div style="margin-top: 6px;">${escapeHTML(adminUser.email)}</div>`;
  }

  // Enforce role-based UI visibility (backed by Postgres RLS + Edge Function JWT check)
  const usersNavBtn = document.getElementById('nav-btn-users');
  const addAirlinePanel = document.getElementById('admin-add-airline-panel');
  if (usersNavBtn) usersNavBtn.classList.toggle('hidden', !isAdminRole());
  if (addAirlinePanel) addAirlinePanel.classList.toggle('hidden', !isAdminRole());

  try {
    await initDB({ includeAdminTables: true, forceReload: true });
    const statusEl = document.getElementById('admin-db-status');
    const linkBtn = document.getElementById('admin-link-db-btn');
    const importLabel = document.getElementById('admin-import-db-label');
    if (isSupabaseOnline()) {
      const roleNote = isAdminRole() ? 'Toàn quyền Admin' : 'Quyền Nhân viên (Staff)';
      if (statusEl) {
        statusEl.innerHTML = `<strong style="color: var(--color-success);">☁ Đã xác thực (${roleNote}) qua Supabase Auth &amp; PostgreSQL:</strong> <code>${escapeHTML(getSupabaseUrl().replace('https://', ''))}</code>`;
      }
      if (linkBtn) {
        linkBtn.textContent = '🔒 Supabase Auth + RLS';
        linkBtn.disabled = true;
      }
      if (importLabel) importLabel.classList.add('hidden');
    } else if (isLocalSyncServerActive()) {
      if (statusEl) {
        statusEl.innerHTML = `<strong style="color: var(--color-success);">✓ Đang tự động ghi trực tiếp xuống ổ đĩa:</strong> <code>${escapeHTML(getLocalSyncDbPath())}</code> — mọi thao tác Thêm / Sửa / Xóa sẽ lưu thẳng vào file SQLite ngay lập tức!`;
      }
      if (linkBtn) {
        linkBtn.textContent = '✓ Tự động ghi db/vietjet.db';
        linkBtn.disabled = true;
      }
      if (importLabel) importLabel.classList.remove('hidden');
    } else if (importLabel) {
      importLabel.classList.remove('hidden');
    }
    if (isAdminRole()) {
      sbAdminListUsers()
        .then((users) => {
          cachedUsersList = users;
          const cnt = document.getElementById('nav-count-users');
          if (cnt) cnt.textContent = String(users.length);
        })
        .catch(() => {});
    }
    switchTab('dashboard');
  } catch (err) {
    console.error(err);
    showToast({ title: 'Lỗi khởi tạo cơ sở dữ liệu', message: err.message, type: 'error' });
  }
}

async function init() {
  bindAdminEvents();

  const loginForm = document.getElementById('admin-login-form');
  const submitBtn = document.getElementById('admin-login-submit-btn');
  const errEl = document.getElementById('admin-login-error');

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('admin-email').value.trim();
    const password = document.getElementById('admin-password').value;

    errEl.textContent = '';
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang xác thực với Supabase...';

    try {
      const adminUser = await sbAuthSignIn(email, password);
      await enterAdminShell(adminUser);
    } catch (err) {
      const rawMsg = String(err.message || '');
      if (rawMsg.toLowerCase().includes('invalid login credentials')) {
        errEl.textContent = 'Sai email hoặc mật khẩu quản trị!';
      } else {
        errEl.textContent = rawMsg || 'Đăng nhập thất bại. Vui lòng thử lại.';
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Đăng nhập Quản trị';
    }
  });

  // Verify existing JWT session live against Supabase Auth server
  const verifiedAdmin = await sbAuthVerifyAdminSession();
  if (verifiedAdmin) {
    await enterAdminShell(verifiedAdmin);
  }
}

init();
