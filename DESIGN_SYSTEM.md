# DESIGN_SYSTEM.md — Quy Chuẩn Giao Diện UI/UX Website Vietjet

Tài liệu này định nghĩa hệ thống thiết kế giao diện cho website du lịch **Vietjet** nhằm đảm bảo sự nhất quán, hiện đại, dễ sử dụng trên tất cả 6 trang bằng **CSS thuần**.

---

## 1. Triết Lý Thiết Kế

- **Tông màu sáng, nền trắng chủ đạo:** Mang lại cảm giác sạch sẽ, tin cậy, hiện đại và dễ đọc thông tin chuyến bay/giá vé.
- **Màu đỏ thương hiệu `#ee1d23` làm điểm nhấn chiến lược:** Sử dụng cho logo, nút CTA chính (Tìm Kiếm, Chọn chuyến bay, Đăng ký), giá tiền nổi bật, viền trạng thái đang chọn và badge giỏ hàng — tránh lạm dụng phủ đỏ kín toàn màn hình gây rối mắt.
- **Phân cấp thông tin rõ ràng:** Người dùng có thể quét nhanh Điểm đi → Điểm đến, giờ bay, hãng bay, dịch vụ và giá vé trong vòng 2 giây.

---

## 2. Bảng Màu (Color Tokens)

Khai báo trong `css/variables.css`:

```css
:root {
  /* Màu thương hiệu */
  --color-primary: #ee1d23;
  --color-primary-hover: #d1151b;
  --color-primary-active: #b51015;
  --color-primary-soft: #fff1f2;     /* Nền nhẹ cho badge, thẻ đang chọn */
  --color-primary-border: #fecdd3;

  /* Màu nhấn phụ (tùy chọn cho nhãn thương gia / sao đánh giá) */
  --color-accent-gold: #f59e0b;
  --color-accent-gold-soft: #fffbeb;

  /* Màu nền & bề mặt (Light theme) */
  --color-bg-page: #f8f9fa;          /* Nền tổng thể xám trắng rất nhẹ */
  --color-bg-surface: #ffffff;       /* Nền thẻ, header, sidebar, form */
  --color-bg-subtle: #f3f4f6;        /* Nền chip dịch vụ, input hover */

  /* Màu chữ */
  --color-text-primary: #111827;     /* Tiêu đề, giờ bay, tên sân bay */
  --color-text-secondary: #4b5563;   /* Mô tả, thông tin phụ */
  --color-text-muted: #6b7280;       /* Nhãn nhỏ, ghi chú */
  --color-text-inverse: #ffffff;     /* Chữ trên nút màu đỏ */

  /* Viền & Đổ bóng */
  --color-border: #e5e7eb;
  --color-border-strong: #d1d5db;
  --shadow-sm: 0 1px 3px rgba(17, 24, 39, 0.06);
  --shadow-md: 0 6px 20px rgba(17, 24, 39, 0.08);
  --shadow-lg: 0 12px 32px rgba(17, 24, 39, 0.12);
  --shadow-primary: 0 6px 18px rgba(238, 29, 35, 0.25);

  /* Trạng thái */
  --color-success: #16a34a;
  --color-success-soft: #f0fdf4;
  --color-warning: #d97706;
  --color-danger: #dc2626;
}
```

---

## 3. Typography (Chữ Viết)

- **Font chữ:** Sử dụng Google Fonts **`Be Vietnam Pro`** (hỗ trợ dấu tiếng Việt cực đẹp), fallback: `'Segoe UI', Roboto, Arial, sans-serif`.
- **Thang kích thước:**
  - `H1` (Hero title): `2.25rem` (`36px`), `font-weight: 800`, `line-height: 1.2`
  - `H2` (Tiêu đề mục): `1.625rem` (`26px`), `font-weight: 700`, `line-height: 1.3`
  - `H3` (Tên thẻ tour/chuyến bay): `1.125rem` (`18px`), `font-weight: 700`
  - `Body`: `0.95rem` (`15px`), `font-weight: 400`, `line-height: 1.6`
  - `Price` (Giá vé/tour): `1.25rem` – `1.5rem`, `font-weight: 800`, màu `var(--color-primary)`, dùng `font-variant-numeric: tabular-nums` để căn thẳng số.
  - `Small / Badge`: `0.78rem` (`12.5px`), `font-weight: 600`.

---

## 4. Layout, Khoảng Cách & Responsive

- **Container tối đa:** `max-width: 1240px; margin: 0 auto; padding: 0 20px;`
- **Bo góc (Border Radius):**
  - Thẻ lớn / Modal / Search Box: `16px`
  - Thẻ Tour / Flight Card / Sidebar: `12px`
  - Nút bấm / Input: `8px`
  - Badge / Pill / Chip: `9999px`
- **Breakpoints:**
  - **Desktop:** `>= 1024px` (Layout 2 cột: Sidebar `290px` + Danh sách `1fr`; Lưới tour trang chủ: 4 cột)
  - **Tablet:** `768px – 1023px` (Lưới tour trang chủ: 2 cột; Sidebar có thể thu gọn hoặc xếp trên)
  - **Mobile:** `< 768px` (1 cột, menu hamburger, nút mở bộ lọc dạng drawer/collapsible)

---

## 5. Đặc Tả Thiết Kế Các Component Chính

### 5.1. Header & Navbar
- Chiều cao `72px`, nền `#FFFFFF`, viền dưới `1px solid var(--color-border)`.
- Logo **Vietjet**: Hiển thị ảnh `images/vietjet-logo.jpg` kích thước `42px × 42px` (`border-radius: 10px; object-fit: cover;`) đi kèm wordmark **Vietjet** đậm màu `#ee1d23`.
- Nút **Giỏ Hàng**: Nền `--color-primary-soft`, chữ `--color-primary`, bo tròn pill, badge tròn màu `--color-primary` chữ trắng hiển thị số lượng mục.

### 5.2. Hero Banner & Hộp Tìm Kiếm Chuyến Bay (Trang Chủ)
- **Hero Banner:** Sử dụng ảnh độ phân giải cao **`images/vietjet-tiep-viet-1.jpg`** (2560×1702, tỷ lệ 3:2) theo một trong hai bố cục sạch và sáng:
  - *Bố cục khuyến nghị (Split Light Hero hoặc Full-Bleed Soft Overlay):* Phía trên/trái là nền trắng sáng gradient mượt sang phải lộ rõ hình ảnh tiếp viên & máy bay Vietjet (`object-fit: cover; object-position: center 20%;` để không cắt khuôn mặt). Không dùng lớp phủ đen tối — giữ lớp phủ trắng sáng (`linear-gradient(90deg, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.75) 45%, rgba(255,255,255,0.12) 100%)` hoặc split 2 cột trên nền `#FFFFFF` / `#FFF5F5`).
- **Hộp Tìm Kiếm Chuyến Bay:** Nền trắng `#FFFFFF`, đổ bóng `--shadow-lg`, bo góc `16px`, đặt nổi ngay phần dưới Hero.
- Hàng trên: Toggle radio pill cho **Vé khứ hồi** và **Vé một chiều** (nút đang chọn nền `#ee1d23`, chữ trắng).
- Hàng dưới: Grid ngang gồm `[Điểm xuất phát] [Nút đảo chiều ⇄] [Điểm đến] [Ngày đi] [Ngày về] [Nút Tìm Kiếm]`.
- Nút **Tìm Kiếm**: Màu `#ee1d23`, chữ trắng in đậm, hiệu ứng hover nâng nhẹ (`translateY(-1px)`) + `--shadow-primary`.

### 5.3. Thẻ Tour Du Lịch Nổi Bật (Trang Chủ — 8 Thẻ)
- Bố cục lưới: `grid-template-columns: repeat(4, 1fr); gap: 20px;` (4 cột x 2 hàng = 8 tour).
- **Khung ảnh Thumbnail bắt buộc 600x400:**
  ```css
  .tour-card__thumb {
    width: 100%;
    aspect-ratio: 600 / 400; /* 3 / 2 */
    overflow: hidden;
    background: var(--color-bg-subtle);
  }
  .tour-card__thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.35s ease;
  }
  .tour-card:hover .tour-card__thumb img {
    transform: scale(1.05);
  }
  ```
- Nội dung thẻ:
  - Badge số ngày/đêm góc ảnh hoặc đầu nội dung (VD: `4 Ngày 3 Đêm`).
  - Tên tour (giới hạn 2 dòng với `-webkit-line-clamp: 2`).
  - Tên **hãng du lịch** kèm icon nhỏ.
  - Đường kẻ mảnh phân cách, phía dưới là **Giá tour** màu `#ee1d23` + nhãn "Xem tour →".

### 5.4. Dải Logo Hãng Hàng Không (Trang Chủ)
- Grid 6 thẻ logo (6 cột trên desktop, 3 cột tablet, 2 cột mobile).
- Mỗi thẻ nền trắng, viền mảnh `#e5e7eb`, bo góc `12px`, chiều cao đồng nhất `96px`, căn giữa logo và tên hãng bên dưới.
  - Thẻ **VietJet Air (`VJ`)** dùng ảnh **`images/vietjet-logo.jpg`** (`width: 48px; height: 48px; border-radius: 10px; object-fit: cover;`).
- Hover: Viền chuyển `#ee1d23`, đổ bóng nhẹ `--shadow-md`, nâng lên `3px`, hiển thị tooltip/nhãn "Xem chuyến bay".

### 5.5. Sidebar Bộ Lọc & Thẻ Kết Quả (`flights.html`, `tours.html`)
- **Sidebar bên trái (`290px`, sticky trên desktop):**
  - Nền trắng, bo góc `12px`, viền `#e5e7eb`, chia từng nhóm bộ lọc bằng đường kẻ mảnh.
  - Checkbox & Radio tùy biến màu accent `#ee1d23` (`accent-color: #ee1d23`).
  - Có tiêu đề "Bộ lọc" kèm nút link "Xóa tất cả" ở góc phải trên.
- **Thẻ Chuyến Bay (`flights.html`):**
  - Bố cục ngang 3 phần:
    1. **Trái:** Logo hãng + Tên hãng + Số hiệu + Loại máy bay/Hành trình.
    2. **Giữa:** Giờ đi & mã sân bay — Đường bay + Thời gian bay + Nhãn Bay thẳng/Nhiều chặng — Giờ đến & mã sân bay; phía dưới hiển thị **Ngày cất cánh** và các chip **Dịch vụ** (7kg xách tay, Suất ăn...).
    3. **Phải:** Giá tiền nổi bật màu `#ee1d23` + nhãn hạng vé + nút **"Chọn chuyến bay"**.

### 5.6. Thẻ Chọn Hạng Vé Phổ Thông vs Thương Gia & Minh Họa Máy Bay (`flight-detail.html`)
- **Khối minh họa máy bay:** Sử dụng ảnh **`images/vietjet-may-bay.jpg`** (558×358) đặt trong khung card bên cạnh hoặc phía trên thông tin chuyến bay (`max-width: 420px`, `aspect-ratio: 558 / 358`, `border-radius: 12px`, `object-fit: cover`) — **không kéo giãn ảnh full-width** để đảm bảo độ sắc nét.
- Hai cột hạng vé bằng nhau (`grid-template-columns: repeat(2, 1fr); gap: 24px;`, 1 cột trên mobile).
- **Hạng Phổ Thông (Economy):** Header nền sáng nhẹ, tên hạng, giá màu `#ee1d23`, danh sách quyền lợi (dấu ✓ xanh cho quyền lợi có, dấu ✕ xám cho quyền lợi không có), nút radio/button "Chọn hạng Phổ Thông".
- **Hạng Thương Gia (Business):** Header có nhấn sắc đỏ/vàng kim sang trọng, badge "Ưu tiên & Cao cấp", giá màu `#ee1d23`, danh sách đầy đủ quyền lợi VIP (Phòng chờ, 40kg ký gửi, Suất ăn cao cấp, Ưu tiên lên máy bay...), nút "Chọn hạng Thương Gia".
- **Trạng thái được chọn (`.fare-card.is-selected`):**
  - Viền dày `2px solid #ee1d23`, nền hơi ửng `#FFFBFB`, đổ bóng `--shadow-primary`, hiện badge đỏ "✓ Đã chọn" ở góc trên phải.

### 5.7. Lịch Trình Tour (`tour-detail.html`)
- Thiết kế **Timeline dọc**: Đường kẻ dọc màu `#fecdd3`, các chấm tròn đánh số ngày (`Ngày 1`, `Ngày 2`,...) nền `#ee1d23` chữ trắng.
- Mỗi ngày là một khối nội dung sáng rõ ràng, có thể bấm đóng/mở (accordion) với tiêu đề ngày nổi bật và chi tiết Sáng / Trưa / Chiều / Tối.

### 5.8. Giỏ Hàng, Form Thông Tin & Modal Hoàn Thành (`cart.html`)
- Layout 2 cột trên desktop:
  - **Cột trái (~60%):** Danh sách chuyến bay & tour đã chọn + nút xóa từng mục + nút "Xóa toàn bộ giỏ hàng" (nút viền đỏ chữ đỏ).
  - **Cột phải (~40%):** Tóm tắt tổng tiền + Form thông tin cá nhân (Input rõ ràng, thông báo lỗi màu đỏ dưới từng trường khi nhập sai) + Nút **"Đăng ký"** rộng 100%, màu `#ee1d23`.
- **Modal Thông báo hoàn thành:**
  - Nền phủ tối mờ `rgba(17, 24, 39, 0.55)`, hộp nội dung nền trắng bo góc `16px`.
  - Biểu tượng dấu tích xanh lớn, tiêu đề **"Đăng Ký Thành Công!"**, mã đặt chỗ in đậm, tóm tắt sản phẩm, dòng xác nhận trạng thái email gửi từ **`it93tiendat@gmail.com`** tới email khách hàng (kèm nút xem nội dung email nếu ở chế độ demo), nút **"Về Trang Chủ"**.

---

## 6. Trạng Thái Tương Tác & Phản Hồi (Feedback)

- **Toast Notification:** Xuất hiện góc trên phải, tự ẩn sau 3.5 giây khi thêm/xóa giỏ hàng.
- **Loading State:** Hiển thị skeleton hoặc spinner nhẹ màu `#ee1d23` trong lúc `sql.js` khởi tạo database lần đầu (~100–300ms).
- **Empty State:** Icon minh họa nhẹ + thông báo "Không tìm thấy chuyến bay/tour phù hợp" + nút "Đặt lại bộ lọc".
