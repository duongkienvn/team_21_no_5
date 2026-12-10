# Chia việc đồ án cuối kỳ

Mỗi đề chia cho **3 người**, theo **nhóm chức năng** (mỗi người làm trọn một mảng: DB → PHP → giao diện), không cắt theo số thứ tự màn hình.

**Điểm khối lượng** (để cân bằng): Dễ = 1 · Vừa = 2 · Khó = 3. Phần Bắt buộc của mỗi người nên chênh nhau không quá 2.

**Hai mức yêu cầu** (đánh dấu 2026-11-29, vì thời gian làm đồ án khoảng 1 tháng và sinh viên còn học các môn khác):

- **Bắt buộc (BB):** phải hoàn thành đủ, chạy được, đúng phân quyền phía server. Gồm toàn bộ đăng nhập / phân quyền, các màn hình tìm kiếm / đăng ký / sửa, nghiệp vụ chính của đề, **gửi email thật** và **giao diện Vue** (`final-frontend`) gọi `final-api`.
- **Nâng cao (NC):** điểm cộng, chỉ làm sau khi phần Bắt buộc của mình đã xong và đã ghép vào nhánh chung. Trong bảng, mục in nghiêng là Nâng cao cả mục; dòng có “— **NC:** …” thì phần sau dấu đó là Nâng cao, phần còn lại Bắt buộc.

| Hạng mục Nâng cao | Nếu không làm Nâng cao thì phần Bắt buộc là |
|---|---|
| Batch / cron (xóa user chưa kích hoạt, nhắc trả) | không có |
| Biểu đồ báo cáo (Chart.js) | thẻ số liệu + bảng số liệu (theo tháng, top 5) |
| Import / Export CSV | không có |
| Nhiều ảnh | 1 ảnh (1 cột tên tệp hoặc 1 dòng ảnh) |
| Popup | trang / route Vue riêng làm đúng chức năng đó |
| Xem ảnh lớn | ảnh thường trong trang |

**Tổng hợp điểm theo người (Bắt buộc + Nâng cao):**

| Đề | A (BB + NC) | B (BB + NC) | C (BB + NC) | Bắt buộc cả nhóm | Tổng |
|---|---|---|---|---|---|
| No1 | 10 + 1 | 8 + 3 | 9 + 4 | 27 | 35 |
| No2 | 10 + 1 | 12 + 0 | 12 + 1 | 34 | 36 |
| No3 | 10 + 1 | 8 + 4 | 10 + 2 | 28 | 35 |
| No4 | 11 + 1 | 11 + 1 | 10 + 1 | 32 | 35 |
| No5 | 12 + 1 | 11 + 1 | 12 + 1 | 35 | 38 |
| No6 | 11 + 2 | 11 + 0 | 12 + 1 | 34 | 37 |

**Yêu cầu môi trường chung (bắt buộc cho cả 6 đề; cập nhật 2026-12-06):**

| Thành phần | Phiên bản yêu cầu |
|---|---|
| PHP | **8.6.x** — bản mốc **8.6.0** |
| Vue.js | **3.5.x** — bản mốc **3.5.47** |
| Node.js | **26.x LTS** — bản mốc **26.14.0** |

**Tiến độ và hồ sơ nộp (5 tuần, chia 2–2–1):**

- **T2 — cuối tuần 2, khoảng 20% khối lượng:** chia nhóm, chốt A/B/C, cài môi trường, chạy khung PHP/Vue, có SQL và dữ liệu mẫu cho các chức năng đầu tiên trong bảng. A mới cần đăng nhập/đăng xuất, quyền phía server và khung trang chủ bằng tài khoản mẫu; chưa yêu cầu đăng ký, email, quên mật khẩu hoặc hồ sơ. Nộp mã nguồn, SQL mẫu, bảng phân công và demo các chức năng ghi T2.
- **T4 — cuối tuần 4, hoàn thành thêm khoảng 55%:** tích hợp các nghiệp vụ chính ghi T4; A hoàn thành quản lý tài khoản, đăng ký/kích hoạt, quên/reset mật khẩu và email thật theo đề. Nộp bản PHP + Vue đã ghép, SQL cập nhật, checklist theo A/B/C và danh sách lỗi còn lại.
- **T5 — cuối tuần 5, khoảng 25% còn lại:** hoàn thành các mục BB ghi T5, sửa lỗi và kiểm thử toàn hệ thống. Nộp mã nguồn cuối, SQL/dữ liệu mẫu, hướng dẫn cài/chạy và tài khoản demo, checklist BB/NC, kết quả kiểm thử, báo cáo cuối kỳ và đóng góp từng thành viên; demo luồng nghiệm thu của đề.

Mốc trong bảng là **hạn nộp cộng dồn**. Dòng có T2/T4 chỉ yêu cầu phần ghi T2 ở mốc đầu, phần còn lại phải xong T4. Mỗi chức năng đến hạn phải chạy từ Vue qua PHP xuống DB và kiểm tra quyền phía server; được dùng dữ liệu mẫu trong DB, không dùng dữ liệu viết cứng trên giao diện để thay chức năng. **Toàn bộ BB phải xong T5; các nghiệp vụ khó phải chạy được T4. NC ở T5 luôn tùy chọn, chỉ làm sau khi BB ổn định.** Tỷ lệ 20%–55%–25% là khối lượng dự kiến, không phải tỷ lệ điểm chấm; điểm BB/NC trong bảng giữ nguyên.

**Việc làm chung (1–2 buổi đầu, cả nhóm):**

- File SQL tạo bảng + dữ liệu mẫu (để mỗi người test độc lập, không chờ nhau).
- Bắt đầu từ **bộ khung `cuoiky/starter/final-api`** giảng viên phát: đã có kết nối DB (`app/common/db.php`), định dạng JSON trả về + CORS (`app/common/api.php`), hàm validate / phân trang (`app/controller/common.php`) và 1 API mẫu Model – Controller (`announcement`). Không viết lại các phần này.
- File dùng chung còn lại, mỗi file một người phụ trách: hàm kiểm tra quyền admin / user (`auth.php`), gửi mail (`mail.php`), header Vue (avatar + menu con), upload ảnh, lớp gọi API phía Vue (`src/services/api.js`).

**Review chéo:** A review phần C, B review phần A, C review phần B.

---

## No1 — Quản lý mượn và trả thiết bị

| Người | Màn hình | Bắt buộc | Nâng cao | Mốc nộp |
|---|---|---|---|---|
| **A — Tài khoản & phân quyền** | No1 Login + Home (đăng nhập gộp, 2 trang chủ, khối quên mật khẩu) | 3 |  | T2: đăng nhập/đăng xuất, quyền, khung trang chủ; T4: quên mật khẩu |
|  | No12 [Admin] Quản lý user (khóa / mở khóa / xóa / reset mật khẩu + email) | 2 |  | T4 |
|  | No13 [User] Đăng ký + email kích hoạt | 2 |  | T4 |
|  | No14 [User] Kích hoạt email | 1 |  | T4 |
|  | No15 [User] Hồ sơ (tên, avatar, tự giới thiệu, đổi mật khẩu) | 2 |  | T5 |
|  | *BATCH Xóa user chưa kích hoạt (cron)* |  | 1 | NC: T5 (tùy chọn) |
| | **Cộng A** (tổng 11) | **10** | **1** | — |
| **B — Phòng học, thiết bị & lịch sử (admin)** | No2 [Admin] Phòng học > tìm kiếm | 1 |  | T2 |
|  | No3 [Admin] Phòng học > Đăng ký | 1 |  | T2 |
|  | No4 [Admin] Phòng học > Sửa | 1 |  | T4 |
|  | No8 [Admin] Thiết bị > tìm kiếm (lọc loại, khả dụng, tình trạng mượn) | 2 |  | T4 |
|  | No9 [Admin] Thiết bị > Đăng ký (mã theo loại, 1 ảnh) — **NC:** nhiều ảnh | 1 | 1 | BB: T4; NC: T5 (tùy chọn) |
|  | No10 [Admin] Thiết bị > Sửa (đổi ảnh) — **NC:** xóa / thêm từng ảnh trong nhiều ảnh | 1 | 1 | BB: T4; NC: T5 (tùy chọn) |
|  | No11 [Admin] Thiết bị > Lịch sử mượn (lọc, phân trang) — **NC:** Export CSV | 1 | 1 | BB: T4; NC: T5 (tùy chọn) |
| | **Cộng B** (tổng 11) | **8** | **3** | — |
| **C — Loại thiết bị & mượn / trả** | No5 [Admin] Loại thiết bị > tìm kiếm | 1 |  | T2 |
|  | No6 [Admin] Loại thiết bị > Đăng ký (mã 2 chữ, giờ mượn tối đa) | 1 |  | T2 |
|  | No7 [Admin] Loại thiết bị > Sửa | 1 |  | T4 |
|  | No16 [User] Thiết bị > tìm kiếm (checkbox "tôi đang mượn") | 2 |  | T4 |
|  | No17 [User] Thiết bị > mượn (giờ mượn tối đa theo loại, chống mượn trùng, 1 ảnh) — **NC:** popup, nhiều ảnh | 2 | 1 | BB: T4; NC: T5 (tùy chọn) |
|  | No18 [User] Thiết bị > trả — **NC:** popup | 1 | 1 | BB: T4; NC: T5 (tùy chọn) |
|  | Tổng quan hôm nay trên TRANG CHỦ (ADMIN) (đang mượn, quá hạn trả) | 1 |  | T5 |
|  | *BATCH Nhắc trả thiết bị quá hạn (cron, email, chống gửi lặp)* |  | 2 | NC: T5 (tùy chọn) |
| | **Cộng C** (tổng 13) | **9** | **4** | — |

Ghi chú:

- **Nghiệm thu T5:** Luồng thiết bị → mượn → trả → lịch sử/tổng quan; thử mượn cùng thiết bị đồng thời, vượt giờ tối đa, trả hộ người khác và trả lặp.
- Bổ sung 2026-11-29 để cân với các đề khác: Loại thiết bị (3 màn), tổng quan trang chủ admin, batch nhắc trả. Tổng 35 điểm.
- Chia lại 2026-11-29 để cân phần Bắt buộc: Loại thiết bị chuyển từ B sang C, Lịch sử mượn chuyển từ C sang B, Tổng quan hôm nay trên trang chủ admin chuyển từ A sang C (dùng dữ liệu mượn / trả).
- Phụ thuộc: trong 1–2 buổi làm chung đầu tiên, C cung cấp cấu trúc SQL và dữ liệu mẫu loại thiết bị (mã loại, device_types.max_hours) để B/C không chờ nhau; màn hình hoàn thiện theo mốc trong bảng. A cung cấp đăng nhập + kiểm tra quyền ở T2, hàm gửi mail ở T4; batch nhắc trả (C, NC T5) dùng hàm mail của A.

---

## No2 — Quản lý giảng đường

| Người | Màn hình | Bắt buộc | Nâng cao | Mốc nộp |
|---|---|---|---|---|
| **A — Tài khoản & phân quyền** | No1 Login + Home (đăng nhập gộp, phân quyền admin / giáo vụ, 2 trang chủ, khối quên mật khẩu) | 3 |  | T2: đăng nhập/đăng xuất, quyền, khung trang chủ; T4: quên mật khẩu |
|  | No11 [Admin] Quản lý user (khóa / mở khóa / xóa / reset mật khẩu + email) | 2 |  | T4 |
|  | No12 [User] Đăng ký + email kích hoạt | 2 |  | T4 |
|  | No13 [User] Kích hoạt email | 1 |  | T4 |
|  | No14 [User] Hồ sơ (tên, avatar, đổi mật khẩu) | 2 |  | T5 |
|  | *BATCH Xóa user chưa kích hoạt (cron)* |  | 1 | NC: T5 (tùy chọn) |
| | **Cộng A** (tổng 11) | **10** | **1** | — |
| **B — Phòng học & môn học (admin)** | No5 [Admin] Phòng học > tìm kiếm (lọc khả dụng, thiết bị đi kèm) | 2 |  | T2 |
|  | No6 [Admin] Phòng học > Đăng ký (thiết bị chọn nhiều, lưu device_code, khả dụng) | 2 |  | T2 |
|  | No7 [Admin] Phòng học > Sửa | 2 |  | T4 |
|  | No8 [Admin] Môn học > tìm kiếm (JOIN năm học / kỳ học / thiết bị theo code) | 2 |  | T4 |
|  | No9 [Admin] Môn học > Đăng ký (năm học, kỳ học từ DB; thiết bị yêu cầu) | 2 |  | T4 |
|  | No10 [Admin] Môn học > Sửa | 2 |  | T4 |
| | **Cộng B** (tổng 12) | **12** | **0** | — |
| **C — Giảng đường, danh mục & thời khóa biểu** | No2 [Admin] Giảng đường > tìm kiếm | 1 |  | T2 |
|  | No3 [Admin] Giảng đường > Đăng ký | 1 |  | T2 |
|  | No4 [Admin] Giảng đường > Sửa | 1 |  | T4 |
|  | Danh mục dùng chung: hàm đọc school_years / semesters / devices ra danh sách chọn, hàm hiển thị “tên môn (kỳ học, năm học)”, dữ liệu mẫu SQL | 2 |  | T2 |
|  | No15 [User] Thời khóa biểu > tìm kiếm (2 kiểu hiển thị: lưới / theo lớp học) — **NC:** popup chi tiết lớp, môn | 2 | 1 | BB: T4; NC: T5 (tùy chọn) |
|  | No16 [User] Thời khóa biểu > Đăng ký (đề xuất phòng trống: khả dụng, đủ chỗ, trống giờ, đủ thiết bị; transaction) | 3 |  | T4 |
|  | No17 [User] Thời khóa biểu > Sửa | 2 |  | T4 |
| | **Cộng C** (tổng 13) | **12** | **1** | — |

Ghi chú:

- **Nghiệm thu T5:** Luồng giảng đường → phòng/thiết bị → môn học → xếp/sửa lịch → xem thời khóa biểu; thử phòng thiếu chỗ/thiếu thiết bị, tiết giao nhau cùng phòng/thứ/kỳ/năm, hai người cùng đặt phòng và sửa lịch không tự báo trùng.
- Bổ sung 2026-11-29: [Admin] Giảng đường (3 màn, bảng buildings có thêm số tầng, ghi chú). Tổng 36 điểm.
- Trong 1–2 buổi làm chung đầu tiên, C cung cấp cấu trúc SQL và dữ liệu mẫu giảng đường/năm học/kỳ học/thiết bị để B làm form phòng và C làm thời khóa biểu; chưa yêu cầu hoàn thành mọi màn hình ngay trong các buổi này, hạn nộp theo bảng.
- B làm phòng học trước (C cần classrooms, classroom_devices, available_flag để đề xuất phòng), môn học sau (C cần subjects.student_count và subject_devices).
- Phụ thuộc: A làm xong đăng nhập + hàm kiểm tra quyền sớm nhất.

---

## No3 — Quản lý khách hàng (CRM)

| Người | Màn hình | Bắt buộc | Nâng cao | Mốc nộp |
|---|---|---|---|---|
| **A — Tài khoản & phân quyền** | No1 Login + Home (đăng nhập gộp, phân quyền admin / user, 2 trang chủ, khối quên mật khẩu) | 3 |  | T2: đăng nhập/đăng xuất, quyền, khung trang chủ; T4: quên mật khẩu |
|  | No2 [Admin] Quản lý user (khóa / mở khóa / xóa / reset mật khẩu + email) | 2 |  | T4 |
|  | No3 [User] Đăng ký + email kích hoạt | 2 |  | T4 |
|  | No4 [User] Kích hoạt email | 1 |  | T4 |
|  | No5 [User] Hồ sơ (tên, avatar, đổi mật khẩu) | 2 |  | T5 |
|  | *BATCH Xóa user chưa kích hoạt (cron)* |  | 1 | NC: T5 (tùy chọn) |
| | **Cộng A** (tổng 11) | **10** | **1** | — |
| **B — Khách hàng** | No6 [User] Khách hàng > tìm kiếm (lọc lead / cần chăm sóc, số đơn + doanh thu) — **NC:** Export CSV | 2 | 1 | BB: T2: danh sách/tìm kiếm cơ bản; T4: đủ bộ lọc và số liệu; NC: T5 (tùy chọn) |
|  | No7 [User] Khách hàng > Đăng ký (mã tự sinh theo user, kiểm tra trùng trong phạm vi user) | 2 |  | T4 |
|  | No8 [User] Khách hàng > Sửa | 2 |  | T4 |
|  | No9 [User] Khách hàng > Chi tiết: thông tin, thẻ số liệu, bảng đơn hàng của khách | 2 |  | T4 |
|  | *No10 [User] Khách hàng > Import CSV (kiểm tra từng dòng, trùng trong tệp / DB, nhập trong transaction)* |  | 3 | NC: T5 (tùy chọn) |
| | **Cộng B** (tổng 12) | **8** | **4** | — |
| **C — Chăm sóc, đơn hàng & báo cáo** | No9 [User] Khách hàng > Chi tiết: lịch sử chăm sóc, thêm / xóa, cập nhật hẹn chăm sóc — **NC:** popup | 1 | 1 | BB: T4; NC: T5 (tùy chọn) |
|  | No11 [User] Đơn hàng > tìm kiếm (dòng tổng: doanh thu, đã thu, còn phải thu) | 2 |  | T2: danh sách/tìm kiếm cơ bản; T4: đủ bộ lọc và dòng tổng |
|  | No12 [User] Đơn hàng > Đăng ký (thành tiền tự tính, trạng thái thanh toán, tự chuyển lead → khách hàng) | 2 |  | T4 |
|  | No13 [User] Đơn hàng > Sửa | 2 |  | T4 |
|  | No14 [User] Báo cáo (thẻ số liệu, bảng số liệu theo tháng, top 5 khách hàng; API JSON) — **NC:** 4 biểu đồ Chart.js | 2 | 1 | BB: T5; NC: T5 (tùy chọn) |
|  | Nhắc việc trên TRANG CHỦ (USER) (khách cần chăm sóc, đơn còn nợ) | 1 |  | T5 |
| | **Cộng C** (tổng 12) | **10** | **2** | — |

Ghi chú:

- **Nghiệm thu T5:** Luồng khách hàng → đơn hàng → chăm sóc → báo cáo/nhắc việc; dùng hai user đổi ID để thử tách dữ liệu và đối chiếu thành tiền, đã thu, còn nợ, báo cáo với SQL mẫu.
- No9 Chi tiết khách hàng chia đôi: B làm trang + phần thông tin / đơn hàng, C gắn khối lịch sử chăm sóc và popup vào trang đó (thống nhất trước vị trí khối và tên file JS).
- Phụ thuộc: A làm xong đăng nhập + hàm lấy user_id đang đăng nhập (`auth.php`) sớm nhất — mọi màn hình nghiệp vụ đều cần. B tạo bảng customers + dữ liệu mẫu trước; C cần customers cho đơn hàng, chăm sóc, báo cáo. Nhắc việc nằm trên trang chủ của A nhưng do C làm (dùng next_contact_at và orders).
- Dữ liệu mẫu SQL chung nên có **ít nhất 2 user**, mỗi user vài chục khách hàng / đơn hàng trải trên 12 tháng (để biểu đồ có số liệu, và để thử phân tách dữ liệu).
- Review chéo thêm 1 mục bắt buộc cho No3: đăng nhập user thứ 2, sửa ID trên URL / request (chi tiết, sửa, xóa khách hàng / đơn hàng, API chăm sóc, báo cáo) — phải không xem / sửa / xóa được dữ liệu của user khác (chống IDOR).

---

## No4 — Quản lý thư viện

| Người | Màn hình | Bắt buộc | Nâng cao | Mốc nộp |
|---|---|---|---|---|
| **A — Tài khoản & bạn đọc** | No1 Login + Home (đăng nhập gộp, 2 trang chủ, quên mật khẩu) | 3 |  | T2: đăng nhập/đăng xuất, quyền, khung trang chủ; T4: quên mật khẩu |
|  | No8 [Admin] Người dùng > tìm kiếm (khóa / mở khóa / xóa / reset mật khẩu) | 2 |  | T4 |
|  | No9 [Admin] Người dùng > Đăng ký (thủ thư thêm bạn đọc, có mã SV / GV) | 1 |  | T4 |
|  | No14 [User] Đăng ký + email kích hoạt | 2 |  | T4 |
|  | No15 [User] Kích hoạt email | 1 |  | T4 |
|  | No16 [User] Hồ sơ | 2 |  | T5 |
|  | *BATCH Xóa user chưa kích hoạt (cron)* |  | 1 | NC: T5 (tùy chọn) |
| | **Cộng A** (tổng 12) | **11** | **1** | — |
| **B — Kho sách, tra cứu & sửa bạn đọc** | No2 [Admin] Thể loại > tìm kiếm | 1 |  | T2 |
|  | No3 [Admin] Thể loại > Đăng ký | 1 |  | T2 |
|  | No4 [Admin] Thể loại > Sửa | 1 |  | T4 |
|  | No5 [Admin] Sách > tìm kiếm (đang mượn / còn lại tính từ phiếu mượn) | 2 |  | T4 |
|  | No6 [Admin] Sách > Đăng ký (ISBN, NXB, vị trí kệ, ảnh bìa) | 2 |  | T4 |
|  | No7 [Admin] Sách > Sửa (số lượng ≥ số đang mượn) | 2 |  | T4 |
|  | No10 [Admin] Người dùng > Sửa (dùng lại form No9 của A) | 1 |  | T5 |
|  | No17 [User] Tra cứu sách (lọc còn sách, ngày dự kiến có lại) — **NC:** popup chi tiết, xem ảnh bìa lớn | 1 | 1 | BB: T5; NC: T5 (tùy chọn) |
| | **Cộng B** (tổng 12) | **11** | **1** | — |
| **C — Lưu thông (mượn / trả)** | No11 [Admin] Mượn sách (quy định theo loại bạn đọc, transaction FOR UPDATE, bước xác nhận) | 3 |  | T4 |
|  | No12 [Admin] Sổ cái mượn – trả (lọc quá hạn theo nhóm ngày, trả sách, gia hạn) | 3 |  | T4 |
|  | No13 [Admin] Lịch sử mượn (theo sách / theo bạn đọc) — **NC:** popup chi tiết | 1 | 1 | BB: T2; NC: T5 (tùy chọn) |
|  | No18 [User] Sách của tôi (đang mượn, tự gia hạn, lịch sử đã trả) | 2 |  | T5 |
|  | Tổng quan hôm nay trên TRANG CHỦ (ADMIN) (đang mượn, quá hạn, sắp đến hạn) | 1 |  | T5 |
| | **Cộng C** (tổng 11) | **10** | **1** | — |

Ghi chú:

- **Nghiệm thu T5:** Luồng bạn đọc → sách → mượn → gia hạn → trả → cập nhật kho/lịch sử; thử mượn cuốn cuối đồng thời, quá hạn, gia hạn sai điều kiện/phiếu người khác và trả lặp.
- No10 Người dùng > Sửa giao cho B (dùng lại form No9 của A) để cân phần Bắt buộc. Thống nhất trước với A tên trường và hàm validate của form người dùng.
- Hàm kiểm tra quy định mượn / gia hạn (`loan_rule.php`: đọc loan_rules theo users.type, đếm sách đang mượn, kiểm tra quá hạn) do C viết, dùng chung cho Mượn sách, Sổ cái và Sách của tôi.
- Phụ thuộc: B làm thể loại + sách trước (C cần books để lập phiếu mượn, còn lại = quantity − phiếu chưa trả); A làm người dùng (users.type, user_code) trước để C chọn bạn đọc.
- Dữ liệu mẫu SQL: đủ 2 loại bạn đọc, có phiếu đang mượn, quá hạn ở cả 4 nhóm ngày, đã trả đúng hạn / trả muộn, phiếu đã gia hạn.
- Review chéo thêm: 2 trình duyệt cùng cho mượn cuốn cuối cùng (chỉ 1 phiếu được lưu); user gọi API gia hạn phiếu của người khác (phải bị chặn).

---

## No5 — Quản lý nhân sự (HRM)

| Người | Màn hình | Bắt buộc | Nâng cao | Mốc nộp |
|---|---|---|---|---|
| **A — Tài khoản & phân quyền** | No1 Login + Home (đăng nhập gộp 3 vai trò, ô Mã công ty cho nhân viên, trang chủ admin / HR / nhân viên, quên mật khẩu) | 3 |  | T2: đăng nhập/đăng xuất, quyền, khung trang chủ; T4: quên mật khẩu |
|  | No2 [Admin] Quản lý user (tài khoản công ty; khóa HR = khóa cả công ty) | 2 |  | T4 |
|  | No3 [HR] Đăng ký (tạo companies + users trong 1 transaction, mã công ty) + email kích hoạt | 2 |  | T4 |
|  | No4 [HR] Kích hoạt email | 1 |  | T4 |
|  | No5 [HR] Hồ sơ | 2 |  | T5 |
|  | No13 [NV] Đặt mật khẩu (link mời / đặt lại, token 72 giờ) | 2 |  | T4 |
|  | *BATCH Xóa user chưa kích hoạt (cron)* |  | 1 | NC: T5 (tùy chọn) |
| | **Cộng A** (tổng 13) | **12** | **1** | — |
| **B — Tổ chức & hồ sơ nhân sự** | No6 [HR] Công ty > Cấu hình (giờ làm, nghỉ trưa, ngày làm việc, phép năm) | 2 |  | T4 |
|  | No7 [HR] Phòng ban (danh sách + thêm / sửa) — **NC:** thêm / sửa bằng popup trên cùng màn hình | 1 | 1 | BB: T2: danh sách/thêm; T4: sửa; NC: T5 (tùy chọn) |
|  | No8 [HR] Nhân viên > tìm kiếm (lọc phòng ban, chức danh, kỹ năng, trạng thái) | 2 |  | T2: danh sách cơ bản; T4: đủ bộ lọc |
|  | No9 [HR] Nhân viên > Đăng ký (mã tự sinh, kỹ năng, gửi email mời đặt mật khẩu) | 3 |  | T4 |
|  | No10 [HR] Nhân viên > Sửa (nghỉ việc, gửi lại email đặt mật khẩu) | 2 |  | T4 |
|  | No17 [NV] Hồ sơ của tôi (xem thông tin, sửa sđt / ảnh, đổi mật khẩu) | 1 |  | T5 |
| | **Cộng B** (tổng 12) | **11** | **1** | — |
| **C — Chấm công & nghỉ phép** | No14 [NV] Chấm công (check-in / check-out giờ server, tính muộn / sớm / giờ làm, lịch sử tháng) + khối chấm công nhanh trên trang chủ NV | 3 |  | T4 |
|  | No11 [HR] Chấm công > Bảng công tháng (lưới nhân viên × ngày, sửa công) — **NC:** popup sửa công, export CSV | 2 | 1 | BB: T2: xem dữ liệu công mẫu; T4: lưới tháng và sửa công; NC: T5 (tùy chọn) |
|  | No16 [NV] Nghỉ phép > Tạo đơn (tính số ngày theo ngày làm việc, nửa ngày, kiểm tra trùng, phép còn lại) | 3 |  | T4 |
|  | No15 [NV] Nghỉ phép > Đơn của tôi (phép còn lại, hủy đơn) | 2 |  | T5 |
|  | No12 [HR] Nghỉ phép > Duyệt đơn (duyệt / từ chối + email) | 2 |  | T4 |
| | **Cộng C** (tổng 13) | **12** | **1** | — |

Ghi chú:

- **Nghiệm thu T5:** Luồng công ty/HR → nhân viên → email mời → đặt mật khẩu → chấm công → xin nghỉ → duyệt; thử tách dữ liệu hai công ty, quyền HR/NV, token hết hạn, nghỉ trưa/nửa ngày/ngày không làm việc và đơn trùng/vượt phép.
- Giảm tải 2026-11-29: bỏ tổng quan hôm nay trên trang chủ HR; gộp 3 màn Phòng ban thành 1 màn có popup. Giữ [NV] Hồ sơ của tôi (nơi nhân viên đổi mật khẩu). Tổng 38 điểm — vẫn là đề nặng nhất, phù hợp nhóm khá.
- A làm xong đăng nhập 3 vai trò + `auth.php` (lấy company_id / employee_id từ session, chặn sai vai trò) sớm nhất.
- B tạo companies, departments, employees, skills + dữ liệu mẫu trước; C cần giờ làm / ngày làm việc của công ty để chấm công, tính phép. Hàm tính thời gian (`work_time.php`) do C viết.
- Email mời (No9) do B gửi, link mời mở màn hình No13 của A: thống nhất trước tên tham số token và hạn 72 giờ.
- Dữ liệu mẫu SQL nên có **ít nhất 2 công ty**, mỗi công ty vài phòng ban, 15–20 nhân viên, chấm công 1–2 tháng và vài đơn nghỉ đủ trạng thái.
- Review chéo bắt buộc: (1) HR công ty B sửa ID trên URL / request để xem / sửa dữ liệu công ty A; (2) nhân viên gọi thẳng API của HR (duyệt đơn, sửa công) và hủy đơn của người khác — tất cả phải bị chặn.

---

## No6 — Quản lý sản phẩm (mini shop)

| Người | Màn hình | Bắt buộc | Nâng cao | Mốc nộp |
|---|---|---|---|---|
| **A — Tài khoản, phân quyền & báo cáo** | No1 Login + Home (đăng nhập gộp, 2 trang chủ, quên mật khẩu) | 3 |  | T2: đăng nhập/đăng xuất, quyền, khung trang chủ; T4: quên mật khẩu |
|  | No11 [Admin] Quản lý user (khóa / mở khóa / xóa / reset mật khẩu + email) | 2 |  | T4 |
|  | No12 [User] Đăng ký + email kích hoạt | 2 |  | T4 |
|  | No13 [User] Kích hoạt email | 1 |  | T4 |
|  | No14 [User] Hồ sơ | 2 |  | T5 |
|  | No10 [Admin] Báo cáo bán hàng (thẻ số liệu, top 5 bán chạy, sắp hết hàng) — **NC:** 2 biểu đồ Chart.js | 1 | 1 | BB: T5; NC: T5 (tùy chọn) |
|  | *BATCH Xóa user chưa kích hoạt (cron)* |  | 1 | NC: T5 (tùy chọn) |
| | **Cộng A** (tổng 13) | **11** | **2** | — |
| **B — Danh mục & sản phẩm (admin)** | No2 [Admin] Danh mục > tìm kiếm | 1 |  | T2 |
|  | No3 [Admin] Danh mục > Đăng ký (thứ tự, ẩn / hiện) | 1 |  | T2 |
|  | No4 [Admin] Danh mục > Sửa | 1 |  | T4 |
|  | No5 [Admin] Sản phẩm > tìm kiếm (lọc danh mục, giá, tình trạng kho) | 2 |  | T4 |
|  | No6 [Admin] Sản phẩm > Đăng ký (ảnh, danh mục, tồn kho) | 2 |  | T4 |
|  | No7 [Admin] Sản phẩm > Sửa | 2 |  | T4 |
|  | No8 [Admin] Đơn hàng > tìm kiếm (lọc trạng thái, ngày, khách hàng; dòng tổng) | 2 |  | T4 |
| | **Cộng B** (tổng 11) | **11** | **0** | — |
| **C — Mua hàng & xử lý đơn** | No15 [User] Mua hàng > tìm kiếm (lọc danh mục, sắp xếp whitelist, thêm vào giỏ) | 3 |  | T2: xem/tìm sản phẩm mẫu; T4: đủ bộ lọc, sắp xếp và thêm giỏ |
|  | No16 [User] Giỏ hàng (− / +, kiểm tra tồn kho) | 2 |  | T4 |
|  | No17 [User] Đặt hàng (transaction trừ kho, email xác nhận) | 3 |  | T4 |
|  | No18 [User] Đơn hàng của tôi (chi tiết, lịch sử trạng thái, hủy đơn có hoàn kho) — **NC:** popup nhập lý do hủy | 1 | 1 | BB: T5; NC: T5 (tùy chọn) |
|  | No9 [Admin] Đơn hàng > Chi tiết (đổi trạng thái theo vòng đời, hủy đơn có hoàn kho, email) | 3 |  | T4 |
| | **Cộng C** (tổng 13) | **12** | **1** | — |

Ghi chú:

- **Nghiệm thu T5:** Luồng sản phẩm → giỏ → đặt hàng → xử lý đơn → hoàn tất/hủy → báo cáo; thử thiếu kho/rollback, hủy đơn người khác, xử lý đồng thời và không hoàn kho hai lần.
- No9 (admin đổi trạng thái / hủy đơn) giao cho C vì dùng chung hàm hủy đơn + hoàn kho với No18 của user — viết 1 hàm trong model order.php, 2 màn hình gọi chung.
- Báo cáo (No10) giao cho A để cân điểm; A làm sau cùng khi B, C đã có dữ liệu đơn hàng. Dữ liệu mẫu SQL nên có đơn hàng trải 12 tháng, đủ 4 trạng thái.
- Phụ thuộc: A xong đăng nhập + hàm kiểm tra quyền sớm nhất; B làm danh mục + sản phẩm trước (C cần để mua hàng); C cần bảng order_histories ngay từ màn Đặt hàng (ghi dòng “→ Mới đặt”).
- Review chéo thêm: user A gọi API hủy đơn của user B (phải bị chặn); 2 trình duyệt cùng bấm Hoàn tất / Hủy 1 đơn (chỉ 1 thao tác thành công, tồn kho không bị cộng 2 lần).
