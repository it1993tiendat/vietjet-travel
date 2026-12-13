/* ==========================================================================
   Vietjet Travel — Flight Detail & Economy / Business Selection
   ========================================================================== */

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

let currentFlight = null;
let selectedFare = 'economy';
let passengerQty = 1;

function getSelectedUnitPrice() {
  if (!currentFlight) return 0;
  return selectedFare === 'business' ? currentFlight.price_business : currentFlight.price_economy;
}

function updateSummaryBar() {
  const fareNameEl = document.getElementById('summary-fare-name');
  const qtyEl = document.getElementById('passenger-qty-val');
  const totalEl = document.getElementById('summary-total-price');

  if (fareNameEl) {
    fareNameEl.textContent = selectedFare === 'business' ? 'Hạng Thương Gia' : 'Hạng Phổ Thông';
  }
  if (qtyEl) qtyEl.textContent = String(passengerQty);
  if (totalEl) totalEl.textContent = formatVND(getSelectedUnitPrice() * passengerQty);

  document.querySelectorAll('.fare-card').forEach((card) => {
    const fare = card.getAttribute('data-fare');
    const isSelected = fare === selectedFare;
    card.classList.toggle('is-selected', isSelected);
    const btn = card.querySelector('.fare-select-btn');
    if (btn && !btn.disabled) {
      btn.textContent = isSelected ? '✓ Đang chọn hạng vé này' : `Chọn ${fare === 'business' ? 'Hạng Thương Gia' : 'Hạng Phổ Thông'}`;
      btn.className = `btn btn--full fare-card__btn fare-select-btn ${isSelected ? 'btn--primary' : 'btn--outline'}`;
    }
  });
}

function renderFlightDetail(f) {
  currentFlight = f;
  const container = document.getElementById('flight-detail-container');
  const heading = document.getElementById('flight-detail-heading');

  heading.textContent = `${f.origin_city} (${f.origin_code}) → ${f.destination_city} (${f.destination_code})`;

  const economyServices = parseJSONSafe(f.services_economy_json, []);
  const businessServices = parseJSONSafe(f.services_business_json, []);

  const businessAvailable = Number(f.has_business) === 1;
  if (!businessAvailable && selectedFare === 'business') {
    selectedFare = 'economy';
  }

  container.innerHTML = `
    <!-- Flight Overview Card -->
    <section class="flight-overview-card" aria-label="Thông tin chuyến bay">
      <div>
        <div class="flight-card__airline" style="margin-bottom: 20px;">
          <img
            src="${escapeHTML(sanitizeSafeUrl(f.airline_logo, 'images/vietjet-logo.jpg'))}"
            alt="${escapeHTML(f.airline_name)}"
            class="flight-card__logo"
            width="52"
            height="52"
          />
          <div>
            <div style="font-size: 1.15rem; font-weight: 800;">${escapeHTML(f.airline_name)}</div>
            <div class="text-muted" style="font-size: 0.88rem;">
              Số hiệu <strong>${escapeHTML(f.flight_number)}</strong> · Ngày bay <strong>${formatDateVN(f.departure_date)}</strong>
            </div>
          </div>
          <span class="badge ${f.trip_type === 'round-trip' ? 'badge--red' : 'badge--blue'}" style="margin-left: auto;">
            ${f.trip_type === 'round-trip' ? 'Vé khứ hồi' : 'Vé một chiều'}
          </span>
        </div>

        <div class="flight-route-row" style="margin-bottom: 18px;">
          <div class="flight-point">
            <div class="flight-point__time" style="font-size: 1.7rem;">${escapeHTML(f.departure_time)}</div>
            <div class="flight-point__code" style="font-size: 1rem;">${escapeHTML(f.origin_code)}</div>
            <div class="flight-point__city">${escapeHTML(f.origin_city)}</div>
          </div>

          <div class="flight-timeline">
            <span class="flight-timeline__duration">Thời gian bay: ${formatDuration(f.duration_minutes)}</span>
            <div class="flight-timeline__line"></div>
            <span class="flight-timeline__type ${f.is_direct ? '' : 'flight-timeline__type--stop'}">
              ${f.is_direct ? 'Bay thẳng không dừng' : f.is_multi_city ? 'Hành trình nhiều thành phố' : 'Quá cảnh 1 điểm'}
            </span>
          </div>

          <div class="flight-point flight-point--end">
            <div class="flight-point__time" style="font-size: 1.7rem;">${escapeHTML(f.arrival_time)}</div>
            <div class="flight-point__code" style="font-size: 1rem;">${escapeHTML(f.destination_code)}</div>
            <div class="flight-point__city">${escapeHTML(f.destination_city)}</div>
          </div>
        </div>

        <div class="flight-specs-grid">
          <div class="spec-pill">
            <span class="spec-pill__label">Hãng hàng không</span>
            <span class="spec-pill__value">${escapeHTML(f.airline_name)}</span>
          </div>
          <div class="spec-pill">
            <span class="spec-pill__label">Loại máy bay</span>
            <span class="spec-pill__value">✈ ${escapeHTML(f.aircraft_type)}</span>
          </div>
          <div class="spec-pill">
            <span class="spec-pill__label">Thời gian bay</span>
            <span class="spec-pill__value">⏱ ${formatDuration(f.duration_minutes)}</span>
          </div>
        </div>
      </div>

      <!-- Aircraft Visual Showcase -->
      <div class="aircraft-showcase">
        <img
          src="images/vietjet-may-bay.jpg"
          alt="Máy bay ${escapeHTML(f.aircraft_type)}"
          class="aircraft-showcase__img"
        />
        <div class="aircraft-showcase__caption">
          <span class="text-secondary">Tàu bay khai thác</span>
          <strong>${escapeHTML(f.aircraft_type)}</strong>
        </div>
      </div>
    </section>

    <!-- Fare Selection Section: Economy vs Business -->
    <section aria-labelledby="fare-select-heading">
      <h2 id="fare-select-heading" class="fare-section__title">Chọn Hạng Giá Vé</h2>
      <p class="text-secondary">
        So sánh quyền lợi giữa <strong>Hạng Phổ Thông</strong> và <strong>Hạng Thương Gia</strong> để chọn gói phù hợp nhất.
      </p>

      <div class="fare-grid">
        <!-- Economy Card -->
        <article class="fare-card" data-fare="economy" tabindex="0">
          <div class="fare-card__head">
            <div class="fare-card__top-row">
              <div>
                <span class="badge badge--neutral" style="margin-bottom: 6px;">Tiết kiệm & Linh hoạt</span>
                <h3 class="fare-card__name">Hạng Phổ Thông</h3>
              </div>
              <span class="fare-card__selected-tag">✓ Đã chọn</span>
            </div>
            <div class="fare-card__price-row">
              <span class="fare-card__price">${formatVND(f.price_economy)}</span>
              <span class="fare-card__unit">/ khách</span>
            </div>
          </div>

          <div class="fare-card__body">
            <ul class="fare-benefits">
              ${economyServices
                .map(
                  (item) => `
                  <li class="fare-benefit">
                    <span class="fare-benefit__icon fare-benefit__icon--yes">✓</span>
                    <span>${escapeHTML(item)}</span>
                  </li>
                `
                )
                .join('')}
              <li class="fare-benefit fare-benefit--excluded">
                <span class="fare-benefit__icon fare-benefit__icon--no">✕</span>
                <span>Phòng chờ Thương gia VIP</span>
              </li>
              <li class="fare-benefit fare-benefit--excluded">
                <span class="fare-benefit__icon fare-benefit__icon--no">✕</span>
                <span>Ưu tiên lên máy bay & quầy làm thủ tục riêng</span>
              </li>
            </ul>

            <button type="button" class="btn btn--primary btn--full fare-card__btn fare-select-btn" data-fare-btn="economy">
              Chọn Hạng Phổ Thông
            </button>
          </div>
        </article>

        <!-- Business Card -->
        <article class="fare-card fare-card--business" data-fare="business" tabindex="0" style="${businessAvailable ? '' : 'opacity: 0.6; cursor: not-allowed;'}">
          <div class="fare-card__head">
            <div class="fare-card__top-row">
              <div>
                <span class="badge badge--gold" style="margin-bottom: 6px;">★ Trải nghiệm Cao cấp</span>
                <h3 class="fare-card__name">Hạng Thương Gia</h3>
              </div>
              <span class="fare-card__selected-tag">✓ Đã chọn</span>
            </div>
            <div class="fare-card__price-row">
              <span class="fare-card__price">${businessAvailable ? formatVND(f.price_business) : 'Chưa mở bán'}</span>
              ${businessAvailable ? '<span class="fare-card__unit">/ khách</span>' : ''}
            </div>
          </div>

          <div class="fare-card__body">
            <ul class="fare-benefits">
              ${businessServices
                .map(
                  (item) => `
                  <li class="fare-benefit">
                    <span class="fare-benefit__icon fare-benefit__icon--yes">✓</span>
                    <span>${escapeHTML(item)}</span>
                  </li>
                `
                )
                .join('')}
            </ul>

            <button
              type="button"
              class="btn btn--outline btn--full fare-card__btn fare-select-btn"
              data-fare-btn="business"
              ${businessAvailable ? '' : 'disabled'}
            >
              ${businessAvailable ? 'Chọn Hạng Thương Gia' : 'Không áp dụng trên chuyến bay này'}
            </button>
          </div>
        </article>
      </div>
    </section>

    <!-- Add To Cart Sticky / Action Bar -->
    <section class="booking-bar" aria-label="Xác nhận lưu vào giỏ hàng">
      <div>
        <div class="text-muted" style="font-size: 0.82rem;">Hạng vé đang chọn</div>
        <div style="font-size: 1.05rem; font-weight: 800;" id="summary-fare-name">Hạng Phổ Thông</div>
      </div>

      <div style="display: flex; align-items: center; gap: 12px;">
        <span class="form-label">Số hành khách:</span>
        <div class="qty-control">
          <button type="button" id="qty-minus" aria-label="Giảm số hành khách">−</button>
          <span id="passenger-qty-val">1</span>
          <button type="button" id="qty-plus" aria-label="Tăng số hành khách">+</button>
        </div>
      </div>

      <div style="display: flex; align-items: center; gap: 20px; flex-wrap: wrap;">
        <div style="text-align: right;">
          <div class="text-muted" style="font-size: 0.8rem;">Tổng tạm tính</div>
          <div class="price-text" style="font-size: 1.45rem;" id="summary-total-price">${formatVND(f.price_economy)}</div>
        </div>
        <button type="button" id="add-flight-to-cart-btn" class="btn btn--primary btn--lg">
          🛒 Chọn chuyến bay (Lưu vào Giỏ Hàng)
        </button>
      </div>
    </section>
  `;

  // Bind fare card selection (mouse & keyboard)
  container.querySelectorAll('.fare-card').forEach((card) => {
    const fare = card.getAttribute('data-fare');
    if (fare === 'business' && !businessAvailable) return;
    const selectThisFare = () => {
      selectedFare = fare;
      updateSummaryBar();
    };
    card.addEventListener('click', selectThisFare);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectThisFare();
      }
    });
  });

  document.getElementById('qty-minus')?.addEventListener('click', () => {
    if (passengerQty > 1) {
      passengerQty -= 1;
      updateSummaryBar();
    }
  });

  document.getElementById('qty-plus')?.addEventListener('click', () => {
    if (passengerQty < 9) {
      passengerQty += 1;
      updateSummaryBar();
    }
  });

  document.getElementById('add-flight-to-cart-btn')?.addEventListener('click', async () => {
    try {
      const unitPrice = getSelectedUnitPrice();
      await addToCart({
        itemType: 'flight',
        itemId: f.id,
        fareClass: selectedFare,
        quantity: passengerQty,
        unitPrice,
      });
      updateCartBadge();
      showToast({
        title: 'Đã lưu chuyến bay vào Giỏ Hàng!',
        message: `${f.flight_number} (${f.origin_code} → ${f.destination_code}) · ${selectedFare === 'business' ? 'Hạng Thương Gia' : 'Hạng Phổ Thông'} × ${passengerQty}`,
        type: 'success',
        actionHref: 'cart.html',
        actionLabel: 'Đi tới Giỏ Hàng →',
      });
    } catch (err) {
      showToast({
        title: 'Không thể lưu vào giỏ hàng',
        message: err.message,
        type: 'error',
      });
    }
  });

  updateSummaryBar();
}

async function init() {
  renderHeader('flights');
  renderFooter();

  try {
    await initDB();
    updateCartBadge();

    const params = getQueryParams();
    const id = Number(params.get('id'));
    const presetFare = params.get('fare');
    if (presetFare === 'business') selectedFare = 'business';

    const flight = id
      ? queryOne(
          `SELECT f.*, a.code AS airline_code, a.name AS airline_name, a.logo_url AS airline_logo
           FROM flights f
           JOIN airlines a ON f.airline_id = a.id
           WHERE f.id = ?`,
          [id]
        )
      : queryOne(
          `SELECT f.*, a.code AS airline_code, a.name AS airline_name, a.logo_url AS airline_logo
           FROM flights f
           JOIN airlines a ON f.airline_id = a.id
           ORDER BY f.id ASC LIMIT 1`
        );

    if (!flight) {
      document.getElementById('flight-detail-container').innerHTML = `
        <div class="empty-state">
          <div class="empty-state__icon">✈</div>
          <h3 class="empty-state__title">Không tìm thấy chuyến bay</h3>
          <p class="empty-state__desc">Chuyến bay bạn chọn không tồn tại hoặc đã hết chỗ.</p>
          <a href="flights.html" class="btn btn--primary">Quay lại danh sách Chuyến bay</a>
        </div>
      `;
      return;
    }

    renderFlightDetail(flight);
  } catch (err) {
    console.error(err);
    showToast({
      title: 'Lỗi tải dữ liệu',
      message: err.message,
      type: 'error',
    });
  }
}

init();
