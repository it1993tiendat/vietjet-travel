# IMPLEMENTATION_PLAN.md — Lộ Trình Triển Khai & Kiểm Thử Cho Antigravity

Tài liệu này chia quá trình xây dựng website du lịch **Vietjet** thành 7 giai đoạn rõ ràng để **Antigravity** thực hiện lần lượt, sạch sẽ và kiểm thử đầy đủ.

---

## 1. Lộ Trình Thực Hiện Theo Giai Đoạn

### Giai đoạn 1: Khởi tạo khung dự án & Design System
- Tạo cấu trúc thư mục `css/`, `js/`, `js/pages/`, `assets/images/airlines/`, `assets/images/tours/`.
- Viết `css/variables.css`, `css/base.css`, `css/components.css`, `css/pages.css` bám sát [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) (nền trắng sáng, màu chủ đạo đỏ `#ee1d23`, font `Be Vietnam Pro`, responsive).
- Sử dụng `images/vietjet-logo.jpg` cho Header/Footer/Favicon và hãng `VJ`; tạo bộ logo SVG sắc nét cho các hãng bay còn lại (`VN`, `SQ`, `QH`, `AK`, `TG`) trong `assets/images/airlines/`.
- Tạo `js/utils.js` (format tiền VND, ngày/giờ, đọc query params, chống XSS) và `js/layout.js` (Header sticky có badge Giỏ hàng, Footer, Toast notification).

### Giai đoạn 2: Tầng Cơ Sở Dữ Liệu SQLite (`sql.js`)
- Tạo `js/seed.js` chứa đầy đủ câu lệnh `CREATE TABLE` và dữ liệu mẫu theo [DATABASE.md](./DATABASE.md):
  - Tối thiểu 6 hãng hàng không.
  - Tối thiểu 20 chuyến bay phủ đủ loại vé (khứ hồi, một chiều, bay thẳng, nhiều thành phố), cả 4 khung giờ cất cánh, hạng Phổ thông & Thương gia, đa dạng máy bay Boeing & Airbus.
  - Tối thiểu 10 tour du lịch (trong đó đúng **8 tour `is_featured = 1`** có ảnh `600x400`, hãng du lịch, số ngày/đêm, hãng bay, giờ bay, máy bay, lịch trình chi tiết từng ngày).
- Tạo `js/db.js` tích hợp `sql.js` + `IndexedDB` persistence (`initDB`, `queryAll`, `queryOne`, `runAndPersist`).

### Giai đoạn 3: Trang Chủ (`index.html` & `js/pages/home.js`)
- Xây dựng Hero (sử dụng `images/vietjet-tiep-viet-1.jpg` với lớp phủ tông sáng) + Form tìm kiếm chuyến bay:
  - Toggle `Vé khứ hồi` / `Vé một chiều` (ẩn/disable Ngày về khi chọn một chiều).
  - Chọn Điểm xuất phát, Điểm đến (có nút đảo chiều), Ngày đi, Ngày về.
  - Nút **Tìm Kiếm** chuyển hướng sang `flights.html` kèm query params.
- Xây dựng khu vực **8 Tour du lịch nổi bật**:
  - Grid 4x2 trên desktop, thumbnail chuẩn `600x400`, hãng du lịch, số ngày/đêm, giá tour.
  - Click vào tour chuyển sang `tours.html?highlight=<id>`.
- Xây dựng khu vực **Logo Hãng Hàng Không**:
  - VietJet Air, Vietnam Airlines, Singapore Airlines, Bamboo Airways, AirAsia, Thai Airways.
  - Click vào logo chuyển sang `flights.html?airline=<code_hang>`.

### Giai đoạn 4: Trang Chuyến Bay (`flights.html`) & Chi Tiết Chuyến Bay (`flight-detail.html`)
- **`flights.html` + `js/pages/flights.js`:**
  - Sidebar bộ lọc bên trái: sắp xếp giá tăng/giảm dần; vé khứ hồi, vé một chiều, bay thẳng, nhiều thành phố; các hãng hàng không; thời gian cất cánh (4 khung giờ); hạng dịch vụ (Phổ thông, Thương gia); nút xóa bộ lọc.
  - Tự động áp dụng query params truyền từ Trang chủ (`tripType`, `from`, `to`, `depart`, `return`, `airline`).
  - Danh sách chuyến bay bên phải hiển thị đủ hãng bay, ngày cất cánh, thời gian bay, giá tiền, dịch vụ; click dẫn sang `flight-detail.html?id=<id>`.
- **`flight-detail.html` + `js/pages/flight-detail.js`:**
  - Hiển thị hình minh họa máy bay `images/vietjet-may-bay.jpg`, Điểm đi, Điểm đến, ngày/giờ bay, thời gian bay, hãng bay, loại máy bay (Boeing, Airbus...).
  - Hai thẻ chọn giá vé tương tác: **Hạng Phổ Thông** và **Hạng Thương Gia** kèm quyền lợi chi tiết và số lượng hành khách.
  - Nút chọn chuyến bay lưu vào SQLite `cart_items`, cập nhật badge Giỏ hàng và hiện Toast/nút tới `cart.html`.

### Giai đoạn 5: Trang Tour (`tours.html`) & Chi Tiết Tour (`tour-detail.html`)
- **`tours.html` + `js/pages/tours.js`:**
  - Sidebar bộ lọc bên trái: sắp xếp giá tăng/giảm dần; các hãng hàng không; thời gian cất cánh (giờ); nút xóa bộ lọc.
  - Danh sách tour bên phải hiển thị thumbnail `600x400`, hãng du lịch, số ngày/đêm, hãng bay, ngày cất cánh, thời gian bay, giá tiền, dịch vụ.
  - Click chọn tour dẫn sang `tour-detail.html?id=<id>`.
- **`tour-detail.html` + `js/pages/tour-detail.js`:**
  - Hiển thị Điểm đi, Điểm đến, thời gian bay, hãng bay, loại máy bay (Boeing, Airbus...).
  - Hiển thị **Lịch trình chuyến đi** chi tiết theo từng ngày (Timeline/Accordion).
  - Nút chọn tour lưu vào SQLite `cart_items` và cập nhật badge Giỏ hàng.

### Giai đoạn 6: Trang Giỏ Hàng & Gửi Email (`cart.html`, `js/pages/cart.js`, `js/email-service.js`)
- Hiển thị tất cả chuyến bay & tour từ `cart_items`, chỉnh số lượng, xóa từng mục và **xóa toàn bộ giỏ hàng**.
- Form nhập thông tin cá nhân (Họ tên, Email khách hàng, Số điện thoại, CCCD/Hộ chiếu, Ghi chú) kèm validate.
- Khi bấm **Đăng ký**:
  - Lưu vào `bookings` & `booking_items`, xóa sạch `cart_items`.
  - Gọi `email-service.js` (EmailJS) gửi email từ **`nvhai061993@gmail.com`** tới email khách hàng (có chế độ Preview fallback nếu chưa điền API key).
  - Hiển thị Modal **Thông báo hoàn thành** với mã đặt chỗ và chi tiết xác nhận.

### Giai đoạn 7: Kiểm Thử Toàn Diện (QA Checklist)
- [ ] Khởi chạy bằng local static server (`python -m http.server 8000` hoặc Live Server), không có lỗi Console đỏ.
- [ ] Kiểm tra Trang chủ: Tìm kiếm chuyển đúng sang `flights.html`; đúng 8 tour `600x400` bấm sang `tours.html`; click logo hãng bay sang `flights.html` đúng hãng đã lọc.
- [ ] Kiểm tra `flights.html`: Thử từng bộ lọc đơn lẻ và kết hợp nhiều bộ lọc cùng lúc; thử sắp xếp tăng/giảm dần; thử trạng thái không có kết quả và nút đặt lại.
- [ ] Kiểm tra `flight-detail.html`: Đổi qua lại Hạng Phổ Thông ↔ Hạng Thương Gia, kiểm tra giá đổi đúng và thêm vào Giỏ Hàng thành công.
- [ ] Kiểm tra `tours.html` & `tour-detail.html`: Lọc giá, hãng bay, khung giờ; mở trang chi tiết thấy đủ loại máy bay, lịch trình từng ngày; thêm vào Giỏ Hàng thành công.
- [ ] Kiểm tra `cart.html`: Tải lại trang (F5) dữ liệu giỏ hàng từ SQLite không bị mất; xóa 1 mục hoạt động; xóa toàn bộ giỏ hàng hoạt động; nhập sai thông tin cá nhân báo lỗi đúng; bấm Đăng ký hiện Thông báo hoàn thành và kích hoạt gửi email từ `nvhai061993@gmail.com`.
- [ ] Kiểm tra giao diện Mobile (`375px`), Tablet (`768px`), Desktop (`1440px`) không vỡ bố cục, nền trắng sạch, màu `#ee1d23` nhất quán.

---

## 2. Mẫu Câu Lệnh (Prompt) Để Dùng Với Antigravity

Bạn có thể copy và dán các prompt dưới đây vào khung chat của Antigravity trong thư mục dự án này:

### Prompt 1 — Tạo toàn bộ website một lần:
> Hãy đọc toàn bộ các file tài liệu `AGENTS.md`, `PRD.md`, `DESIGN_SYSTEM.md`, `DATABASE.md`, `ARCHITECTURE.md` và `IMPLEMENTATION_PLAN.md` trong workspace. Sau đó triển khai đầy đủ website du lịch **Vietjet** theo đúng lộ trình từ Giai đoạn 1 đến Giai đoạn 7, sử dụng HTML, CSS, JavaScript thuần và SQLite (`sql.js`), không dùng backend. Sau khi viết xong code, hãy chạy kiểm thử trên trình duyệt để đảm bảo mọi trang và bộ lọc đều hoạt động tốt.

### Prompt 2 — Nếu bạn muốn triển khai từng bước để dễ kiểm soát:
> Hãy đọc các file `.MD` trong dự án và thực hiện trước **Giai đoạn 1 và Giai đoạn 2** trong `IMPLEMENTATION_PLAN.md` (Design System, cấu trúc thư mục và SQLite `sql.js` kèm dữ liệu mẫu). Báo cáo khi hoàn tất để tôi kiểm tra trước khi sang Giai đoạn 3.

### Prompt 3 — Khi bạn bổ sung ảnh mẫu giao diện chọn Hạng Phổ Thông / Thương Gia:
> *(Đính kèm hình ảnh mẫu vào khung chat)* Hãy cập nhật giao diện phần chọn giá vé **Hạng Phổ Thông** và **Hạng Thương Gia** trong `flight-detail.html` và `css/pages.css` cho giống bố cục trong hình đính kèm, vẫn giữ tông sáng nền trắng và màu chủ đạo `#ee1d23`.
