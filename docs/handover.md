# Bàn giao kỹ thuật HRM · Nhóm 21 · Đề No5

[Hướng dẫn cài đặt](../README.md#getting-started) · [Ma trận nghiệm thu](testing.md#final-acceptance) · [Phân công](assignments.md) · [Đặc tả](specifications/No5_quan_ly_nhan_su_hrm.md)

HRM quản lý nhiều công ty trên cùng hệ thống. Mỗi công ty có tối đa một tài khoản HR.
Nhân viên đăng nhập bằng mã công ty và email. Admin quản lý tài khoản công ty, HR quản lý nhân sự
của một công ty, NV tự phục vụ trong phạm vi hồ sơ của mình.

**Trạng thái ngày 02/01/2027.** Đã kiểm tra 17 nghiệp vụ, popup phòng ban, popup sửa công kèm CSV
và batch CLI trong môi trường cô lập. Kiểm tra ngoài hệ thống còn mở gồm email thật (BB theo
[quy định chung](specifications/assigne_list.md)) và CI của bản sửa PR #81. Chưa bật scheduler hoặc nộp bài.

PR #81 có Backend CI và Frontend CI success tại run 53234784545. Browser acceptance phát hiện race
trong vòng đời native dialog khi mở lại popup ảnh mobile. Bản sửa local bảo vệ model khỏi sự kiện
close cũ và bổ sung ba kiểm tra hồi quy. Xem [bằng chứng và kết quả](testing.md#pr-81-follow-up).
CI tự động giữ hai job chính và E2E HTTP. Toàn bộ mười runner browser chuyển sang workflow thủ công
`browser.yml`, tự thiết lập dependency và MySQL test. Xem [hướng dẫn dispatch và chạy local](testing.md#pr-81-follow-up).
Sau sửa đã chạy đủ 10 runner browser, 1 E2E HTTP và 258 frontend test, tất cả PASS, FAIL/SKIP bằng 0.
Kiểm tra lại 40 route × viewport, desktop 1440px, mobile 390px, bàn phím và các ca zoom hiện có đều đạt.
ESLint, Prettier, build và actionlint hai workflow đạt. Bản sửa chỉ commit local, CI từ xa chưa chạy lại.

## Kiến trúc

```mermaid
flowchart LR
  U[Trình duyệt] --> V[Vue 3 / Router / Pinia]
  V -->|Fetch với cookie và CSRF| W[final-api/web/index.php]
  W --> A[Session và kiểm tra quyền]
  A --> C[Controller]
  C --> M[Model và quy tắc dùng chung]
  M -->|PDO| D[(MySQL 8 InnoDB)]
  C --> S[PHPMailer / SMTP TLS]
  M --> S
  M --> F[Kho ảnh]
  B[Batch PHP CLI] --> D
  B --> F
  B --> L[Log ngoài web root]
```

Vue giữ trạng thái phiên trong bộ nhớ, khôi phục bằng `GET session`. Router giới hạn đường dẫn hiển thị.
PHP kiểm tra quyền trên từng request được bảo vệ, đọc lại trạng thái DB, lấy định danh từ phiên rồi mới xử lý.
Controller kiểm tra method, CSRF và đầu vào. Model thực hiện truy vấn có tham số, transaction và khóa khi ghi.
JSON có `success, code, message, data, errors`. Xuất công thành công trả CSV. Dùng [quy ước API](development.md#api-conventions)
và [hợp đồng phiên](authentication.md) khi bảo trì.

## Cơ sở dữ liệu

```mermaid
erDiagram
  companies ||--o| users : "tài khoản HR"
  companies ||--o{ departments : "phòng ban"
  companies ||--o{ employees : "nhân sự"
  departments ||--o{ employees : "phân phòng"
  employees o|--o{ departments : "trưởng phòng"
  employees ||--o{ employee_skills : "có"
  skills ||--o{ employee_skills : "kỹ năng"
  employees ||--o{ attendances : "ghi công"
  employees ||--o{ leave_requests : "gửi đơn"
  users o|--o{ attendances : "sửa công"
  users o|--o{ leave_requests : "xử lý đơn"
  admins {
    int id PK
    string login_id UK
  }
```

| Bảng | Ràng buộc và ý nghĩa |
| --- | --- |
| admins | Tài khoản hệ thống tạo sẵn, độc lập tenant. |
| companies, users | Mã công ty và email HR duy nhất. users.company_id duy nhất. HR có trạng thái 0 chưa kích hoạt, 1 hoạt động, 2 khóa. Batch có thể để lại công ty không còn HR. |
| departments, employees | Mã phòng, mã NV và email NV duy nhất trong công ty. FK ghép company_id giữ đúng tenant cho phòng và trưởng phòng. NV status 2 đã nghỉ. |
| skills, employee_skills | Liên kết nhiều–nhiều theo mã kỹ năng. Xóa NV hợp lệ dọn liên kết bằng cascade. Các danh mục cố định khác ở [define.php](../final-api/app/common/define.php). |
| attendances | Duy nhất theo NV và ngày, có thời gian, IP, phút và người/lý do sửa gần nhất. |
| leave_requests | Loại 1 phép năm, 2 ốm, 3 không lương, 4 việc riêng có lương. Trạng thái 1 chờ, 2 duyệt, 3 từ chối, 4 hủy. Lưu ngày, buổi, số ngày, người xử lý và lý do. |

[Schema](../database/schema.sql) là nguồn đối chiếu FK và index. [Seed](../database/seed.sql) có hai lịch khác nhau,
mỗi công ty 20 NV, công tháng 10–11/2026, đơn đủ bốn trạng thái. Đối chiếu COUNT và lịch trong
[biên bản test](testing.md#final-acceptance). Không import chồng lên DB đã có dữ liệu.

## Routes

Đối chiếu [Vue Router](../final-frontend/src/router/routes.js) và [PHP dispatcher](../final-api/web/index.php).
Các tên API dưới đây là giá trị của `index.php?route=...`. Với nhóm HR và NV, đường dẫn con lần lượt nằm dưới
`/hr/` và `/employee/`. Mỗi vai trò có `home`. Admin không có quyền vào API nhân sự, bảng công hay đơn nghỉ.

| Quyền · No | Vue | API |
| --- | --- | --- |
| Chung · 1 | /login, /forgot-password, /auth/unavailable | GET health, session · POST login, logout · GET/POST hr-forgot-password |
| Khách · 3, 4 | /register, /activate | GET/POST hr-register, hr-activation · POST hr-register-validate |
| Link NV · 13 | /employee/password | GET/POST employee-password · POST employee-password-info |
| Admin · 2 | /admin/accounts | GET admin-company-accounts · POST admin-company-account-lock, admin-company-account-unlock, admin-company-account-reset-password · DELETE admin-company-account |
| HR · 5 | profile | GET hr-profile · POST hr-profile-update, hr-password-change |
| HR · 6 | company | GET/POST company-settings · POST company-settings-validate |
| HR · 7 | departments, departments/new, departments/:id/edit | GET/POST departments · GET/PUT/DELETE department · GET department-manager-options |
| HR · 8–10 | employees, employees/new, employees/:id/edit | GET/POST employees, employee-edit · GET employee-filter-options, employee-registration-options · POST employee-registration-validate, employee-edit-validate, employee-password-resend · DELETE employee |
| HR · 11 | attendance, attendance/:employeeId/:date/edit | GET attendance, attendance-grid, attendance-detail, attendance-export · POST attendance-edit |
| HR · 12 | leave | GET hr-leave, hr-leave-options · POST hr-leave-decision |
| NV · 14 | home, attendance | GET employee-attendance-overview, employee-attendance · POST employee-attendance-check-in, employee-attendance-check-out |
| NV · 15, 16 | leave, leave/new | GET employee-leave, employee-leave-options · POST employee-leave-validate, employee-leave-create, employee-leave-cancel |
| NV · 17 | profile | GET employee-profile · POST employee-profile-update, employee-password-change |

Đăng ký chỉ cho khách chưa đăng nhập. Link kích hoạt và đặt mật khẩu dùng CSRF công khai, không tự tạo phiên đăng nhập.
Đọc [điều kiện No13](authentication.md#employee-invitation-and-password-reset-no13) khi xử lý tài khoản bị khóa.
Giới hạn truy cập phía API không tự bảo vệ file ảnh tĩnh. Chỉ phục vụ ảnh hợp lệ từ web root, không thực thi script
trong thư mục chứa ảnh, không ghi query token vào access log.

## Cài đặt và vận hành

1. Từ clone sạch, làm theo [README](../README.md#getting-started). Dùng PHP 8.2 có Argon2id, Composer 2, Node 22.13+ trong nhánh 22 và MySQL 8. Cài đúng hai lockfile. Tạo hai thư mục avatar có quyền ghi, import schema rồi seed một lần.
2. Sao chép [config mẫu](../final-api/config.example.php) và [.env mẫu](../final-frontend/.env.example) theo README. Chỉ sửa bản local. Kiểm tra biến môi trường ghi đè, URL frontend, allowlist CORS và thông tin DB. Không dùng tài khoản demo ở môi trường thật.
3. Chạy PHP tại 127.0.0.1:8000, Vite tại 127.0.0.1:5173. Xác nhận health 200 rồi đăng nhập. Khi triển khai, dùng HTTPS, cookie Secure, SPA fallback, tắt hiển thị lỗi, đặt VITE_API_BASE_URL trước khi build và chỉ phục vụ `final-frontend/dist` cùng `final-api/web` trên hai origin thích hợp.
4. Bản demo không cần SMTP thật. Chạy [runner E2E](testing.md#final-acceptance) để kiểm chứng thư. No3 và reset HR gửi trong transaction. Lời mời NV và thông báo nghỉ gửi sau commit. Nếu mất xác nhận, kiểm tra DB, hộp thư và trạng thái phiên trước khi thử lại. Không tự phát lại POST.
5. [Batch](development.md#inactive-hr-cleanup-batch-issue-63) chỉ chạy CLI. Dùng `node --test tests/inactive-users-batch.test.mjs` với MySQL test, không chạy lệnh xóa trên DB dùng chung. Xem log và mã thoát. Khi cleanup pending, kiểm tra tham chiếu và đường dẫn trước khi dọn file.

## Demo

Chuẩn bị DB dùng một lần, ba cửa sổ với cookie độc lập và [bảng tài khoản](../README.md#demo-accounts).
Mật khẩu seed là `Demo@123`. Để trống mã công ty cho Admin và HR. Không chiếu thông tin SMTP, mật khẩu mới hay token.

| Lượt | Thao tác | Kết quả cần thấy |
| --- | --- | --- |
| 1 · Admin | Dùng `admin`, lọc theo email TechNova và trạng thái. Mở menu. | Chỉ có quản lý tài khoản công ty. Không có phòng ban, nhân sự hay bảng công. |
| 2 · HR | Dùng `hr@technova.test`. Xem giờ, trưa và phép mặc định. Tạo phòng QA, đổi tên bằng popup, đóng bằng Escape rồi lưu. Tìm NV qua kỹ năng, mở bằng họ tên. | Giữ bộ lọc và focus, dữ liệu đúng tenant. Mở CodeWave ở phiên khác để so sánh thứ Bảy. |
| 3 · NV | Dùng `technova` và `employee01@example.test`. Sửa điện thoại/ảnh. Check-in ở Home, check-out sau ít nhất một giây, xem lịch sử. | Header và hồ sơ sau reload khớp. Giờ do server ghi. |
| 4 · HR | Lọc bảng công 11/2026, chọn ngày làm việc hợp lệ, sửa 08:45–16:30 có lý do, tải CSV. | Trừ 60 phút trưa còn 405 phút. Với lịch TechNova gốc, muộn 15 phút, sớm 60 phút. Lịch NV và CSV khớp lưới. |
| 5 · NV → HR → NV | Chọn ngày làm việc tương lai trong năm, chưa có đơn, xin nửa ngày phép. HR duyệt. NV hủy trước ngày bắt đầu. Lặp với ngày khác để HR từ chối có lý do. | Chờ duyệt giữ 0,5 ngày, duyệt không trừ thêm. Hủy hoàn một lần. NV thấy lý do từ chối. |
| 6 · Admin | Khóa TechNova, gửi request từ hai phiên HR/NV, mở lại, đăng nhập lại. Thử xóa công ty có NV. | Hai phiên bị từ chối khi khóa, CodeWave vẫn hoạt động. Xóa bị chặn, lịch sử còn nguyên. |
| 7 · Email và batch | Trên MySQL test chạy hai runner #80 và suite batch bên dưới. | Thấy đăng ký → kích hoạt → mời → No13 → đổi mật khẩu, quyết định nghỉ, reset Admin, xóa tenant trống và kết quả biên 24 giờ. |

```bash
node --test tests/final-acceptance-http.test.mjs
node tests/final-acceptance-browser.mjs
node --test tests/inactive-users-batch.test.mjs
```

Chuẩn bị biến DB, PHP và Chromium như [hướng dẫn chạy lại](testing.md#final-acceptance).
Runner tự mở và đóng fixture, không dùng DB của màn demo. Không cấu hình SMTP thì đăng ký công ty trên
màn demo thường sẽ không hoàn tất. Có thể quan sát bước gửi thư bằng runner, các tài khoản seed vẫn đăng nhập được.
Nếu được phép thử inbox sau này, dùng riêng địa chỉ do chủ dự án chỉ định, kiểm tra cả thư rác, host, hạn và replay.
Chỉ ghi trạng thái đã che dữ liệu, không sao chép link hoặc mật khẩu.

## Đóng góp theo phạm vi đã tích hợp

| Thành viên | Nhóm việc và bằng chứng |
| --- | --- |
| A · Dương Công Kiên | Nền tảng, CI, auth, tài khoản Admin/HR, No13, mail, batch và tích hợp. PR #1, #5–8, #22–25, #30–32, #43, #64–66. Issue #80 là hồ sơ trên nhánh local. |
| B · Phạm Trung Hiếu | Công ty, phòng ban, nhân viên, danh mục và upload, hồ sơ NV, hồi quy nhân sự. PR #15–17, #40–42, #51–53, #59–60, #76. |
| C · Vũ Viết Tấn | Lịch, tính công, Home NV, lưới/sửa/xuất, quota và xử lý đơn. PR #14, #39, #50, #58, #75. |

Đây là phạm vi theo [phân công gốc](specifications/assigne_list.md) và [ma trận issue/PR](testing.md#final-acceptance).
Không suy ra số commit, tỷ lệ đóng góp, kết quả review cá nhân hay điểm đạt được.

## Giới hạn và checklist cuối

- Lịch và hạn mức chưa có phiên bản theo năm. Phép năm còn lại có thể âm khi HR giảm hạn mức. Chưa tính lễ, phép tồn hoặc thâm niên. No15 chỉ chọn năm đến hiện tại.
- Đổi mật khẩu tái sinh phiên hiện tại. Không thu hồi đồng loạt thiết bị khác. Reset đang chờ hoặc link NV còn hiệu lực có quy tắc riêng trong [auth](authentication.md).
- Không có giao dịch phân tán giữa MySQL, SMTP và hệ thống tệp. Kết quả commit không rõ hoặc file chưa dọn cần đối soát thủ công. Batch giữ mã công ty đã tạo.
- [x] Mã nguồn, SQL, lockfile, cấu hình mẫu, hướng dẫn cài, ma trận test, ảnh và kịch bản demo. Kết quả local 634 TAP phía tests/, 258 frontend, 9 script PHP và 10 runner browser. Chi tiết theo [suite](testing.md#final-acceptance).
- [ ] Chủ dự án xác nhận quyền kiểm tra inbox thật, đối chiếu các thư BB, kiểm tra review chéo và kết quả Actions trên PR cuối liên kết #80 trước merge.
- [ ] Nếu trường có biểu mẫu riêng, bổ sung bìa, thông tin lớp/mã sinh viên, xác nhận thành viên và định dạng tệp nộp theo mẫu được cấp. Chưa có mẫu hoặc bằng chứng nộp trong repo.
