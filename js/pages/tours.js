/* ==========================================================================
   Vietjet Travel — Tours Listing & SQLite Filtering (tours.html)
   ========================================================================== */

import { initDB, queryAll } from '../db.js';
import { renderHeader, renderFooter, updateCartBadge, showToast } from '../layout.js';
import {
  escapeHTML,
  formatDateVN,
  formatDuration,
  formatVND,
  getQueryParams,
  getTimeSlotSQL,
  parseJSONSafe,
  sanitizeSafeUrl,
} from '../utils.js';

const state = {
  sort: 'price_asc',
  airlines: [],
  timeSlots: [],
  highlightId: null,
};

function renderAirlineFilters() {
  const container = document.getElementById('tour-filter-airlines');
  const airlines = queryAll('SELECT * FROM airlines ORDER BY id ASC');
  container.innerHTML = airlines
    .map(
      (a) => `
      <label class="filter-option">
        <input type="checkbox" name="tourAirlineFilter" value="${escapeHTML(a.code)}" />
        <span>${escapeHTML(a.name)}</span>
      </label>
    `
    )
    .join('');
}

function readFiltersFromDOM() {
  state.sort = document.querySelector('input[name="tourPriceSort"]:checked')?.value || 'price_asc';
  state.airlines = [...document.querySelectorAll('input[name="tourAirlineFilter"]:checked')].map((el) => el.value);
  state.timeSlots = [...document.querySelectorAll('input[name="tourTimeSlot"]:checked')].map((el) => el.value);
}

function resetTourFilters() {
  const defaultSort = document.querySelector('input[name="tourPriceSort"][value="price_asc"]');
  if (defaultSort) defaultSort.checked = true;
  document
    .querySelectorAll('#tours-filter-sidebar input[type="checkbox"]')
    .forEach((cb) => (cb.checked = false));
  state.highlightId = null;
  window.history.replaceState({}, '', 'tours.html');
  readFiltersFromDOM();
  queryAndRenderTours();
}

function queryAndRenderTours(shouldScrollHighlight = false) {
  const listEl = document.getElementById('tours-list');
  const countEl = document.getElementById('tours-count-text');

  const conditions = ['1 = 1'];
  const params = [];

  if (state.airlines.length > 0) {
    const ph = state.airlines.map(() => '?').join(', ');
    conditions.push(`a.code IN (${ph})`);
    params.push(...state.airlines);
  }

  if (state.timeSlots.length > 0) {
    const timeSQL = getTimeSlotSQL('t.departure_time', state.timeSlots);
    if (timeSQL) conditions.push(timeSQL);
  }

  const orderDir = state.sort === 'price_desc' ? 'DESC' : 'ASC';

  const sql = `
    SELECT t.*, a.code AS airline_code, a.name AS airline_name, a.logo_url AS airline_logo
    FROM tours t
    JOIN airlines a ON t.airline_id = a.id
    WHERE ${conditions.join(' AND ')}
    ORDER BY t.price ${orderDir}, t.id ASC
  `;

  const tours = queryAll(sql, params);
  countEl.innerHTML = `Tìm thấy <strong>${tours.length}</strong> tour du lịch phù hợp`;

  if (tours.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">🗺</div>
        <h3 class="empty-state__title">Không tìm thấy tour du lịch phù hợp</h3>
        <p class="empty-state__desc">
          Thử chọn thêm hãng bay hoặc mở rộng khung giờ cất cánh để xem nhiều tour hấp dẫn hơn.
        </p>
        <button type="button" class="btn btn--primary" id="empty-tour-reset-btn">Đặt lại bộ lọc</button>
      </div>
    `;
    document.getElementById('empty-tour-reset-btn')?.addEventListener('click', resetTourFilters);
    return;
  }

  listEl.innerHTML = tours
    .map((t) => {
      const services = parseJSONSafe(t.services_json, []).slice(0, 4);
      const isHighlighted = state.highlightId && Number(state.highlightId) === Number(t.id);
      const detailUrl = `tour-detail.html?id=${t.id}`;

      return `
        <article
          class="tour-row-card ${isHighlighted ? 'is-highlighted' : ''}"
          id="tour-card-${t.id}"
          data-detail-url="${detailUrl}"
          tabindex="0"
          role="link"
        >
          <div class="tour-row-card__thumb">
            <img
              src="${escapeHTML(sanitizeSafeUrl(t.thumbnail_url, 'assets/images/tours/tour-phu-quoc.jpg'))}"
              alt="${escapeHTML(t.title)}"
              width="600"
              height="400"
              loading="lazy"
            />
            <span class="tour-card__duration-badge">🕒 ${escapeHTML(t.duration_text)}</span>
          </div>

          <div class="tour-row-card__content">
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span class="badge badge--neutral">🏢 ${escapeHTML(t.travel_agency)}</span>
              ${isHighlighted ? '<span class="badge badge--solid-red">★ Tour bạn vừa chọn</span>' : ''}
            </div>

            <h3 class="tour-row-card__title">${escapeHTML(t.title)}</h3>

            <div class="tour-row-card__flight-meta">
              <span class="tour-row-card__airline-mini">
                <img src="${escapeHTML(sanitizeSafeUrl(t.airline_logo, 'images/vietjet-logo.jpg'))}" alt="${escapeHTML(t.airline_name)}" />
                ${escapeHTML(t.airline_name)}
              </span>
              <span>📅 Khởi hành: <strong>${formatDateVN(t.departure_date)}</strong> lúc <strong>${escapeHTML(t.departure_time)}</strong></span>
              <span>⏱ Bay: <strong>${formatDuration(t.flight_duration_minutes)}</strong> (${escapeHTML(t.origin_code)} → ${escapeHTML(t.destination_code)})</span>
            </div>

            <div class="chip-list">
              ${services.map((s) => `<span class="chip">✓ ${escapeHTML(s)}</span>`).join('')}
            </div>
          </div>

          <div class="tour-row-card__price-col">
            <span class="flight-card__fare-label">Giá trọn gói / khách</span>
            <div class="flight-card__price">${formatVND(t.price)}</div>
            <span class="flight-card__subprice">✈ ${escapeHTML(t.aircraft_type)}</span>
            <a href="${detailUrl}" class="btn btn--primary btn--sm">Chọn tour →</a>
          </div>
        </article>
      `;
    })
    .join('');

  listEl.querySelectorAll('.tour-row-card').forEach((card) => {
    const go = () => {
      window.location.href = card.getAttribute('data-detail-url');
    };
    card.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      go();
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        go();
      }
    });
  });

  if (shouldScrollHighlight && state.highlightId) {
    const target = document.getElementById(`tour-card-${state.highlightId}`);
    if (target) {
      setTimeout(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  }
}

function bindEvents() {
  const sidebar = document.getElementById('tours-filter-sidebar');
  sidebar.addEventListener('change', () => {
    readFiltersFromDOM();
    queryAndRenderTours(false);
  });

  document.getElementById('reset-tour-filters')?.addEventListener('click', resetTourFilters);

  document.getElementById('mobile-tour-filter-btn')?.addEventListener('click', () => {
    sidebar.classList.toggle('is-open');
  });
}

async function init() {
  renderHeader('tours');
  renderFooter();

  const params = getQueryParams();
  const hl = params.get('highlight');
  if (hl) state.highlightId = Number(hl);

  try {
    await initDB();
    updateCartBadge();
    renderAirlineFilters();
    bindEvents();
    readFiltersFromDOM();
    queryAndRenderTours(true);
  } catch (err) {
    console.error(err);
    showToast({
      title: 'Lỗi tải tour du lịch',
      message: err.message,
      type: 'error',
    });
  }
}

init();
