# Phân công chính thức — Team 21

## Thông tin nhóm và nguồn yêu cầu

- Đề No5 — Quản lý nhân sự (HRM), SaaS multi-tenant cho công ty IT.
- Repository: `duongkienvn/team_21_no_5`; nhánh chính: `main`.
- A: **Dương Công Kiên**; B: **Phạm Trung Hiếu**; C: **Vũ Viết Tấn**. GitHub và vai trò tóm tắt tại [Team Members](../README.md#team-members).
- Backend: PHP thuần, MySQL/InnoDB, PDO, Model–Controller theo starter; PHP Session ở phase authentication. Frontend: Vue 3, JavaScript, Vite, Vue Router, Pinia, Tailwind CSS, Fetch API.
- Nguồn chính thức: [phân công và checkpoint](specifications/assigne_list.md), [đặc tả No5](specifications/No5_quan_ly_nhan_su_hrm.md). [HTML](specifications/No5_quan_ly_nhan_su_hrm.html) chỉ tham khảo giao diện, không sao chép nguyên mẫu.
- Tham chiếu UI Phase 0.1: [Quiet Workspace, audit component và contracts layout](ui/ui-guidelines.md), [screen specs + 6 ảnh mẫu](ui/screen-specs.md), [design tokens](ui/design-tokens.json). Giữ nguyên ownership A/B/C, BB/NC và checklist nghiệp vụ dưới đây; dùng Foundation để thử component, chưa triển khai sáu màn mẫu.
- Bảng phân công cập nhật xác định popup No7, popup sửa công No11 và export CSV là NC, dù đặc tả màn hình mô tả popup. BB được dùng route Vue riêng có đủ chức năng.
- T2/T4 là hạn cộng dồn, không yêu cầu hoàn thành toàn chức năng ở T2. Mọi mục đến hạn phải chạy Vue → PHP → DB và kiểm tra quyền server.
- Phase 0/0.1 khởi tạo kỹ thuật, SQL, UI dùng chung và tài liệu. A hoàn thành T2 qua Issue #2/#3/#4; C hoàn thành No11/T2 qua Issue #12/PR #14. B hoàn thành No7 danh sách/thêm và No8 danh sách cơ bản qua Issue #9/#10/#11, PR #15–#17 đã merge. Phần triển khai chức năng T2 của A/B/C đã có; không đồng nghĩa đã nghiệm thu hồ sơ/nộp bài toàn nhóm.

## Tổng quan phạm vi

### A — Dương Công Kiên: Foundation, tài khoản và phân quyền

| Chức năng | BB | NC | Checkpoint |
|---|---:|---:|---|
| No1 — Login + Home, 3 vai trò, phân quyền, logout, quên mật khẩu | 3 | 0 | T2/T4 |
| No2 — Admin quản lý tài khoản công ty | 2 | 0 | T4 |
| No3 — HR đăng ký công ty, email kích hoạt | 2 | 0 | T4 |
| No4 — HR kích hoạt email | 1 | 0 | T4 |
| No5 — Hồ sơ HR | 2 | 0 | T5 |
| No13 — Nhân viên đặt mật khẩu qua link | 2 | 0 | T4 |
| Batch xóa tài khoản chưa kích hoạt | 0 | 1 | T5, tùy chọn |
| **Tổng** | **12** | **1** | |

### B — Phạm Trung Hiếu: tổ chức và hồ sơ nhân sự

| Chức năng | BB | NC | Checkpoint |
|---|---:|---:|---|
| No6 — Cấu hình công ty | 2 | 0 | T4 |
| No7 — Phòng ban | 1 | 1 | BB: T2/T4; NC: T5 |
| No8 — Tìm kiếm nhân viên | 2 | 0 | T2/T4 |
| No9 — Đăng ký nhân viên, email mời | 3 | 0 | T4 |
| No10 — Sửa nhân viên, gửi lại email đặt mật khẩu | 2 | 0 | T4 |
| No17 — Hồ sơ cá nhân nhân viên | 1 | 0 | T5 |
| **Tổng** | **11** | **1** | |

### C — Vũ Viết Tấn: chấm công và nghỉ phép

| Chức năng | BB | NC | Checkpoint |
|---|---:|---:|---|
| No14 — Chấm công, lịch sử và khối chấm công nhanh trên Home | 3 | 0 | T4 |
| No11 — HR quản lý bảng công tháng | 2 | 1 | BB: T2/T4; NC: T5 |
| No16 — Nhân viên tạo đơn nghỉ phép | 3 | 0 | T4 |
| No15 — Đơn nghỉ cá nhân, hủy đơn | 2 | 0 | T5 |
| No12 — HR duyệt/từ chối đơn, gửi email | 2 | 0 | T4 |
| **Tổng** | **12** | **1** | |

35 BB + 3 NC = 38 điểm khối lượng. Mỗi người làm full-stack trong phạm vi của mình.

## Checklist chi tiết A

### No1 — Login + Home · BB · T2/T4

- [x] **Issue #2 — login riêng:** một form Quiet Workspace, PHP/PDO/MySQL thật, đúng thứ tự employee hoặc HR → Admin, kiểm tra trạng thái, bcrypt, tái sinh session ID, một role context và cập nhật `last_login`. [Contract/API/session](authentication.md), [cách chạy test và ảnh review](testing.md).
- [x] **Issue #3 — session/authorization:** auth.php revalidation mỗi request, role/tenant helpers, bootstrap/login/logout với CSRF, Pinia restore/invalidation và router guard. B/C dùng [contract/helpers PHP](authentication.md) và [tích hợp Vue](development.md#frontend-authentication); tests dùng DB riêng và CLI fixture, không thêm business endpoint. Issue #4 tích hợp Home/header/navigation thật; các business API B/C phải gọi helpers và thêm tests chéo tenant khi triển khai.
- [x] **Issue #4 — Home/navigation T2:** một shared AppLayout, session thật, menu đúng ba role, HR theo `03-home.png` không KPI; dropdown/keyboard/drawer, refresh/deep link, logout/thu hồi phiên và 5 tài khoản demo đã kiểm thử. Foundation dev-only `/foundation` có auth guard. [Routes/menu và integration points cho B/C](development.md#registering-bc-views); sáu ảnh Home desktop/mobile trong [ảnh review](testing.md#existing-review-screenshots). Mục chưa triển khai hiện chưa khả dụng, không dead link/API giả.
- [x] **Mục tiêu/quyền T2:** một form đăng nhập, ba Home theo Admin/HR/NV và logout. Mã công ty có nhập thì chỉ thử employee; bỏ trống thử users trước, rồi admins. Admin chỉ có menu tài khoản công ty (CRUD No2 ở T4).
- [x] **DB:** đọc companies, users, admins, employees; cập nhật `last_login`; kiểm tra HR hoạt động và NV đang làm, đã đặt mật khẩu. `admins.last_login` nullable là bổ sung kỹ thuật Phase 0.
- [x] **Backend:** session riêng `admin`, `user`, `employee`; tái sinh session ID sau login; auth.php đọc lại trạng thái mỗi request, hủy session khi bị khóa; lấy tenant/employee từ session; logout xóa đúng session. Session cookie và CSRF dùng chung đã triển khai; business API B/C áp dụng helpers khi tích hợp.
- [x] **Frontend T2:** form giữ dữ liệu/lỗi từng trường; menu/Home đúng vai trò; nâng cấp wiring header dùng chung của B ở mức cần thiết, giữ BaseAvatar. T2 chỉ khung Home, không triển khai nghiệp vụ C.
- [ ] **Frontend T4:** phối hợp C gắn chấm công nhanh và thông tin phép từ API vào hai vùng Home NV đã chuẩn bị.
- [x] **Validation/quy tắc:** login ID bắt buộc, ≥4 ký tự; password bắt buộc, ≥6; company code ≤20. NV sai công ty/email/password/trạng thái dùng cùng lỗi chung. Không cho chuyển sang thử HR khi đã nhập mã công ty.
- [x] **T4 quên mật khẩu HR — Issue #20:** public `/forgot-password`, GET/POST `hr-forgot-password`; validate email, UPDATE nguyên tử chỉ `users.status=1`, đặt cờ và làm mới thời điểm; phản hồi chung, không đổi mật khẩu/token/gửi mail. Rolling window 5 lần/600 giây dưới khóa PHP session; NV liên hệ HR. [Contract](authentication.md#hr-forgot-password-requests-no1).
- [x] **Nghiệm thu/kiểm thử T2:** login/logout năm tài khoản mẫu qua Vue/PHP/MySQL, API sai vai trò403, khóa HR làm cả công ty mất quyền ở request kế tiếp, NV nghỉ việc bị chặn, tenant/email giống nhau đúng công ty. Home kiểm tra desktop1440/laptop1024/mobile390/320, dropdown/drawer/focus, offline giữ phiên và retry, refresh/session revoke; backend/frontend regression pass.
- [x] **Nghiệm thu/kiểm thử quên mật khẩu T4:** fixture DB/session riêng; kiểm tra trạng thái DB, email không tồn tại, cờ/thời điểm, giới hạn và đồng thời/biên600 giây, khóa HR trong lúc UPDATE, CSRF/phiên ba vai trò, lỗi DB/không SMTP; regression Windows/Linux và browser desktop/mobile. [Cách chạy](testing.md#hr-forgot-password-tests-no1). No2 Admin xử lý yêu cầu đã tích hợp #27; khối Home NV của C còn chờ.
- [x] **Bàn giao T2:** [auth/session/authorization](authentication.md) và [cách đăng ký routes/menu cho B/C](development.md#registering-bc-views) đã có trong tài liệu tích hợp. Dữ liệu tổ chức/header giữ ownership B; khối Home nghiệp vụ C còn chờ T4. Không có NC ở No1.

### No2 — Admin quản lý tài khoản công ty · BB · T4

- [x] **Issue #21 — Danh sách/tìm kiếm chỉ đọc:** `/admin/accounts` và GET `admin-company-accounts`, chỉ Admin đã revalidate; bật menu/Home hiện có, xem users toàn hệ thống với đúng 7 trường, không dữ liệu NV/hash/token. Lọc status 0/1/2, email OR tên Unicode, yêu cầu reset; AND giữa nhóm lọc, LIKE ký tự thường, sort created/id giảm dần, count và phân trang 10/20 server-side. [Contract](development.md#admin-company-account-list-no2).
- [x] **Nghiệm thu phần chỉ đọc:** fixture 27 tài khoản/27 công ty, tests quyền/thu hồi phiên, lọc/ký tự đặc biệt/sort/phân trang/không ghi DB, tích hợp No1 yêu cầu reset; frontend state/stale/session, browser desktop/tablet/mobile và Linux/MySQL tương đương CI. [Cách chạy/kết quả](testing.md#admin-company-account-tests-no2). Khóa/mở/xóa ở #26, reset ở #27; popup ảnh lớn/shared upload vẫn theo ownership B, nghiệm thu inbox thật còn chờ.
- [x] **Mục tiêu/quyền:** chỉ Admin tìm tài khoản HR, khóa/mở, xóa có điều kiện và reset khi HR đã yêu cầu; không đọc hồ sơ nhân sự.
- [x] **DB:** users + companies; chỉ kiểm tra tồn tại employees để chặn xóa; tìm status, email/name LIKE, reset_requested; created giảm dần, phân trang 10/20.
- [x] **Backend — Issue #26:** khóa1→2/mở2→1 bằng UPDATE điều kiện, kiểm tra affected rows; chỉ Admin/session/CSRF. Xóa khóa company→user, kiểm tra mọi employees bằng current read, xóa users→departments→companies trong transaction; FK/deadlock/failure rollback, dọn avatar sau commit bằng helper hẹp và thư mục được kiểm soát. [Contract/lock order/avatar bàn giao B](development.md#admin-company-account-actions-no2).
- [x] **Frontend/kiểm thử Issue #26:** xác nhận/cancel thật, pending/chống lặp/focus, thông báo conflict/uncertain và chỉ refresh đọc; giữ bộ lọc/size, sửa trang sau xóa. HTTP/MySQL/FS và browser xác nhận thu hồi quyền HR/NV, unlock giữ hạn chế NV nghỉ/chưa password, không mất lịch sử, rollback/cạnh tranh và avatar symlink/shared/failure. [Cách chạy](testing.md#company-account-action-tests-no2). Reset đã có #27; shared upload B chưa có, không làm thay.
- [x] **Reset — Issue #27 triển khai/kiểm thử độc lập:** chỉ `reset_requested=1`, không thêm điều kiện status; random_int sinh 10 ký tự đủ hoa/thường/số, bcrypt; khóa company→user, UPDATE có điều kiện/affected rows → shared mail → COMMIT. Lỗi rollback giữ hash/cờ/thời điểm; uncertain SMTP/COMMIT yêu cầu kiểm tra, không tự gửi lại. Vue dùng dialog/action/refresh chung, không nhận mật khẩu. [Contract](development.md#admin-hr-password-reset-no2), [43 HTTP tests, concurrency và browser](testing.md#admin-hr-password-reset-tests-no2).
- [ ] **Frontend:** bộ lọc, tổng kết quả, bảng avatar/email/tên/status/ngày đăng ký; xác nhận thao tác; chỉ hiện nút theo trạng thái/cờ. Xem ảnh theo mức BB/NC của tài liệu phân công chung.
- [x] **Validation/quy tắc:** ID hợp lệ, trạng thái chuyển hợp lệ; kiểm tra số dòng UPDATE; người khác xử lý rồi phải báo lỗi, không gửi lặp.
- [x] **Nghiệm thu nghiệp vụ độc lập:** HR/NV gọi API bị chặn; xóa công ty có nhân viên bị từ chối; mail lỗi giữ hash/cờ cũ; reset hai lần chỉ lần đầu có hiệu lực; khóa HR chặn NV. Controlled transport và SMTP loopback đã kiểm tra; **nhận mail qua inbox bên ngoài còn chờ nghiệm thu**, không đánh dấu đã gửi/nhận thật. No5 đổi mật khẩu tại Hồ sơ thuộc T5.
- [ ] **Phụ thuộc:** auth/mail của A, upload/header của B. Không có NC riêng No2.

### No3 — HR đăng ký công ty · BB · T4

- [x] **Triển khai local — Issue #29:** public `/register`, Nhập → xác nhận → sửa → hoàn tất; tạo companies + users 1–1, mail kích hoạt qua helper chung. Đã login chuyển Home của vai trò; `/hr/home` giữ đích trả về cho HR đã đăng nhập, No5 triển khai riêng tại `/hr/profile`.
- [x] **DB/backend:** transaction, khóa company→user, status=0, random token hex64/hạn24h, Argon2id giữ đầy đủ password Unicode; mặc định công ty từ schema. UNIQUE bảo vệ lưu đồng thời; thay email cũ chỉ khi status0 và created quá1ngày, không có dữ liệu nghiệp vụ.
- [x] **Frontend:** đầy đủ trường, File/preview trong RAM, quay lại giữ dữ liệu; xác nhận che password; chống submit lặp/stale/unmount, không tự login/activate/retry.
- [x] **Validation:** tên công ty ≤100; mã 3–20 a–z/số/gạch ngang duy nhất; email hợp lệ ≤100 duy nhất; password 8–32 chữ/số, nhập lại khớp; tên ≤50; JPG/JPEG/PNG/GIF ≤2MiB kiểm tra nội dung phía server. Không nhận role/status/company-ID/settings từ client.
- [x] **Quy tắc:** DB chỉ giữ basename avatar; rollback xác nhận dọn ảnh mới; commit xác nhận mới dọn ảnh cũ qua kiểm tra tham chiếu. Mail/commit không chắc chắn giữ file và chặn retry, báo cần đối soát; không báo hoàn tất giả.
- [x] **Kiểm thử controlled:** validation92 checks và HTTP18/18 gồm trùng/đồng thời, thay quá hạn/biên1ngày, activation race, No4→Login, MIME/size/CSRF/quyền, rollback/mail/config/commit không chắc chắn và cleanup. [Contract](development.md#hr-company-registration-no3), [bằng chứng](testing.md#hr-company-registration-tests-no3).
- [x] **Phụ thuộc:** dùng mail A và upload B đã merge PR #42; không có NC riêng, không thêm batch T5/resend/No5.
- [ ] **Review/nghiệm thu/phát hành:** chờ human review; chưa push/PR/merge/đóng #29. Trạng thái kiểm thử inbox thật ghi riêng trong tài liệu testing.

### No4 — Kích hoạt email HR · BB · T4

- [x] **Mục tiêu/quyền — Issue #28:** public `/activate?token=…`, tự xử lý một lần qua POST với public CSRF; giữ phiên Admin/HR/NV, không tự login. [Contract](authentication.md#hr-account-activation-no4).
- [x] **DB/backend:** lowercase hex64, prepared statements, khóa PRIMARY rồi token range/current read; chỉ status=0 và expiry>=NOW(), UPDATE điều kiện/affected rows; status=1, token=NULL/expiry=NULL theo quy ước schema, giữ password/reset/company. Hết hạn khác invalid, service lỗi503 riêng; không phát hành/resend/xóa account.
- [x] **Frontend:** AuthLayout/Quiet Workspace, loading và ba thông báo đúng No4; link Login giữ guard, retry chủ đích, chống lặp/stale/unmount và focus. No3 local nối link Đăng ký lại thật tới `/register`.
- [x] **Validation/quy tắc:** token scalar đúng format, duy nhất, còn hạn; không dùng ID/email/company từ client. Chống replay, trạng thái0/1/2, NULL expiry/duplicate fail closed; không lộ token/identity trong response/log/storage.
- [x] **Nghiệm thu độc lập:** fixtures MySQL riêng, 54 HTTP tests gồm biên hạn/đồng thời cùng-khác cookie/thay token/xóa/đổi status/hết hạn lúc chờ, session preservation và HR Login; 160 frontend tests tổng, regression Windows/Ubuntu và browser desktop/mobile. [Bằng chứng/cách chạy](testing.md#hr-activation-tests-no4).
- [ ] **Review tích hợp No3:** token24h, `/register`, Đăng ký lại/Login và controlled No3→No4→Login đã nối local; human review/phát hành còn chờ. Inbox thật và bằng chứng được ghi riêng tại [testing](testing.md#hr-company-registration-tests-no3), không suy diễn từ fake transport.

### No5 — Hồ sơ HR · BB · T5

- [x] **#61 / A9 — quyền và backend:** HR status=1 chỉ đọc/sửa chính mình qua session; GET `hr-profile`, POST `hr-profile-update`. Chỉ name/avatar/updated thay đổi; trường ngoài allowlist bị từ chối 422. Lock row tenant, transaction/rollback, cleanup an toàn sau commit; session/header đồng bộ, giữ CSRF và giờ đăng nhập.
- [x] **#61 / A9 — frontend:** `/hr/profile`, My Profile trong header; email chỉ đọc, tên, chọn/preview ảnh, loading/lỗi/success, đọc lại khi mất phản hồi, responsive/keyboard. Dùng shared auth/upload/header, không có dependency/schema mới.
- [x] **#61 / A9 — validation:** tên bắt buộc, tối đa 50 code point Unicode, chặn malformed/control; jpg/jpeg/png/gif tối đa 2 MiB kiểm MIME/decode/extension qua helper HR. Không chọn ảnh giữ ảnh cũ.
- [x] **#61 / A9 — kiểm thử:** HTTP với hai tenant/ba role, session/CSRF, forged fields, biên Unicode/file, rollback/commit không chắc chắn, shared/symlink avatar, hai worker và Admin lock/delete; frontend và browser desktop/mobile. [Lệnh và kết quả](testing.md#hr-profile-no5-issue-61).
- [x] **#62 / A10 — đổi mật khẩu:** form current/new/confirm riêng trong `PasswordChangeForm.vue`, POST `hr-password-change`; verify credential mới nhất dưới lock, Argon2id, giữ profile/reset flags. Commit xác nhận rồi regenerate ID/persist phiên, giữ giờ đăng nhập/CSRF; lỗi sau commit hướng dẫn đăng nhập lại. Không tự retry kết quả chưa rõ, kể cả HTTP 2xx hỏng; secrets chỉ ở RAM của form và được xóa đúng lifecycle.
- [x] **No5 hoàn tất nghiệm thu local:** #61 đã merge PR #64; cả thông tin tài khoản và đổi mật khẩu đã kiểm chứng HTTP/transaction/session, frontend và browser desktop/mobile/keyboard. Giữ draft tên/avatar khi đổi mật khẩu. [Kết quả và giới hạn](testing.md#hr-password-change-no5-issue-62); chưa tuyên bố remote CI/phát hành hay toàn bộ T5 hoàn tất.

### No13 — NV đặt mật khẩu · BB · T4

- [x] **Mục tiêu/quyền:** public `/employee/password?token=…` giữ semantics link gốc; hiển thị công ty/mã, mã NV/tên/email; không yêu cầu login hoặc đổi phiên Admin/HR/NV. [Contract No13](authentication.md#employee-invitation-and-password-reset-no13).
- [x] **DB/backend:** PHP Model–Controller, token prepared statement, `status=1`, hạn `>=NOW()`; conditional UPDATE/hash Argon2id/xóa hai cột token NULL, kiểm tra affected rows chống replay và hai workers đồng thời; không đổi schema.
- [x] **Frontend:** AuthLayout/Quiet Workspace, loading/identity/form/invalid/success/error-retry; password visibility, field errors/focus, chặn submit lặp, không dùng response cũ sau đổi token/unmount; không tự login.
- [x] **Validation/quy tắc:** password 8–32 ký tự Unicode, chữ/số, confirm khớp; token lowercase hex64 một lần, hạn72h do B phát hành; không nhận employee_id/company_id làm quyền; CSRF/public bootstrap, no-store/no-referrer và lỗi DB riêng.
- [x] **Nghiệm thu/kiểm thử No13 độc lập:** fixture DB riêng hai tenant/trùng email, invitation và reset qua browser/DB/Login API; token sai/hết hạn/boundary/đã dùng/thay thế/NV nghỉ, race hai workers, mật khẩu cũ giữ đến khi lưu; desktop/mobile và các checks regression. [Cách chạy và giới hạn](testing.md#employee-password-tests-no13).
- [ ] **Tích hợp email thực tế:** contract `token`, hex64/hạn72h và URL Vue qua mail helper đã có; còn chờ B No9/No10 phát hành/gửi lại và kiểm thử inbox → No13. Fixture không thay nghiệm thu SMTP thật. Không có NC riêng.

### Batch xóa user chưa kích hoạt · NC · T5 tùy chọn

- [x] **Mục tiêu/quyền (#63):** chỉ CLI, chặn HTTP trước config/DB/log; #61/#62 đã merge. Đã hướng dẫn mỗi giờ phút 0, chưa cài hoặc bật scheduler.
- [x] **DB/backend:** cutoff từ đồng hồ DB một lần; users status=0, created < NOW()-1 ngày; khóa theo ID, kiểm tra lại điều kiện và rowCount trong transaction. Chỉ commit xác nhận mới dọn avatar; timeout 5 giây, không tự retry kết quả chưa rõ. Chỉ xóa users, giữ companies/employees/lịch sử.
- [x] **Frontend:** không thêm màn hình/API; có lệnh CLI độc lập CWD và hướng dẫn Windows Task Scheduler/cron.
- [x] **Validation/quy tắc:** log ngoài web root, append có khóa; thành công kể cả 0 user exit 0; lỗi exit 1, phân biệt rollback/unknown/committed + cleanup pending. Log không khả dụng thì stderr và dừng trước DB; lỗi log sau commit không tuyên bố rollback.
- [x] **Nghiệm thu/kiểm thử:** 33 TAP test trên mỗi Windows/Linux, biên đúng 24 giờ, activation/registration/batch đồng thời, FK/rollback/commit chưa rõ, file/quyền/symlink/log; hồi quy 21 HTTP suite và frontend. [Kết quả và cách chạy](testing.md#inactive-hr-cleanup-batch-issue-63).
- [x] **Phụ thuộc/phạm vi:** tái dùng No3/No4 và helper avatar B; email cũ được dùng lại với company code mới, code công ty cũ có thể vẫn bị giữ. Xóa companies hoặc gán lại code cần quyết định riêng, chưa triển khai.

## Checklist chi tiết B

Kết quả [hồi quy #70](testing.md#member-b-personnel-regression-issue-70) áp dụng cho working tree
`test/t5-b-hrm-personnel-regression` tại `1a094ec` và bản sửa liên kết No8. Nghiệm thu chính thức
trên `main` và CI từ xa chờ tích hợp #67/#68/#69. Các mục **Hồi quy cục bộ** ghi nhận kết quả
đã chạy. Các mục nghiệp vụ bên dưới là checklist dùng khi nghiệm thu chính thức.

### No17 — Hồ sơ của tôi · BB · T5

- [x] **#68 / B10 — đổi mật khẩu:** form riêng trong `/employee/profile` giữ bản nháp điện thoại và ảnh. API xác thực phiên NV và CSRF, kiểm tra lại NV/HR dưới lock, lưu Argon2id và xoay ID phiên sau commit. Link đặt lại đang chờ tiếp tục theo No13. [Hợp đồng API](development.md#employee-password-change-no17-issue-68)
- [x] **Hồi quy cục bộ #68:** HTTP và Playwright desktop/mobile/bàn phím xác nhận đổi mật khẩu, đổi ID phiên, giữ bản nháp và đăng nhập bằng mật khẩu mới. [Bằng chứng #70](testing.md#evidence-matrix)

### No6 — Cấu hình công ty · BB · T4

- **Issue #34 / PR #41 (đã merge):** Màn `/hr/company` và [API No6](development.md#hr-company-settings-no6) đã có trên main.
- [x] **Hồi quy cục bộ #70:** HTTP xác nhận quyền, validation, lịch sử công và hạn mức cũ. Playwright desktop/mobile/bàn phím xác nhận luồng sửa, lưu, tải lại và phép mặc định cho nhân viên mới. [Bằng chứng #70](testing.md#evidence-matrix)
- [ ] **Mục tiêu/quyền:** HR chỉ công ty từ session, không nhận id form/URL; mã công ty chỉ đọc. Nhập → xác nhận → hoàn tất.
- [ ] **DB/backend:** đọc/update companies, chỉ các cột cấu hình; không tính lại số phút công đã lưu trước thay đổi.
- [ ] **Frontend:** tên, giờ làm, hai đầu nghỉ trưa, số phút grace, checkbox ngày ISO 1–7, phép năm; giữ giá trị khi quay lại.
- [ ] **Validation:** tên bắt buộc ≤100; giờ H:i, end>start; break tùy chọn, nếu có phải đủ hai đầu, trong giờ làm và end>start; grace nguyên 0–60; ≥1 ngày làm; phép 0–30 bước 0,5.
- [ ] **Nghiệm thu/kiểm thử:** nghỉ trưa NULL, giờ sai thứ tự/ngoài khung, thiếu ngày; tenant khác không sửa được; cấu hình mới chỉ ảnh hưởng lần công mới.
- [ ] **Phụ thuộc:** A auth; C thống nhất dữ liệu `work_time.php` và cách xử lý nghỉ trưa NULL. Không có NC riêng.

### No7 — Phòng ban · BB T2/T4; NC T5

- [x] **Issue #9 — Danh sách T2:** HR mở `/hr/departments` từ Home/sidebar, GET `departments` qua session thật, scope tenant cho SELECT/COUNT/JOIN; ID giảm dần, 10/20 dòng, manager NULL và số NV status=1. Đã kiểm thử phân trang với 25/11 phòng trong DB riêng, quyền/HR khóa, input sai, loading/empty/error/retry, response cũ/đổi phiên; regression Vue → PHP → MySQL hai công ty, desktop/mobile và các checks local tương ứng CI pass. Giữ history state cho thông báo tạo theo Issue #10 bên dưới.
- [x] **Issue #10 — Thêm T2:** `/hr/departments/new` dùng form riêng BB, manager đang làm cùng tenant hoặc NULL; POST qua HR/session/CSRF, validation kiểu dữ liệu/Unicode và thông báo No7, UNIQUE cùng công ty kể cả hai PHP workers đồng thời. Lưu thành công quay danh sách thật; lỗi giữ form, response cũ không tác động phiên mới, kết quả ghi chưa xác định yêu cầu kiểm tra danh sách. Backend/frontend tests và browser hai công ty desktop/mobile pass; không triển khai sửa/xóa, bộ lọc T4 hoặc popup NC.
- **Issue #35 / PR #40 — Hoàn thiện BB T4.** Tìm kiếm mã/tên, sửa qua route riêng và xóa có điều kiện đã nối vào API HR. [Hợp đồng No7](development.md#department-management-no7)
- [x] **Hồi quy cục bộ #70 (BB và NC #69):** HTTP và Playwright xác nhận CRUD, URL trực tiếp, bộ lọc/phân trang, popup và focus trên desktop/mobile. [Bằng chứng #70](testing.md#evidence-matrix)
- [ ] **Mục tiêu/quyền:** HR quản lý phòng ban cùng tenant. T2 danh sách/thêm; T4 sửa và hoàn chỉnh tìm/xóa/validation; popup thêm/sửa là NC.
- [ ] **DB/backend:** departments + employees cùng công ty; keyword code/name LIKE, ID giảm dần, 10/20 dòng; số NV chỉ status=1; manager cho phép NULL, chọn NV đang làm của công ty (không bắt buộc thuộc chính phòng đó).
- [ ] **Frontend:** bảng mã/tên/trưởng phòng/số NV; form thêm/sửa route riêng cho BB; NC chuyển thành popup trên danh sách, lỗi giữ popup mở; xác nhận xóa.
- [ ] **Validation/quy tắc:** code bắt buộc ≤10, A–Z/số, UNIQUE trong công ty; tên bắt buộc ≤100; description ≤500; manager đang làm/cùng tenant; không xóa phòng còn NV kể cả đã nghỉ.
- [ ] **Nghiệm thu/kiểm thử:** T2 thêm và xem phòng thật từ DB; trùng mã cùng công ty bị chặn nhưng công ty khác được; ID/manager khác tenant không tồn tại; phòng chưa có NV thêm được với manager=NULL.
- [ ] **Phụ thuộc:** auth A; dữ liệu employees B; C dùng bộ lọc phòng. NC chỉ sau BB ghép ổn định.

### No8 — Nhân viên tìm kiếm · BB · T2/T4

- [x] **Issue #11 — Danh sách T2 (PR #15):** `/hr/employees`, GET `employees` lấy NV đang làm từ DB; JOIN phòng/kỹ năng cùng tenant, ID giảm dần, phân trang 10/20; HR/session/tenant enforced. Tests backend/frontend kiểm tra quyền, tenant, phân trang và trạng thái tải/lỗi. Bộ lọc đầy đủ, sửa/xóa vẫn thuộc T4.
- **Issue #44/#45 / PR #53/#52 — Tìm kiếm và xóa có điều kiện T4.** HR xác nhận xóa trên danh sách và giữ nguyên bộ lọc đang áp dụng. API giữ lịch sử chấm công và nghỉ phép, gỡ tham chiếu trưởng phòng trong giao dịch và dọn ảnh nhân viên sau commit. [Hợp đồng No8](development.md#conditional-employee-deletion)
- [x] **Hồi quy cục bộ #70:** HTTP xác nhận lọc/phân trang và chặn xóa khi còn lịch sử. Playwright xác nhận mở hồ sơ bằng tên NV, hủy/xóa bằng bàn phím, giữ từ khóa và hiển thị danh sách trống. [Bằng chứng #70](testing.md#evidence-matrix)
- [ ] **Mục tiêu/quyền:** HR xem/sửa/xóa nhân viên của công ty. T2 danh sách cơ bản từ DB; T4 đầy đủ bộ lọc, thao tác, phân trang.
- [ ] **DB/backend:** employees JOIN departments, employee_skills/skills; lọc tenant bắt buộc; keyword code/name/email/phone, department, job_title; kỹ năng EXISTS IN (ít nhất một kỹ năng chọn), status IN; mặc định đang làm; ID giảm dần, 10/20 dòng.
- [ ] **Frontend:** tổng kết quả, bảng mã/tên/link sửa/phòng/chức danh/level/kỹ năng/hợp đồng/ngày vào/trạng thái, bộ lọc từ DB/define.php; không viết cứng dữ liệu nhân sự.
- [ ] **Validation/quy tắc:** kiểm tra tham số lọc/ID, chỉ tenant mình; không xóa khi có attendance/leave. Nếu là manager và được xóa thì đặt manager_id=NULL trước DELETE trong transaction; kỹ năng phụ thuộc được cascade, lịch sử không cascade.
- [ ] **Nghiệm thu/kiểm thử:** đủ AND giữa nhóm lọc, OR trong kỹ năng; NV đã nghỉ vẫn giữ lịch sử; cùng email/mã ở hai tenant vẫn tách; IDOR chi tiết/sửa/xóa bị chặn.
- [ ] **Phụ thuộc:** A auth/API client, C bảng/phân trang. Không có NC riêng.

### No9 — Đăng ký nhân viên · BB · T4

- [x] **Hồi quy cục bộ #70 (#46 / PR #51):** HTTP và Playwright xác nhận tạo nhân viên, hạn mức mặc định, lời mời qua SMTP loopback, dùng link No13 một lần và đăng nhập NV. [Bằng chứng #70](testing.md#evidence-matrix)
- [ ] **Hộp thư thật:** chờ chạy trên hộp thư được phép.
- [ ] **Mục tiêu/quyền:** HR tạo NV trong tenant, gửi email mời đặt password; nhập → xác nhận → hoàn tất.
- [ ] **DB/backend:** employees + employee_skills trong transaction; password=NULL, status=1, token random 64 ký tự/hạn72h. Code trống tự sinh NV+4 số theo max của công ty, trong transaction và xử lý UNIQUE khi đồng thời.
- [ ] **Frontend:** đủ thông tin cá nhân/công việc/kỹ năng; phòng tenant từ DB, skills theo sort_order; phép mặc định của companies; bước xác nhận giữ dữ liệu khi sửa lại.
- [ ] **Validation:** mã ≤10 A–Z/số/duy nhất tenant (tùy chọn khi thêm); tên bắt buộc ≤100; email đúng/duy nhất tenant và vừa cột100; phone tùy chọn 10–11 số bắt đầu0; birthday tùy chọn tuổi16–70; gender/job_title/level/contract_type theo mã cố định; department bắt buộc cùng tenant; skills có thật; join_date bắt buộc ≤hôm nay+60; phép0–30 bước0,5; ảnh jpg/jpeg/png ≤2MB/MIME.
- [ ] **Quy tắc mail:** gửi sau commit, gồm mã công ty/email/token72h; gửi lỗi giữ NV và báo tạo thành công nhưng cần gửi lại ở No10; không rollback nhân viên vì mail lỗi.
- [ ] **Nghiệm thu/kiểm thử:** trùng code/email tenant, phòng/skill giả, hai request tự sinh mã đồng thời; mail lỗi vẫn có NV; chưa đặt password không login; email mời dẫn tới No13.
- [ ] **Phụ thuộc:** A auth/mail/No13; B upload/define; C sử dụng nhân viên. Không có NC riêng.

### No10 — Sửa nhân viên · BB · T4

- [x] **Hồi quy cục bộ #70 (#54/#55 / PR #60/#59):** HTTP và Playwright xác nhận sửa/nghỉ việc, giữ lịch sử, thay ảnh, gửi lại lời mời hoặc đặt lại mật khẩu qua SMTP loopback và xử lý khi mất phản hồi. [Bằng chứng #70](testing.md#evidence-matrix)
- [ ] **Hộp thư thật:** chờ chạy trên hộp thư được phép.
- [ ] **Mục tiêu/quyền:** HR sửa đúng nhân viên tenant; ID không tồn tại/công ty khác xử lý không tồn tại. Nhập → xác nhận → hoàn tất.
- [ ] **DB/backend:** cập nhật cột cho phép của employees, thay employee_skills trong transaction; không đổi company_id theo form; giữ password khi sửa thông tin.
- [ ] **Frontend #54:** tái sử dụng form No9, bổ sung trạng thái/ngày nghỉ, giữ ảnh cũ nếu không upload.
- [ ] **Frontend #55:** dùng `has_password` để chọn gửi lại lời mời hoặc gửi thư đặt lại mật khẩu. Chỉ hiển thị tác vụ cho nhân viên đang làm.
- [ ] **Validation/quy tắc:** như No9 nhưng code bắt buộc, kiểm tra trùng loại trừ chính ID; status đã nghỉ bắt buộc resign_date≥join_date; giữ dữ liệu công/nghỉ cũ, không cho NV nghỉ login.
- [ ] **Gửi mail:** xác nhận, thay token mới/hạn72h, token cũ vô hiệu; password cũ vẫn dùng đến khi No13 hoàn tất. Không gửi password gốc.
- [ ] **Nghiệm thu/kiểm thử:** không tự báo trùng khi giữ email/mã; ngày nghỉ trước ngày vào bị chặn; thay skill/ảnh đúng; token cũ không dùng được; đổi ID khác tenant bị chặn.
- [ ] **Phụ thuộc:** A mail/No13/auth; C cần ngày nghỉ để lọc công tháng. Không có NC riêng.

Hợp đồng API #54 và lệnh kiểm thử cục bộ nằm trong [Tích hợp](development.md#employee-editing-and-resignation-no10-54)
và [Kiểm thử](testing.md#employee-edit-tests-no10-54).

Hợp đồng gửi lại #55 và lệnh kiểm thử SMTP loopback nằm trong
[Tích hợp](development.md#employee-password-email-resend-no10-55) và
[Kiểm thử](testing.md#employee-password-resend-tests-no10-55).

### No17 — Hồ sơ NV · BB · T5

- [x] **Hồi quy cục bộ #70 (#67/#68):** HTTP và Playwright xác nhận thông tin công việc chỉ đọc, lưu số điện thoại/ảnh, đồng bộ header, đổi mật khẩu độc lập và mất quyền khi phiên hết hiệu lực. [Bằng chứng #70](testing.md#evidence-matrix)
- [ ] **Mục tiêu/quyền:** NV đang làm, HR hoạt động; chỉ bản thân, tenant/eid từ session.
- [ ] **DB/backend:** JOIN công ty/phòng/kỹ năng cho thông tin đọc; chỉ UPDATE phone/avatar; form password riêng, verify hiện tại/hash mới/regenerate session ID.
- [ ] **Frontend:** công việc chỉ đọc; hai form phone/avatar và đổi mật khẩu, thông báo/lỗi riêng; không cho sửa email/mã/phòng/trạng thái.
- [ ] **Validation/quy tắc:** phone tùy chọn 10–11 số đầu0; ảnh jpg/jpeg/png ≤2MB/MIME, không upload giữ cũ, thay ảnh dọn cũ; password8–32 chữ/số, khác cũ, confirm khớp.
- [ ] **Nghiệm thu/kiểm thử:** gửi thêm salary/role/company_id/department_id không gây cập nhật; truy cập người khác bị chặn; khóa HR/cho nghỉ việc mất quyền ngay request kế tiếp.
- [ ] **Phụ thuộc:** A auth, B upload/define, header. Không có NC riêng.

## Checklist chi tiết C
- [x] **#36 — work_time:** helper thuần, unit tests và hợp đồng dùng chung cho No11/No14/No16. Đối chiếu luồng cập nhật cấu hình sau #34. [Contract](development.md#shared-work-time-no11--no14--no16)

### No14 — Chấm công NV + khối nhanh Home · BB · T4

- [x] **#37 — ghi công NV.** Check-in/check-out dùng giờ server, session và CSRF. Bản ghi thiếu giờ vào cần HR kiểm tra. Cập nhật giờ ra có xác nhận và kiểm tra lại dữ liệu đã thấy.
- [x] **#38 — lịch sử và Home NV.** Hai màn hình dùng cùng khối ghi công. Lịch sử và thẻ tải lại cho tháng hiện tại sau khi ghi hoặc xác minh kết quả, giữ nguyên khi đang xem tháng cũ.
- [x] **Nghiệm thu local.** Fixture đối chiếu phút, phép, dữ liệu hai tenant, yêu cầu đồng thời và biên nửa đêm. Chromium desktop/mobile kiểm tra ghi công, hủy và xác nhận cập nhật giờ ra, mất phản hồi POST và thu hồi phiên.
- [ ] **Tích hợp liên issue.** Đối chiếu giờ làm từ luồng lưu cấu hình #34 và nhãn loại nghỉ chung từ #33. [Hợp đồng và cách kiểm thử](development.md#employee-attendance-history-and-home-no14)

### No11 — HR bảng công tháng · BB T2/T4; NC T5

- [x] #73 · Popup sửa công dùng cùng biểu mẫu với đường dẫn sửa trực tiếp.

- [x] **T2 — bảng công mẫu:** HR xem dữ liệu công theo tháng từ DB qua `/hr/attendance`. Tháng 10 và 11/2026 có dữ liệu mẫu ở cả hai công ty.
- [x] **Mục tiêu/quyền T4:** HR xem lưới tháng, đủ bộ lọc/tổng/sửa công. Popup sửa và export CSV là NC; BB sửa qua route Vue riêng.
- [x] **DB/backend:** tenant bắt buộc; NV join_date≤cuối tháng và resign_date NULL hoặc≥đầu tháng; phòng rồi mã, 20 NV/trang; lấy attendance và approved leave theo tập NV, không query từng ô.
- [x] **Frontend:** tháng hiện tại mặc định, phòng/keyword mã-tên; cột ngày/thứ/ngày nghỉ, tooltip giờ; tổng Công/Muộn/Sớm/Phép/KL/Vắng, chú giải. Công đủ vào/ra, 0,5 nếu nửa ngày phép và làm nửa còn lại; phép có lương gồm loại1/2/4.
- [x] **Thứ tự ký hiệu:** ngày không làm/không công nền xám → P/½P/KL đã duyệt → • hôm nay thiếu ra → T ngày cũ thiếu ra → M/S/MS → ✓ → V ngày làm đã qua hoặc hôm nay sau end không công/không phép. Ngày tương lai trống.
- [x] **Sửa công DB/backend:** cho INSERT hoặc UPDATE, reason bắt buộc ≤255; có out phải có in và out>in; ngày≤hôm nay; NV cùng tenant; tính lại theo cấu hình hiện tại, ghi edited_by/reason. Composite FK cùng công ty.
- [ ] **Nghiệm thu/kiểm thử:** tháng tương lai bị chặn; NV nghỉ giữa tháng, ngày trước join/sau resign, nửa phép, thứ Bảy khác nhau giữa hai công ty; NV gọi sửa bị403; editor khác tenant bị chặn; tổng đối chiếu SQL.
- [x] #74 · Xuất toàn bộ kết quả lọc từ bảng công ra `attendance_YYYY-mm.csv`, UTF-8 BOM, fputcsv và chống CSV injection.
- [ ] **Phụ thuộc:** A auth, B cấu hình/phòng/NV; C work_time/table/pagination.

### No16 — NV tạo đơn nghỉ · BB · T4

- [x] **Mục tiêu/quyền:** NV chính mình; nhập → xác nhận → hoàn tất, giữ giá trị khi sửa lại.
- [x] **DB/backend:** đọc companies.work_days, phép NV và đơn chờ/đã duyệt; server tính days, INSERT pending với eid/cid session; sau commit gọi mail_send cho HR (tên, loại, thời gian, ngày, lý do, link duyệt).
- [x] **Frontend:** loại nghỉ1–4, ngày bắt đầu/kết thúc, cả ngày/sáng/chiều, preview số ngày, lý do, phép còn; JS chỉ preview, không là nguồn tính chính.
- [x] **Validation:** từ ngày không trước hôm nay quá7 ngày; end≥start và cùng năm; half_day1/2 chỉ cùng một ngày; reason bắt buộc ≤500; phải có ngày làm (days>0); chỉ đếm work_days, nửa ngày0,5.
- [x] **Quy tắc:** không chồng pending/approved, hai nửa khác buổi cùng ngày được; annual remaining=entitlement−approved−pending trong năm, không trừ ốm/KL/việc riêng; không xin vượt. Kiểm tra lại khi lưu và bảo đảm hai request không cùng giữ vượt phép.
- [x] **Kiểm thử local với DB riêng và mail giả:** weekend khác nhau theo tenant, nửa ngày/nghỉ không lương, end sang năm, đơn trùng và hai buổi khác nhau, vượt phép kể cả pending, gửi song song, eid khác bị chặn.
- [ ] **Phụ thuộc:** A auth/mail, B cấu hình/NV; C dùng chung công thức với No12/No15. Không có NC riêng.

- [x] **Bàn giao:** No12 đã đăng ký route HR `/hr/leave`. Chưa nghiệm thu hộp thư thật hay CI từ xa. Xem [contract](development.md#employee-leave-creation-no16).

### No12 — HR duyệt/từ chối · BB · T4

- [x] **Mục tiêu/quyền:** HR chỉ đơn trong công ty; pending mặc định, created tăng dần, 10/20 dòng.
- [x] **DB/backend:** lọc status IN/type/phòng/keyword mã-tên/khoảng ngày giao nhau; kiểm tra tenant; approve/reject chỉ status1, UPDATE điều kiện trạng thái và kiểm tra affected rows; lưu approved_by/at, reject_reason khi từ chối; gọi mail_send sau commit để thông báo NV.
- [x] **Frontend:** bảng ngày gửi/NV/phòng/loại/thời gian/ngày/lý do/status/người duyệt; annual balance trước đơn này, thiếu tô cảnh báo; nút chỉ pending, xác nhận duyệt, nhập lý do từ chối.
- [x] **Validation/quy tắc:** filter from≤to; reject reason bắt buộc ≤255; duyệt annual phải kiểm tra lại balance không đếm trừ chính đơn thêm lần nữa; chống duyệt lặp/đồng thời và approve vượt phép.
- [x] **Nghiệm thu/kiểm thử:** đổi ID tenant khác như không tồn tại; NV gọi duyệt403; đã hủy/đã xử lý không duyệt lại; từ chối thiếu lý do; số ngày và phép đồng nhất No14/No16, mail đúng người nhận qua transport kiểm thử.
- [x] **Phụ thuộc:** A auth/mail, B phòng/NV/cấu hình. Không có NC riêng ở No12.
- [x] **#56 và #57** đã tích hợp [API và giao diện](development.md#hr-leave-review-no12). [Kiểm thử](testing.md#hr-leave-review-no12) dùng transport cô lập.
- [ ] Kiểm tra hộp thư được phép và CI từ xa. Khi #54 tích hợp, chạy lại luồng sửa hạn mức và nghỉ việc qua API No10.

### No15 — Đơn nghỉ của tôi · BB · T5

#71 và #72 đã triển khai danh sách, số dư và hủy đơn. Xem kiểm thử No15 trong docs/testing.md.

- [x] **Mục tiêu/quyền:** NV chỉ dữ liệu mình; năm từ năm join đến hiện tại; đơn có start_date trong năm, created giảm dần.
- [x] **DB/backend:** tính annual used (type1/status2), pending (type1/status1), remaining=leave_days_per_year−used−pending; hủy chỉ pending hoặc approved mà start_date>hôm nay, status4; điều kiện eid/cid và trạng thái trong UPDATE.
- [x] **Frontend:** thẻ quota/đã dùng/chờ/còn, bảng ngày gửi/loại/thời gian/ngày/lý do/trạng thái và lý do từ chối/người-ngày duyệt; chỉ hiện Hủy đủ điều kiện; link tạo đơn.
- [x] **Validation/quy tắc:** ID đúng người, năm hợp lệ; đã bắt đầu approved không hủy; hủy approved gửi email HR, trả lại phép; rejected/cancelled không trừ phép.
- [ ] **Nghiệm thu/kiểm thử:** hủy người khác bị chặn; hủy đúng ngày bắt đầu không được với approved; hủy hai lần, approve/hủy đồng thời; không hoàn hai lần, giữ số dư âm nếu hạn mức giảm.
- [ ] **Phụ thuộc:** A auth/mail, C No12/No16/work_time; B ngày vào/phép NV. Không có NC riêng.

## Quyền sở hữu và phối hợp

| Thành phần | Owner |
|---|---|
| Foundation và cấu hình dự án | A |
| `auth.php` | A |
| `mail.php` | A |
| `src/services/api.js` | A |
| Router và auth store | A |
| Header Vue, avatar, menu con | B |
| `upload.php` | B |
| `define.php` | B |
| `work_time.php` | C |
| Component bảng và phân trang | C |
| Database schema và seed ban đầu | A, phối hợp B/C |

Ownership áp dụng sau Foundation; A được khởi tạo component dùng chung ở Phase 0. Issue #2/#3 có auth store, guard và auth.php; mail/upload/define/work_time chưa được tạo placeholder. Issue #4 được phép nâng cấp header/sidebar/layout ở mức cần thiết cho No1, không triển khai hồ sơ/upload avatar của B; ownership bảng trên giữ nguyên. Muốn sửa file owner khác phải thống nhất trước, không tự ghi đè gây conflict.

- A bàn giao login ba vai trò, session và authorization cho B/C ở T2; hàm mail dùng chung ở T4.
- B cung cấp cấu hình công ty, phòng và nhân viên cho C. C dùng đúng work_days, break_start/end, grace và phép của B để tính công/nghỉ.
- B gửi email mời No9/No10, A làm No13; cùng chốt `token`, URL link và hạn 72 giờ. Token HR kích hoạt riêng, hạn24 giờ.
- C làm khối công nhanh Home NV, phối hợp tích hợp với A. Database/seed hai tenant giúp ba người phát triển độc lập.
- Mỗi người làm DB → PHP → Vue trong phạm vi được giao; không chia người chỉ frontend/backend, không làm thay nghiệp vụ owner khác.
- Giữ JSON contract starter `{success,code,message,data,errors}`, errors là object; tái dùng validation/pagination/exception; không tạo API contract riêng.
- Không sửa tài liệu gốc. Không làm thừa yêu cầu; NC chỉ sau khi BB ổn định và đã ghép nhánh chung.
- Nhánh tính năng riêng; review trước ghép main, không force push/đổi branch protection. Phase 0 ở `feat/project-foundation`.

## Quy tắc bảo mật cho các phase tiếp theo

- Auth và authorization kiểm tra phía backend đầu request; không tin role/company_id từ Vue. HR lấy cid từ session, NV lấy eid/cid từ session; mục tiêu record ID vẫn phải có điều kiện tenant/chính mình.
- Đọc trạng thái DB mỗi request; HR khóa thì toàn công ty mất quyền; NV nghỉ việc không truy cập. Admin không xem dữ liệu nhân sự.
- HR chỉ dữ liệu công ty mình, NV chỉ chính mình; ID khác công ty xử lý như không tồn tại. Ẩn menu không thay kiểm tra server.
- Dùng PDO prepared statements, password_hash/password_verify; không commit secrets hay log password; không trả stack trace cho client.
- Session strict/only cookie/HttpOnly/SameSite, Secure trên HTTPS, regenerate sau login/đổi password; triển khai CSRF khi có authentication và API ghi, không xem CORS là thay thế CSRF.
- Validate extension, MIME, kích thước upload phía server; tên file mới, DB chỉ giữ tên file; không thực thi script trong thư mục upload. Document root chỉ `final-api/web`.
- Composite FK là lớp bảo vệ dữ liệu bổ sung; không thay quyền server. Clear manager_id trước xóa NV hợp lệ; xóa company/users/departments đúng thứ tự trong transaction; không cascade mất lịch sử công/nghỉ.
- Issue #2 giữ bcrypt tương thích seed và dùng password_verify cho Admin vì starter không có thuật toán cũ. Không đoán hash cũ hay lưu plaintext; nếu có dữ liệu legacy cần chốt cơ chế chuyển đổi riêng.

## Review chéo và nghiệm thu

- **A review C**: công/tháng, phép/đơn, xử lý đồng thời, quyền NV/HR.
- **B review A**: login/session, quyền ba vai trò, mail/token/reset/activation.
- **C review B**: tenant trong tổ chức/NV, cấu hình công, validation/upload/xóa.
- Bắt buộc thử HR công ty B đổi ID để xem/sửa công ty A; NV gọi thẳng API HR duyệt đơn/sửa công, hủy đơn người khác: đều phải bị chặn.
- T5 demo công ty/HR → NV → email mời → đặt password → chấm công → xin nghỉ → duyệt. Thử token hết hạn, nghỉ trưa/nửa ngày/ngày không làm, trùng/vượt phép; đối chiếu SQL và giữ dữ liệu lịch sử.

## Checklist checkpoint (ban đầu chưa hoàn thành)

### T2 — cuối tuần 2, khoảng 20% khối lượng

- [x] **A:** chốt phân công; môi trường, PHP/Vue, SQL mẫu; No1 login/logout 3 vai trò, quyền server và khung Home bằng demo DB; bàn giao auth/routes cho B/C qua [tài liệu tích hợp](development.md), đã kiểm thử Issue #2/#3/#4. Chưa yêu cầu đăng ký/email/quên password/hồ sơ.
- [x] **B:** No7 danh sách + thêm phòng (BB, route riêng); No8 danh sách NV cơ bản qua Vue/PHP/DB, session/tenant đúng. Issue #9/#10/#11 đã đóng; PR #15/#16/#17 đã merge, source và regression tests đã xác minh.
- [x] **C:** No11 xem dữ liệu công mẫu qua Vue/PHP/DB, kiểm tra quyền HR/tenant. Chưa yêu cầu lưới/sửa công hoàn chỉnh.
- [ ] **Hồ sơ chung:** mã nguồn, SQL mẫu, bảng phân công, demo đúng chức năng T2.

### T4 — cuối tuần 4, thêm khoảng 55%, hạn cộng dồn

- [ ] **Issue #18 — Mail dùng chung:** đã có SMTP/TLS PHPMailer, cấu hình, API/result contract, link SPA và test tự động; [hướng dẫn A/B/C](development.md#shared-email-service), [test mailbox thủ công](testing.md#mail-tests-and-real-smtp-verification). Mailbox No3 đã được cho phép; lần gửi thật trả502, chẩn đoán không gửi mail phát hiện DNS hostname SMTP lỗi. Chưa nghiệm thu inbox; không đánh dấu hoàn tất T4.
- [ ] **A:** No1 quên mật khẩu, No13, No2 danh sách/khóa/mở/xóa/reset, No4 kích hoạt và No3 đăng ký đã triển khai/kiểm thử local; No3→No4→Login controlled đã nối upload B/mail chung. Còn review/phát hành No3, inbox thật (SMTP DNS) và No5/T5; session/CSRF/quyền đã tích hợp.
- [x] **B — hồi quy cục bộ:** No6 cấu hình, No7 BB, No8 tìm kiếm/xóa, No9/No10 đăng ký/sửa NV và email với token 72 giờ qua SMTP loopback. [Kết quả #70](testing.md#member-b-personnel-regression-issue-70)
- [ ] **C:** No11 lưới tháng/tổng/sửa công BB; No14 công/lịch sử và Home nhanh; No16 tạo đơn/tính phép; No12 duyệt/từ chối/mail, chống trùng/vượt phép và sai tenant.
- [ ] **Hồ sơ chung:** PHP + Vue đã ghép, SQL cập nhật, checklist theo A/B/C, danh sách lỗi còn lại.

### T5 — cuối tuần 5, khoảng 25% còn lại

- [ ] **A BB:** No5 hồ sơ HR/đổi password; sửa lỗi, tích hợp, kiểm thử; review C.
- [x] **A NC tùy chọn (#63):** batch CLI đã triển khai/kiểm thử cục bộ sau BB; scheduler mới có hướng dẫn, chưa bật.
- [x] **B BB — hồi quy cục bộ:** No17 hồ sơ NV và đổi mật khẩu (#67/#68). [Kết quả #70](testing.md#member-b-personnel-regression-issue-70)
- [x] **B NC tùy chọn — hồi quy cục bộ:** popup thêm/sửa No7 (#69) dùng chung form với URL trực tiếp.
  [Hợp đồng No7](development.md#department-management-no7) · [Kết quả #70](testing.md#evidence-matrix)
- [ ] **B #70 — nghiệm thu trên `main`:** chờ tích hợp #67/#68/#69, review A và xác minh CI từ xa.
- [ ] **C BB:** No15 đơn cá nhân/hủy/phép còn; sửa lỗi/tích hợp/kiểm thử; review B.
- [x] **C NC tùy chọn:** popup sửa công No11 và export CSV.
- [ ] **Hồ sơ chung:** mã nguồn cuối, SQL/dữ liệu mẫu, hướng dẫn cài/chạy + tài khoản demo, checklist BB/NC, kết quả kiểm thử, báo cáo cuối kỳ và đóng góp từng thành viên; demo luồng nghiệm thu No5.

Tỷ lệ 20%–55%–25% là khối lượng dự kiến, không phải tỷ lệ điểm chấm. Toàn bộ BB phải xong T5; nghiệp vụ khó phải chạy T4. Phần chức năng A/B/C ở T2 được đánh dấu theo Issue #2/#3/#4/#9–#12, PR #14–#17 đã merge và source/tests hiện có; hồ sơ chung vẫn cần nghiệm thu riêng. Không dùng riêng kết quả Phase 0 để đánh dấu xong nghiệp vụ.
