/* ==========================================================================
   Vietjet Travel — Shared Header, Footer, Cart Badge & Toast Notifications
   ========================================================================== */

import { getStoredCustomerUser } from './customer-auth.js';
import { getCartCount } from './db.js';
import { escapeHTML, sanitizeSafeUrl } from './utils.js';

function getMemberInitials(user) {
  const src = (user.full_name || user.email || 'KH').trim();
  const words = src.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function getMemberShortName(user) {
  if (user.full_name) {
    const words = user.full_name.trim().split(/\s+/);
    return words.length > 2 ? words.slice(-2).join(' ') : user.full_name.trim();
  }
  return user.email.split('@')[0];
}

export function renderHeader(activePage = 'home') {
  const headerEl = document.getElementById('site-header');
  if (!headerEl) return;

  headerEl.className = 'site-header';
  headerEl.innerHTML = `
    <div class="container navbar">
      <a href="index.html" class="brand" aria-label="Trang chủ Vietjet">
        <img src="images/vietjet-logo.jpg" alt="Logo Vietjet" class="brand__logo" width="44" height="44" />
        <span class="brand__text">
          <span class="brand__name">Vietjet</span>
          <span class="brand__tagline">Bay là thích ngay</span>
        </span>
      </a>

      <nav class="nav-links" id="primary-nav" aria-label="Điều hướng chính">
        <a href="index.html" class="nav-link ${activePage === 'home' ? 'is-active' : ''}">Trang chủ</a>
        <a href="flights.html" class="nav-link ${activePage === 'flights' ? 'is-active' : ''}">Chuyến bay</a>
        <a href="tours.html" class="nav-link ${activePage === 'tours' ? 'is-active' : ''}">Tour du lịch</a>
        <a href="admin.html" class="nav-link ${activePage === 'admin' ? 'is-active' : ''}">Quản trị</a>
      </nav>

      <div class="nav-actions">
        ${(() => {
          const member = getStoredCustomerUser();
          if (member) {
            return `
              <a href="account.html" class="user-nav-btn user-nav-btn--signed-in ${activePage === 'account' ? 'is-active' : ''}" aria-label="Tài khoản của tôi">
                <span class="user-nav-btn__avatar">${escapeHTML(getMemberInitials(member))}</span>
                <span class="user-nav-btn__label">${escapeHTML(getMemberShortName(member))}</span>
              </a>
            `;
          }
          return `
            <a href="login.html" class="user-nav-btn ${activePage === 'account' ? 'is-active' : ''}" aria-label="Đăng nhập tài khoản thành viên">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              <span class="user-nav-btn__label">Đăng nhập</span>
            </a>
          `;
        })()}
        <a href="cart.html" class="cart-btn ${activePage === 'cart' ? 'is-active' : ''}" aria-label="Giỏ hàng">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="9" cy="21" r="1"></circle>
            <circle cx="20" cy="21" r="1"></circle>
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
          </svg>
          <span class="cart-btn__label">Giỏ hàng</span>
          <span class="cart-btn__badge" id="header-cart-badge">0</span>
        </a>
        <button type="button" class="mobile-menu-btn" id="mobile-menu-btn" aria-label="Mở menu" aria-expanded="false">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
        </button>
      </div>
    </div>
  `;

  const menuBtn = document.getElementById('mobile-menu-btn');
  const nav = document.getElementById('primary-nav');
  if (menuBtn && nav) {
    menuBtn.addEventListener('click', () => {
      const isOpen = nav.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(isOpen));
    });
  }
}

export function renderFooter() {
  const footerEl = document.getElementById('site-footer');
  if (!footerEl) return;

  footerEl.className = 'site-footer';
  footerEl.innerHTML = `
    <div class="container">
      <div class="footer-grid">
        <div>
          <a href="index.html" class="brand" style="margin-bottom: 12px;">
            <img src="images/vietjet-logo.jpg" alt="Logo Vietjet" class="brand__logo" width="42" height="42" />
            <span class="brand__text">
              <span class="brand__name">Vietjet</span>
              <span class="brand__tagline">Đặt vé & Tour du lịch</span>
            </span>
          </a>
          <p class="text-secondary" style="font-size: 0.9rem; max-width: 310px;">
            Nền tảng đặt vé máy bay và tour du lịch trọn gói với hàng trăm hành trình nội địa và quốc tế giá tốt nhất mỗi ngày.
          </p>
        </div>

        <div>
          <h3 class="footer-col__title">Khám phá</h3>
          <div class="footer-links">
            <a href="index.html">Trang chủ</a>
            <a href="flights.html">Tìm chuyến bay</a>
            <a href="tours.html">Tour du lịch nổi bật</a>
            <a href="cart.html">Giỏ hàng & Đăng ký</a>
            <a href="${getStoredCustomerUser() ? 'account.html' : 'login.html'}">Tài khoản thành viên</a>
            <a href="admin.html">Cổng Quản trị</a>
          </div>
        </div>

        <div>
          <h3 class="footer-col__title">Đối tác hàng không</h3>
          <div class="footer-links">
            <a href="flights.html?airline=VJ">VietJet Air</a>
            <a href="flights.html?airline=VN">Vietnam Airlines</a>
            <a href="flights.html?airline=SQ">Singapore Airlines</a>
            <a href="flights.html?airline=QH">Bamboo Airways</a>
          </div>
        </div>

        <div>
          <h3 class="footer-col__title">Liên hệ & Hỗ trợ</h3>
          <div class="footer-links">
            <span>Email xác nhận: <strong>it93tiendat@gmail.com</strong></span>
            <span>Hotline đặt vé: <strong>1900 1886</strong></span>
            <span>Hỗ trợ trực tuyến 24/7</span>
          </div>
        </div>
      </div>

      <div class="footer-bottom">
        <span>© 2026 Vietjet Travel. Bảo lưu mọi quyền.</span>
        <span>Hỗ trợ đặt vé &amp; chăm sóc khách hàng 24/7</span>
      </div>
    </div>
  `;
}

export function updateCartBadge() {
  const badge = document.getElementById('header-cart-badge');
  if (!badge) return;
  badge.textContent = String(getCartCount());
}

export function showToast({ title, message, type = 'success', actionHref = '', actionLabel = '' }) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const safeActionHref = actionHref ? sanitizeSafeUrl(actionHref, '') : '';
  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.innerHTML = `
    <div class="toast__content">
      <div class="toast__title">${escapeHTML(title)}</div>
      <div class="toast__msg">${escapeHTML(message)}</div>
      ${
        safeActionHref && actionLabel
          ? `<div class="toast__actions"><a href="${escapeHTML(safeActionHref)}" class="btn btn--primary btn--sm">${escapeHTML(actionLabel)}</a></div>`
          : ''
      }
    </div>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 4200);
}
