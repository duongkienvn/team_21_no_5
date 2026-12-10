# Sáu màn hình đại diện — UI reference v1.0

Prototype độc lập được giữ ngoài repository. Xem sáu ảnh desktop: [Login](screenshots/01-login.png), [Admin](screenshots/02-admin.png), [HR Home](screenshots/03-home.png), [Nhân viên](screenshots/04-employees.png), [Biểu mẫu](screenshots/05-employee-form.png), [Chấm công](screenshots/06-attendance.png). Tất cả dữ liệu trên ảnh là minh họa; không phải dữ liệu seed bắt buộc. Những phần đề không yêu cầu được loại bỏ. Các route Vue dưới đây chỉ là gợi ý, giữ route đang có nếu Phase 0 đã đặt tên khác.

| # | Preview hash | Chủ trì | Đặc tả | Mốc nghiệp vụ |
|---|---|---|---|---|
| 01 | `#login` | A | No1 | T2 login/logout/quyền; T4 quên mật khẩu |
| 02 | `#admin` | A | No2 | T4 |
| 03 | `#home` | A, phối hợp B | No1 HR Home | T2 khung trang chủ |
| 04 | `#employees` | B | No8 | T2 danh sách cơ bản, T4 đủ bộ lọc |
| 05 | `#employee-form` | B | No9, pattern No10 | T4 |
| 06 | `#attendance` | C | No14 | T4; khối chấm công nhanh cho No1 NV |

## 01 — Login (No1)

- Hai cột desktop, form một cột mobile. Mã công ty (không bắt buộc cho HR/Admin), người dùng, mật khẩu, đăng nhập, đăng ký công ty và quên mật khẩu HR. Toggle hiện mật khẩu chỉ thay visibility, không lưu plaintext.
- Validation theo đề: mã công ty tối đa 20 ký tự; login tối thiểu 4; mật khẩu tối thiểu 6; lỗi ở sát trường, giữ dữ liệu phù hợp, không ghi log password. Có mã công ty thì chỉ thử NV; không có thì tìm HR trước, chỉ thử Admin khi không tồn tại HR. Không thêm role selector.
- Sau response thật điều hướng đúng Home theo quyền. Không giả lập đăng nhập. NV quên mật khẩu liên hệ HR; không tự reset bằng form HR.
- Login mock chỉ kiểm tra HTML tối thiểu và hiển thị thông báo preview, không có đăng nhập thật.

## 02 — Admin quản lý tài khoản công ty (No2)

- Sidebar Admin chỉ Trang chủ, quản lý tài khoản công ty. Menu header chỉ Logout. Filter: trạng thái (tất cả/chưa kích hoạt/hoạt động/bị khóa), từ khóa, checkbox yêu cầu reset, Tìm kiếm và Đặt lại.
- Cột: STT, Avatar + Tên + Email (gộp trực quan nhưng giữ đủ dữ liệu), Trạng thái, Ngày đăng ký, Thao tác. Mặc định created giảm dần; 10/20 dòng mỗi trang. Avatar có popup ảnh gốc (ảnh sample là chữ viết tắt).
- Reset chỉ khi reset_requested=1; Khóa khi hoạt động; Mở khóa khi bị khóa; chưa kích hoạt không có khóa/mở khóa; xóa theo rule đề, có xác nhận. Không xem thông tin nhân viên, không tạo công ty hộ HR.
- Prototype hỗ trợ filter và mô phỏng thao tác trong bộ nhớ. Không thể hiện đầy đủ các điều kiện xóa/reset backend; không dùng hành vi mock làm đặc tả.

## 03 — HR Home (No1)

- Welcome card, sáu lối tắt: cấu hình công ty, phòng ban, nhân viên, bảng công tháng, duyệt nghỉ phép, hồ sơ. Header có menu hồ sơ và đăng xuất; công ty cố định theo session. Không có thống kê tổng quan hôm nay (đã bỏ theo assigne_list.md).
- Định hướng tile chỉ dùng để điều hướng, không bắt buộc tạo API thống kê. Các route chưa thuộc sáu mockup chỉ hiển thị thông báo preview.
- Admin Home kế thừa shell và lối tắt tài khoản; NV Home kế thừa shell NV và tái sử dụng khối chấm công No14, thêm phép còn lại và số đơn chờ duyệt theo đề. Không tính là màn hình mockup thứ bảy.

## 04 — Danh sách nhân viên (No8)

- Filter từ khóa (mã/tên/email/phone), phòng ban, chức danh, nhiều kỹ năng (match ít nhất một), nhiều trạng thái (mặc định Đang làm). Đề yêu cầu đủ ở T4; T2 chỉ danh sách cơ bản.
- Bảng đủ STT, mã, họ tên link sửa, phòng ban, chức danh, cấp bậc, kỹ năng, hợp đồng, ngày vào làm, trạng thái, sửa/xóa. Mặc định ID giảm dần, 10/20 dòng mỗi trang. Scroll ngang, không ẩn cột bắt buộc.
- CTA Đăng ký nhân viên → No9; sửa → No10. Xóa xác nhận, backend từ chối khi có công/đơn nghỉ; hướng dẫn chuyển Đã nghỉ việc. Không tự thêm avatar vào bảng này (đặc tả không yêu cầu).
- Prototype filter trên mã/tên và các checkbox/select; không có email/phone dataset đầy đủ, không có phân trang server. Không coi mock là chức năng hoàn thành.

## 05 — Đăng ký nhân viên (No9), pattern sửa (No10)

- Stepper Nhập thông tin → Xác nhận thông tin → Hoàn tất. Hai section: thông tin cá nhân, công việc & hợp đồng. Side note email mời, không tạo thêm tính năng.
- 14 trường theo đề: mã (tự sinh khi để trống lúc thêm), họ tên, email, điện thoại, ngày sinh, giới tính, avatar, phòng ban, chức danh, cấp bậc, kỹ năng nhiều lựa chọn, hợp đồng, ngày vào làm, phép năm. Tất cả enum, độ dài, ngày, file, uniqueness theo bảng đặc tả. Phép mặc định theo công ty, 0–30 bước 0,5. Không hỏi mật khẩu khi đăng ký nhân viên.
- Backend validate ở bước 1, bước 2 đọc lại đủ trường và ảnh, bước cuối mới ghi DB + email. Email mời hết hạn 72h, lỗi mail vẫn giữ bản ghi theo đề và cho HR gửi lại. Không lấy tenant từ form.
- No10 reuse cấu trúc, bổ sung đúng trường trạng thái/ngày nghỉ việc và gửi email đặt lại mật khẩu theo No10. Mock No10 chỉ minh họa layout, không mô phỏng hết điều kiện No10. Khi làm thật kiểm tra đặc tả No10 trực tiếp.
- Prototype hỗ trợ chuyển bước với validation HTML cơ bản, giữ text khi quay lại (file chọn lại), không lưu dữ liệu hoặc gửi email. Không bao gồm validation server, upload thật, error recovery thật.

## 06 — Nhân viên chấm công (No14)

- Hiển thị giờ server khi load, client chỉ chạy tiếp để hiển thị; ngày/thứ, trạng thái, check-in/check-out/cập nhật giờ ra; giờ làm, nghỉ trưa, grace minutes. Nút không gửi thời gian client. Được chấm công ngoài ngày làm việc, có ghi chú. Nếu đã check-out, xác nhận trước khi cập nhật. Không check-out bù ngày cũ.
- Tháng mặc định hiện tại, không chọn tương lai; tổng hợp đủ Ngày công, Đi muộn (lần/tổng phút), Về sớm (lần), Nghỉ phép (ngày), Phép năm còn lại. Lịch sử mỗi ngày đến hôm nay, gồm ngày, thứ, vào, ra, giờ làm, muộn, sớm, trạng thái, ghi chú. Ngày không làm việc xám; ký hiệu theo No11: P/½P/KL, •, T, M/S/MS, ✓, V. Tương lai trống ở lưới HR. Bảng lịch sử NV không có dữ liệu người khác.
- Mẫu dùng ngày cố định 10/12/2026, giờ cố định 09:17:00 và chuyển trạng thái demo, không dùng đồng hồ thật, không ghi DB. Summary minh họa độc lập; bản thật phải lấy tính toán từ server. Employee Home tái dùng panel, không nhân đôi business logic.

## Các mẫu mở rộng cho 11 nhóm màn hình còn lại

| Đặc tả | Pattern áp dụng |
|---|---|
| No3 Đăng ký HR | Auth layout + Stepper 3 bước; email activation thật theo đề |
| No4 Kích hoạt | Auth status card, success/error/token hết hạn |
| No5 Hồ sơ HR | AppShell HR, section form + đổi mật khẩu |
| No6 Cấu hình | Form nhiều bước, giờ làm/nghỉ trưa/lịch/phép |
| No7 Phòng ban | Filter + table + form; popup thêm/sửa chỉ NC theo bảng phân công |
| No10 Sửa NV | Reuse form No9, đúng field bổ sung và resend mail |
| No11 HR bảng công | Table scroll với tên/mã cố định, tháng + phòng ban + từ khóa, 20 NV/trang, cột tổng, legend; popup sửa công/CSV NC |
| No12 HR duyệt đơn | Filter + table + dialog xác nhận/từ chối có lý do theo đề |
| No13 NV đặt mật khẩu | Auth layout, token, form mật khẩu/xác nhận |
| No15 Đơn của tôi | Summary phép + filter/table + hủy theo rule |
| No16 Tạo đơn nghỉ | Stepper/form, số ngày/half-day/phép còn lại server |
| No17 Hồ sơ NV | Section read-only + các trường được phép sửa + đổi mật khẩu |

Bảng trên có No10 là pattern mở rộng của mock 05; không phải yêu cầu dựng thêm giao diện trong Foundation. BATCH không có màn hình UI riêng.
