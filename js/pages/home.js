/* ==========================================================================
   Vietjet Travel — Homepage Logic (index.html)
   Flight search form, 8 featured tours (600x400), Airline logo strip
   ========================================================================== */

import { initDB, queryAll } from '../db.js';
import { renderHeader, renderFooter, updateCartBadge, showToast } from '../layout.js';
import { AIRPORTS, escapeHTML, formatVND, sanitizeSafeUrl } from '../utils.js';

function populateAirportSelects() {
  const fromSelect = document.getElementById('search-from');
  const toSelect = document.getElementById('search-to');
  if (!fromSelect || !toSelect) return;

  const defaultFromOpt = `<option value="">Tất cả điểm xuất phát</option>`;
  const defaultToOpt = `<option value="">Tất cả điểm đến</option>`;

  const optionsHtml = AIRPORTS.map(
    (a) => `<option value="${a.code}">${escapeHTML(a.city)} (${a.code})</option>`
  ).join('');

  fromSelect.innerHTML = defaultFromOpt + optionsHtml;
  toSelect.innerHTML = defaultToOpt + optionsHtml;

  fromSelect.value = 'SGN';
  toSelect.value = 'HAN';
}

function setupSearchForm() {
  const form = document.getElementById('home-flight-search-form');
  const fromSelect = document.getElementById('search-from');
  const toSelect = document.getElementById('search-to');
  const swapBtn = document.getElementById('swap-airports-btn');
  const departInput = document.getElementById('search-depart');
  const returnInput = document.getElementById('search-return');
  const returnGroup = document.getElementById('return-date-group');
  const tripRadios = document.querySelectorAll('input[name="tripType"]');

  const syncTripTypeUI = () => {
    const selected = document.querySelector('input[name="tripType"]:checked')?.value || 'round-trip';
    if (selected === 'one-way') {
      returnInput.disabled = true;
      returnGroup.style.opacity = '0.55';
    } else {
      returnInput.disabled = false;
      returnGroup.style.opacity = '1';
      if (departInput.value && returnInput.value && returnInput.value < departInput.value) {
        returnInput.value = departInput.value;
      }
    }
  };

  tripRadios.forEach((radio) => radio.addEventListener('change', syncTripTypeUI));
  syncTripTypeUI();

  departInput.addEventListener('change', () => {
    if (departInput.value) {
      returnInput.min = departInput.value;
      if (returnInput.value && returnInput.value < departInput.value) {
        returnInput.value = departInput.value;
      }
    }
  });

  swapBtn?.addEventListener('click', () => {
    const temp = fromSelect.value;
    fromSelect.value = toSelect.value;
    toSelect.value = temp;
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const tripType = document.querySelector('input[name="tripType"]:checked')?.value || 'round-trip';
    const from = fromSelect.value;
    const to = toSelect.value;
    const depart = departInput.value;
    const ret = returnInput.value;

    if (from && to && from === to) {
      showToast({
        title: 'Điểm đến trùng điểm xuất phát',
        message: 'Vui lòng chọn điểm xuất phát và điểm đến khác nhau.',
        type: 'error',
      });
      return;
    }

    if (tripType === 'round-trip' && depart && ret && ret < depart) {
      showToast({
        title: 'Ngày về không hợp lệ',
        message: 'Ngày về phải bằng hoặc sau ngày đi.',
        type: 'error',
      });
      return;
    }

    const params = new URLSearchParams();
    params.set('tripType', tripType);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (depart) params.set('depart', depart);
    if (tripType === 'round-trip' && ret) params.set('return', ret);

    window.location.href = `flights.html?${params.toString()}`;
  });
}

function renderFeaturedTours() {
  const grid = document.getElementById('featured-tours-grid');
  if (!grid) return;

  const tours = queryAll(`
    SELECT t.*, a.name AS airline_name
    FROM tours t
    JOIN airlines a ON t.airline_id = a.id
    WHERE t.is_featured = 1
    ORDER BY t.id ASC
    LIMIT 8
  `);

  grid.innerHTML = tours
    .map(
      (tour) => `
      <article class="tour-card" data-tour-id="${tour.id}" tabindex="0" role="link" aria-label="Xem tour ${escapeHTML(tour.title)}">
        <div class="tour-card__thumb">
          <img
            src="${escapeHTML(sanitizeSafeUrl(tour.thumbnail_url, 'assets/images/tours/tour-phu-quoc.jpg'))}"
            alt="${escapeHTML(tour.title)}"
            width="600"
            height="400"
            loading="lazy"
          />
          <span class="tour-card__duration-badge">🕒 ${escapeHTML(tour.duration_text)}</span>
        </div>
        <div class="tour-card__body">
          <span class="tour-card__agency">🏢 ${escapeHTML(tour.travel_agency)}</span>
          <h3 class="tour-card__title">${escapeHTML(tour.title)}</h3>
          <div class="tour-card__meta">
            <span>✈ Bay cùng ${escapeHTML(tour.airline_name)}</span>
          </div>
          <div class="tour-card__footer">
            <div>
              <span class="tour-card__price-label">Giá trọn gói</span>
              <span class="tour-card__price">${formatVND(tour.price)}</span>
            </div>
            <span class="tour-card__cta">Xem tour →</span>
          </div>
        </div>
      </article>
    `
    )
    .join('');

  grid.querySelectorAll('.tour-card').forEach((card) => {
    const navigate = () => {
      const id = card.getAttribute('data-tour-id');
      window.location.href = `tours.html?highlight=${encodeURIComponent(id)}`;
    };
    card.addEventListener('click', navigate);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        navigate();
      }
    });
  });
}

function renderAirlinesStrip() {
  const strip = document.getElementById('airlines-strip');
  if (!strip) return;

  const airlines = queryAll('SELECT * FROM airlines ORDER BY id ASC');

  strip.innerHTML = airlines
    .map(
      (airline) => `
      <a
        href="flights.html?airline=${encodeURIComponent(airline.code)}"
        class="airline-tile"
        aria-label="Xem chuyến bay của hãng ${escapeHTML(airline.name)}"
      >
        <img
          src="${escapeHTML(sanitizeSafeUrl(airline.logo_url, 'images/vietjet-logo.jpg'))}"
          alt="Logo ${escapeHTML(airline.name)}"
          class="airline-tile__logo"
          width="58"
          height="58"
        />
        <span class="airline-tile__name">${escapeHTML(airline.name)}</span>
        <span class="airline-tile__cta">Xem chuyến bay →</span>
      </a>
    `
    )
    .join('');
}

async function init() {
  renderHeader('home');
  renderFooter();
  populateAirportSelects();
  setupSearchForm();

  try {
    await initDB();
    updateCartBadge();
    renderFeaturedTours();
    renderAirlinesStrip();
  } catch (err) {
    console.error(err);
    showToast({
      title: 'Lỗi khởi tạo cơ sở dữ liệu',
      message: err.message,
      type: 'error',
    });
  }
}

init();
