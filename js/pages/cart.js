/* ==========================================================================
   Vietjet Travel — Cart & Booking Checkout
   ========================================================================== */

import {
  customerVerifySession,
  ensureCustomerAccessToken,
} from '../customer-auth.js';
import {
  clearCartItems,
  createBookingOrder,
  initDB,
  queryAll,
  removeCartItem,
  updateBookingEmailStatus,
  updateCartItemQty,
} from '../db.js';
import { sendBookingConfirmationEmail } from '../email-service.js';
import { renderHeader, renderFooter, updateCartBadge, showToast } from '../layout.js';
import { escapeHTML, formatDateVN, formatVND, sanitizeSafeUrl } from '../utils.js';

let currentCartRows = [];
let isSubmitting = false;
let signedInCustomer = null;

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

function isRowOrphaned(row) {
  return row.item_type === 'flight' ? !row.flight_number : !row.tour_title;
}

function getRowTitle(row) {
  if (row.item_type === 'flight') {
    if (!row.flight_number) return `Chuyến bay #${row.item_id} (không còn khả dụng)`;
    return `${row.f_airline_name} ${row.flight_number}: ${row.f_origin_city} (${row.f_origin}) → ${row.f_dest_city} (${row.f_dest})`;
  }
  return row.tour_title || `Tour du lịch #${row.item_id} (không còn khả dụng)`;
}

function renderCart() {
  currentCartRows = fetchCartRows();
  const container = document.getElementById('cart-items-container');
  const countEl = document.getElementById('cart-items-count');
  const summaryCountEl = document.getElementById('summary-item-count');
  const grandTotalEl = document.getElementById('summary-grand-total');
  const clearBtn = document.getElementById('clear-cart-btn');
  const submitBtn = document.getElementById('submit-booking-btn');

  const validRows = currentCartRows.filter((r) => !isRowOrphaned(r));
  const totalQty = validRows.reduce((sum, r) => sum + Number(r.quantity), 0);
  const grandTotal = validRows.reduce((sum, r) => sum + Number(r.quantity) * Number(r.unit_price), 0);

  countEl.textContent = String(currentCartRows.length);
  summaryCountEl.textContent = `${totalQty} vé/suất`;
  grandTotalEl.textContent = formatVND(grandTotal);
  updateCartBadge();

  if (currentCartRows.length === 0) {
    clearBtn.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đăng ký ngay';
    applyMemberCheckoutState(signedInCustomer);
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
  const hasTour = validRows.some((r) => r.item_type === 'tour');
  const tourBlockedByAuth = hasTour && !signedInCustomer;
  submitBtn.disabled = validRows.length === 0 || isSubmitting || tourBlockedByAuth;
  submitBtn.textContent = tourBlockedByAuth ? '🔒 Vui lòng đăng nhập để đặt Tour' : 'Đăng ký ngay';
  applyMemberCheckoutState(signedInCustomer);

  container.innerHTML = currentCartRows
    .map((row) => {
      const isFlight = row.item_type === 'flight';
      const orphaned = isRowOrphaned(row);
      const title = getRowTitle(row);
      const rawMedia = isFlight ? row.f_airline_logo : row.tour_thumb;
      const mediaSrc = sanitizeSafeUrl(rawMedia, 'images/vietjet-logo.jpg');
      const lineTotal = Number(row.quantity) * Number(row.unit_price);
      const maxQty = isFlight ? 9 : 15;

      const metaLine = orphaned
        ? `<span style="color: var(--color-primary); font-weight: 600;">Dịch vụ này đã bị xóa khỏi hệ thống — vui lòng bấm Xóa khỏi giỏ hàng.</span>`
        : isFlight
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
            ${
              orphaned
                ? ''
                : `<p class="cart-item__meta">Đơn giá: <strong>${formatVND(row.unit_price)}</strong> / khách</p>`
            }
          </div>
          <div class="cart-item__controls">
            <div class="price-text" style="font-size: 1.12rem;">${orphaned ? '—' : formatVND(lineTotal)}</div>
            ${
              orphaned
                ? ''
                : `<div class="qty-control">
                    <button type="button" class="cart-qty-minus" data-cart-id="${row.cart_id}" aria-label="Giảm số lượng">−</button>
                    <span>${row.quantity}</span>
                    <button type="button" class="cart-qty-plus" data-cart-id="${row.cart_id}" ${Number(row.quantity) >= maxQty ? 'disabled' : ''} aria-label="Tăng số lượng">+</button>
                  </div>`
            }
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
      if (btn.disabled) return;
      btn.disabled = true;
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
        btn.disabled = false;
        showToast({ title: 'Lỗi cập nhật giỏ hàng', message: err.message, type: 'error' });
      }
    });
  });

  container.querySelectorAll('.cart-qty-plus').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      const id = Number(btn.getAttribute('data-cart-id'));
      const item = currentCartRows.find((r) => Number(r.cart_id) === id);
      if (!item) return;
      try {
        await updateCartItemQty(id, Number(item.quantity) + 1);
        renderCart();
      } catch (err) {
        btn.disabled = false;
        showToast({ title: 'Giới hạn số lượng', message: err.message, type: 'error' });
      }
    });
  });

  container.querySelectorAll('.cart-remove-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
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
        btn.disabled = false;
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
  const name = document.getElementById('customer-name').value.replace(/\s+/g, ' ').trim();
  const email = document.getElementById('customer-email').value.trim();
  const phone = document.getElementById('customer-phone').value.trim();
  const idNumber = document.getElementById('customer-id-number').value.trim();
  const notes = document.getElementById('customer-notes').value.trim().slice(0, 500);

  let valid = true;

  if (name.length < 3 || !name.includes(' ') || name.length > 100) {
    setFieldError('customer-name', 'err-customer-name', 'Vui lòng nhập đầy đủ họ và tên (tối thiểu 2 từ, tối đa 100 ký tự).');
    valid = false;
  } else {
    setFieldError('customer-name', 'err-customer-name', '');
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email) || email.length > 150) {
    setFieldError('customer-email', 'err-customer-email', 'Email không hợp lệ. Vui lòng nhập đúng định dạng email.');
    valid = false;
  } else {
    setFieldError('customer-email', 'err-customer-email', '');
  }

  const phoneClean = phone.replace(/[\s.-]/g, '');
  if (!/^(0|\+84)[0-9]{8,10}$/.test(phoneClean)) {
    setFieldError('customer-phone', 'err-customer-phone', 'Số điện thoại không hợp lệ (VD: 0912345678).');
    valid = false;
  } else {
    setFieldError('customer-phone', 'err-customer-phone', '');
  }

  if (!/^[A-Za-z0-9]{6,20}$/.test(idNumber)) {
    setFieldError(
      'customer-id-number',
      'err-customer-id-number',
      'Số CCCD / Hộ chiếu chỉ gồm 6–20 ký tự chữ hoặc số (không khoảng trắng).'
    );
    valid = false;
  } else {
    setFieldError('customer-id-number', 'err-customer-id-number', '');
  }

  return valid ? { name, email, phone: phoneClean, idNumber, notes } : null;
}

function closeSuccessModal() {
  document.getElementById('booking-success-modal')?.classList.add('hidden');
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
      <div style="background: var(--color-success-soft); border: 1px solid var(--color-success-border); color: var(--color-success); padding: 12px 14px; border-radius: 10px; font-size: 0.86rem;">
        <strong>✓ Thông tin xác nhận đặt chỗ đã được tạo thành công!</strong><br/>
        Email xác nhận từ <strong>${escapeHTML(emailResult.from)}</strong> → <strong>${escapeHTML(emailResult.to)}</strong>. Vui lòng lưu lại mã đặt chỗ của bạn.
      </div>
    `;
  } else {
    statusBanner.innerHTML = `
      <div style="background: var(--color-warning-soft); border: 1px solid var(--color-accent-gold-border); color: #92400e; padding: 12px 14px; border-radius: 10px; font-size: 0.85rem;">
        Đơn đăng ký của bạn đã được ghi nhận thành công. Dưới đây là bản sao nội dung xác nhận đặt chỗ:
      </div>
    `;
  }

  document.getElementById('modal-email-preview').innerHTML = `
    <div class="email-preview-box__row"><strong>Từ (From):</strong> ${escapeHTML(emailResult.from)}</div>
    <div class="email-preview-box__row"><strong>Đến (To):</strong> ${escapeHTML(emailResult.to)}</div>
    <div class="email-preview-box__row"><strong>Tiêu đề (Subject):</strong> ${escapeHTML(emailResult.subject)}</div>
    <div class="email-preview-box__body">${escapeHTML(emailResult.bodyPreview)}</div>
  `;

  document.getElementById('modal-my-bookings-btn')?.classList.toggle('hidden', !signedInCustomer);
  modal.classList.remove('hidden');
}

function bindEvents() {
  document.getElementById('clear-cart-btn')?.addEventListener('click', async () => {
    if (currentCartRows.length === 0) return;
    if (!window.confirm('Bạn có chắc chắn muốn xóa toàn bộ chuyến bay và tour trong giỏ hàng?')) {
      return;
    }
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

  document.getElementById('close-success-modal-btn')?.addEventListener('click', closeSuccessModal);
  document.getElementById('booking-success-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'booking-success-modal') closeSuccessModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSuccessModal();
  });

  document.getElementById('booking-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const validRows = currentCartRows.filter((r) => !isRowOrphaned(r));
    if (validRows.length === 0) {
      showToast({
        title: 'Giỏ hàng không có dịch vụ khả dụng',
        message: 'Vui lòng xóa dịch vụ không khả dụng hoặc chọn chuyến bay / tour mới.',
        type: 'error',
      });
      return;
    }

    const hasTourInCart = validRows.some((r) => r.item_type === 'tour');
    if (hasTourInCart) {
      const liveCustomer = await customerVerifySession();
      if (!liveCustomer) {
        signedInCustomer = null;
        renderCart();
        showToast({
          title: 'Yêu cầu đăng nhập để đặt Tour',
          message: 'Giỏ hàng có Tour du lịch — vui lòng đăng nhập tài khoản khách hàng để hoàn tất.',
          type: 'error',
          actionHref: 'login.html?redirect=cart.html',
          actionLabel: 'Đăng nhập ngay →',
        });
        setTimeout(() => {
          window.location.href = 'login.html?redirect=cart.html';
        }, 900);
        return;
      }
      signedInCustomer = liveCustomer;
    }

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
    isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang xử lý đặt chỗ...';

    try {
      const snapshotItems = validRows.map((row) => ({
        item_type: row.item_type,
        item_id: row.item_id,
        title_snapshot: getRowTitle(row),
        fare_class: row.fare_class,
        quantity: Number(row.quantity),
        unit_price: Number(row.unit_price),
      }));

      // 1. Commit booking FIRST on server (attach verified customer token if signed in)
      const customerToken = signedInCustomer ? await ensureCustomerAccessToken() : null;
      const order = await createBookingOrder({
        customerName: formData.name,
        customerEmail: formData.email,
        customerPhone: formData.phone,
        customerIdNumber: formData.idNumber,
        notes: formData.notes,
        items: snapshotItems,
        customerToken,
      });

      // 2. Immediately clear local cart after DB commit so retries never double-book
      try {
        await clearCartItems();
      } catch (clearErr) {
        console.warn('Không thể dọn giỏ hàng sau khi tạo đơn:', clearErr);
      }

      // 3. Dispatch EmailJS confirmation email from it93tiendat@gmail.com using server-verified totals
      submitBtn.textContent = 'Đang gửi email xác nhận...';
      const emailResult = await sendBookingConfirmationEmail({
        bookingCode: order.bookingCode,
        customerName: formData.name,
        customerEmail: formData.email,
        customerPhone: formData.phone,
        customerIdNumber: formData.idNumber,
        notes: formData.notes,
        items: order.items,
        totalAmount: order.totalAmount,
      });

      // 4. Record final email delivery status via HMAC-verified receipt_token
      await updateBookingEmailStatus(order.id, emailResult.status, {
        bookingCode: order.bookingCode,
        receiptToken: order.receiptToken,
      }).catch((statusErr) => {
        console.warn('Không thể cập nhật trạng thái email:', statusErr);
      });

      document.getElementById('booking-form').reset();
      isSubmitting = false;
      renderCart();
      openSuccessModal({ bookingCode: order.bookingCode, emailResult });
    } catch (err) {
      console.error(err);
      showToast({
        title: 'Lỗi khi đăng ký',
        message: err.message,
        type: 'error',
      });
    } finally {
      isSubmitting = false;
      submitBtn.textContent = 'Đăng ký ngay';
      submitBtn.disabled = currentCartRows.filter((r) => !isRowOrphaned(r)).length === 0;
    }
  });
}

function applyMemberCheckoutState(customer) {
  signedInCustomer = customer;
  const banner = document.getElementById('member-checkout-banner');
  if (!banner) return;

  if (customer) {
    const nameInput = document.getElementById('customer-name');
    const emailInput = document.getElementById('customer-email');
    const phoneInput = document.getElementById('customer-phone');
    const idInput = document.getElementById('customer-id-number');

    if (nameInput && !nameInput.value && customer.full_name) nameInput.value = customer.full_name;
    if (emailInput && !emailInput.value && customer.email) emailInput.value = customer.email;
    if (phoneInput && !phoneInput.value && customer.phone) phoneInput.value = customer.phone;
    if (idInput && !idInput.value && customer.id_number) idInput.value = customer.id_number;

    banner.innerHTML = `
      <div class="member-autofill-banner">
        <span>✓ Đang đặt chỗ với tài khoản <strong>${escapeHTML(customer.full_name || customer.email)}</strong></span>
        <a href="account.html" style="color: var(--color-primary); font-weight: 700;">Tài khoản →</a>
      </div>
    `;
  } else {
    const hasTour = currentCartRows.some((r) => !isRowOrphaned(r) && r.item_type === 'tour');
    if (hasTour) {
      banner.innerHTML = `
        <div style="font-size: 0.86rem; color: var(--color-primary-hover); background: var(--color-primary-soft); border: 1.5px solid var(--color-primary-border); border-radius: var(--radius-sm); padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;">
          <div><strong>🔒 Bắt buộc đăng nhập để đặt Tour du lịch</strong></div>
          <div style="color: var(--color-text-secondary);">Giỏ hàng của bạn đang có Tour du lịch. Vui lòng đăng nhập hoặc tạo tài khoản khách hàng để hoàn tất đặt chỗ.</div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <a href="login.html?redirect=cart.html" class="btn btn--primary btn--sm">Đăng nhập ngay</a>
            <a href="login.html?mode=register&redirect=cart.html" class="btn btn--outline btn--sm">Tạo tài khoản mới</a>
          </div>
        </div>
      `;
    } else {
      banner.innerHTML = `
        <div style="font-size: 0.84rem; color: var(--color-text-secondary); background: var(--color-bg-muted); border: 1px solid var(--color-border); border-radius: var(--radius-sm); padding: 10px 12px;">
          Đã có tài khoản thành viên?
          <a href="login.html?redirect=cart.html" style="color: var(--color-primary); font-weight: 700;">Đăng nhập</a>
          để tự động điền thông tin &amp; lưu lịch sử đơn hàng.
        </div>
      `;
    }
  }
}

async function init() {
  renderHeader('cart');
  renderFooter();
  bindEvents();

  try {
    const [, customer] = await Promise.all([
      initDB(),
      customerVerifySession().catch(() => null),
    ]);
    applyMemberCheckoutState(customer);
    renderHeader('cart');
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
