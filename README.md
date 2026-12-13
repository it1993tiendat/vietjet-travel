# Vietjet Travel — Website Đặt Vé Máy Bay & Tour Du Lịch

Website lĩnh vực du lịch **Vietjet** được xây dựng bằng **HTML5, CSS3, JavaScript thuần** (tông sáng nền trắng, màu chủ đạo đỏ `#ee1d23`) kết hợp cơ sở dữ liệu trực tuyến **Supabase PostgreSQL** (`https://geopvieetgkrpkdoevgb.supabase.co`), tầng truy vấn nhanh phía client `sql.js` (kèm bản sao lưu offline `db/vietjet.db`) và gửi email xác nhận qua **EmailJS**.

## Các Trang Chính

| Trang | File | Chức năng |
| :--- | :--- | :--- |
| **Trang chủ** | `index.html` | Tìm kiếm chuyến bay (khứ hồi/một chiều, điểm đi/đến, ngày đi/về), **8 tour du lịch nổi bật** (`600x400`), logo **6 hãng hàng không** đối tác |
| **Chuyến bay** | `flights.html` | Lọc SQLite đa điều kiện (giá tăng/giảm, khứ hồi/một chiều, bay thẳng/nhiều thành phố, hãng bay, khung giờ cất cánh, hạng Phổ thông/Thương gia) |
| **Chi tiết chuyến bay** | `flight-detail.html` | Thông tin hành trình, hãng bay, loại máy bay (Boeing/Airbus), chọn **Hạng Phổ Thông** / **Hạng Thương Gia**, lưu vào Giỏ hàng |
| **Tour du lịch** | `tours.html` | Lọc SQLite theo giá tăng/giảm, hãng hàng không, khung giờ cất cánh |
| **Chi tiết Tour** | `tour-detail.html` | Thông tin chuyến bay đi kèm, loại máy bay, lịch trình chi tiết từng ngày (timeline) và lưu vào Giỏ hàng |
| **Giỏ hàng & Đăng ký** | `cart.html` | Xem/xóa từng mục hoặc xóa toàn bộ giỏ hàng, nhập thông tin cá nhân, hoàn tất đặt chỗ & gửi email xác nhận từ `nvhai061993@gmail.com` |
| **Quản trị Admin** | `admin.html` | Xác thực qua **Supabase Auth** (JWT + RLS, không lưu user/pass ở frontend), Dashboard thống kê, quản lý Đơn đăng ký, CRUD Chuyến bay/Tour/Hãng bay, **Quản lý Tài khoản 3 vai trò (`Admin`, `Staff`, `Khách hàng`)** qua Edge Function `admin-users` |

## Cách Chạy Cục Bộ (Tự Động Ghi Trực Tiếp Xuống `db/vietjet.db`)

Yêu cầu máy có sẵn **Python 3** (không cần cài thêm thư viện ngoài):

```powershell
py server.py
```

Sau đó mở trình duyệt:
- **Website khách hàng:** `http://localhost:8088`
- **Trang quản trị Admin:** `http://localhost:8088/admin.html` *(đăng nhập bằng tài khoản quản trị lưu trên Supabase Auth — Authentication → Users)*
- **Mở Database bằng phần mềm SQLite:** mở trực tiếp file `db/vietjet.db` (DB Browser for SQLite / SQLiteStudio / DBeaver).

## Cấu Hình Gửi Email Thật (EmailJS)

Mặc định hệ thống chạy sẵn chế độ **Xem trước Email** trong modal hoàn thành đặt chỗ. Để gửi email thật từ `nvhai061993@gmail.com` tới email khách hàng, điền 3 khóa EmailJS vào `js/email-config.js` theo hướng dẫn tại [ARCHITECTURE.md](./ARCHITECTURE.md).

## Bộ Tài Liệu Đặc Tả Dự Án (`.MD`)

- [AGENTS.md](./AGENTS.md) — Quy tắc dự án cho Antigravity
- [PRD.md](./PRD.md) — Đặc tả chi tiết tính năng 6 trang
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) — Quy chuẩn giao diện UI/UX (`#ee1d23`)
- [DATABASE.md](./DATABASE.md) — Thiết kế cơ sở dữ liệu SQLite (`db/vietjet.db`)
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Kiến trúc dự án & cấu hình EmailJS
- [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) — Lộ trình triển khai & kiểm thử
