/* ==========================================================================
   Vietjet Travel — Customer Login & Registration Page (login.html)
   ========================================================================== */

import {
  customerRegister,
  customerSignIn,
  customerVerifySession,
} from '../customer-auth.js';
import { initDB } from '../db.js';
import { renderHeader, renderFooter, updateCartBadge, showToast } from '../layout.js';
import { getQueryParams } from '../utils.js';

const SAFE_REDIRECT_PAGES = new Set([
  'index.html',
  'flights.html',
  'flight-detail.html',
  'tours.html',
  'tour-detail.html',
  'cart.html',
  'account.html',
]);

function getSafeRedirectTarget() {
  const raw = (getQueryParams().get('redirect') || '').trim();
  if (!raw) return 'account.html';
  const basePage = raw.split('?')[0].split('#')[0];
  if (SAFE_REDIRECT_PAGES.has(basePage) && !raw.includes('//') && !raw.includes(':')) {
    return raw;
  }
  return 'account.html';
}

function setActiveAuthTab(tabName) {
  const isRegister = tabName === 'register';
  const loginTab = document.getElementById('tab-btn-login');
  const regTab = document.getElementById('tab-btn-register');
  const loginPanel = document.getElementById('panel-login');
  const regPanel = document.getElementById('panel-register');

  loginTab?.classList.toggle('is-active', !isRegister);
  loginTab?.setAttribute('aria-selected', String(!isRegister));
  regTab?.classList.toggle('is-active', isRegister);
  regTab?.setAttribute('aria-selected', String(isRegister));

  loginPanel?.classList.toggle('hidden', isRegister);
  regPanel?.classList.toggle('hidden', !isRegister);

  const errLogin = document.getElementById('login-error-msg');
  const errReg = document.getElementById('register-error-msg');
  if (errLogin) errLogin.textContent = '';
  if (errReg) errReg.textContent = '';
}

function bindEvents() {
  document.getElementById('tab-btn-login')?.addEventListener('click', () => setActiveAuthTab('login'));
  document.getElementById('tab-btn-register')?.addEventListener('click', () => setActiveAuthTab('register'));
  document.getElementById('go-to-register-btn')?.addEventListener('click', () => setActiveAuthTab('register'));
  document.getElementById('go-to-login-btn')?.addEventListener('click', () => setActiveAuthTab('login'));

  document.querySelectorAll('[data-toggle-pass]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-pass');
      const input = document.getElementById(targetId);
      if (!input) return;
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      btn.textContent = isHidden ? 'Ẩn' : 'Hiện';
    });
  });

  // Login Form
  document.getElementById('customer-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const errEl = document.getElementById('login-error-msg');
    const submitBtn = document.getElementById('login-submit-btn');

    errEl.textContent = '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errEl.textContent = 'Vui lòng nhập địa chỉ email hợp lệ.';
      return;
    }
    if (!password) {
      errEl.textContent = 'Vui lòng nhập mật khẩu.';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang đăng nhập...';

    try {
      const user = await customerSignIn(email, password);
      showToast({
        title: 'Đăng nhập thành công!',
        message: `Chào mừng ${user.full_name || user.email} trở lại Vietjet Travel.`,
        type: 'success',
      });
      setTimeout(() => {
        window.location.href = getSafeRedirectTarget();
      }, 350);
    } catch (err) {
      errEl.textContent = err.message || 'Đăng nhập không thành công. Vui lòng thử lại.';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Đăng nhập';
    }
  });

  // Register Form
  document.getElementById('customer-register-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = document.getElementById('reg-fullname').value.replace(/\s+/g, ' ').trim();
    const email = document.getElementById('reg-email').value.trim().toLowerCase();
    const phoneRaw = document.getElementById('reg-phone').value.trim();
    const phone = phoneRaw.replace(/[\s.-]/g, '');
    const idNumber = document.getElementById('reg-id-number').value.trim();
    const password = document.getElementById('reg-password').value;
    const confirmPassword = document.getElementById('reg-password-confirm').value;
    const errEl = document.getElementById('register-error-msg');
    const submitBtn = document.getElementById('register-submit-btn');

    errEl.textContent = '';

    if (fullName.length < 3 || !fullName.includes(' ')) {
      errEl.textContent = 'Vui lòng nhập đầy đủ họ và tên (tối thiểu 2 từ).';
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errEl.textContent = 'Địa chỉ email không hợp lệ.';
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
    if (password.length < 8) {
      errEl.textContent = 'Mật khẩu phải có tối thiểu 8 ký tự.';
      return;
    }
    if (password !== confirmPassword) {
      errEl.textContent = 'Mật khẩu nhập lại không khớp.';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang tạo tài khoản...';

    try {
      const user = await customerRegister({
        email,
        password,
        fullName,
        phone,
        idNumber,
      });
      showToast({
        title: 'Tạo tài khoản thành công!',
        message: `Chào mừng ${user.full_name || user.email} gia nhập thành viên Vietjet.`,
        type: 'success',
      });
      setTimeout(() => {
        window.location.href = getSafeRedirectTarget();
      }, 450);
    } catch (err) {
      errEl.textContent = err.message || 'Không thể tạo tài khoản. Vui lòng thử lại.';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Tạo tài khoản thành viên';
    }
  });
}

async function init() {
  renderHeader('account');
  renderFooter();
  bindEvents();

  if (getQueryParams().get('mode') === 'register') {
    setActiveAuthTab('register');
  }

  // Hydrate cart badge quietly
  initDB()
    .then(() => updateCartBadge())
    .catch(() => {});

  // If already signed in as a customer, redirect smoothly to account/target page
  const activeUser = await customerVerifySession();
  if (activeUser) {
    window.location.href = getSafeRedirectTarget();
  }
}

init();
