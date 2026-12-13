---
description: Quy tắc dự án website du lịch Vietjet (HTML/CSS/JS thuần, không backend, SQLite client-side) cho Antigravity.
---

# AGENTS.md — Hướng Dẫn & Quy Tắc Dự Án Website Du Lịch Vietjet

Tài liệu này là bộ quy tắc gốc cho **Antigravity** khi xây dựng, chỉnh sửa và kiểm thử website du lịch **Vietjet**. Antigravity phải đọc và tuân thủ nghiêm ngặt các quy tắc dưới đây cùng các tài liệu đặc tả liên quan trong thư mục dự án.

---

## 1. Tổng Quan Dự Án

- **Tên website:** Vietjet
- **Lĩnh vực:** Đặt vé máy bay & Tour du lịch trực tuyến
- **Ngôn ngữ hiển thị UI:** Tiếng Việt (định dạng tiền tệ VND, ví dụ: `1.850.000 ₫`)
- **Phong cách giao diện:** Tông màu sáng, nền trắng (`#FFFFFF` / `#F8F9FA`), màu chủ đạo đỏ thương hiệu **`#ee1d23`**

---

## 2. Quy Tắc Công Nghệ (Bắt Buộc)

1. **HTML5, CSS3, JavaScript thuần (Vanilla):**
   - **KHÔNG** dùng React, Vue, Angular, Svelte, jQuery hay bất kỳ framework UI/JS nào.
   - **KHÔNG** dùng Tailwind CSS, Bootstrap hay công cụ build phức tạp (Webpack, Vite, Parcel). Viết CSS thuần có tổ chức bằng CSS Custom Properties (`:root`).
   - **KHÔNG** dùng framework backend nặng (Node.js Express, PHP, Python Flask/Django, Java Spring...). Ứng dụng chạy hoàn toàn bằng HTML/CSS/JS + `sql.js` phía trình duyệt; khi chạy cục bộ có file [server.py](./server.py) (chỉ dùng thư viện chuẩn Python `http.server`) để phục vụ file tĩnh và tự động ghi trực tiếp file SQLite `db/vietjet.db` xuống ổ cứng theo yêu cầu người dùng.
2. **Database SQLite phía Client:**
   - Sử dụng **`sql.js`** (SQLite biên dịch sang WebAssembly) để chạy truy vấn SQL thực thụ ngay trên trình duyệt.
   - Lưu trữ bền vững (persistence) file binary SQLite vào `IndexedDB` (hoặc `localStorage` fallback) để giữ nguyên dữ liệu giỏ hàng (`cart_items`) và đơn đăng ký (`bookings`) khi tải lại trang hoặc chuyển trang.
   - Không dùng mảng JS tĩnh thay thế cho truy vấn SQL khi lọc/tìm kiếm — mọi thao tác lọc chuyến bay, lọc tour, thêm/xóa giỏ hàng, tạo đơn hàng phải thực hiện qua SQLite (`SELECT`, `INSERT`, `UPDATE`, `DELETE`).
3. **Gửi Email không cần Backend:**
   - Tích hợp **EmailJS** (`@emailjs/browser` qua CDN) kết nối tới Gmail gửi đi **`nvhai061993@gmail.com`** để gửi email xác nhận thực tế đến email của khách hàng.
   - Bắt buộc có **chế độ dự phòng (Fallback Preview/Simulation)** khi người dùng chưa điền thông tin `PUBLIC_KEY` / `SERVICE_ID` / `TEMPLATE_ID` của EmailJS, giúp luồng đặt vé luôn hoạt động trơn tru và hiển thị bản xem trước email gửi từ `nvhai061993@gmail.com`.
4. **Hình ảnh & Tài nguyên:**
   - **Bắt buộc sử dụng 3 ảnh thương hiệu có sẵn trong thư mục `images/`** (giữ nguyên đường dẫn & tên file gốc, không xóa hoặc đổi tên):
     - `images/vietjet-logo.jpg` (554×554, tỷ lệ 1:1) — Logo thương hiệu trên Header, Footer, Favicon và logo hãng **VietJet Air (`VJ`)** trong danh sách hãng bay/chuyến bay/tour.
     - `images/vietjet-tiep-viet-1.jpg` (2560×1702, độ phân giải cao) — Ảnh Hero Banner chính ở Trang chủ (`index.html`), giữ tông sáng với lớp phủ dịu để chữ và hộp tìm kiếm nổi bật, không cắt mặt tiếp viên (`object-position: center 20%`).
     - `images/vietjet-may-bay.jpg` (558×358) — Ảnh minh họa máy bay trên trang Chi tiết chuyến bay (`flight-detail.html`), khối thông tin chuyến bay trong Chi tiết Tour (`tour-detail.html`) và thẻ nổi bật trên `flights.html` (hiển thị trong khung card vừa phải, không kéo giãn full-width gây vỡ nét).
   - Ảnh thumbnail của các tour du lịch phải đảm bảo tỷ lệ **600x400 (3:2)**, sử dụng `object-fit: cover` và không bị méo hình.
   - Logo các hãng hàng không khác (Vietnam Airlines, Singapore Airlines, Bamboo Airways, AirAsia, Thai Airways...) sử dụng SVG sắc nét trong `assets/images/airlines/`, có fallback text/badge nếu ảnh không tải được.

---

## 3. Bản Đồ Tài Liệu Dự Án

Trước khi viết code cho bất kỳ phần nào, hãy đọc tài liệu tương ứng:

| File | Mục đích |
| :--- | :--- |
| [PRD.md](./PRD.md) | Đặc tả chi tiết 6 trang, bộ lọc, luồng điều hướng và tiêu chí nghiệm thu |
| [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) | Bảng màu (`#ee1d23`), typography, layout, thiết kế từng component UI |
| [DATABASE.md](./DATABASE.md) | Cấu trúc bảng SQLite (`CREATE TABLE`), quan hệ dữ liệu và dữ liệu mẫu (seed data) |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Cấu trúc thư mục/file, luồng truyền tham số URL, tích hợp `sql.js` và EmailJS |
| [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) | Lộ trình triển khai theo từng giai đoạn, checklist kiểm thử & prompt mẫu |

---

## 4. Quy Chuẩn Viết Code

- **Semantic HTML5:** Dùng đúng thẻ `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<aside>`, `<footer>`.
- **An toàn XSS:** Luôn escape chuỗi người dùng nhập khi render HTML động (hoặc dùng `textContent`), và luôn dùng **Prepared Statements / Parameterized Queries** (`?`) khi truy vấn SQLite trong `sql.js`.
- **Responsive Design:** Hỗ trợ tốt 3 kích thước màn hình: Desktop (`>= 1024px`), Tablet (`768px - 1023px`), Mobile (`< 768px`).
- **Trạng thái rõ ràng:** Mọi danh sách lọc phải có trạng thái trống (Empty State) kèm nút "Đặt lại bộ lọc". Mọi hành động thêm/xóa giỏ hàng phải có phản hồi tức thì (Toast notification + cập nhật số badge Giỏ hàng trên Header).
- **Chạy cục bộ:** Vì `sql.js` tải file `.wasm`, luôn hướng dẫn mở dự án qua static server cục bộ (ví dụ: VS Code Live Server, `python -m http.server 8000` hoặc `npx serve`).

---

## 5. Phạm Vi 6 Trang Bắt Buộc

1. `index.html` — **Trang chủ**
2. `flights.html` — **Chuyến bay (Flights)**
3. `flight-detail.html` — **Chi tiết chuyến bay (Detail Flights)**
4. `tours.html` — **Tour du lịch (Tour)**
5. `tour-detail.html` — **Chi tiết Tour (Detail Tour)**
6. `cart.html` — **Giỏ hàng & Đăng ký (Cart)**
