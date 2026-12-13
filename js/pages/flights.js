/* ==========================================================================
   Vietjet Travel — Flights Listing & Dynamic SQLite Filtering (flights.html)
   ========================================================================== */

import { initDB, queryAll } from '../db.js';
import { renderHeader, renderFooter, updateCartBadge, showToast } from '../layout.js';
import {
  AIRPORTS,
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
  from: '',
  to: '',
  depart: '',
  sort: 'price_asc',
  tripTypes: [],
  routeTypes: [],
  airlines: [],
  timeSlots: [],
  serviceClasses: [],
};

function populateMiniSearchAirports() {
  const fromEl = document.getElementById('mini-from');
  const toEl = document.getElementById('mini-to');
  const opts = AIRPORTS.map(
    (a) => `<option value="${a.code}">${escapeHTML(a.city)} (${a.code})</option>`
  ).join('');
  fromEl.innerHTML = `<option value="">Tất cả điểm đi</option>${opts}`;
  toEl.innerHTML = `<option value="">Tất cả điểm đến</option>${opts}`;
}

function renderAirlineCheckboxes() {
  const container = document.getElementById('filter-airlines-list');
  const airlines = queryAll('SELECT * FROM airlines ORDER BY id ASC');
  container.innerHTML = airlines
    .map(
      (a) => `
      <label class="filter-option">
        <input type="checkbox" name="airlineFilter" value="${escapeHTML(a.code)}" />
        <span>${escapeHTML(a.name)}</span>
      </label>
    `
    )
    .join('');
}

function hydrateStateFromURL() {
  const params = getQueryParams();
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const depart = params.get('depart') || '';
  const tripType = params.get('tripType') || '';
  const airline = params.get('airline') || '';

  state.from = from;
  state.to = to;
  state.depart = depart;

  document.getElementById('mini-from').value = from;
  document.getElementById('mini-to').value = to;
  document.getElementById('mini-depart').value = depart;

  if (tripType === 'round-trip' || tripType === 'one-way') {
    state.tripTypes = [tripType];
    const cb = document.querySelector(`input[name="tripTypeFilter"][value="${tripType}"]`);
    if (cb) cb.checked = true;
  }

  if (airline) {
    state.airlines = [airline];
    const cb = document.querySelector(`input[name="airlineFilter"][value="${CSS.escape(airline)}"]`);
    if (cb) cb.checked = true;
  }
}

function readFiltersFromDOM() {
  state.from = document.getElementById('mini-from').value;
  state.to = document.getElementById('mini-to').value;
  state.depart = document.getElementById('mini-depart').value;
  state.sort = document.querySelector('input[name="priceSort"]:checked')?.value || 'price_asc';
  state.tripTypes = [...document.querySelectorAll('input[name="tripTypeFilter"]:checked')].map((el) => el.value);
  state.routeTypes = [...document.querySelectorAll('input[name="routeTypeFilter"]:checked')].map((el) => el.value);
  state.airlines = [...document.querySelectorAll('input[name="airlineFilter"]:checked')].map((el) => el.value);
  state.timeSlots = [...document.querySelectorAll('input[name="timeSlot"]:checked')].map((el) => el.value);
  state.serviceClasses = [...document.querySelectorAll('input[name="serviceClass"]:checked')].map((el) => el.value);
}

function resetAllFilters() {
  document.getElementById('mini-from').value = '';
  document.getElementById('mini-to').value = '';
  document.getElementById('mini-depart').value = '';
  const defaultSort = document.querySelector('input[name="priceSort"][value="price_asc"]');
  if (defaultSort) defaultSort.checked = true;
  document
    .querySelectorAll('#flights-filter-sidebar input[type="checkbox"]')
    .forEach((cb) => (cb.checked = false));

  readFiltersFromDOM();
  window.history.replaceState({}, '', 'flights.html');
  queryAndRenderFlights();
}

function renderActiveChips() {
  const container = document.getElementById('active-filter-chips');
  const chips = [];
  if (state.from) chips.push(`Đi: ${state.from}`);
  if (state.to) chips.push(`Đến: ${state.to}`);
  if (state.depart) chips.push(`Từ ngày: ${formatDateVN(state.depart)}`);
  if (state.airlines.length) chips.push(`Hãng: ${state.airlines.join(', ')}`);
  if (state.serviceClasses.length) {
    chips.push(
      `Hạng: ${state.serviceClasses.map((c) => (c === 'business' ? 'Thương gia' : 'Phổ thông')).join(', ')}`
    );
  }

  container.innerHTML = chips.map((text) => `<span class="badge badge--red">${escapeHTML(text)}</span>`).join('');
}

function queryAndRenderFlights() {
  const listEl = document.getElementById('flights-list');
  const countEl = document.getElementById('flights-count-text');

  const conditions = ['1 = 1'];
  const params = [];

  if (state.from) {
    conditions.push('f.origin_code = ?');
    params.push(state.from);
  }
  if (state.to) {
    conditions.push('f.destination_code = ?');
    params.push(state.to);
  }
  if (state.depart) {
    conditions.push('f.departure_date >= ?');
    params.push(state.depart);
  }
  if (state.tripTypes.length > 0) {
    const ph = state.tripTypes.map(() => '?').join(', ');
    conditions.push(`f.trip_type IN (${ph})`);
    params.push(...state.tripTypes);
  }
  if (state.routeTypes.length > 0) {
    const routeClauses = [];
    if (state.routeTypes.includes('direct')) routeClauses.push('f.is_direct = 1');
    if (state.routeTypes.includes('multi-city')) routeClauses.push('f.is_multi_city = 1');
    if (routeClauses.length) conditions.push(`(${routeClauses.join(' OR ')})`);
  }
  if (state.airlines.length > 0) {
    const ph = state.airlines.map(() => '?').join(', ');
    conditions.push(`a.code IN (${ph})`);
    params.push(...state.airlines);
  }
  if (state.timeSlots.length > 0) {
    const timeSQL = getTimeSlotSQL('f.departure_time', state.timeSlots);
    if (timeSQL) conditions.push(timeSQL);
  }
  if (state.serviceClasses.length > 0) {
    const clsClauses = [];
    if (state.serviceClasses.includes('economy')) clsClauses.push('f.has_economy = 1');
    if (state.serviceClasses.includes('business')) clsClauses.push('f.has_business = 1');
    if (clsClauses.length) conditions.push(`(${clsClauses.join(' OR ')})`);
  }

  const showBusinessPrimary =
    state.serviceClasses.includes('business') && !state.serviceClasses.includes('economy');
  const priceCol = showBusinessPrimary ? 'f.price_business' : 'f.price_economy';
  const orderDir = state.sort === 'price_desc' ? 'DESC' : 'ASC';

  const sql = `
    SELECT f.*, a.code AS airline_code, a.name AS airline_name, a.logo_url AS airline_logo
    FROM flights f
    JOIN airlines a ON f.airline_id = a.id
    WHERE ${conditions.join(' AND ')}
    ORDER BY ${priceCol} ${orderDir}, f.departure_date ASC, f.departure_time ASC
  `;

  const flights = queryAll(sql, params);
  renderActiveChips();

  countEl.innerHTML = `Tìm thấy <strong>${flights.length}</strong> chuyến bay phù hợp`;

  if (flights.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">✈</div>
        <h3 class="empty-state__title">Không tìm thấy chuyến bay phù hợp</h3>
        <p class="empty-state__desc">
          Không có chuyến bay nào khớp với tất cả tiêu chí lọc hiện tại. Hãy thử mở rộng ngày bay hoặc đặt lại bộ lọc.
        </p>
        <button type="button" class="btn btn--primary" id="empty-reset-btn">Đặt lại bộ lọc</button>
      </div>
    `;
    document.getElementById('empty-reset-btn')?.addEventListener('click', resetAllFilters);
    return;
  }

  listEl.innerHTML = flights
    .map((f) => {
      const displayPrice = showBusinessPrimary ? f.price_business : f.price_economy;
      const fareLabel = showBusinessPrimary ? 'Hạng Thương gia' : 'Hạng Phổ thông';
      const services = parseJSONSafe(
        showBusinessPrimary ? f.services_business_json : f.services_economy_json,
        []
      ).slice(0, 3);
      const detailUrl = `flight-detail.html?id=${f.id}${showBusinessPrimary ? '&fare=business' : ''}`;

      return `
        <article class="flight-card" data-detail-url="${detailUrl}" tabindex="0" role="link">
          <div class="flight-card__airline">
            <img
              src="${escapeHTML(sanitizeSafeUrl(f.airline_logo, 'images/vietjet-logo.jpg'))}"
              alt="${escapeHTML(f.airline_name)}"
              class="flight-card__logo"
              width="46"
              height="46"
            />
            <div>
              <div class="flight-card__airline-name">${escapeHTML(f.airline_name)}</div>
              <div class="flight-card__number">${escapeHTML(f.flight_number)} · ${escapeHTML(f.aircraft_type)}</div>
            </div>
          </div>

          <div class="flight-card__route">
            <div class="flight-route-row">
              <div class="flight-point">
                <div class="flight-point__time">${escapeHTML(f.departure_time)}</div>
                <div class="flight-point__code">${escapeHTML(f.origin_code)}</div>
                <div class="flight-point__city">${escapeHTML(f.origin_city)}</div>
              </div>

              <div class="flight-timeline">
                <span class="flight-timeline__duration">${formatDuration(f.duration_minutes)}</span>
                <div class="flight-timeline__line"></div>
                <span class="flight-timeline__type ${f.is_direct ? '' : 'flight-timeline__type--stop'}">
                  ${f.is_direct ? 'Bay thẳng' : f.is_multi_city ? 'Nhiều thành phố' : '1 điểm dừng'}
                </span>
              </div>

              <div class="flight-point flight-point--end">
                <div class="flight-point__time">${escapeHTML(f.arrival_time)}</div>
                <div class="flight-point__code">${escapeHTML(f.destination_code)}</div>
                <div class="flight-point__city">${escapeHTML(f.destination_city)}</div>
              </div>
            </div>

            <div class="flight-card__meta">
              <span class="badge badge--neutral">📅 Ngày bay: ${formatDateVN(f.departure_date)}</span>
              <span class="badge ${f.trip_type === 'round-trip' ? 'badge--red' : 'badge--blue'}">
                ${f.trip_type === 'round-trip' ? 'Khứ hồi' : 'Một chiều'}
              </span>
              ${f.is_multi_city ? '<span class="badge badge--gold">Nhiều thành phố</span>' : ''}
            </div>

            <div class="chip-list">
              ${services.map((s) => `<span class="chip">✓ ${escapeHTML(s)}</span>`).join('')}
            </div>
          </div>

          <div class="flight-card__price-col">
            <span class="flight-card__fare-label">${fareLabel}</span>
            <div class="flight-card__price">${formatVND(displayPrice)}</div>
            ${
              !showBusinessPrimary && f.has_business
                ? `<span class="flight-card__subprice">Thương gia từ ${formatVND(f.price_business)}</span>`
                : ''
            }
            <a href="${detailUrl}" class="btn btn--primary btn--sm">Chọn chuyến bay</a>
          </div>
        </article>
      `;
    })
    .join('');

  listEl.querySelectorAll('.flight-card').forEach((card) => {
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
}

function bindEvents() {
  const sidebar = document.getElementById('flights-filter-sidebar');
  sidebar.addEventListener('change', () => {
    readFiltersFromDOM();
    queryAndRenderFlights();
  });

  document.getElementById('flights-mini-search')?.addEventListener('submit', (e) => {
    e.preventDefault();
    readFiltersFromDOM();
    queryAndRenderFlights();
  });

  document.getElementById('reset-flight-filters')?.addEventListener('click', resetAllFilters);

  document.getElementById('mobile-filter-btn')?.addEventListener('click', () => {
    sidebar.classList.toggle('is-open');
  });
}

async function init() {
  renderHeader('flights');
  renderFooter();
  populateMiniSearchAirports();

  try {
    await initDB();
    updateCartBadge();
    renderAirlineCheckboxes();
    hydrateStateFromURL();
    bindEvents();
    readFiltersFromDOM();
    queryAndRenderFlights();
  } catch (err) {
    console.error(err);
    showToast({
      title: 'Lỗi tải chuyến bay',
      message: err.message,
      type: 'error',
    });
  }
}

init();
