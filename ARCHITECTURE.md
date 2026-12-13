# ARCHITECTURE.md — Kiến Trúc Dự Án & Tích Hợp Email Không Backend

Tài liệu này mô tả cấu trúc thư mục, phân tách module JavaScript thuần, luồng điều hướng giữa các trang và cơ chế gửi email xác nhận từ **`it93tiendat@gmail.com`** khi website không có backend.

---

## 1. Cấu Trúc Thư Mục Dự Án

```text
vietjet-travel/
├── AGENTS.md                   # Quy tắc dự án cho Antigravity (tự động đọc)
├── PRD.md                      # Đặc tả tính năng 6 trang
├── DESIGN_SYSTEM.md            # Bảng màu #ee1d23, typography, UI components
├── DATABASE.md                 # Lược đồ SQLite (sql.js) & seed data
├── ARCHITECTURE.md             # Tài liệu này
├── IMPLEMENTATION_PLAN.md      # Lộ trình triển khai & checklist kiểm thử
│
├── index.html                  # Trang 1: Trang chủ
├── flights.html                # Trang 2: Danh sách chuyến bay & bộ lọc
├── flight-detail.html          # Trang 3: Chi tiết chuyến bay & chọn hạng vé
├── tours.html                  # Trang 4: Danh sách tour & bộ lọc
├── tour-detail.html            # Trang 5: Chi tiết tour & lịch trình
├── cart.html                   # Trang 6: Giỏ hàng, thông tin cá nhân & đăng ký
├── admin.html                  # Trang 7: Quản trị Admin (Dashboard, Đơn hàng, CRUD Chuyến bay/Tour/Hãng)
│
├── css/
│   ├── variables.css           # Biến màu (#ee1d23), font, shadow, spacing
│   ├── base.css                # Reset CSS, typography, container, utility classes
│   ├── components.css          # Navbar, Footer, Buttons, Cards, Modal, Toast, Filter
│   └── pages.css               # Style đặc thù từng trang (Hero, Fare Cards, Timeline, Cart)
│   └── admin.css               # Style trang quản trị Admin (admin.html)
│
├── js/
│   ├── db.js                   # Khởi tạo sql.js, load/save IndexedDB, helper query/exec
│   ├── seed.js                 # SQL schema CREATE TABLE + dữ liệu mẫu (airlines, flights, tours)
│   ├── utils.js                # Format tiền VND, format ngày/giờ, escapeHTML, đọc URL params
│   ├── layout.js               # Render Header/Footer chung, cập nhật badge Giỏ hàng, Toast
│   ├── email-config.js         # Cấu hình EmailJS (Sender: it93tiendat@gmail.com)
│   ├── email-service.js        # Gửi email xác nhận qua EmailJS + chế độ Preview fallback
│   ├── pages/
│   │   ├── home.js             # Logic Trang chủ (form tìm kiếm, 8 tour nổi bật, logo hãng)
│   │   ├── flights.js          # Logic lọc & hiển thị Chuyến bay
│   │   ├── flight-detail.js    # Logic Chi tiết chuyến bay, chọn Phổ thông/Thương gia, thêm giỏ
│   │   ├── tours.js            # Logic lọc & hiển thị Tour du lịch
│   │   ├── tour-detail.js      # Logic Chi tiết Tour, lịch trình accordion/timeline, thêm giỏ
│   │   ├── cart.js             # Logic Giỏ hàng, xóa mục/xóa tất cả, validate, đặt chỗ, gửi mail
│   │   └── admin.js            # Logic trang Quản trị (Dashboard, CRUD SQLite, đồng bộ db/vietjet.db)
│
├── db/
│   └── vietjet.db              # File SQLite 3 vật lý (mở trực tiếp bằng DB Browser for SQLite / SQLiteStudio)
│
├── images/                     # Ảnh thương hiệu Vietjet có sẵn (giữ nguyên đường dẫn)
│   ├── vietjet-logo.jpg        # Logo Vietjet (Header, Footer, Favicon, hãng VJ)
│   ├── vietjet-tiep-viet-1.jpg # Hero Banner Trang chủ (2560x1702)
│   └── vietjet-may-bay.jpg     # Ảnh máy bay minh họa (Chi tiết chuyến bay & Tour)
│
└── assets/
    └── images/
        ├── airlines/           # Logo SVG các hãng bay khác (vn.svg, sq.svg, qh.svg, ak.svg, tg.svg)
        └── tours/              # Ảnh đại diện tour chuẩn 600x400 (tour-*.jpg)
```

---

## 2. Luồng Điều Hướng & Quy Ước Tham Số URL

Mọi giao tiếp trạng thái giữa các trang đi qua **URL Query Parameters** (để tìm kiếm/lọc) và **SQLite `cart_items`** (để lưu giỏ hàng):

```mermaid
flowchart LR
    Home["index.html<br/>Trang chủ"]
    Flights["flights.html<br/>Chuyến bay"]
    FlightDetail["flight-detail.html<br/>Chi tiết chuyến bay"]
    Tours["tours.html<br/>Tour du lịch"]
    TourDetail["tour-detail.html<br/>Chi tiết Tour"]
    Cart["cart.html<br/>Giỏ hàng & Đăng ký"]

    Home -- "Tìm Kiếm (?tripType&from&to&depart&return)" --> Flights
    Home -- "Click Logo Hãng (?airline=VJ)" --> Flights
    Home -- "Click 8 Tour Nổi Bật (?highlight=id)" --> Tours
    Flights -- "Click Chuyến bay (?id=flightId)" --> FlightDetail
    Tours -- "Click Tour (?id=tourId)" --> TourDetail
    FlightDetail -- "Lưu vào SQLite cart_items" --> Cart
    TourDetail -- "Lưu vào SQLite cart_items" --> Cart
```

### Quy ước Query Params chi tiết:
- `flights.html`:
  - `tripType`: `round-trip` | `one-way`
  - `from`: Mã sân bay đi (VD: `SGN`)
  - `to`: Mã sân bay đến (VD: `HAN`)
  - `depart`: Ngày đi `YYYY-MM-DD`
  - `return`: Ngày về `YYYY-MM-DD`
  - `airline`: Mã hãng bay (VD: `VJ`, `VN`, `SQ`)
- `flight-detail.html`:
  - `id`: ID chuyến bay trong bảng `flights` (VD: `flight-detail.html?id=1`)
- `tours.html`:
  - `highlight`: ID tour vừa bấm từ Trang chủ để làm nổi bật (VD: `tours.html?highlight=3`)
- `tour-detail.html`:
  - `id`: ID tour trong bảng `tours` (VD: `tour-detail.html?id=3`)

---

## 3. Kiến Trúc Tầng Database (`js/db.js`)

- Sử dụng CDN `sql.js`:
  ```html
  <script src="https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js"></script>
  ```
- Khởi tạo `locateFile: file => 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/' + file`.
- Expose API gọn gàng qua `window.VietjetDB` (hoặc ES module `export`):
  - `await initDB()` — Nạp database từ `IndexedDB` hoặc chạy `seed.js` nếu lần đầu mở.
  - `queryAll(sql, params = [])` — Trả về mảng các object `{ col: val }` dùng prepared statement.
  - `queryOne(sql, params = [])` — Trả về object đầu tiên hoặc `null`.
  - `runAndPersist(sql, params = [])` — Thực thi `INSERT / UPDATE / DELETE` và tự động lưu binary SQLite xuống `IndexedDB`.
  - `resetDB()` — Khôi phục dữ liệu mẫu gốc (tiện ích khi kiểm thử).

---

## 4. Tích Hợp Gửi Email Không Cần Backend (`it93tiendat@gmail.com`)

### 4.1. Tại sao dùng EmailJS?
Trình duyệt không thể kết nối trực tiếp giao thức SMTP Gmail vì lý do bảo mật (CORS & lộ mật khẩu ứng dụng) khi không có backend. **EmailJS** là dịch vụ chuẩn cho ứng dụng Front-end thuần: cho phép gọi API trực tiếp từ JavaScript để gửi email thật thông qua tài khoản Gmail **`it93tiendat@gmail.com`** đã liên kết.

### 4.2. Cấu hình trong `js/email-config.js`
```javascript
export const EMAIL_CONFIG = {
  SENDER_EMAIL: 'it93tiendat@gmail.com',
  SENDER_NAME: 'Vietjet Travel',
  // Điền 3 khóa từ tài khoản EmailJS (https://www.emailjs.com/) sau khi kết nối Gmail it93tiendat@gmail.com
  PUBLIC_KEY: 'YOUR_EMAILJS_PUBLIC_KEY',
  SERVICE_ID: 'YOUR_EMAILJS_SERVICE_ID',
  TEMPLATE_ID: 'YOUR_EMAILJS_TEMPLATE_ID',
};
```

### 4.3. Hướng Dẫn Kết Nối Gmail `it93tiendat@gmail.com` Trên EmailJS (Cho Người Dùng)
1. Đăng ký tài khoản miễn phí tại `https://www.emailjs.com/`.
2. Vào **Email Services → Add New Service → Gmail**, đăng nhập bằng tài khoản **`it93tiendat@gmail.com`** để lấy **`SERVICE_ID`**.
3. Vào **Email Templates → Create New Template**, thiết lập:
   - **To Email:** `{{to_email}}`
   - **From Name:** `Vietjet Travel`
   - **Reply To:** `it93tiendat@gmail.com`
   - **Subject:** `[Vietjet] Xác nhận đặt chỗ thành công - Mã {{booking_code}}`
   - **Body:**
     ```text
     Xin chào {{customer_name}},

     Cảm ơn quý khách đã đăng ký dịch vụ tại Vietjet!
     Mã đặt chỗ của quý khách: {{booking_code}}

     Chi tiết đơn hàng:
     {{order_summary}}

     Tổng thanh toán: {{total_amount}}
     Số điện thoại liên hệ: {{customer_phone}}
     CCCD/Hộ chiếu: {{customer_id_number}}

     Trân trọng,
     Vietjet Travel (it93tiendat@gmail.com)
     ```
   - Lưu lại để lấy **`TEMPLATE_ID`**.
4. Vào **Account → General** để lấy **`PUBLIC_KEY`** và dán cả 3 giá trị vào `js/email-config.js`.

### 4.4. Cơ Chế Hoạt Động & Dự Phòng Trong `js/email-service.js`
- Nếu 3 khóa EmailJS đã được điền hợp lệ: gọi `emailjs.send(SERVICE_ID, TEMPLATE_ID, templateParams)` để gửi email **thật** từ `it93tiendat@gmail.com` tới `customer_email`, lưu `email_status = 'sent'` trong bảng `bookings`.
- Nếu 3 khóa vẫn là placeholder (`YOUR_EMAILJS_*`): hệ thống **không báo lỗi hỏng luồng**, mà chuyển sang chế độ **Mô phỏng & Xem trước Email** (`email_status = 'simulated'`), hiển thị rõ nội dung email (`Từ: it93tiendat@gmail.com` → `Đến: <email khách hàng>`) ngay trong Modal Thông báo hoàn thành để dễ dàng kiểm thử và demo.

---

## 5. Cách Chạy Dự Án Cục Bộ

Vì trình duyệt chặn tải file `.wasm` của `sql.js` và ES Modules nếu mở trực tiếp bằng đường dẫn `file:///`, hãy chạy qua một static server cục bộ (không phải backend, chỉ phục vụ file tĩnh):

- **Cách 1 (Khuyến nghị — Tự động ghi trực tiếp xuống `db/vietjet.db`):** Mở terminal trong thư mục dự án và chạy:
  ```powershell
  py server.py
  ```
  Sau đó truy cập `http://localhost:8088` (Admin: `http://localhost:8088/admin.html`). Mọi thao tác đặt đơn hoặc Thêm/Sửa/Xóa trên Admin sẽ tự động ghi thẳng vào `db/vietjet.db`.
- **Cách 2 (Chỉ xem tĩnh không ghi ổ cứng):** Dùng VS Code Live Server hoặc `python -m http.server 8088` (dữ liệu lưu trong IndexedDB trình duyệt, xuất ra file bằng nút **Tải `vietjet.db`**).
