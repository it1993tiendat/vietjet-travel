/* ==========================================================================
   Vietjet Travel — Tour Detail, Included Flight & Itinerary Timeline
   ========================================================================== */

import { customerVerifySession, getStoredCustomerUser } from '../customer-auth.js';
import { addToCart, initDB, queryOne } from '../db.js';
import { renderHeader, renderFooter, updateCartBadge, showToast } from '../layout.js';
import {
  escapeHTML,
  formatDateVN,
  formatDuration,
  formatVND,
  getQueryParams,
  parseJSONSafe,
  sanitizeSafeUrl,
} from '../utils.js';

let currentTour = null;
let guestQty = 1;

function updateTourTotal() {
  if (!currentTour) return;
  const qtyEl = document.getElementById('tour-qty-val');
  const totalEl = document.getElementById('tour-total-price');
  if (qtyEl) qtyEl.textContent = String(guestQty);
  if (totalEl) totalEl.textContent = formatVND(currentTour.price * guestQty);
}

function renderTourDetail(t) {
  currentTour = t;
  const container = document.getElementById('tour-detail-container');
  document.getElementById('tour-detail-heading').textContent = t.title;
  document.getElementById('tour-detail-subtitle').textContent =
    `${t.travel_agency} · ${t.duration_text} · Khởi hành ${formatDateVN(t.departure_date)}`;

  const services = parseJSONSafe(t.services_json, []);
  const itinerary = parseJSONSafe(t.itinerary_json, []);

  container.innerHTML = `
    <div class="tour-detail-layout">
      <!-- Left Main Info -->
      <div>
        <div class="tour-hero-img-wrap">
          <img
            src="${escapeHTML(sanitizeSafeUrl(t.thumbnail_url, 'assets/images/tours/tour-phu-quoc.jpg'))}"
            alt="${escapeHTML(t.title)}"
            width="600"
            height="400"
          />
        </div>

        <!-- Included Flight Info -->
        <section class="detail-section-card" aria-labelledby="tour-flight-heading">
          <h2 id="tour-flight-heading" class="detail-section-card__title">
            ✈ Thông Tin Chuyến Bay Đi Kèm
          </h2>

          <div class="tour-flight-box">
            <div>
              <div class="flight-card__airline" style="margin-bottom: 14px;">
                <img
                  src="${escapeHTML(sanitizeSafeUrl(t.airline_logo, 'images/vietjet-logo.jpg'))}"
                  alt="${escapeHTML(t.airline_name)}"
                  class="flight-card__logo"
                  width="44"
                  height="44"
                />
                <div>
                  <div style="font-weight: 800; font-size: 1.02rem;">${escapeHTML(t.airline_name)}</div>
                  <div class="text-muted" style="font-size: 0.84rem;">
                    Khởi hành ${formatDateVN(t.departure_date)} lúc ${escapeHTML(t.departure_time)}
                  </div>
                </div>
              </div>

              <div class="flight-specs-grid" style="margin-top: 0;">
                <div class="spec-pill">
                  <span class="spec-pill__label">Điểm đi</span>
                  <span class="spec-pill__value">${escapeHTML(t.origin_city)} (${escapeHTML(t.origin_code)})</span>
                </div>
                <div class="spec-pill">
                  <span class="spec-pill__label">Điểm đến</span>
                  <span class="spec-pill__value">${escapeHTML(t.destination_city)} (${escapeHTML(t.destination_code)})</span>
                </div>
                <div class="spec-pill">
                  <span class="spec-pill__label">Thời gian bay</span>
                  <span class="spec-pill__value">⏱ ${formatDuration(t.flight_duration_minutes)}</span>
                </div>
                <div class="spec-pill">
                  <span class="spec-pill__label">Hãng bay</span>
                  <span class="spec-pill__value">${escapeHTML(t.airline_name)}</span>
                </div>
                <div class="spec-pill spec-pill--wide">
                  <span class="spec-pill__label">Loại máy bay khai thác</span>
                  <span class="spec-pill__value">✈ ${escapeHTML(t.aircraft_type)}</span>
                </div>
              </div>
            </div>

            <div>
              <img
                src="images/vietjet-may-bay.jpg"
                alt="Máy bay ${escapeHTML(t.aircraft_type)}"
                class="tour-flight-box__plane-img"
              />
              <div class="text-muted" style="font-size: 0.78rem; text-align: center; margin-top: 6px;">
                Tàu bay ${escapeHTML(t.aircraft_type)}
              </div>
            </div>
          </div>
        </section>

        <!-- Itinerary Timeline -->
        <section class="detail-section-card" aria-labelledby="itinerary-heading">
          <h2 id="itinerary-heading" class="detail-section-card__title">
            🗓 Lịch Trình Chuyến Đi (${escapeHTML(t.duration_text)})
          </h2>

          <div class="itinerary-list">
            ${itinerary
              .map(
                (step) => `
                <article class="itinerary-item">
                  <span class="itinerary-item__dot">N${escapeHTML(step.day)}</span>
                  <button type="button" class="itinerary-item__trigger" aria-expanded="true">
                    <span>
                      <span class="itinerary-item__day-label">Ngày ${escapeHTML(step.day)}:</span>
                      ${escapeHTML(step.title)}
                    </span>
                    <span class="itinerary-chevron">▾</span>
                  </button>
                  <div class="itinerary-item__content">
                    ${escapeHTML(step.description)}
                  </div>
                </article>
              `
              )
              .join('')}
          </div>
        </section>

        <!-- Included Services -->
        <section class="detail-section-card" aria-labelledby="tour-services-heading">
          <h2 id="tour-services-heading" class="detail-section-card__title">
            ✓ Dịch Vụ Bao Gồm Trong Tour
          </h2>
          <ul class="fare-benefits">
            ${services
              .map(
                (srv) => `
                <li class="fare-benefit">
                  <span class="fare-benefit__icon fare-benefit__icon--yes">✓</span>
                  <span>${escapeHTML(srv)}</span>
                </li>
              `
              )
              .join('')}
          </ul>
        </section>
      </div>

      <!-- Right Sticky Booking Box -->
      <aside class="tour-booking-card" aria-label="Đặt tour du lịch">
        <div>
          <span class="badge badge--red" style="margin-bottom: 8px;">🏢 ${escapeHTML(t.travel_agency)}</span>
          <div class="text-muted" style="font-size: 0.84rem;">Giá tour trọn gói / khách</div>
          <div class="price-text" style="font-size: 1.85rem; margin-top: 2px;">${formatVND(t.price)}</div>
        </div>

        <div style="border-top: 1px solid var(--color-border); padding-top: 14px; display: flex; flex-direction: column; gap: 8px; font-size: 0.9rem;">
          <div style="display: flex; justify-content: space-between;">
            <span class="text-secondary">Thời lượng:</span>
            <strong>${escapeHTML(t.duration_text)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span class="text-secondary">Ngày khởi hành:</span>
            <strong>${formatDateVN(t.departure_date)} (${escapeHTML(t.departure_time)})</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span class="text-secondary">Chặng bay:</span>
            <strong>${escapeHTML(t.origin_code)} → ${escapeHTML(t.destination_code)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span class="text-secondary">Hãng bay:</span>
            <strong>${escapeHTML(t.airline_name)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span class="text-secondary">Máy bay:</span>
            <strong>${escapeHTML(t.aircraft_type)}</strong>
          </div>
        </div>

        <div style="border-top: 1px solid var(--color-border); padding-top: 14px; display: flex; align-items: center; justify-content: space-between;">
          <span class="form-label">Số lượng khách:</span>
          <div class="qty-control">
            <button type="button" id="tour-qty-minus" aria-label="Giảm số khách">−</button>
            <span id="tour-qty-val">1</span>
            <button type="button" id="tour-qty-plus" aria-label="Tăng số khách">+</button>
          </div>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; background: var(--color-primary-soft); padding: 12px 14px; border-radius: 10px;">
          <span style="font-weight: 700;">Tổng tạm tính:</span>
          <span class="price-text" style="font-size: 1.35rem;" id="tour-total-price">${formatVND(t.price)}</span>
        </div>

        <button type="button" id="add-tour-to-cart-btn" class="btn btn--primary btn--lg btn--full">
          ${getStoredCustomerUser() ? '🛒 Chọn tour (Lưu vào Giỏ Hàng)' : '🔒 Đăng nhập để đặt Tour'}
        </button>

        ${
          getStoredCustomerUser()
            ? ''
            : `<p class="text-muted" style="font-size: 0.8rem; text-align: center; margin: -6px 0 0;">
                 Quý khách cần <a href="login.html?redirect=${encodeURIComponent(`tour-detail.html?id=${t.id}`)}" style="color: var(--color-primary); font-weight: 700;">đăng nhập</a> hoặc <a href="login.html?mode=register&redirect=${encodeURIComponent(`tour-detail.html?id=${t.id}`)}" style="color: var(--color-primary); font-weight: 700;">tạo tài khoản</a> để đặt tour du lịch.
               </p>`
        }

        <a href="tours.html" class="btn btn--ghost btn--full">← Quay lại danh sách Tour</a>
      </aside>
    </div>
  `;

  // Toggle itinerary accordion
  container.querySelectorAll('.itinerary-item__trigger').forEach((btn) => {
    btn.addEventListener('click', () => {
      const parent = btn.closest('.itinerary-item');
      const collapsed = parent.classList.toggle('is-collapsed');
      btn.setAttribute('aria-expanded', String(!collapsed));
      const chevron = btn.querySelector('.itinerary-chevron');
      if (chevron) chevron.textContent = collapsed ? '▸' : '▾';
    });
  });

  document.getElementById('tour-qty-minus')?.addEventListener('click', () => {
    if (guestQty > 1) {
      guestQty -= 1;
      updateTourTotal();
    }
  });

  document.getElementById('tour-qty-plus')?.addEventListener('click', () => {
    if (guestQty < 15) {
      guestQty += 1;
      updateTourTotal();
    }
  });

  document.getElementById('add-tour-to-cart-btn')?.addEventListener('click', async () => {
    const verifiedUser = await customerVerifySession();
    if (!verifiedUser) {
      const returnUrl = `tour-detail.html?id=${t.id}`;
      showToast({
        title: 'Yêu cầu đăng nhập thành viên',
        message: 'Vui lòng đăng nhập tài khoản khách hàng trước khi đặt Tour du lịch.',
        type: 'info',
        actionHref: `login.html?redirect=${encodeURIComponent(returnUrl)}`,
        actionLabel: 'Đăng nhập ngay →',
      });
      setTimeout(() => {
        window.location.href = `login.html?redirect=${encodeURIComponent(returnUrl)}`;
      }, 900);
      return;
    }

    try {
      await addToCart({
        itemType: 'tour',
        itemId: t.id,
        fareClass: null,
        quantity: guestQty,
        unitPrice: t.price,
      });
      updateCartBadge();
      showToast({
        title: 'Đã lưu Tour vào Giỏ Hàng!',
        message: `${t.title} × ${guestQty} khách`,
        type: 'success',
        actionHref: 'cart.html',
        actionLabel: 'Đi tới Giỏ Hàng →',
      });
    } catch (err) {
      showToast({
        title: 'Không thể lưu tour',
        message: err.message,
        type: 'error',
      });
    }
  });
}

async function init() {
  renderHeader('tours');
  renderFooter();

  try {
    await Promise.all([
      initDB(),
      customerVerifySession().catch(() => null),
    ]);
    renderHeader('tours');
    updateCartBadge();

    const params = getQueryParams();
    const id = Number(params.get('id'));

    const tour = id
      ? queryOne(
          `SELECT t.*, a.code AS airline_code, a.name AS airline_name, a.logo_url AS airline_logo
           FROM tours t
           JOIN airlines a ON t.airline_id = a.id
           WHERE t.id = ?`,
          [id]
        )
      : queryOne(
          `SELECT t.*, a.code AS airline_code, a.name AS airline_name, a.logo_url AS airline_logo
           FROM tours t
           JOIN airlines a ON t.airline_id = a.id
           ORDER BY t.id ASC LIMIT 1`
        );

    if (!tour) {
      document.getElementById('tour-detail-container').innerHTML = `
        <div class="empty-state">
          <div class="empty-state__icon">🗺</div>
          <h3 class="empty-state__title">Không tìm thấy tour du lịch</h3>
          <p class="empty-state__desc">Tour bạn chọn không tồn tại trong hệ thống.</p>
          <a href="tours.html" class="btn btn--primary">Quay lại trang Tour</a>
        </div>
      `;
      return;
    }

    renderTourDetail(tour);
  } catch (err) {
    console.error(err);
    showToast({
      title: 'Lỗi tải chi tiết tour',
      message: err.message,
      type: 'error',
    });
  }
}

init();
