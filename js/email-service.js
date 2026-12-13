/* ==========================================================================
   Vietjet Travel — Zero-Backend Confirmation Email Service
   Sends real email via EmailJS from it93tiendat@gmail.com to customer email,
   with automatic clean Simulation/Preview fallback if EmailJS keys are unset.
   ========================================================================== */

import { EMAIL_CONFIG } from './email-config.js';
import { formatVND } from './utils.js';

let emailJsInitialized = false;

function isConfigured() {
  return Boolean(
    EMAIL_CONFIG.PUBLIC_KEY &&
      EMAIL_CONFIG.SERVICE_ID &&
      EMAIL_CONFIG.TEMPLATE_ID &&
      !EMAIL_CONFIG.PUBLIC_KEY.startsWith('YOUR_') &&
      !EMAIL_CONFIG.SERVICE_ID.startsWith('YOUR_') &&
      !EMAIL_CONFIG.TEMPLATE_ID.startsWith('YOUR_')
  );
}

export function buildOrderSummaryText(items) {
  return items
    .map((item, idx) => {
      const label =
        item.item_type === 'flight'
          ? `[Chuyến bay] ${item.title_snapshot} (${item.fare_class === 'business' ? 'Hạng Thương Gia' : 'Hạng Phổ Thông'})`
          : `[Tour du lịch] ${item.title_snapshot}`;
      return `${idx + 1}. ${label} — SL: ${item.quantity} × ${formatVND(item.unit_price)} = ${formatVND(item.quantity * item.unit_price)}`;
    })
    .join('\n');
}

export async function sendBookingConfirmationEmail({
  bookingCode,
  customerName,
  customerEmail,
  customerPhone,
  customerIdNumber,
  notes,
  items,
  totalAmount,
}) {
  const orderSummary = buildOrderSummaryText(items);
  const formattedTotal = formatVND(totalAmount);
  const cleanNotes = String(notes || '').trim();

  const subject = `[Vietjet] Xác nhận đặt chỗ thành công - Mã ${bookingCode}`;
  const bodyPreview = [
    `Xin chào ${customerName},`,
    '',
    'Cảm ơn quý khách đã đăng ký dịch vụ tại Vietjet Travel!',
    `Mã đặt chỗ của quý khách: ${bookingCode}`,
    '',
    'Chi tiết hành trình đã đặt:',
    orderSummary,
    '',
    `Tổng thanh toán: ${formattedTotal}`,
    `Số điện thoại: ${customerPhone}`,
    `CCCD/Hộ chiếu: ${customerIdNumber}`,
    ...(cleanNotes ? [`Ghi chú: ${cleanNotes}`] : []),
    '',
    'Trân trọng,',
    `${EMAIL_CONFIG.SENDER_NAME} (${EMAIL_CONFIG.SENDER_EMAIL})`,
  ].join('\n');

  const templateParams = {
    from_name: EMAIL_CONFIG.SENDER_NAME,
    from_email: EMAIL_CONFIG.SENDER_EMAIL,
    reply_to: EMAIL_CONFIG.SENDER_EMAIL,
    to_email: customerEmail,
    customer_name: customerName,
    customer_email: customerEmail,
    customer_phone: customerPhone,
    customer_id_number: customerIdNumber,
    booking_code: bookingCode,
    order_summary: orderSummary,
    total_amount: formattedTotal,
    notes: cleanNotes || 'Không có',
    subject,
  };

  if (isConfigured()) {
    if (typeof window.emailjs === 'undefined') {
      return {
        status: 'failed',
        error: 'Thư viện EmailJS chưa tải được từ CDN (kiểm tra mạng hoặc trình chặn quảng cáo).',
        from: EMAIL_CONFIG.SENDER_EMAIL,
        to: customerEmail,
        subject,
        bodyPreview,
      };
    }

    try {
      if (!emailJsInitialized) {
        window.emailjs.init({ publicKey: EMAIL_CONFIG.PUBLIC_KEY });
        emailJsInitialized = true;
      }
      await window.emailjs.send(
        EMAIL_CONFIG.SERVICE_ID,
        EMAIL_CONFIG.TEMPLATE_ID,
        templateParams
      );
      return {
        status: 'sent',
        from: EMAIL_CONFIG.SENDER_EMAIL,
        to: customerEmail,
        subject,
        bodyPreview,
      };
    } catch (err) {
      console.error('Lỗi gửi EmailJS:', err);
      return {
        status: 'failed',
        error: err?.text || err?.message || 'Không thể kết nối EmailJS',
        from: EMAIL_CONFIG.SENDER_EMAIL,
        to: customerEmail,
        subject,
        bodyPreview,
      };
    }
  }

  // Graceful preview / simulation fallback when EmailJS keys haven't been pasted yet
  return {
    status: 'simulated',
    from: EMAIL_CONFIG.SENDER_EMAIL,
    to: customerEmail,
    subject,
    bodyPreview,
  };
}
