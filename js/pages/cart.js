/* ==========================================================================
   Vietjet Travel — Cart Management, Checkout Validation & EmailJS Dispatch
   ========================================================================== */

import {
  clearCartItems,
  createBookingOrder,
  exportDatabaseFile,
  getLocalSyncDbPath,
  getSupabaseUrl,
  initDB,
  isLocalSyncServerActive,
  isSupabaseOnline,
  linkLocalDatabaseFile,
  queryAll,
  removeCartItem,
  updateBookingEmailStatus,
  updateCartItemQty,
} from '../db.js';
import { sendBookingConfirmationEmail } from '../email-service.js';
import { renderHeader, renderFooter, updateCartBadge, showToast } from '../layout.js';
import { escapeHTML, formatDateVN, formatVND, generateBookingCode } from '../utils.js';

let currentCartRows = [];

function fetchCartRows() {
  return queryAll(`
    SELECT
      c.id AS cart_id,
      c.item_type,
      c.item_id,
      c.fare_class,
      c.quantity,
      c.unit_price,
      f.flight_number,
      f.origin_code AS f_origin,
      f.origin_city AS f_origin_city,
      f.destination_code AS f_dest,
      f.destination_city AS f_dest_city,
      f.departure_date AS f_date,
      f.departure_time AS f_time,
      f.aircraft_type AS f_aircraft,
      af.name AS f_airline_name,
      af.logo_url AS f_airline_logo,
      t.title AS tour_title,
      t.travel_agency AS tour_agency,
      t.duration_text AS tour_duration,
      t.departure_date AS t_date,
      t.departure_time AS t_time,
      t.thumbnail_url AS tour_thumb,
      at.name AS t_airline_name
    FROM cart_items c
    LEFT JOIN flights f ON c.item_type = 'flight' AND c.item_id = f.id
    LEFT JOIN airlines af ON f.airline_id = af.id
    LEFT JOIN tours t ON c.item_type = 'tour' AND c.item_id = t.id
    LEFT JOIN airlines at ON t.airline_id = at.id
    ORDER BY c.created_at DESC, c.id DESC
  `);
}

function getRowTitle(row) {
  if (row.item_type === 'flight') {
    return `${row.f_airline_name} ${row.flight_number}: ${row.f_origin_city} (${row.f_origin}) → ${row.f_dest_city} (${row.f_dest})`;
  }
  return row.tour_title || 'Tour du lịch Vietjet';
}

function renderCart() {
  currentCartRows = fetchCartRows();
  const container = document.getElementById('cart-items-container');
  const countEl = document.getElementById('cart-items-count');
  const summaryCountEl = document.getElementById('summary-item-count');
  const grandTotalEl = document.getElementById('summary-grand-total');
  const clearBtn = document.getElementById('clear-cart-btn');
  const submitBtn = document.getElementById('submit-booking-btn');

  const totalQty = currentCartRows.reduce((sum, r) => sum + Number(r.quantity), 0);
  const grandTotal = currentCartRows.reduce((sum, r) => sum + Number(r.quantity) * Number(r.unit_price), 0);

  countEl.textContent = String(currentCartRows.length);
  summaryCountEl.textContent = `${totalQty} vé/suất`;
  grandTotalEl.textContent = formatVND(grandTotal);
  updateCartBadge();

  if (currentCartRows.length === 0) {
    clearBtn.classList.add('hidden');
    submitBtn.disabled = true;
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">🛒</div>
        <h3 class="empty-state__title">Giỏ hàng của bạn đang trống</h3>
        <p class="empty-state__desc">
          Hãy khám phá các chuyến bay giá tốt hoặc tour du lịch hấp dẫn và thêm vào giỏ hàng để tiến hành đăng ký.
        </p>
        <div style="display: flex; gap: 10px; flex-wrap: wrap; justify-content: center;">
          <a href="flights.html" class="btn btn--primary">Tìm Chuyến bay</a>
          <a href="tours.html" class="btn btn--outline">Khám phá Tour</a>
        </div>
      </div>
    `;
    return;
  }

  clearBtn.classList.remove('hidden');
  submitBtn.disabled = false;

  container.innerHTML = currentCartRows
    .map((row) => {
      const isFlight = row.item_type === 'flight';
      const title = getRowTitle(row);
      const mediaSrc = isFlight ? row.f_airline_logo : row.tour_thumb;
      const lineTotal = Number(row.quantity) * Number(row.unit_price);

      const metaLine = isFlight
        ? `📅 Ngày ${formatDateVN(row.f_date)} lúc ${escapeHTML(row.f_time)} · ✈ ${escapeHTML(row.f_aircraft)}`
        : `🏢 ${escapeHTML(row.tour_agency)} · 🕒 ${escapeHTML(row.tour_duration)} · ✈ ${escapeHTML(row.t_airline_name)} (${formatDateVN(row.t_date)})`;

      const typeBadge = isFlight
        ? `<span class="badge badge--red">✈ Chuyến bay</span>
           <span class="badge ${row.fare_class === 'business' ? 'badge--gold' : 'badge--neutral'}">
             ${row.fare_class === 'business' ? 'Hạng Thương Gia' : 'Hạng Phổ Thông'}
           </span>`
        : `<span class="badge badge--blue">🗺 Tour du lịch</span>`;

      return `
        <article class="cart-item" data-cart-id="${row.cart_id}">
          <img
            src="${escapeHTML(mediaSrc)}"
            alt="${escapeHTML(title)}"
            class="cart-item__media"
            style="${isFlight ? 'width: 60px; height: 60px;' : ''}"
          />
          <div class="cart-item__info">
            <div style="display: flex; gap: 6px; flex-wrap: wrap;">${typeBadge}</div>
            <h3 class="cart-item__title">${escapeHTML(title)}</h3>
            <p class="cart-item__meta">${metaLine}</p>
            <p class="cart-item__meta">Đơn giá: <strong>${formatVND(row.unit_price)}</strong> / khách</p>
          </div>
          <div class="cart-item__controls">
            <div class="price-text" style="font-size: 1.12rem;">${formatVND(lineTotal)}</div>
            <div class="qty-control">
              <button type="button" class="cart-qty-minus" data-cart-id="${row.cart_id}" aria-label="Giảm số lượng">−</button>
              <span>${row.quantity}</span>
              <button type="button" class="cart-qty-plus" data-cart-id="${row.cart_id}" aria-label="Tăng số lượng">+</button>
            </div>
            <button type="button" class="btn btn--danger-outline btn--sm cart-remove-btn" data-cart-id="${row.cart_id}">
              Xóa
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('.cart-qty-minus').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-cart-id'));
      const item = currentCartRows.find((r) => Number(r.cart_id) === id);
      if (!item) return;
      try {
        if (Number(item.quantity) <= 1) {
          await removeCartItem(id);
          showToast({ title: 'Đã xóa mục khỏi giỏ hàng', message: getRowTitle(item), type: 'info' });
        } else {
          await updateCartItemQty(id, Number(item.quantity) - 1);
        }
        renderCart();
      } catch (err) {
        showToast({ title: 'Lỗi cập nhật giỏ hàng', message: err.message, type: 'error' });
      }
    });
  });

  container.querySelectorAll('.cart-qty-plus').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-cart-id'));
      const item = currentCartRows.find((r) => Number(r.cart_id) === id);
      if (!item) return;
      try {
        await updateCartItemQty(id, Number(item.quantity) + 1);
        renderCart();
      } catch (err) {
        showToast({ title: 'Lỗi cập nhật giỏ hàng', message: err.message, type: 'error' });
      }
    });
  });

  container.querySelectorAll('.cart-remove-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-cart-id'));
      const item = currentCartRows.find((r) => Number(r.cart_id) === id);
      try {
        await removeCartItem(id);
        showToast({
          title: 'Đã xóa khỏi giỏ hàng',
          message: item ? getRowTitle(item) : 'Đã cập nhật giỏ hàng',
          type: 'info',
        });
        renderCart();
      } catch (err) {
        showToast({ title: 'Lỗi xóa mục giỏ hàng', message: err.message, type: 'error' });
      }
    });
  });
}

function setFieldError(inputId, errorId, message) {
  const input = document.getElementById(inputId);
  const err = document.getElementById(errorId);
  if (input) input.classList.toggle('is-invalid', Boolean(message));
  if (err) err.textContent = message || '';
}

function validateBookingForm() {
  const name = document.getElementById('customer-name').value.trim();
  const email = document.getElementById('customer-email').value.trim();
  const phone = document.getElementById('customer-phone').value.trim();
  const idNumber = document.getElementById('customer-id-number').value.trim();
  const notes = document.getElementById('customer-notes').value.trim();

  let valid = true;

  if (name.length < 3 || !name.includes(' ')) {
    setFieldError('customer-name', 'err-customer-name', 'Vui lòng nhập đầy đủ họ và tên (tối thiểu 2 từ).');
    valid = false;
  } else {
    setFieldError('customer-name', 'err-customer-name', '');
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    setFieldError('customer-email', 'err-customer-email', 'Email không hợp lệ. Vui lòng nhập đúng định dạng email.');
    valid = false;
  } else {
    setFieldError('customer-email', 'err-customer-email', '');
  }

  const phoneClean = phone.replace(/[\s.-]/g, '');
  if (!/^(0|\+84)[0-9]{9}$/.test(phoneClean)) {
    setFieldError('customer-phone', 'err-customer-phone', 'Số điện thoại không hợp lệ (VD: 0912345678).');
    valid = false;
  } else {
    setFieldError('customer-phone', 'err-customer-phone', '');
  }

  if (idNumber.length < 8) {
    setFieldError('customer-id-number', 'err-customer-id-number', 'Vui lòng nhập số CCCD hoặc Hộ chiếu hợp lệ (tối thiểu 8 ký tự).');
    valid = false;
  } else {
    setFieldError('customer-id-number', 'err-customer-id-number', '');
  }

  return valid ? { name, email, phone: phoneClean, idNumber, notes } : null;
}

function openSuccessModal({ bookingCode, emailResult }) {
  const modal = document.getElementById('booking-success-modal');
  document.getElementById('modal-booking-code').textContent = bookingCode;

  const statusBanner = document.getElementById('modal-email-status-banner');
  if (emailResult.status === 'sent') {
    statusBanner.innerHTML = `
      <div style="background: var(--color-success-soft); border: 1px solid var(--color-success-border); color: var(--color-success); padding: 12px 14px; border-radius: 10px; font-size: 0.88rem; font-weight: 600;">
        ✓ Email xác nhận đã được gửi thành công từ <strong>${escapeHTML(emailResult.from)}</strong> tới <strong>${escapeHTML(emailResult.to)}</strong>!
      </div>
    `;
  } else if (emailResult.status === 'simulated') {
    statusBanner.innerHTML = `
      <div style="background: var(--color-info-soft); border: 1px solid #bfdbfe; color: #1e40af; padding: 12px 14px; border-radius: 10px; font-size: 0.85rem;">
        <strong>✉ Email xác nhận đã tạo (Chế độ Xem trước EmailJS):</strong><br/>
        Từ <strong>${escapeHTML(emailResult.from)}</strong> → Đến <strong>${escapeHTML(emailResult.to)}</strong>.<br/>
        <span style="font-size: 0.78rem;">Để gửi Gmail thực tế không cần backend, hãy điền 3 khóa EmailJS vào <code>js/email-config.js</code> theo hướng dẫn trong <code>ARCHITECTURE.md</code>.</span>
      </div>
    `;
  } else {
    statusBanner.innerHTML = `
      <div style="background: var(--color-warning-soft); border: 1px solid var(--color-accent-gold-border); color: #92400e; padding: 12px 14px; border-radius: 10px; font-size: 0.85rem;">
        Đơn đăng ký đã lưu thành công, nhưng gửi email qua EmailJS gặp lỗi (${escapeHTML(emailResult.error)}). Dưới đây là bản sao nội dung email xác nhận:
      </div>
    `;
  }

  document.getElementById('modal-email-preview').innerHTML = `
    <div class="email-preview-box__row"><strong>Từ (From):</strong> ${escapeHTML(emailResult.from)}</div>
    <div class="email-preview-box__row"><strong>Đến (To):</strong> ${escapeHTML(emailResult.to)}</div>
    <div class="email-preview-box__row"><strong>Tiêu đề (Subject):</strong> ${escapeHTML(emailResult.subject)}</div>
    <div class="email-preview-box__body">${escapeHTML(emailResult.bodyPreview)}</div>
  `;

  modal.classList.remove('hidden');
}

function bindEvents() {
  document.getElementById('clear-cart-btn')?.addEventListener('click', async () => {
    if (currentCartRows.length === 0) return;
    try {
      await clearCartItems();
      showToast({
        title: 'Đã xóa toàn bộ giỏ hàng',
        message: 'Tất cả chuyến bay và tour trong giỏ hàng đã được dọn sạch.',
        type: 'info',
      });
      renderCart();
    } catch (err) {
      showToast({ title: 'Lỗi xóa giỏ hàng', message: err.message, type: 'error' });
    }
  });

  document.getElementById('close-success-modal-btn')?.addEventListener('click', () => {
    document.getElementById('booking-success-modal').classList.add('hidden');
  });

  document.getElementById('export-db-btn')?.addEventListener('click', () => {
    exportDatabaseFile('vietjet.db');
    showToast({
      title: 'Đã xuất file vietjet.db',
      message: 'Mở file vietjet.db vừa tải bằng phần mềm SQLite để xem dữ liệu mới nhất.',
      type: 'info',
    });
  });

  document.getElementById('modal-export-db-btn')?.addEventListener('click', () => {
    exportDatabaseFile('vietjet.db');
    showToast({
      title: 'Đã tải file vietjet.db',
      message: 'Bạn có thể mở ngay bằng phần mềm SQLite để kiểm tra bảng bookings và booking_items.',
      type: 'success',
    });
  });

  document.getElementById('link-local-db-btn')?.addEventListener('click', async () => {
    try {
      const fileName = await linkLocalDatabaseFile();
      const statusEl = document.getElementById('db-sync-status');
      if (statusEl) {
        statusEl.innerHTML = `<strong style="color: var(--color-success);">✓ Đã liên kết file ${escapeHTML(fileName)}</strong> — mọi thao tác thêm giỏ hàng & đăng ký sẽ tự động ghi thẳng vào file này!`;
      }
      showToast({
        title: 'Đã liên kết file SQLite!',
        message: `Mọi đơn hàng mới sẽ tự động ghi trực tiếp xuống ${fileName}.`,
        type: 'success',
      });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showToast({
        title: 'Không thể liên kết file',
        message: err.message,
        type: 'error',
      });
    }
  });

  document.getElementById('booking-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (currentCartRows.length === 0) return;

    const formData = validateBookingForm();
    if (!formData) {
      showToast({
        title: 'Thông tin chưa đầy đủ',
        message: 'Vui lòng kiểm tra lại các trường thông tin cá nhân được đánh dấu đỏ.',
        type: 'error',
      });
      return;
    }

    const submitBtn = document.getElementById('submit-booking-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang xử lý & gửi email xác nhận...';

    try {
      const bookingCode = generateBookingCode();
      const totalAmount = currentCartRows.reduce(
        (sum, r) => sum + Number(r.quantity) * Number(r.unit_price),
        0
      );

      const snapshotItems = currentCartRows.map((row) => ({
        item_type: row.item_type,
        item_id: row.item_id,
        title_snapshot: getRowTitle(row),
        fare_class: row.fare_class,
        quantity: Number(row.quantity),
        unit_price: Number(row.unit_price),
      }));

      // 1. Insert booking + booking_items directly into Supabase Online (and mirror locally)
      const bookingId = await createBookingOrder({
        bookingCode,
        customerName: formData.name,
        customerEmail: formData.email,
        customerPhone: formData.phone,
        customerIdNumber: formData.idNumber,
        notes: formData.notes,
        totalAmount,
        items: snapshotItems,
      });

      // 2. Dispatch EmailJS confirmation email from nvhai061993@gmail.com -> customer email
      const emailResult = await sendBookingConfirmationEmail({
        bookingCode,
        customerName: formData.name,
        customerEmail: formData.email,
        customerPhone: formData.phone,
        customerIdNumber: formData.idNumber,
        notes: formData.notes,
        items: snapshotItems,
        totalAmount,
      });

      // 3. Update email_status & clear cart_items on Supabase + local mirror
      await updateBookingEmailStatus(bookingId, emailResult.status);
      await clearCartItems();

      document.getElementById('booking-form').reset();
      renderCart();
      openSuccessModal({ bookingCode, emailResult });
    } catch (err) {
      console.error(err);
      showToast({
        title: 'Lỗi khi đăng ký',
        message: err.message,
        type: 'error',
      });
    } finally {
      submitBtn.textContent = 'Đăng ký ngay';
      submitBtn.disabled = currentCartRows.length === 0;
    }
  });
}

async function init() {
  renderHeader('cart');
  renderFooter();
  bindEvents();

  try {
    await initDB();
    const statusEl = document.getElementById('db-sync-status');
    const linkBtn = document.getElementById('link-local-db-btn');
    if (isSupabaseOnline()) {
      const localNote = isLocalSyncServerActive()
        ? ` + sao lưu local <code>${escapeHTML(getLocalSyncDbPath())}</code>`
        : '';
      if (statusEl) {
        statusEl.innerHTML = `<strong style="color: var(--color-success);">☁ Đang đồng bộ trực tuyến Supabase</strong> (<code>${escapeHTML(getSupabaseUrl().replace('https://', ''))}</code>)${localNote} — mỗi đơn đăng ký được lưu ngay lên cơ sở dữ liệu online!`;
      }
      if (linkBtn) linkBtn.classList.add('hidden');
    } else if (isLocalSyncServerActive()) {
      if (statusEl) {
        statusEl.innerHTML = `<strong style="color: var(--color-success);">✓ Đang tự động ghi trực tiếp xuống</strong> <code>${escapeHTML(getLocalSyncDbPath())}</code> — mỗi đơn đăng ký được lưu ngay vào file SQLite!`;
      }
      if (linkBtn) linkBtn.classList.add('hidden');
    }
    renderCart();
  } catch (err) {
    console.error(err);
    showToast({
      title: 'Lỗi tải giỏ hàng',
      message: err.message,
      type: 'error',
    });
  }
}

init();
