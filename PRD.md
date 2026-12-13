# PRD.md — Đặc Tả Yêu Cầu Sản Phẩm Website Du Lịch Vietjet

## 1. Mục Tiêu Sản Phẩm

Xây dựng website du lịch **Vietjet** giúp người dùng:
- Tìm kiếm, lọc và đặt vé máy bay từ nhiều hãng hàng không khác nhau.
- Khám phá, lọc và đặt các tour du lịch trọn gói kèm thông tin chuyến bay và lịch trình chi tiết.
- Quản lý giỏ hàng (chuyến bay + tour), nhập thông tin cá nhân, hoàn tất đăng ký và nhận email xác nhận gửi từ **`it93tiendat@gmail.com`**.

---

## 2. Thành Phần Dùng Chung (Mọi Trang)

### 2.1. Thanh Điều Hướng (Header / Navbar)
- Cố định nhẹ trên cùng (sticky), nền trắng `#FFFFFF`, đổ bóng mảnh.
- **Trái:** Logo **Vietjet** sử dụng ảnh `images/vietjet-logo.jpg` (bo góc nhẹ) kết hợp chữ thương hiệu **Vietjet** màu đỏ `#ee1d23` (click về `index.html`). Đồng thời dùng `images/vietjet-logo.jpg` làm favicon trang.
- **Giữa:** Liên kết điều hướng:
  - `Trang chủ` (`index.html`)
  - `Chuyến bay` (`flights.html`)
  - `Tour du lịch` (`tours.html`)
  - Đánh dấu mục đang hoạt động (active state) màu `#ee1d23`.
- **Phải:** Nút **Giỏ hàng** (`cart.html`) kèm icon giỏ hàng và **badge số lượng** sản phẩm hiện có trong SQLite `cart_items` (tự động cập nhật theo thời gian thực).

### 2.2. Chân Trang (Footer)
- Nền sáng nhẹ (`#F8F9FA`) với viền trên nổi bật hoặc điểm nhấn đỏ `#ee1d23`.
- Thông tin thương hiệu Vietjet, liên kết nhanh đến các trang, thông tin liên hệ (`it93tiendat@gmail.com`).

---

## 3. Đặc Tả Chi Tiết Từng Trang

### Trang 1: Trang Chủ (`index.html`)

#### 3.1.1. Khu vực Hero & Form Tìm Kiếm Chuyến Bay
- Banner tông sáng, điểm nhấn màu đỏ `#ee1d23` hiện đại, sạch sẽ, sử dụng ảnh độ phân giải cao **`images/vietjet-tiep-viet-1.jpg`** làm ảnh Hero chính (có lớp phủ gradient trắng sáng nhẹ giúp chữ tiêu đề và form tìm kiếm luôn sắc nét, dễ đọc; căn `object-position` để giữ trọn hình ảnh tiếp viên và đuôi máy bay).
- Form tìm kiếm chuyến bay gồm:
  - **Loại vé (Radio / Toggle Tabs):**
    - `Vé khứ hồi` (`round-trip`)
    - `Vé một chiều` (`one-way`)
  - **Điểm xuất phát (`from`):** Dropdown / danh sách sân bay & thành phố (VD: TP. Hồ Chí Minh (SGN), Hà Nội (HAN), Đà Nẵng (DAD), Phú Quốc (PQC), Nha Trang (CXR)...).
  - **Nút hoán đổi (Swap):** Đổi nhanh điểm xuất phát ↔ điểm đến.
  - **Điểm đến (`to`):** Dropdown / danh sách điểm đến trong nước & quốc tế (VD: Hà Nội (HAN), Singapore (SIN), Bangkok (BKK), Seoul (ICN), Tokyo (NRT), Đà Nẵng (DAD), Phú Quốc (PQC)...).
  - **Ngày đi (`departDate`):** Input chọn ngày (`type="date"`).
  - **Ngày về (`returnDate`):** Input chọn ngày (`type="date"`). Khi chọn `Vé một chiều`, trường Ngày về được vô hiệu hóa hoặc ẩn đi; khi chọn `Vé khứ hồi`, trường Ngày về bắt buộc >= Ngày đi.
  - **Nút "Tìm Kiếm" (màu đỏ `#ee1d23`):**
    - Khi click sẽ điều hướng sang trang Chuyến Bay kèm tham số lọc:
      `flights.html?tripType=<round-trip|one-way>&from=<CODE>&to=<CODE>&depart=<YYYY-MM-DD>&return=<YYYY-MM-DD>`

#### 3.1.2. Khu vực Tour Du Lịch Nổi Bật
- Tiêu đề mục (VD: "Tour Du Lịch Nổi Bật") + liên kết "Xem tất cả tour →" dẫn sang `tours.html`.
- Hiển thị chính xác **8 tour du lịch nổi bật** (truy vấn từ bảng `tours` với `is_featured = 1 LIMIT 8`).
- Bố cục lưới: 4 cột x 2 hàng trên Desktop, 2 cột trên Tablet, 1 cột trên Mobile.
- Mỗi thẻ Tour gồm đầy đủ thông tin:
  - **Hình thumbnail kích thước/tỷ lệ `600x400`** (aspect-ratio `3/2`, hiển thị sắc nét, hiệu ứng zoom nhẹ khi hover).
  - Tên tour du lịch.
  - **Hãng du lịch** (Travel Agency, VD: Vietravel, Saigontourist, Vietjet Holidays, Fiditour, BenThanh Tourist...).
  - **Số ngày/đêm** (VD: `3 Ngày 2 Đêm`, `4 Ngày 3 Đêm`, `5 Ngày 4 Đêm`).
  - **Giá tour** nổi bật màu đỏ `#ee1d23` (VD: `6.990.000 ₫`).
- **Hành động Click:** Click vào thẻ tour sẽ dẫn đến trang **Tour** (`tours.html?highlight=<tour_id>` hoặc `tours.html` với tour đó được làm nổi bật/gợi ý đầu danh sách để người dùng tiếp tục xem và lọc).

#### 3.1.3. Khu vực Hãng Hàng Không Đối Tác
- Tiêu đề mục (VD: "Đối Tác Hàng Không").
- Hiển thị danh sách logo các hãng hàng không nổi tiếng:
  1. **VietJet Air** (`VJ`) — sử dụng ảnh thật `images/vietjet-logo.jpg`
  2. **Vietnam Airlines** (`VN`)
  3. **Singapore Airlines** (`SQ`)
  4. **Bamboo Airways** (`QH`)
  5. **AirAsia** (`AK`)
  6. **Thai Airways** (`TG`)
  *(Có thể bổ sung thêm Korean Air `KE`, EVA Air `BR`)*
- **Hành động Click:** Click vào logo của bất kỳ hãng hàng không nào sẽ dẫn đến trang **Chuyến Bay** và tự động lọc theo hãng đó:
  `flights.html?airline=<AIRLINE_CODE>` (VD: `flights.html?airline=VJ`).

---

### Trang 2: Chuyến Bay (`flights.html`)

#### 3.2.1. Thanh Tóm Tắt Tìm Kiếm (Phía Trên)
- Hiển thị nhanh tiêu chí tìm kiếm đang áp dụng (điểm đi → điểm đến, ngày đi, loại vé) và cho phép chỉnh sửa nhanh hoặc xóa bộ lọc.
- Đọc tự động các query params từ URL (`tripType`, `from`, `to`, `depart`, `return`, `airline`) để đồng bộ trạng thái bộ lọc ngay khi vào trang.

#### 3.2.2. Cột Bộ Lọc Bên Trái (Filter Sidebar)
Tất cả bộ lọc hoạt động kết hợp (AND giữa các nhóm lọc, OR trong cùng một nhóm checkbox) và truy vấn trực tiếp từ SQLite:
1. **Sắp xếp giá vé:**
   - Giá tăng dần (`price_asc`)
   - Giá giảm dần (`price_desc`)
2. **Loại vé & Hành trình:**
   - `Vé khứ hồi` (`round-trip`)
   - `Vé một chiều` (`one-way`)
   - `Bay thẳng` (`direct`)
   - `Nhiều thành phố` (`multi-city`)
3. **Các hãng hàng không (Checkbox):**
   - VietJet Air, Vietnam Airlines, Singapore Airlines, Bamboo Airways, AirAsia, Thai Airways...
4. **Thời gian cất cánh (giờ) (Checkbox khung giờ):**
   - Sáng sớm: `00:00 - 06:00`
   - Buổi sáng: `06:00 - 12:00`
   - Buổi chiều: `12:00 - 18:00`
   - Buổi tối: `18:00 - 24:00`
5. **Hạng dịch vụ:**
   - `Phổ thông` (Economy)
   - `Thương gia` (Business)
   *(Khi lọc theo hạng Thương gia, giá hiển thị trên thẻ chuyến bay ưu tiên hiển thị giá Hạng Thương Gia; mặc định hoặc Phổ thông hiển thị giá Hạng Phổ Thông).*
6. **Nút "Xóa bộ lọc":** Đặt lại toàn bộ bộ lọc về mặc định.

#### 3.2.3. Cột Danh Sách Chuyến Bay Bên Phải
- Hiển thị tổng số chuyến bay tìm thấy.
- Mỗi thẻ chuyến bay (Flight Card) hiển thị:
  - Logo + Tên **hãng hàng không** + Số hiệu chuyến bay (VD: `VJ120`).
  - **Điểm đi → Điểm đến** (mã sân bay & tên thành phố).
  - **Ngày cất cánh** (VD: `20/12/2026`).
  - Giờ cất cánh → Giờ hạ cánh & **Thời gian bay** (VD: `2g 10p`), nhãn `Bay thẳng` / `Nhiều thành phố` / `Khứ hồi` / `Một chiều`.
  - **Dịch vụ** nổi bật (hiển thị dạng icon/chip: Hành lý xách tay 7kg, Suất ăn, Đổi lịch bay, Phòng chờ...).
  - **Giá tiền** nổi bật màu `#ee1d23` (hiển thị theo hạng dịch vụ đang chọn hoặc giá từ Phổ thông).
  - Nút **"Chọn chuyến bay"** (hoặc click toàn thẻ).
- **Hành động Click:** Dẫn sang trang Chi tiết chuyến bay: `flight-detail.html?id=<flight_id>`.

---

### Trang 3: Chi Tiết Chuyến Bay (`flight-detail.html`)

#### 3.3.1. Thông Tin Chuyến Bay
- Breadcrumb: `Trang chủ > Chuyến bay > Chi tiết chuyến bay`.
- Card tổng quan hành trình bay:
  - Ảnh minh họa máy bay **`images/vietjet-may-bay.jpg`** (đặt trong khung ảnh gọn đẹp tỷ lệ ~3:2, bo góc `12px`, giữ nguyên độ sắc nét).
  - **Hãng bay** (logo — dùng `images/vietjet-logo.jpg` cho VietJet Air, tên hãng, số hiệu chuyến bay).
  - **Điểm đi** (tên thành phố, mã sân bay, giờ cất cánh, ngày cất cánh).
  - **Điểm đến** (tên thành phố, mã sân bay, giờ hạ cánh).
  - **Thời gian bay** (timeline minh họa đường bay từ điểm đi đến điểm đến).
  - **Loại máy bay** (VD: `Airbus A321neo`, `Boeing 787-9 Dreamliner`, `Airbus A350-900`, `Boeing 737 MAX 8`).
  - Loại hành trình (Bay thẳng / Nhiều thành phố, Một chiều / Khứ hồi).

#### 3.3.2. Chọn Giá Vé: Hạng Phổ Thông & Hạng Thương Gia
> **Lưu ý về ảnh tham khảo ("giống trong hình"):** Do chưa có file ảnh mẫu đính kèm trong workspace, thiết kế mặc định sử dụng 2 thẻ so sánh hạng vé chuẩn hàng không (side-by-side cards) với bố cục rõ ràng, trực quan. Nếu người dùng cung cấp ảnh mẫu sau, Antigravity sẽ điều chỉnh bố cục/icon của 2 thẻ này khớp đúng với hình.

- Hiển thị **2 thẻ hạng vé song song** để người dùng chọn (radio card tương tác, thẻ được chọn có viền đỏ `#ee1d23` và badge "Đang chọn"):
  1. **Hạng Phổ Thông (Economy):**
     - Giá vé Phổ Thông (từ `price_economy`).
     - Quyền lợi chi tiết (dấu tích xanh / dấu gạch):
       - Hành lý xách tay: 7kg miễn phí
       - Hành lý ký gửi: Mua thêm (hoặc 20kg tùy hãng)
       - Chọn chỗ ngồi tiêu chuẩn
       - Suất ăn: Theo chính sách hãng
       - Đổi vé / Hoàn vé: Có thu phí
  2. **Hạng Thương Gia (Business):**
     - Giá vé Thương Gia (từ `price_business`), gắn nhãn nổi bật (VD: "Cao cấp" / "Trải nghiệm tốt nhất").
     - Quyền lợi chi tiết:
       - Hành lý xách tay: 14kg–18kg miễn phí
       - Hành lý ký gửi: 30kg–40kg miễn phí
       - Ưu tiên làm thủ tục (Check-in & Boarding)
       - Sử dụng Phòng chờ Thương Gia (VIP Lounge)
       - Suất ăn nóng & đồ uống cao cấp miễn phí
       - Chỗ ngồi rộng rãi, đổi vé linh hoạt
- Cho phép chọn **số lượng hành khách** (mặc định `1`, tăng/giảm từ 1 đến 9) và tự động tính tổng tiền tạm tính.

#### 3.3.3. Lưu Vào Giỏ Hàng
- Nút **"Chọn chuyến bay / Thêm vào giỏ hàng"** (màu `#ee1d23`).
- Khi click:
  - Thực hiện `INSERT` vào bảng `cart_items` trong SQLite (lưu `item_type = 'flight'`, `item_id`, `fare_class = 'economy' | 'business'`, `quantity`, `unit_price`).
  - Đồng bộ lưu database vào `IndexedDB` / `localStorage`.
  - Cập nhật số lượng trên badge Giỏ Hàng ở Header.
  - Hiển thị thông báo thành công kèm 2 lựa chọn: **"Xem Giỏ Hàng"** (`cart.html`) hoặc **"Tiếp tục tìm kiếm"**.

---

### Trang 4: Tour Du Lịch (`tours.html`)

#### 3.4.1. Cột Bộ Lọc Bên Trái (Filter Sidebar)
Truy vấn kết hợp trực tiếp từ bảng `tours` kết nối (`JOIN`) bảng `airlines` trong SQLite:
1. **Sắp xếp giá vé:**
   - Giá tăng dần (`price_asc`)
   - Giá giảm dần (`price_desc`)
2. **Các hãng hàng không (Checkbox):**
   - VietJet Air, Vietnam Airlines, Singapore Airlines, Bamboo Airways, AirAsia, Thai Airways...
3. **Thời gian cất cánh (giờ) (Checkbox khung giờ):**
   - Sáng sớm: `00:00 - 06:00`
   - Buổi sáng: `06:00 - 12:00`
   - Buổi chiều: `12:00 - 18:00`
   - Buổi tối: `18:00 - 24:00`
4. **Nút "Xóa bộ lọc"**.

#### 3.4.2. Cột Danh Sách Tour Bên Phải
- Hiển thị tổng số tour phù hợp.
- Nếu URL có `?highlight=<tour_id>` (từ Trang chủ chuyển sang), đánh dấu nổi bật tour đó hoặc cuộn nhẹ tới nó.
- Mỗi thẻ Tour hiển thị:
  - Hình thumbnail tỷ lệ `600x400`.
  - Tên tour & **Hãng du lịch** + **Số ngày/đêm**.
  - **Hãng bay** (logo + tên hãng hàng không đi kèm tour).
  - **Ngày cất cánh** & giờ cất cánh.
  - **Thời gian bay** (VD: `2g 05p`).
  - **Dịch vụ** bao gồm (chips: Vé máy bay khứ hồi, Khách sạn 4★, Xe đưa đón, Hướng dẫn viên, Bữa ăn theo chương trình...).
  - **Giá tiền** nổi bật màu `#ee1d23`.
  - Nút **"Xem chi tiết / Chọn tour"**.
- **Hành động Click:** Dẫn đến trang Chi tiết Tour: `tour-detail.html?id=<tour_id>`.

---

### Trang 5: Chi Tiết Tour (`tour-detail.html`)

#### 3.5.1. Tổng Quan Tour & Thông Tin Chuyến Bay
- Breadcrumb: `Trang chủ > Tour du lịch > Chi tiết tour`.
- Hình ảnh lớn của tour (tỷ lệ 3:2), tên tour, hãng du lịch, số ngày/đêm, giá tour.
- Khối **Thông tin chuyến bay đi kèm**:
  - Kèm hình minh họa máy bay **`images/vietjet-may-bay.jpg`** (khung nhỏ gọn bên cạnh thông số chuyến bay) và logo hãng bay.
  - **Điểm đi**, **điểm đến** (mã sân bay & thành phố).
  - **Ngày cất cánh**, giờ bay, **thời gian bay**.
  - **Hãng bay** (logo + tên hãng).
  - **Loại máy bay** (VD: `Airbus A321`, `Boeing 787`, `Airbus A350`...).

#### 3.5.2. Lịch Trình Chuyến Đi (Itinerary)
- Hiển thị chi tiết từng ngày theo dạng **Timeline dọc** hoặc **Accordion có thể mở/đóng**:
  - VD: `Ngày 1: TP.HCM – Phú Quốc – Sunset Sanato` (mô tả sáng/trưa/tối)
  - `Ngày 2: Khám phá 4 đảo – Cáp treo Hòn Thơm`
  - `Ngày 3: Mua sắm đặc sản – Bay về TP.HCM`
- Khu vực **Dịch vụ bao gồm** (danh sách dấu tích).

#### 3.5.3. Đặt Tour & Lưu Vào Giỏ Hàng
- Khối tóm tắt giá (sticky bên phải trên desktop):
  - Đơn giá / khách.
  - Chọn số lượng khách (mặc định `1`).
  - Tổng tạm tính.
  - Nút **"Chọn tour / Thêm vào giỏ hàng"** (màu `#ee1d23`).
- Khi click:
  - `INSERT` vào bảng `cart_items` trong SQLite (`item_type = 'tour'`, `item_id`, `quantity`, `unit_price`).
  - Cập nhật badge Giỏ Hàng + hiện thông báo xác nhận có nút chuyển sang `cart.html`.

---

### Trang 6: Giỏ Hàng & Đăng Ký (`cart.html`)

#### 3.6.1. Danh Sách Chuyến Bay & Tour Đã Chọn
- Truy vấn toàn bộ mục từ bảng `cart_items` kết hợp thông tin từ `flights` / `tours` và `airlines`.
- Phân biệt rõ bằng nhãn: `Chuyến bay` (kèm hạng vé Phổ Thông / Thương Gia) và `Tour du lịch` (kèm số ngày/đêm, ngày khởi hành).
- Cho phép:
  - Tăng/giảm số lượng hành khách.
  - **Xóa từng mục** khỏi giỏ hàng (`DELETE FROM cart_items WHERE id = ?`).
  - Nút **"Xóa toàn bộ giỏ hàng"** (`DELETE FROM cart_items`) kèm hộp thoại xác nhận.
- Hiển thị **Tổng tiền thanh toán**.
- Khi giỏ hàng trống: hiển thị thông báo trống kèm nút điều hướng nhanh về `flights.html` và `tours.html`.

#### 3.6.2. Form Nhập Thông Tin Cá Nhân
Bắt buộc validate trước khi cho phép đăng ký:
- **Họ và tên** (bắt buộc, tối thiểu 2 từ).
- **Email khách hàng** (bắt buộc, đúng định dạng email — dùng để nhận email xác nhận).
- **Số điện thoại** (bắt buộc, định dạng số điện thoại VN 10 chữ số).
- **Số CCCD / Hộ chiếu** (bắt buộc).
- **Ghi chú thêm** (tùy chọn).

#### 3.6.3. Xử Lý Đăng Ký & Gửi Email Xác Nhận
- Nút **"Đăng ký"** (màu `#ee1d23`, chỉ kích hoạt khi giỏ hàng có ít nhất 1 mục).
- Luồng xử lý khi nhấn **Đăng ký**:
  1. Validate toàn bộ trường thông tin cá nhân.
  2. Tạo mã đặt chỗ duy nhất (VD: `VJ-20261213-8492`).
  3. Lưu đơn hàng vào bảng `bookings` và chi tiết vào `booking_items` trong SQLite.
  4. **Gửi email xác nhận** từ **`it93tiendat@gmail.com`** tới **email của khách hàng** thông qua EmailJS (nội dung gồm mã đặt chỗ, họ tên khách, danh sách chuyến bay/tour đã đặt, tổng số tiền).
  5. Xóa sạch bảng `cart_items` trong SQLite và cập nhật badge giỏ hàng về `0`.
  6. Hiển thị **Modal / Giao diện Thông báo hoàn thành** rõ ràng (icon check xanh, mã đặt chỗ, tóm tắt đơn hàng, trạng thái gửi email từ `it93tiendat@gmail.com` đến email khách hàng, nút về Trang chủ).

---

## 4. Tiêu Chí Nghiệm Thu Tổng Thể

- [ ] Tất cả 6 trang hoạt động mượt mà với HTML, CSS, JS thuần, không cần backend.
- [ ] Dữ liệu chuyến bay, tour, hãng hàng không, giỏ hàng và đơn đặt chỗ được đọc/ghi thực sự trên SQLite (`sql.js`) và không mất khi F5/chuyển trang.
- [ ] Giao diện nền trắng, tông sáng, màu chủ đạo `#ee1d23`, hiển thị đẹp trên cả Desktop và Mobile.
- [ ] Trang chủ hiển thị đúng 8 tour nổi bật với ảnh `600x400`, đủ thông tin hãng du lịch, số ngày/đêm, giá tour; logo các hãng bay bấm vào chuyển sang `flights.html` có lọc đúng hãng.
- [ ] Bộ lọc trên `flights.html` và `tours.html` lọc chính xác theo từng điều kiện và khi kết hợp nhiều điều kiện.
- [ ] Trang `flight-detail.html` cho phép chọn giữa Hạng Phổ Thông và Hạng Thương Gia và lưu đúng giá vào giỏ hàng.
- [ ] Trang `tour-detail.html` hiển thị đầy đủ thông tin chuyến bay, loại máy bay và lịch trình theo ngày.
- [ ] Trang `cart.html` cho phép xóa từng mục/xóa toàn bộ giỏ hàng, nhập thông tin cá nhân, đăng ký báo hoàn thành và gửi email từ `it93tiendat@gmail.com` tới email khách hàng.
