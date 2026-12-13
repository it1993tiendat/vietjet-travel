/* ==========================================================================
   Vietjet Travel — Customer Account Portal (account.html)
   My Bookings History, Profile Management, Password Update
   ========================================================================== */

import {
  customerSignOut,
  customerUpdatePassword,
  customerUpdateProfile,
  customerVerifySession,
  fetchCustomerBookings,
} from '../customer-auth.js';
import { initDB } from '../db.js';
import { renderHeader, renderFooter, updateCartBadge, showToast } from '../layout.js';
import { escapeHTML, formatVND } from '../utils.js';

let currentCustomer = null;

function getInitials(name, email) {
  const source = (name || email || 'KH').trim();
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatBookingTime(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return escapeHTML(String(isoStr));
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return escapeHTML(String(isoStr));
  }
}

function renderCustomerIdentity(user) {
  currentCustomer = user;
  const displayName = user.full_name || user.email.split('@')[0];
  document.getElementById('account-avatar').textContent = getInitials(user.full_name, user.email);
  document.getElementById('account-display-name').textContent = `Xin chào, ${displayName}`;
  document.getElementById('account-display-email').textContent = user.email;

  document.getElementById('prof-email').value = user.email || '';
  document.getElementById('prof-fullname').value = user.full_name || '';
  document.getElementById('prof-phone').value = user.phone || '';
  document.getElementById('prof-id-number').value = user.id_number || '';
}

function switchAccountTab(tabName) {
  document.querySelectorAll('[data-account-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-account-tab') === tabName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  ['bookings', 'profile', 'security'].forEach((name) => {
    document.getElementById(`account-panel-${name}`)?.classList.toggle('hidden', name !== tabName);
  });
}

async function loadMyBookings() {
  const container = document.getElementById('my-bookings-list');
  const countBadge = document.getElementById('my-bookings-count');

  try {
    const bookings = await fetchCustomerBookings();
    if (countBadge) countBadge.textContent = String(bookings.length);

    if (bookings.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__icon">🎫</div>
          <h3 class="empty-state__title">Bạn chưa có đơn đặt chỗ nào</h3>
          <p class="empty-state__desc">
            Khi bạn đặt vé máy bay hoặc tour du lịch trong lúc đang đăng nhập, toàn bộ hành trình sẽ tự động lưu tại đây để dễ dàng tra cứu.
          </p>
          <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
            <a href="flights.html" class="btn btn--primary">Tìm chuyến bay</a>
            <a href="tours.html" class="btn btn--outline">Khám phá Tour du lịch</a>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = bookings
      .map((b) => {
        const items = Array.isArray(b.booking_items) ? b.booking_items : [];
        const itemsHtml = items
          .map((it) => {
            const isFlight = it.item_type === 'flight';
            const fareTag = isFlight
              ? `<span class="badge ${it.fare_class === 'business' ? 'badge--gold' : 'badge--neutral'}">${it.fare_class === 'business' ? 'Thương Gia' : 'Phổ Thông'}</span>`
              : '';
            return `
              <div class="my-booking-item">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <span class="badge ${isFlight ? 'badge--red' : 'badge--blue'}">${isFlight ? '✈ Chuyến bay' : '🗺 Tour'}</span>
                  ${fareTag}
                  <strong>${escapeHTML(it.title_snapshot)}</strong>
                </div>
                <div class="my-booking-item__price">
                  <span class="text-muted">SL: ${Number(it.quantity)} × ${formatVND(it.unit_price)}</span>
                  <strong>${formatVND(Number(it.quantity) * Number(it.unit_price))}</strong>
                </div>
              </div>
            `;
          })
          .join('');

        return `
          <article class="my-booking-card">
            <div class="my-booking-card__head">
              <div>
                <div class="my-booking-card__code">Mã đặt chỗ: <strong>${escapeHTML(b.booking_code)}</strong></div>
                <div class="text-muted" style="font-size: 0.82rem;">Đặt lúc ${formatBookingTime(b.created_at)}</div>
              </div>
              <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                <span class="badge badge--green">✓ Đã xác nhận</span>
                <div class="price-text" style="font-size: 1.2rem;">${formatVND(b.total_amount)}</div>
              </div>
            </div>

            <div class="my-booking-card__body">
              ${itemsHtml}
            </div>

            <div class="my-booking-card__foot">
              <span>Hành khách: <strong>${escapeHTML(b.customer_name)}</strong> · ${escapeHTML(b.customer_phone)} · CCCD/HC: ${escapeHTML(b.customer_id_number)}</span>
              ${b.notes ? `<span class="text-muted">Ghi chú: ${escapeHTML(b.notes)}</span>` : ''}
            </div>
          </article>
        `;
      })
      .join('');
  } catch (err) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">⚠</div>
        <h3 class="empty-state__title">Không thể tải lịch sử đặt chỗ</h3>
        <p class="empty-state__desc">${escapeHTML(err.message)}</p>
      </div>
    `;
  }
}

function bindEvents() {
  document.querySelectorAll('[data-account-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchAccountTab(btn.getAttribute('data-account-tab')));
  });

  document.getElementById('customer-logout-btn')?.addEventListener('click', async () => {
    await customerSignOut();
    showToast({
      title: 'Đã đăng xuất',
      message: 'Hẹn gặp lại bạn trên những chuyến bay tiếp theo!',
      type: 'info',
    });
    setTimeout(() => {
      window.location.href = 'index.html';
    }, 350);
  });

  // Update Profile Form
  document.getElementById('customer-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = document.getElementById('prof-fullname').value.replace(/\s+/g, ' ').trim();
    const phone = document.getElementById('prof-phone').value.trim().replace(/[\s.-]/g, '');
    const idNumber = document.getElementById('prof-id-number').value.trim();
    const errEl = document.getElementById('profile-error-msg');
    const saveBtn = document.getElementById('save-profile-btn');

    errEl.textContent = '';
    if (fullName.length < 3 || !fullName.includes(' ')) {
      errEl.textContent = 'Vui lòng nhập đầy đủ họ và tên (tối thiểu 2 từ).';
      return;
    }
    if (!/^(0|\+84)[0-9]{8,10}$/.test(phone)) {
      errEl.textContent = 'Số điện thoại không hợp lệ (VD: 0912345678).';
      return;
    }
    if (idNumber && !/^[A-Za-z0-9]{6,20}$/.test(idNumber)) {
      errEl.textContent = 'Số CCCD / Hộ chiếu phải gồm 6–20 ký tự chữ hoặc số.';
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Đang lưu...';

    try {
      const updated = await customerUpdateProfile({ fullName, phone, idNumber });
      renderCustomerIdentity(updated);
      renderHeader('account');
      updateCartBadge();
      showToast({
        title: 'Đã cập nhật thông tin!',
        message: 'Hồ sơ thành viên của bạn đã được lưu.',
        type: 'success',
      });
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Lưu thay đổi';
    }
  });

  // Change Password Form
  document.getElementById('customer-password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pass1 = document.getElementById('cust-new-pass').value;
    const pass2 = document.getElementById('cust-confirm-pass').value;
    const errEl = document.getElementById('cust-pass-error');
    const saveBtn = document.getElementById('save-cust-pass-btn');

    errEl.textContent = '';
    if (pass1.length < 8) {
      errEl.textContent = 'Mật khẩu mới phải có tối thiểu 8 ký tự.';
      return;
    }
    if (pass1 !== pass2) {
      errEl.textContent = 'Mật khẩu nhập lại không khớp.';
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Đang cập nhật...';

    try {
      await customerUpdatePassword(pass1);
      e.target.reset();
      showToast({
        title: 'Đổi mật khẩu thành công!',
        message: 'Mật khẩu mới đã có hiệu lực ngay lập tức.',
        type: 'success',
      });
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Cập nhật mật khẩu';
    }
  });
}

async function init() {
  renderHeader('account');
  renderFooter();
  bindEvents();

  initDB()
    .then(() => updateCartBadge())
    .catch(() => {});

  const user = await customerVerifySession();
  if (!user) {
    window.location.href = 'login.html?redirect=account.html';
    return;
  }

  renderCustomerIdentity(user);
  renderHeader('account');
  updateCartBadge();
  await loadMyBookings();
}

init();
