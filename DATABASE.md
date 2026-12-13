# DATABASE.md — Thiết Kế Cơ Sở Dữ Liệu SQLite (Client-Side)

Website **Vietjet** không sử dụng backend nhưng yêu cầu dùng **SQLite**. Vì vậy, toàn bộ cơ sở dữ liệu được vận hành trực tiếp trên trình duyệt bằng **`sql.js`** (SQLite 3 biên dịch sang WebAssembly) kết hợp lưu trữ bền vững vào **IndexedDB** (fallback `localStorage`).

---

## 1. Cách Hoạt Động Của SQLite Không Backend

1. **Khởi tạo (`js/db.js`):**
   - Tải thư viện `sql.js` (`initSqlJs`) qua CDN (`https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js` + `sql-wasm.wasm`).
   - Nạp trực tiếp file SQLite vật lý **`db/vietjet.db`** trong thư mục dự án (bạn có thể mở trực tiếp `db/vietjet.db` bằng DB Browser for SQLite / SQLiteStudio / DBeaver để xem và chỉnh sửa dữ liệu gốc).
   - **Tự động phát hiện thay đổi file:** Nếu bạn sửa `db/vietjet.db` bằng phần mềm SQLite rồi tải lại trang (F5), `js/db.js` tự phát hiện mã băm file đã thay đổi và nạp bản mới ngay lập tức; ngược lại, nếu `db/vietjet.db` không đổi, trình duyệt nạp bản lưu trong `IndexedDB` để giữ nguyên giỏ hàng (`cart_items`) và đơn đặt chỗ (`bookings`).
   - Có dự phòng tự động từ `js/seed.js` nếu file `db/vietjet.db` không tải được.
2. **Lưu trữ bền vững (`saveDatabase()`):**
   - Sau mỗi thao tác ghi (`INSERT`, `UPDATE`, `DELETE` vào `cart_items`, `bookings`, `booking_items`), gọi `db.export()` để lấy `Uint8Array` và ghi lại vào `IndexedDB`.
   - Khi người dùng chuyển từ `flight-detail.html` sang `cart.html` hoặc tải lại trang (F5), dữ liệu vẫn còn nguyên vẹn.

---

## 2. Lược Đồ Cơ Sở Dữ Liệu (SQLite Schema)

```sql
PRAGMA foreign_keys = ON;

-- 1. Bảng Hãng Hàng Không
CREATE TABLE IF NOT EXISTS airlines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,           -- VD: 'VJ', 'VN', 'SQ', 'QH', 'AK', 'TG'
  name TEXT NOT NULL,                  -- VD: 'VietJet Air'
  logo_url TEXT NOT NULL,              -- Đường dẫn SVG/PNG trong assets/images/airlines/
  country TEXT NOT NULL
);

-- 2. Bảng Chuyến Bay
CREATE TABLE IF NOT EXISTS flights (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  flight_number TEXT NOT NULL UNIQUE,  -- VD: 'VJ120', 'VN215', 'SQ185'
  airline_id INTEGER NOT NULL,
  origin_code TEXT NOT NULL,           -- VD: 'SGN'
  origin_city TEXT NOT NULL,           -- VD: 'TP. Hồ Chí Minh'
  destination_code TEXT NOT NULL,      -- VD: 'HAN'
  destination_city TEXT NOT NULL,      -- VD: 'Hà Nội'
  departure_date TEXT NOT NULL,        -- Định dạng ISO 'YYYY-MM-DD'
  departure_time TEXT NOT NULL,        -- Định dạng 'HH:MM' (24h, VD: '07:30')
  arrival_time TEXT NOT NULL,          -- Định dạng 'HH:MM' (VD: '09:40')
  duration_minutes INTEGER NOT NULL,   -- VD: 130 (2g 10p)
  trip_type TEXT NOT NULL CHECK(trip_type IN ('one-way', 'round-trip')),
  is_direct INTEGER NOT NULL DEFAULT 1,      -- 1 = Bay thẳng, 0 = Quá cảnh
  is_multi_city INTEGER NOT NULL DEFAULT 0,  -- 1 = Nhiều thành phố, 0 = 1 chặng
  aircraft_type TEXT NOT NULL,         -- VD: 'Airbus A321neo', 'Boeing 787-9 Dreamliner'
  price_economy INTEGER NOT NULL,      -- Giá VND hạng Phổ thông
  price_business INTEGER NOT NULL,     -- Giá VND hạng Thương gia
  has_economy INTEGER NOT NULL DEFAULT 1,
  has_business INTEGER NOT NULL DEFAULT 1,
  services_economy_json TEXT NOT NULL, -- JSON mảng dịch vụ hạng Phổ thông
  services_business_json TEXT NOT NULL,-- JSON mảng dịch vụ hạng Thương gia
  seats_available INTEGER NOT NULL DEFAULT 20,
  FOREIGN KEY (airline_id) REFERENCES airlines(id)
);

-- 3. Bảng Tour Du Lịch
CREATE TABLE IF NOT EXISTS tours (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,                 -- Tên tour
  travel_agency TEXT NOT NULL,         -- Hãng du lịch (Vietravel, Saigontourist...)
  thumbnail_url TEXT NOT NULL,         -- Ảnh tỷ lệ 600x400
  duration_text TEXT NOT NULL,         -- VD: '4 Ngày 3 Đêm'
  days INTEGER NOT NULL,
  nights INTEGER NOT NULL,
  price INTEGER NOT NULL,              -- Giá tour trọn gói (VND)
  airline_id INTEGER NOT NULL,         -- Hãng bay đi kèm
  origin_code TEXT NOT NULL,
  origin_city TEXT NOT NULL,
  destination_code TEXT NOT NULL,
  destination_city TEXT NOT NULL,
  departure_date TEXT NOT NULL,        -- 'YYYY-MM-DD'
  departure_time TEXT NOT NULL,        -- 'HH:MM' (dùng để filter theo giờ cất cánh)
  flight_duration_minutes INTEGER NOT NULL,
  aircraft_type TEXT NOT NULL,         -- VD: 'Airbus A321', 'Boeing 787'
  services_json TEXT NOT NULL,         -- JSON mảng dịch vụ bao gồm trong tour
  itinerary_json TEXT NOT NULL,        -- JSON lịch trình theo từng ngày [{day, title, description}]
  is_featured INTEGER NOT NULL DEFAULT 0, -- 1 = Hiển thị ở 8 tour nổi bật Trang chủ
  FOREIGN KEY (airline_id) REFERENCES airlines(id)
);

-- 4. Bảng Giỏ Hàng
CREATE TABLE IF NOT EXISTS cart_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_type TEXT NOT NULL CHECK(item_type IN ('flight', 'tour')),
  item_id INTEGER NOT NULL,            -- ID trong bảng flights hoặc tours
  fare_class TEXT,                     -- 'economy' | 'business' (NULL nếu là tour)
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price INTEGER NOT NULL,         -- Đơn giá tại thời điểm chọn (VND)
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 5. Bảng Đơn Đăng Ký / Đặt Chỗ
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_code TEXT NOT NULL UNIQUE,   -- VD: 'VJ-20261213-4821'
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_id_number TEXT NOT NULL,
  notes TEXT,
  total_amount INTEGER NOT NULL,
  sender_email TEXT NOT NULL DEFAULT 'nvhai061993@gmail.com',
  email_status TEXT NOT NULL DEFAULT 'pending', -- 'sent' | 'simulated' | 'failed'
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 6. Bảng Chi Tiết Đơn Đặt Chỗ
CREATE TABLE IF NOT EXISTS booking_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL,
  item_type TEXT NOT NULL CHECK(item_type IN ('flight', 'tour')),
  item_id INTEGER NOT NULL,
  title_snapshot TEXT NOT NULL,        -- Lưu tên chuyến bay/tour tại thời điểm đặt
  fare_class TEXT,
  quantity INTEGER NOT NULL,
  unit_price INTEGER NOT NULL,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);
```

---

## 3. Quy Cách Dữ Liệu Mẫu (Seed Data)

Dữ liệu mẫu phải đủ phong phú để **mọi bộ lọc** trên `flights.html` và `tours.html` đều có kết quả thực tế để kiểm thử:

### 3.1. Hãng Hàng Không (`airlines` — tối thiểu 6 hãng)
| Mã (`code`) | Tên hãng (`name`) | Logo (`logo_url`) | Quốc gia |
| :--- | :--- | :--- | :--- |
| `VJ` | VietJet Air | `images/vietjet-logo.jpg` | Việt Nam |
| `VN` | Vietnam Airlines | `assets/images/airlines/vn.svg` | Việt Nam |
| `SQ` | Singapore Airlines | `assets/images/airlines/sq.svg` | Singapore |
| `QH` | Bamboo Airways | `assets/images/airlines/qh.svg` | Việt Nam |
| `AK` | AirAsia | `assets/images/airlines/ak.svg` | Malaysia |
| `TG` | Thai Airways | `assets/images/airlines/tg.svg` | Thái Lan |

### 3.2. Chuyến Bay (`flights` — tối thiểu 20 chuyến bay)
Cần phân bổ đều các tiêu chí sau:
- **Hãng bay:** Cả 6 hãng (trong đó VietJet Air có nhiều chuyến nhất, ~6 chuyến; các hãng còn lại 2–4 chuyến mỗi hãng).
- **Tuyến bay đa dạng:**
  - Nội địa: `SGN ↔ HAN`, `SGN ↔ DAD`, `SGN ↔ PQC`, `HAN ↔ DAD`, `HAN ↔ CXR`.
  - Quốc tế: `SGN → SIN`, `SGN → BKK`, `HAN → ICN`, `SGN → NRT`, `HAN → SIN`.
- **Loại vé & hành trình:**
  - Có đủ chuyến `one-way` và `round-trip`.
  - Có cả `is_direct = 1` (Bay thẳng) và `is_direct = 0` (Quá cảnh).
  - Có tối thiểu 3–4 chuyến `is_multi_city = 1` (Nhiều thành phố, VD: `SGN → HAN → NRT` hoặc `SGN → BKK → SIN`).
- **Khung giờ cất cánh:** Đủ cả 4 khung giờ (`00:00–05:59`, `06:00–11:59`, `12:00–17:59`, `18:00–23:59`).
- **Loại máy bay:** Đa dạng `Airbus A321neo`, `Airbus A320`, `Airbus A350-900`, `Boeing 787-9 Dreamliner`, `Boeing 737 MAX 8`, `Boeing 777-300ER`.
- **Giá vé:** Phổ thông từ `1.150.000 ₫` đến `8.500.000 ₫`; Thương gia cao hơn khoảng 1.8x – 2.5x so với Phổ thông (có ít nhất 1–2 chuyến chỉ có Phổ thông hoặc có cả 2 để test bộ lọc hạng dịch vụ).

### 3.3. Tour Du Lịch (`tours` — tối thiểu 10 tour, đúng 8 tour `is_featured = 1`)
- **8 tour nổi bật hiển thị trên Trang chủ (`is_featured = 1`):**
  1. **Phú Quốc — Đảo Ngọc & Cáp Treo Hòn Thơm** (Vietjet Holidays | `3 Ngày 2 Đêm` | VietJet Air | Airbus A321neo)
  2. **Đà Nẵng – Hội An – Bà Nà Hills** (Vietravel | `4 Ngày 3 Đêm` | Vietnam Airlines | Airbus A321)
  3. **Singapore – Sentosa – Gardens by the Bay** (Saigontourist | `4 Ngày 3 Đêm` | Singapore Airlines | Boeing 787-10)
  4. **Bangkok – Pattaya – Đảo San Hô** (Fiditour | `5 Ngày 4 Đêm` | Thai Airways | Airbus A350-900)
  5. **Hà Nội – Hạ Long – Ninh Bình Di Sản** (BenThanh Tourist | `4 Ngày 3 Đêm` | Bamboo Airways | Airbus A320neo)
  6. **Kuala Lumpur – Cao Nguyên Genting** (Vietravel | `4 Ngày 3 Đêm` | AirAsia | Airbus A320)
  7. **Seoul – Đảo Nami – Công Viên Everland** (Vietjet Holidays | `5 Ngày 4 Đêm` | VietJet Air | Airbus A330-300)
  8. **Tokyo – Núi Phú Sĩ – Kyoto Mùa Lễ Hội** (Saigontourist | `6 Ngày 5 Đêm` | Vietnam Airlines | Boeing 787-9 Dreamliner)
- **Thêm 2–4 tour bổ sung (`is_featured = 0`)** trên trang `tours.html` (VD: Nha Trang, Đà Lạt, Đài Bắc, Bali) để kiểm thử lọc giá, hãng bay và giờ cất cánh đa dạng hơn.
- **Ảnh thumbnail:** Tất cả ảnh tour dùng kích thước/tỷ lệ `600x400` (có thể dùng ảnh nội bộ SVG/JPG sắc nét hoặc URL ảnh chuẩn `w=600&h=400&fit=crop` có fallback ảnh nội bộ khi offline).
- **Lịch trình (`itinerary_json`):** Mỗi tour có đầy đủ lịch trình chi tiết cho từng ngày tương ứng với số `days`.

---

## 4. Mẫu Truy Vấn SQL Tham Khảo

### 4.1. Lọc Chuyến Bay (`flights.html`)
```sql
SELECT f.*, a.code AS airline_code, a.name AS airline_name, a.logo_url AS airline_logo
FROM flights f
JOIN airlines a ON f.airline_id = a.id
WHERE 1 = 1
  -- Ví dụ các điều kiện ghép động bằng parameterized query (?):
  AND f.origin_code = ?
  AND f.destination_code = ?
  AND f.trip_type IN (?, ?)
  AND f.is_direct = 1
  AND a.code IN (?, ?)
  AND (
    (f.departure_time >= '06:00' AND f.departure_time < '12:00')
    OR (f.departure_time >= '12:00' AND f.departure_time < '18:00')
  )
ORDER BY f.price_economy ASC; -- Hoặc DESC / price_business ASC/DESC
```

### 4.2. Lọc Tour Du Lịch (`tours.html`)
```sql
SELECT t.*, a.code AS airline_code, a.name AS airline_name, a.logo_url AS airline_logo
FROM tours t
JOIN airlines a ON t.airline_id = a.id
WHERE 1 = 1
  AND a.code IN (?, ?)
  AND (t.departure_time >= '06:00' AND t.departure_time < '12:00')
ORDER BY t.price ASC; -- Hoặc DESC
```

### 4.3. Truy Vấn Giỏ Hàng (`cart.html`)
```sql
SELECT
  c.id AS cart_id,
  c.item_type,
  c.item_id,
  c.fare_class,
  c.quantity,
  c.unit_price,
  f.flight_number, f.origin_code AS f_origin, f.destination_code AS f_dest,
  f.departure_date AS f_date, f.departure_time AS f_time,
  af.name AS f_airline_name,
  t.title AS tour_title, t.duration_text AS tour_duration,
  t.departure_date AS t_date, t.thumbnail_url AS tour_thumb,
  at.name AS t_airline_name
FROM cart_items c
LEFT JOIN flights f ON c.item_type = 'flight' AND c.item_id = f.id
LEFT JOIN airlines af ON f.airline_id = af.id
LEFT JOIN tours t ON c.item_type = 'tour' AND c.item_id = t.id
LEFT JOIN airlines at ON t.airline_id = at.id
ORDER BY c.created_at DESC;
```
