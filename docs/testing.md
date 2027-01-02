# Testing and CI

[Project setup](../README.md#getting-started) · [Development guide](development.md) · [Authentication contract](authentication.md)

Commands below run from the repository root unless a different directory is stated.
Use the [configured runtime](development.md#runtime-and-configuration) and a MySQL account that can create
isolated test databases. Some suites retain their test databases for inspection; others document their own
cleanup below. Tests do not overwrite the demo database. Never point test setup at production credentials.

## Final acceptance

### PR #81 follow-up

[Run 53234784545](https://github.com/duongkienvn/team_21_no_5/actions/runs/53234784545) trên
PR #81 có Backend CI và Frontend CI success, Browser acceptance failure tại
`tests/final-acceptance-browser.mjs:81` khi mở lại ảnh ở mobile 390px. Desktop 1440px đã qua.

Đã tái hiện độc lập với Chromium 161.0.8219.4. `HTMLDialogElement.close()` lên lịch sự kiện
`close` bất đồng bộ. Khi Vue đã đóng rồi mở lại dialog trước lúc sự kiện cũ được phát, handler
`@close="close"` đặt model thành false và đóng nhầm dialog vừa mở. Đây là lỗi vòng đời UI
dùng chung, không phải lỗi tải ảnh hay timeout của Playwright.

`BaseModal` chỉ xử lý native close khi dialog thực sự đang đóng và model còn mở. Ba kiểm tra
hồi quy trong `layouts.browser.test.js` xác nhận mở lại không bị đóng nhầm, không emit cancel
cho sự kiện cũ và native close hiện tại vẫn đồng bộ model. Test dùng sự kiện native và Vue
nextTick, không sleep. Trước sửa, probe ghi `reopened=true → model=false → settled=false`.
Sau sửa, `reopened=true → native close(open=true) → settled=true`.

Workflow tự động `ci.yml` giữ Backend CI, Frontend CI và E2E HTTP #80. Mười runner browser
được giữ nguyên trong [browser.yml](../.github/workflows/browser.yml), chỉ có `workflow_dispatch`,
tự cài PHP, Node, Composer/npm lockfile, Chromium cùng MySQL service dùng một lần.
Không có `continue-on-error`.

Khi file workflow đã có trên default branch, mở **Actions → Browser acceptance → Run workflow**,
chọn nhánh hoặc commit cần kiểm tra rồi chạy. Có thể dùng CLI tương đương sau khi đã push bản
cần kiểm tra và được phép dispatch.

```bash
gh workflow run browser.yml --ref test/t5-a-final-integration-acceptance
```

Workflow mới chưa được push/dispatch trong lần sửa local này. Nếu default branch chưa có
`browser.yml`, GitHub chưa cho dispatch workflow mới. Chạy local theo
[hướng dẫn bên dưới](#chạy-lại-từ-clone-sạch), gồm vòng lặp đủ mười runner với MySQL test riêng.
Kiểm thử lại ngày 02/01/2027 trên Windows, PHP 8.2.12, MySQL riêng 8.0.39 cổng 34480,
Node 22.17.0 và Chromium headless 161.0.8219.4. Bộ ba regression thực sự thất bại với
component trước sửa ở cả 1440px và 390px, rồi đạt với bản sửa. Layout có 23/24 kiểm tra
tương ứng, tăng ba kiểm tra mỗi viewport. Chuỗi Admin mở/đóng ảnh bốn cách và toàn bộ
40 lượt quét route × viewport đều đạt. Frontend đạt 258/0/0, ESLint, Prettier và build đạt.
Actionlint đạt cho cả hai workflow. Các số liệu còn lại bên dưới là mốc nghiệm thu trước PR.

| Kiểm tra lại bản sửa PR #81 | PASS | FAIL | SKIP |
| --- | ---: | ---: | ---: |
| Browser runner, đủ mười file giữ nguyên | 10 | 0 | 0 |
| E2E HTTP xuyên module | 1 | 0 | 0 |
| Frontend npm test | 258 | 0 | 0 |
| Route × viewport, axe-core và overflow | 40 | 0 | 0 |

Mười runner gồm final-acceptance, hr-profile, hr-password-change, personnel-regression,
department-popup, employee-edit, employee-password-resend, employee-profile,
employee-password-change và attendance. Regression liên quan BaseAvatar/BaseModal đi qua Admin,
đăng ký, header, hồ sơ HR/NV, drawer mobile, popup phòng ban, sửa công và xác nhận nghiệp vụ.
ESLint, format:check, production build, actionlint hai workflow, 230 liên kết tài liệu và
git diff --check đều đạt. Đối chiếu nội dung workflow xác nhận hai job chính và bước E2E
không đổi, job browser giữ đủ dependency, service và runner khi chuyển file.
Remote CI/dispatch của bản sửa này là **NOT RUN**. Chưa push hoặc chạy Actions từ xa.

[Issue #80](https://github.com/duongkienvn/team_21_no_5/issues/80) · [Đặc tả](specifications/No5_quan_ly_nhan_su_hrm.md) · [Phân công](assignments.md) · [API và demo](handover.md)

**Ngày chạy 02/01/2027, UTC+7.** Main sau PR #76 là `cf7d8bbcdd933a610ddec962e2eb99d596994142`.
Bản nghiệm thu mã nguồn là `c2ee1241528059a6cc8dbf54c1363352a16f6931` trên `test/t5-a-final-integration-acceptance`.
Commit `f23c363` chốt hồ sơ ở mốc nghiệm thu này. Bản sửa PR #81 và CI mới được mô tả riêng ở trên.
Backend, schema và seed giữ nguyên từ main.
Đã chạy lại các suite trên main tích hợp, thêm test #80 ở `25ec3a9`, rồi chạy lại frontend và ca trình duyệt bị ảnh hưởng sau khi sửa No2.
Các phần theo issue ở dưới lưu bằng chứng lịch sử, gồm cả các lần chạy lỗi. Dùng bảng này để đánh giá phiên bản tích hợp.

| Phạm vi | SHA | Kết quả |
| --- | --- | --- |
| [main sau PR #64](https://github.com/duongkienvn/team_21_no_5/actions/runs/52662592431) | `cd0336d` | Backend CI và Frontend CI đều success |
| [main sau PR #65](https://github.com/duongkienvn/team_21_no_5/actions/runs/52669434916) | `bb50637` | Backend CI và Frontend CI đều success |
| [main sau PR #66](https://github.com/duongkienvn/team_21_no_5/actions/runs/52732970978) | `1b9b356` | Backend CI và Frontend CI đều success |
| [main sau PR #75](https://github.com/duongkienvn/team_21_no_5/actions/runs/52900743118) | `c82ff60` | Backend CI và Frontend CI đều success |
| [PR #76, run 53152145616](https://github.com/duongkienvn/team_21_no_5/actions/runs/53152145616) | `ad63adc192bf0dd5ef9e82057f4c8b47465318fa` | Backend CI và Frontend CI đều success |
| [main, run 53153066172](https://github.com/duongkienvn/team_21_no_5/actions/runs/53153066172) | `cf7d8bb` | Backend CI và Frontend CI đều success |
| PR #81 cho Issue #80 | Run 53234784545 | Backend CI và Frontend CI success. Browser acceptance failure, xem phân tích và kết quả sửa local ở trên. Bản sửa tiếp theo chưa push. |
| Gửi thư thật, theo BB chung | No2/3/4/9/10/12/13/15/16 | **NOT RUN**. Chưa được phép dùng thông tin SMTP hoặc hộp thư thật. Lần thử No3 trước đây bị lỗi DNS, xem [lịch sử](#hr-company-registration-tests-no3). |
| Lịch chạy thực tế | Batch NC | **NOT RUN**. Chỉ kiểm tra CLI trên DB dùng một lần, không cài cron/Task Scheduler. |

### Ma trận nghiệm thu

PASS dưới đây chỉ áp dụng cho nghiệp vụ và transport thử nghiệm. Yêu cầu BB gửi thư ra hộp thư thật vẫn mở.
Cột bằng chứng dùng tên file trong `tests/` với hậu tố `-http.test.mjs`, trừ khi có ghi khác.
E2E là [chuỗi API xuyên module](../tests/final-acceptance-http.test.mjs) với [đối soát SQL](../tests/final-acceptance-fixture.php).
UI là [runner trình duyệt #80](../tests/final-acceptance-browser.mjs). Các business rule chi tiết theo [checklist từng No](assignments.md).
Tra cứu PR theo số tại [GitHub](https://github.com/duongkienvn/team_21_no_5/pulls?q=is%3Apr+is%3Amerged) hoặc `git log --first-parent --oneline`.

| No · loại | Issue → PR và commit tích hợp | Yêu cầu đã kiểm tra và bằng chứng | Trạng thái | Giới hạn |
| --- | --- | --- | --- | --- |
| 1 BB | #2–4 → #5/#7/#8 `5e14739`, #20 → #24 `1e43cd2` | login, session, hr-forgot-password, UI. 5 tài khoản, mã công ty, vai trò, Home, logout, xoay phiên, CSRF, email và giới hạn 5 yêu cầu/600 giây. | PASS | Hạn mức theo phiên. Quên mật khẩu chỉ bật cờ. |
| 2 BB | #21/#26/#27 → #25/#30/#31 `0677339`, #80 `c2ee124` | admin-company-accounts, company-account-actions, hr-password-reset, UI, E2E. Lọc, phân trang, xem ảnh, khóa/mở, reset một lần, chặn xóa khi có NV, xóa tenant trống. | PASS | Thư reset qua loopback. Xem ảnh lớn không cộng điểm riêng. |
| 3 BB | #29 → #43 `811e190` | hr-registration, UI, E2E. Nhập, sửa lại, xác nhận, Unicode, trùng mã/email, avatar, thay tài khoản quá hạn, rollback khi mail thất bại. | PASS | SMTP và DB có thể mất xác nhận độc lập. |
| 4 BB | #28 → #32 `f4c977c` | hr-activation, UI, E2E. Link đúng host, hạn 24h, token trùng/hết hạn/dùng lại, hai worker, giữ phiên, login sau kích hoạt. | PASS | Không tự đăng nhập. |
| 5 BB | #61/#62 → #64/#65 `bb50637` | hr-profile, hr-password-change và hai browser cùng tên. Email chỉ đọc, tên ≤50, ảnh, giữ draft, mật khẩu hiện tại/mới/xác nhận, header, phiên mới và cũ. | PASS | Thiết bị khác không tự đăng xuất. |
| 6 BB | #34 → #41 `f6db194` | company-settings, personnel-regression-browser, E2E. Mã chỉ đọc, thứ tự giờ, cặp nghỉ trưa, ngày ISO, grace, bước phép 0,5, xác nhận và lưu. | PASS | Giá trị mặc định cho NV mới. Không tính lại phút đã lưu. |
| 7 BB + NC | #9/#10/#35/#69 → #16/#17/#40/#76 `cf7d8bb` | session, department-management, department-popup-browser. Tìm, thêm, sửa, xóa có điều kiện, trưởng phòng, trùng mã, 2 tenant, popup giữ lọc/trang, bàn phím và URL trực tiếp. | PASS | Xóa bị chặn khi còn NV. |
| 8 BB | #11/#44/#45 → #15/#53/#52 `352d0e3` | employee-search, employee-delete, personnel-regression-browser. AND nhóm lọc, OR kỹ năng, 10/20, link họ tên, manager, skills, kiểm tra cả công và đơn trước khi xóa. | PASS | Giữ hồ sơ có lịch sử. |
| 9 BB | #46 → #51 `58383e1` | employee-registration, E2E. Phòng, skill, danh mục, ngày, số điện thoại, quota, mã tự sinh/nhập tay, tạo đồng thời, giao dịch, thư mời sau commit. | PASS | Gửi lỗi vẫn giữ NV. |
| 10 BB | #54/#55 → #60/#59 `08185c4` | employee-edit, employee-password-resend và hai browser, E2E. Snapshot cũ, thay ảnh/kỹ năng, quản lý, ngày nghỉ việc, thu hồi phiên, mời lại/reset, giảm quota khi chờ duyệt. | PASS | Thư mới thay token, mật khẩu cũ dùng được đến khi đặt lại. |
| 11 BB + NC | #12/#47/#48/#73/#74 → #14/#50/#75 `c82ff60` | employee-attendance, attendance-browser, E2E. Lịch, ngày tương lai, biên vào/nghỉ việc, trạng thái, lý do 1–255, giờ vào/ra, sửa cũ, focus/trang/lọc và URL trực tiếp. CSV BOM, tên tháng, 22 dòng qua hai trang, thứ tự, tổng, Unicode và chống công thức. | PASS | Popup và CSV tính chung một NC. |
| 12 BB | #56/#57 → #58 `4729cf1` | employee-attendance, attendance-browser, E2E. Lọc ngày giao nhau, phòng, loại, trạng thái, quota trước đơn, thiếu phép, lý do từ chối, cạnh tranh duyệt và email NV. | PASS | Mail sau commit, không có hàng đợi gửi lại. |
| 13 BB | #19 → #23 `6927841` | employee-password, employee-registration, employee-password-resend, E2E. Link 72h, dùng một lần, replay, cạnh tranh, NV nghỉ, password 8–32 có chữ và số, xác nhận và login. | PASS | Link công khai có điều kiện riêng, xem [No13](authentication.md#employee-invitation-and-password-reset-no13). |
| 14 BB | #36–38 → #39 `7304533` | work-time.php, employee-attendance, attendance-browser, E2E. Home, giờ server, thiếu checkout, cập nhật giờ ra, 2 lịch, grace, trưa, nửa ngày, lịch sử và tổng tháng. | PASS | Một bản ghi/NV/ngày. |
| 15 BB | #71/#72 → #75 `c82ff60` | employee-attendance, attendance-browser, E2E. Năm, trạng thái, hủy pending/approved tương lai, chặn hủy đơn người khác và đã bắt đầu, hoàn một lần, số dư âm, thông báo HR. | PASS | Chọn năm vào làm đến hiện tại. Không version hạn mức. |
| 16 BB | #49 → #50 `fdeba0f` | employee-attendance, attendance-browser, E2E. Preview chưa giữ chỗ, biên 7 ngày/năm, nửa ngày, hai buổi, không lương, trùng, vượt phép tính cả pending, race tạo và mail HR. | PASS | Không có lịch lễ hay chuyển phép năm. |
| 17 BB | #67/#68 → #76 `cf7d8bb` | employee-profile, employee-password-change và hai browser, E2E. Trường công việc chỉ đọc, điện thoại/ảnh, mật khẩu khác cũ, hai form tách biệt, mất phản hồi, xoay phiên. | PASS | Đổi mật khẩu không hủy link No13 còn hiệu lực. |
| Batch NC | #63 → #66 `1b9b356` | inactive-users-batch.test.mjs. CLI, đúng 24h được giữ, quá hạn status=0 mới xóa, active/locked, cạnh tranh kích hoạt, rollback, log lỗi và dọn avatar. | PASS | Giữ companies và mã, không bật scheduler. |

### Bằng chứng liên module

- DB test riêng, Windows PHP 8.2.12, MySQL 8.0.39 cổng 34480, Node 22.17.0, npm 11.2.0, Composer 2.11.4. Linux Docker PHP 8.2.36, MySQL 8.0.46, Node 22.24.0, mạng cô lập, chạy PHP/Node không có quyền root. Dùng vendor từ Composer lock. Đồng hồ PDO cả hai đọc `2027-01-02 08:59:09`, `@@time_zone=+07:00`. PHP dùng Asia/Ho_Chi_Minh. Chưa kiểm chứng PHP 8.6 và Node 26 của đề.
- Import sạch đã đếm được 1 Admin, 2 HR, 2 công ty, 8 phòng, 40 NV, 11 kỹ năng, 80 liên kết, 1.608 công và 16 đơn. TechNova làm T2–T6, CodeWave T3–T7 với giờ và nghỉ trưa khác nhau. Fixture đặt lần lượt 14,5 và 8 ngày mặc định, đăng ký tenant thứ ba 9 ngày, dùng lại email NV ở tenant khác.
- E2E xác nhận HR inactive → active, mật khẩu cũ 401 và mới đăng nhập được cho cả HR/NV, ảnh và điện thoại lưu đúng người. NV ghi công thật hôm nay. HR sửa ngày đã kết thúc để tránh nhập giờ tương lai. 08:15–16:30 trừ 12:00–13:00 còn **435 phút**, muộn 15, sớm 30, ô MS. Kiểm tra người sửa/lý do, giữ bản ghi hôm nay, so lịch sử với grid và CSV. Sửa với version cũ trả 409.
- Ba đơn nửa ngày. 9 → 8,5 khi chờ, duyệt vẫn 8,5, hủy trở lại 9. Giảm hạn mức bằng No10 xuống 0, số dư −0,5, duyệt trả 422, từ chối có lý do trả số dư về 0. Khôi phục hạn mức, hủy pending và hủy lặp 409. SQL cuối có trạng thái 4/3/4. Khóa làm cả hai phiên mất quyền, xóa công ty có NV trả 409. Admin reset theo yêu cầu rồi login HR mới. So lại dữ liệu trước và sau, xóa thành công công ty trống riêng.
- 9 thư TLS loopback theo đúng thứ tự và người nhận gồm kích hoạt, mời NV, 3 lần gửi đơn, duyệt, hủy đã duyệt, từ chối và reset HR. Thư link trỏ đúng `http://127.0.0.1:5173`. Resend dùng suite riêng. Kiểm tra SMTP từ chối/mất ACK, fault trước và sau commit, bù trừ file, request đồng thời bằng các fixture chuyên biệt. Không ghi token, cookie, mật khẩu hay nội dung thư vào báo cáo.
- Các suite xác nhận 403 sai quyền, CSRF và phiên mất hiệu lực, 404 tài nguyên khác tenant, 405/415 sai method/content type, validation và lỗi DB. Thử ID giả, email trùng khác tenant, NV hủy đơn khác, Admin gọi API HR, avatar MIME/size/path, symlink, session fixation, response cũ, offline và nhấn lặp. Các kiểm tra này giới hạn ở hợp đồng và fixture trong repo.

### Kết quả theo suite

Hai hệ điều hành cho cùng số TAP dưới đây. Đếm mỗi file một lần, gồm các test cha do Node báo cáo.
24 file HTTP có 592 PASS, cộng batch 36, SMTP 3 và UI tokens 3 thành **634/0/0**.
No11/12/14/15/16 nằm chung trong employee-attendance, không cộng lặp. Cancelled và todo đều 0.

| File trong tests/ (bỏ .test.mjs) | PASS | FAIL | SKIP |
| --- | ---: | ---: | ---: |
| admin-company-accounts-http | 66 | 0 | 0 |
| api-http | 4 | 0 | 0 |
| company-account-actions-http | 62 | 0 | 0 |
| company-settings-http | 12 | 0 | 0 |
| department-management-http | 9 | 0 | 0 |
| employee-attendance-http | 22 | 0 | 0 |
| employee-delete-http | 6 | 0 | 0 |
| employee-edit-http | 7 | 0 | 0 |
| employee-password-change-http | 23 | 0 | 0 |
| employee-password-http | 58 | 0 | 0 |
| employee-password-resend-http | 6 | 0 | 0 |
| employee-profile-http | 7 | 0 | 0 |
| employee-registration-http | 8 | 0 | 0 |
| employee-search-http | 5 | 0 | 0 |
| final-acceptance-http | 1 | 0 | 0 |
| hr-activation-http | 54 | 0 | 0 |
| hr-forgot-password-http | 36 | 0 | 0 |
| hr-password-change-http | 37 | 0 | 0 |
| hr-password-reset-http | 43 | 0 | 0 |
| hr-profile-http | 42 | 0 | 0 |
| hr-registration-http | 18 | 0 | 0 |
| inactive-users-batch | 36 | 0 | 0 |
| login-http | 29 | 0 | 0 |
| mail-smtp | 3 | 0 | 0 |
| session-http | 27 | 0 | 0 |
| shared-upload-http | 10 | 0 | 0 |
| ui-tokens | 3 | 0 | 0 |

| Kiểm tra khác | PASS | FAIL | SKIP |
| --- | ---: | ---: | ---: |
| PHP CLI, đơn vị là script | 9 | 0 | 0 |
| PHP syntax, file .php trong Git | 119 | 0 | 0 |
| Frontend npm test | 258 | 0 | 0 |
| Playwright, đơn vị là runner | 10 | 0 | 0 |
| axe-core và tràn ngang, đơn vị là route × viewport trong runner #80 | 40 | 0 | 0 |

Các script PHP đều exit 0. `config.php` kiểm tra ưu tiên cấu hình, `database.php` in 50 dòng PASS,
`shared-define.php` kiểm tra 7 danh mục và danh sách NV. `mail.php` 79, `work-time.php` 96,
`hr-registration-validation.php` 92, `hr-password-change-validation.php` 39,
`hr-forgot-password-rate.php` 22 và `hr-temporary-password.php` 512 mẫu + 3 kiểm tra bcrypt.
Không quy đổi số mẫu thành tổng số test.

**Trình duyệt.** Mỗi runner trong vòng lặp bên dưới đạt 1/0/0 trên Windows, Playwright 1.66.1,
Chromium headless 161.0.8219.4. Runner #80 kiểm tra bàn phím đăng ký, kích hoạt, yêu cầu reset, Admin khóa/mở,
reset, đăng nhập mới, xóa, cùng 20 route ở 1440×900 và 390×900. Các hàm layout/workspace/login trả
20/39/26 và 21/45/26 kiểm tra tương ứng. Home có 69 kiểm tra, Foundation 10 ở mỗi chiều rộng.
axe-core 4.14.1 không báo violation với tag wcag2a, wcag2aa, wcag21a, wcag21aa ở các trạng thái đã mở.
Không suy rộng thành chứng nhận WCAG, mọi dialog, screen reader hay mọi trình duyệt. Các helper DevTools
tương tác trong tài liệu lịch sử không tính thành runner độc lập.

**Production.** Chrome 159.0.8154.113 mở bản Vite preview với API PHP riêng. Đăng nhập HR và tải trực tiếp Home,
bảng công, phòng ban, danh sách NV và hồ sơ ở zoom trình duyệt 100% và 200%. Chiều rộng CSS đổi 1414 → 707,
devicePixelRatio 1 → 2, không tràn document hoặc lỗi JS. Các popup còn có ca CSS zoom 200% riêng.
[Ảnh Home](ui/review/final-hr-home.png) dùng tài khoản mẫu, không có thông tin phiên.

**Chẩn đoán và sửa.** No2 ban đầu render SPAN, ca mở ảnh yêu cầu BUTTON thất bại.
Bật prop preview có sẵn, kiểm tra tải ảnh gốc 160px, Escape, ×, footer, click nền, trả focus và giữ từ khóa ở cả hai kích thước.
Runner attendance hỗ trợ BROWSER_PATH khi máy chỉ có Chrome. npm audit ban đầu báo hai dependency phát triển mức vừa.
Sau cập nhật minimatch và @isaacs/nonrecursive-glob-match trong lockfile và cài lại, npm audit báo 0.
Composer validate --strict, install từ lock, audit, ESLint, Prettier, build, actionlint 1.7.12 và git diff --check đều đạt.
PHP Windows cần bật ZIP cho install. Lượt Linux đầu chạy root nên bỏ qua quyền file của OS, làm hỏng hai ca batch
và một ca upload. Chạy lại toàn bộ bằng UID thường với cấu hình log tương đương CI đã đạt, không đổi assertion.
Ca E2E ban đầu bị 422 đúng quy tắc do dùng giờ ra tương lai và xem lịch sử năm sau. Fixture dùng ngày đã qua cho sửa công
và tra số dư qua No16 khi qua năm. Không đổi nghiệp vụ. Không tái hiện lỗi EPERM của #70 ở lần kiểm tra cuối.

### Chạy lại từ clone sạch

Dùng [hướng dẫn cài đặt](../README.md#getting-started) và MySQL 8 **riêng** có quyền tạo/xóa DB fixture,
đọc Performance Schema và quan sát khóa. Chạy PHP/Node bằng user thường. Không nạp cấu hình SMTP thật.
Ví dụ Bash dưới đây giả định đã khởi động MySQL test trên loopback cổng 34480 và đã đặt DB_USER,
DB_PASSWORD cho instance này. Dùng DB_NAME mới mỗi lần. Không chạy cùng lúc một bộ khác dùng cùng cổng.

```bash
set -euo pipefail
export DB_HOST=127.0.0.1 DB_PORT=34480 DB_NAME=hrm_acceptance_80 PHP_BIN=php SMTP_HOST=''
export DB_USER DB_PASSWORD
: "${DB_USER:?Set the test database user first}" "${DB_PASSWORD?Set the test database password first}"
export API_TEST_URL=http://127.0.0.1:18480 API_DOWN_TEST_URL=http://127.0.0.1:18481
mkdir -p .local/run80/sessions final-api/web/avatar/employee
composer validate --strict --working-dir=final-api
composer install --working-dir=final-api --no-interaction --prefer-dist --no-progress
composer audit --working-dir=final-api
git ls-files -z '*.php' | xargs -0 -n 1 php -l
php <<'PHP'
<?php
$name = getenv('DB_NAME');
if (!preg_match('/^hrm_acceptance_[a-z0-9_]+$/D', $name)) exit(1);
$db = new PDO('mysql:host=127.0.0.1;port='.getenv('DB_PORT').';charset=utf8mb4',getenv('DB_USER'),getenv('DB_PASSWORD'));
$db->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
$db->exec("USE `$name`");
foreach (['schema','seed'] as $file) $db->exec(file_get_contents("database/$file.sql"));
PHP
for suite in config database mail work-time shared-define hr-registration-validation \
  hr-password-change-validation hr-forgot-password-rate hr-temporary-password; do
  php "tests/$suite.php"
done
php -d "session.save_path=$PWD/.local/run80/sessions" -S 127.0.0.1:18480 -t final-api/web >.local/run80/api.log 2>&1 &
up=$!
DB_PORT=1 php -S 127.0.0.1:18481 -t final-api/web >.local/run80/down.log 2>&1 &
down=$!
trap 'kill "$up" "$down" 2>/dev/null || true' EXIT
for pair in "$API_TEST_URL 200" "$API_DOWN_TEST_URL 503"; do
  for i in {1..60}; do
    kill -0 "$up" "$down"
    code=$(curl -s -o /dev/null -w '%{http_code}' "${pair% *}/index.php?route=health") || code=000
    if [[ $code == "${pair#* }" ]]; then break; fi
    sleep 1
  done
  [[ $code == "${pair#* }" ]]
done
for suite in tests/*.test.mjs; do node --test "$suite"; done
(cd final-frontend && npm ci && npm audit && npm run lint && npm run format:check && npm test && npm run build)
export NODE_PATH="$PWD/final-frontend/node_modules"
node final-frontend/node_modules/playwright/cli.js install --only-shell chromium
for suite in final-acceptance hr-profile hr-password-change personnel-regression \
  department-popup employee-edit employee-password-resend employee-profile \
  employee-password-change attendance; do
  node "tests/$suite-browser.mjs"
done
actionlint .github/workflows/ci.yml .github/workflows/browser.yml
git diff --check
```

Trên Linux sạch, dùng cờ `--with-deps` khi cài Chromium như workflow. Giữ trống các cổng cố định của runner
(5196, 5198, 5199, 5267–5269, 8196). Nếu chạy tương tác, dừng hai PHP listener do mình tạo sau khi test.
Hủy instance test riêng khi đã lưu kết quả. Không chạy `mail-smoke.php` hoặc batch trên dữ liệu phát triển.
Xem [kịch bản thủ công](handover.md#demo) và [kiểm tra email có phép](#mail-tests-and-real-smtp-verification).

## Member B personnel regression (issue #70)

Working-tree evidence from `test/t5-b-hrm-personnel-regression` at `1a094ec` (#69), with
`ad767ec` (#67), `e6df832` (#68), and the No8 employee-name link change below. The local
`origin/main` snapshot was `c82ff60`. PR #76 subsequently integrated #67–#70. See [the final rerun](#final-acceptance). The scope is Member B's mandatory (BB) work and the optional
(NC) No7 popup. The No13 browser step verifies the interface used by B's invitation only.

### Evidence matrix

The HTTP and browser filenames below are under `tests/`. Commands and test environment follow the table.

| Requirement | Scope and delivery | Local result and evidence |
| --- | --- | --- |
| No6 company settings | BB · #34 / PR #41 | **Pass.** `company-settings-http.test.mjs` opens the session's company, checks read-only confirmation and immutable code, validates name, hours, optional paired break, late grace, ISO work days and half-day annual leave, then saves canonical values. It checks no-op timestamps, competing writes, rollback, unchanged attendance history and existing employee quotas, plus changed calculations for new punches. The personnel browser checks code, keyboard confirm/back/save, reload and inheritance of the new quota by No9. |
| No7 department list, create, edit and delete | BB · #9 / PR #16, #10 / PR #17, #35 / PR #40 | **Pass.** `department-management-http.test.mjs` verifies code/name search, ID order, matched totals, 10/20 pagination, active counts, optional same-company active manager, code/name/description boundaries, tenant-local uniqueness and referential guards even for resigned employees. It exercises competing employee moves, manager resignation and duplicate updates. `session-http.test.mjs` checks the earlier list/create routes. The popup runner revisits both direct URLs and checks the edit values. The standalone create runner saves on the direct route for both tenants at both widths. |
| No7 department popup | NC · #69 / PR #76 | **Pass.** `department-popup-browser.mjs` opens create/edit on a filtered list, checks initial focus, Tab wrap, Escape/close and focus restoration, required/duplicate/manager errors, single submission and list refresh with filter/page preservation or page correction. It also checks edit load/retry, lost acknowledgement, expired session, delete, 390px and 200% CSS zoom. The normal direct create/edit URLs still open the shared form. |
| No8 employee list, search and details | BB · #11 / PR #15, #44 / PR #53 | **Pass with fix.** `employee-search-http.test.mjs` covers code/name/email/phone, department/title, OR within skills and AND between groups, default active and explicitly empty status, lookup options, descending ID, 10/20 pagination, result fields and malformed input. Frontend coverage checks loading, empty, errors/retry, paging and stale responses. The personnel browser proved the name was missing its specified edit link before the fix and now opens the correct employee with Enter at both widths. |
| No8 conditional deletion | BB · #45 / PR #52 | **Pass.** `employee-delete-http.test.mjs` checks attendance and all leave statuses, manager NULL, dependent skills, avatar cleanup, rollback, competing writes, cross-tenant IDs and session invalidation. The personnel browser rejects deletion of a seeded employee with history, cancels with Escape and checks focus, then deletes the new employee, keeps the email filter, shows the empty state and verifies the removed employee's session is rejected. Frontend tests cover lost acknowledgement and last-page correction. |
| No9 registration and invitation | BB · #46 / PR #51 · No13 via PR #23 | **Pass with loopback SMTP.** `employee-registration-http.test.mjs` checks confirm without write, form allowlists and boundaries for personal/work fields, dates, catalogue/tenant options, default leave and avatar type/size, transactional employee and skills, auto/manual code and duplicate-email races, rejection and rollback. It verifies the 72-hour token, inactive credentials until setup, SMTP after commit and employee persistence on delivery failure. The personnel browser keeps fields on back, takes the link from accepted TLS SMTP, sets the password, rejects replay and signs in. |
| No10 edit and employment status | BB · #54 / PR #60 | **Pass.** `employee-edit-http.test.mjs` checks own-vs-duplicate code/email, shared field rules, resignation date and manager constraints, protected columns, skill replacement, avatar lifecycle, stale snapshots, rollback and competing updates/deletes/punches/leave. Resignation preserves history and revokes login/session/link. `employee-edit-browser.mjs` checks scoped edit, duplicate email, back and save, retained draft, saved photo and status after reload, retired list filtering and lost result recovery at both widths. |
| No10 invitation resend and password reset | BB · #55 / PR #59 · No13 via PR #23 | **Pass with loopback SMTP.** `employee-password-resend-http.test.mjs` verifies active-only invite/reset selection, saved recipient, new token and 72-hour expiry, previous token rejection, old password valid until reset, SMTP after commit, rejection/acknowledgement loss, rollback and serialized concurrent mutations. The browser checks confirmation, keyboard cancel, dirty/stale guards and login around reset. External inbox delivery was not run. |
| No17 self-profile | BB · #67 / PR #76 | **Pass.** `employee-profile-http.test.mjs` checks own-row read-only work data, ID/field spoofing, role/CSRF, validation, phone clearing, no-file and shared-avatar retention, replacement and rollback. It revalidates employee and company HR status, including lock waits. The profile browser follows Home and the header menu, edits phone/photo, checks immediate header refresh and persistence across reload/login, and checks invalid input, lost response, CSRF and expiry. The personnel browser also opens the newly registered employee's profile. |
| No17 self-password change | BB · #68 / PR #76 | **Pass.** `employee-password-change-http.test.mjs` checks the current password, new and confirmation rules, malformed values, throttling, secret-free responses, concurrent writes, rollback and session failures. It verifies password hash replacement, ID rotation and rejection of the old session. The browser checks keyboard validation, separate drafts, committed and uncertain results, logout and old/new login at 1440px and 390px, plus a 200% zoom check. |
| Shared Member B access and data rules | BB and NC as above · #33 / PR #42 and auth foundations | **Pass.** Feature HTTP, login, session and shared-upload suites exercise HR/NV/Admin/anonymous, locked HR, resigned/inactive identities, differently scoped tenants, CSRF, invalid IDs/fields, malformed requests and avatar path constraints. Existing HTTP and PHP mail checks verify response redaction and loopback transport. |

### Historical results before PR #76

| Check | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Focused Member B and shared regressions (14 HTTP suites, SMTP and UI tokens, TAP parents included) | 235 | 0 | 0 |
| Broader run (22 HTTP suites, inactive-HR batch, SMTP and UI tokens, TAP parents included) | 622 | 7 | 0 |
| Foundation API smoke on separate healthy and unavailable listeners | 4 | 0 | 0 |
| Frontend suite | 258 | 0 | 0 |
| PHP syntax / PHP check scripts | 118 / 9 | 0 | 0 |
| Member B Playwright runners below | 6 | 0 | 0 |
| Supplemental standalone No7 create browser checks | 98 (49 at each width) | 0 | 0 |

The broader run failed outside Member B. In `tests/hr-profile-http.test.mjs:141` and
`tests/inactive-users-batch.test.mjs:146,295`, Windows returned `EPERM` during file-symlink setup.
The batch also reported two count mismatches, one at line 163 during unlink failure and one at
line 353 during log rotation. Both expected one deleted fixture user and observed two after
earlier setup failures. The seven TAP failures include those five leaf cases and their two parents.

ESLint, frontend and browser-script formatting, production build, Composer strict validation,
locked install verification, actionlint 1.7.7 and `git diff --check` passed. Network access blocked
a fresh Composer dependency download and npm install. The checks used a locally installed PHPMailer
v7.5.2 matching the locked source reference and frontend dependencies copied from a checkout with
an identical `package-lock.json`. Composer audit initially exited 100 because the Packagist advisory endpoint
was unreachable. A coordinator rerun of composer audit --locked found no advisories. See [#80](#final-acceptance) for fresh installs and verification on merged main.

The first personnel browser run with a name-link assertion failed on `1a094ec` because the name
rendered as plain text. With the link restored, the browser verified the edit target and the rest
of the journey on 1440px and 390px. Raw logs for this Orca worktree are under `.local/issue70/`.

### Reproduce

The run used Windows, MySQL 8.0.46 on `127.0.0.1:33670`, PHP 8.2.37 with GD/PDO MySQL,
Node 22.24.0, and headless Edge 159.0.4402.78. Use a fresh, disposable MySQL instance
with schema create/drop and access to its own Performance Schema lock-wait rows. With
the portable MySQL `bin` on PATH, start the service from the repository root in a dedicated terminal.

```powershell
# Run once against a new, empty directory.
New-Item -ItemType Directory -Force .local/issue70/db | Out-Null
mysqld --no-defaults --initialize-insecure --datadir="$PWD/.local/issue70/db" --console
mysqld --no-defaults --datadir="$PWD/.local/issue70/db" --bind-address=127.0.0.1 --port=33670 --mysqlx=OFF --local-infile=OFF --console
```

With PHP 8.2, Node 22, Composer and OpenSSL on PATH, run these commands from the repository root.
Set `PHP_BIN` and `OPENSSL_BIN` if the executables are outside PATH. The fixture account below is
specific to the new instance. Use an installed Chromium binary or set `BROWSER_PATH` and
`PLAYWRIGHT_CHANNEL` as shown for Edge. Keep ports 5267–5269 free.

```powershell
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '33670'
$env:DB_USER = 'root'
$env:DB_PASSWORD = ''
$env:BROWSER_PATH = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
$env:PLAYWRIGHT_CHANNEL = 'msedge'
$env:PLAYWRIGHT_MODULE = "$PWD/final-frontend/node_modules/playwright"

composer validate --strict --working-dir=final-api
composer install --working-dir=final-api --no-interaction --prefer-dist --no-progress
composer audit --locked --working-dir=final-api
npm.cmd --prefix final-frontend ci
node final-frontend/node_modules/playwright/cli.js install --only-shell chromium

$member = @(
  'company-settings', 'department-management', 'employee-search', 'employee-delete',
  'employee-registration', 'employee-edit', 'employee-password-resend',
  'employee-profile', 'employee-password-change', 'employee-password', 'login', 'session',
  'shared-upload', 'employee-attendance'
) | ForEach-Object { "tests/$_-http.test.mjs" }
node --test --test-concurrency=2 $member tests/mail-smtp.test.mjs tests/ui-tokens.test.mjs

$http = (Get-ChildItem tests/*http.test.mjs | Where-Object Name -ne 'api-http.test.mjs').FullName
node --test --test-concurrency=2 $http tests/inactive-users-batch.test.mjs tests/mail-smtp.test.mjs tests/ui-tokens.test.mjs

npm.cmd --prefix final-frontend test
npm.cmd --prefix final-frontend run lint
npm.cmd --prefix final-frontend run format:check
npm.cmd --prefix final-frontend run build
node final-frontend/node_modules/prettier/bin/prettier.cjs --config final-frontend/.prettierrc.json --check tests/personnel-regression-browser.mjs

node tests/personnel-regression-browser.mjs
node tests/department-popup-browser.mjs
node tests/employee-edit-browser.mjs
node tests/employee-password-resend-browser.mjs
node tests/employee-profile-browser.mjs
node tests/employee-password-change-browser.mjs

foreach ($file in (git ls-files '*.php')) {
  php -l $file
  if ($LASTEXITCODE -ne 0) { throw "PHP syntax failed for $file" }
}
foreach ($check in 'config','database','mail','work-time','shared-define','hr-registration-validation',
                   'hr-forgot-password-rate','hr-temporary-password','hr-password-change-validation') {
  php "tests/$check.php"
  if ($LASTEXITCODE -ne 0) { throw "PHP check failed for $check" }
}
actionlint .github/workflows/ci.yml
git diff --check
```

The supplemental standalone check in this worktree runs with
`node .local/issue70-department-standalone.mjs`. This private runner reuses the #69 handoff script
and the tracked `tests/department-create-browser.js`, with a fresh schema and Vite on port 5269.

For the separate foundation HTTP smoke, start two PHP listeners on the same disposable test service.
Use the existing fixture to create the healthy schema, and configure the second server with an unused
schema name. Start both from the root in separate shells with the DB environment above. Then run the test
from a third shell. Stop both PHP listeners and drop the fixture afterward.

```powershell
# Healthy listener
$env:DB_NAME = 'hrm_company_settings_test_770077007700'
$env:CORS_ORIGINS = 'http://127.0.0.1:5173,http://localhost:5173'
php tests/company-settings-fixture.php create
php -S 127.0.0.1:33671 -t final-api/web
# Unavailable database listener, in a separate shell
$env:DB_NAME = 'hrm_issue70_missing'
php -S 127.0.0.1:33672 -t final-api/web
# Test, in a third shell
$env:API_TEST_URL = 'http://127.0.0.1:33671'
$env:API_DOWN_TEST_URL = 'http://127.0.0.1:33672'
node --test tests/api-http.test.mjs
# Cleanup after stopping both listeners, in the healthy listener shell
php tests/company-settings-fixture.php drop
mysqladmin --no-defaults -h 127.0.0.1 -P 33670 -u root shutdown
```

For a manual pass, change the annual leave default, create an employee and open their profile after
using the mock inbox link. Verify the read-only work details, save a phone and photo, reload, then
change the password and try signing in with both passwords. Repeat at 1440px and 390px.
In the HR directory, search for the employee and use the name to open edit. Confirm delete
cancellation and focus restoration before deleting the fixture employee, and compare with one
who has attendance or leave. Repeat No7's popup from a filtered later page, and open its direct URLs.

## Backend checks

### Employee self-profile (No17, issue #67)

Run from the repository root with Node 22+, PHP with PDO MySQL, mbstring, fileinfo and GD,
and an isolated MySQL 8 localhost instance. The endpoint tests create and drop a randomly
named schema and use a private API copy, session files and upload directory. The database
user needs access to its own lock waits in `performance_schema` for the revalidation check.

```powershell
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '33667'  # Port of your disposable MySQL 8 instance
$env:DB_USER = 'root'
$env:DB_PASSWORD = ''  # Set to the disposable service's password
# Set PHP_BIN to your test PHP executable if it is absent from PATH.
node --test tests/employee-profile-http.test.mjs
npm --prefix final-frontend test
```

Install the frontend dependencies and make Playwright with Chromium available. If installed
outside the default Node lookup path, set `PLAYWRIGHT_MODULE` to its package directory.
If using a locally installed Chromium-based browser, set `BROWSER_PATH` to its executable.
The script starts Vite on 127.0.0.1:5267 and a private API on a free localhost port.

```powershell
node tests/employee-profile-browser.mjs
```

The browser script exercises protected navigation, keyboard access and validation focus,
preview and cancel, duplicate submit, immediate header avatar refresh, reload and login,
the 390px layout, lost response recovery, and session invalidation. For manual acceptance,
sign in to the disposable seed as `employee01@example.test` with company code `technova` and
password `Demo@123`. Open **Hồ sơ của tôi** in the account menu, verify the work details,
save a leading-zero phone and a JPG or PNG, then refresh and sign in again. Try an invalid
phone, a GIF, and a save after the fixture account is deactivated.

### Employee password change (No17, issue #68)

Use the same localhost MySQL 8 setup as the self-profile checks above, with PHP Argon2id support
and Composer dependencies installed. The tests own their database schemas, PHP sessions and
temporary API copies. Failure injection for commit, rollback and native session handling runs
only inside those copies.

```powershell
php tests/hr-password-change-validation.php
node --test --test-concurrency=2 tests/employee-password-change-http.test.mjs tests/employee-profile-http.test.mjs tests/login-http.test.mjs tests/session-http.test.mjs tests/employee-password-http.test.mjs tests/employee-password-resend-http.test.mjs tests/hr-password-change-http.test.mjs
npm --prefix final-frontend test
npm --prefix final-frontend run lint
npm --prefix final-frontend run format:check
npm --prefix final-frontend run build
node tests/employee-password-change-browser.mjs
```

The browser script uses Playwright and Vite on loopback port 5268. At 1440px and 390px, open
**Hồ sơ của tôi** as the disposable employee and prepare a phone and avatar draft. Use the
keyboard to submit mismatched confirmation, then try an incorrect current password. Submit a
valid change and verify both drafts, the success message and continued profile access. Sign
out and verify the old password fails and the new password works. The browser fixture also
simulates lost and malformed acknowledgements after a real commit.

Local verification on Windows used PHP 8.2.37, MySQL 8.0.46, Node 22 for HTTP/Playwright,
and Edge Chromium. The seven HTTP suites above reported 187 passes, including 23 for #68.
The employee edit and registration regression suites reported 15 more passes. The shared PHP
policy suite reported 39 passes and the frontend suite reported 256 passes. The #68 browser script
reported 19 checks, including a 200% zoom check. The employee profile and HR password-change
browser regressions reported 16 and 29 checks respectively. PHP syntax, strict Composer
validation, ESLint, Prettier, production build, actionlint and `git diff --check` passed.
Composer audit could not reach Packagist from the sandbox. Coordinator acceptance and remote CI
are pending.

### Inactive HR cleanup batch (Issue #63)

#61 (PR #64) and #62 (PR #65) were verified merged into `main` before this branch was created.
The original BATCH specification is unchanged. Run with PHP 8.2 (`pdo_mysql`, `mbstring`, `fileinfo`,
`gd` and native Argon2id), Node 22, Composer dependencies and an isolated MySQL 8.0 test service.
The database account needs create/drop privileges for disposable schemas and visibility of its own
`performance_schema.data_lock_waits` fixtures. Never supply a production or development database service.

```sh
# Repository root, isolated test MySQL only; PHP_BIN is optional when php is on PATH.
export DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_PASSWORD=fixture-only PHP_BIN=php
node --test tests/inactive-users-batch.test.mjs
```

Windows/XAMPP verification used a separate test MySQL on port 3391, not the development service on 3306:

```powershell
$env:PHP_BIN='C:\xampp\php\php.exe'
$env:DB_HOST='127.0.0.1'
$env:DB_PORT='3391'
$env:DB_USER='root'
$env:DB_PASSWORD='' # Only the private test instance used for this run.
node --test tests/inactive-users-batch.test.mjs
```

The suite creates a random `hrm_registration_test_[12 hex digits]` schema, copies the API and batch into
its own `.local/hr-registration-*` tree and uses private sessions, avatar/log files, five PHP workers and
a controlled in-memory mail transport. It never invokes the batch against the original API or demo schema.
It fixes the database clock at `1800000000`, uses real lock-wait observations and stdin/transport barriers,
then drops only its schema and removes its own files/workers on exit. Test-only PDO failure hooks are
inserted into the private copy, never shipped in the production database helper or enabled by HTTP input.

Coverage includes strict 25h/24h/23h/new boundaries, statuses 0/1/2, token expiry and unrelated timestamps,
idempotency, exact counts, immutable cutoff and selected IDs, NULL/missing/shared avatars (including legacy
employee references), protected-column/business-table fingerprints, real FK/trigger failures, statement and
rowCount failures, rollback failures and unacknowledged commits before/after the actual commit. Actual No4
activation and No3 registration race both ways with cleanup; concurrent batches serialize row decisions.
New records after selection survive. Activation winning first preserves the account, while batch winning
first invalidates the old token; registration must revalidate a stale identity. Old email/new code works,
old company code stays reserved. No company, employee, administrator or business history is deleted.

Filesystem cases verify commit-before-unlink, new/shared references, unsafe names/paths, symlinks,
Windows junctions, configured-root mismatch and real permission failures. Log cases cover missing directory,
read-only paths, symlink/hardlink/junction rejection, five-second flock deadline, concurrent append and
post-commit log rotation. Windows uses native read-only files; Linux also tests directory permission bits
as an unprivileged user. No test is skipped. HTTP execution is rejected before a private DB-load probe,
configuration or log side effects; the public API has no batch route. Different CWDs and exact result lines,
exit codes, zero counts and absence of credential/PII content are asserted.

PR #66 logging follow-up (2026-12-30): GitHub Actions sends PHP `error_log()` to a configured file,
so it did not satisfy the two existing STDERR assertions. The original 33-test suite reproduced with
30 passed / 3 failed (two cases plus parent) / 0 skipped. With the two new configured-file variants,
the regression was red at 30 passed / 5 failed (four cases plus parent) / 0 skipped before the fix.
The batch now writes failure diagnostics directly to STDERR and preserves a separate configured PHP
log destination without duplicating the default CLI stderr output. XAMPP also exposed PHP's fallback to
stderr when its configured log directory was absent; the batch avoids this duplicate when that file is
known to be unwritable. A separate regression checks the unavailable PHP-log case without deleting rows.
Eligibility, transaction decisions, application batch logging and exit codes are unchanged; no destructive
operation is replayed.

Both existing diagnostic assertions are retained verbatim. Each now also runs with explicit
`-d log_errors=On -d error_log=<private file>` arguments in the disposable batch copy. They verify one
STDERR line, one matching configured PHP-log record, no credential/token/PII/configuration disclosure,
an unchanged DB after log-lock failure, and committed deletion/avatar cleanup after log rotation.
The suite is now 35 cases plus its parent (36 TAP tests).

To reproduce the whole inherited GitHub Actions configuration on Linux, create a private additional
INI directory, leaving the system PHP configuration intact:

```sh
mkdir -p .local/batch-ci-logging/ini
printf 'log_errors=On\nerror_log=%s/.local/batch-ci-logging/php-errors.log\n' "$PWD" > .local/batch-ci-logging/ini/99-logging.ini
# Same isolated DB environment as above; empty scan segment preserves PHP's default extension INIs.
node --test tests/inactive-users-batch.test.mjs
PHP_INI_SCAN_DIR=":$PWD/.local/batch-ci-logging/ini" node --test tests/inactive-users-batch.test.mjs
```

Final PR #66 follow-up verification:

| Check | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Final batch, Linux default PHP logging | 36 | 0 | 0 |
| Final batch, Linux inherited Actions-style file logging | 36 | 0 | 0 |
| Final batch, Windows/XAMPP logging (including explicit-file cases) | 36 | 0 | 0 |
| Existing 21 backend HTTP suites, parents included | 557 | 0 | 0 |
| Existing PHP check scripts | 9 | 0 | 0 |
| Loopback SMTP | 3 | 0 | 0 |
| UI token/contrast | 3 | 0 | 0 |
| PHP syntax: app/web/batch/tests + config.example.php | 109 + 1 | 0 | 0 |

Composer strict validate/locked install/audit, actionlint and `git diff --check` passed. Backend regression
ran with the inherited Actions-style PHP configuration. Linux PHP 8.2.36/Node 22.24.0/MySQL 8.0.46 and
Windows PHP 8.2.12/Node 22.17.0/private MySQL 8.0.39 were used. The configured-log condition was inverted
in a disposable API copy: the PHP-log assertion rejected the mutant, then passed after restoration.
The final full batch suites were rerun after the unavailable-file guard was added; no tests were weakened
or skipped. Frontend build/lint/format/browser and external SMTP/scheduler checks were not rerun for this
CLI-only fix. All deletion fixtures stayed isolated and the private test services were stopped afterward.
The post-merge run for #66 is linked in [final acceptance](#final-acceptance).

Initial implementation verification (before the PR #66 follow-up, 2026-12-30):

| Check | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| New batch, Windows PHP 8.2.12 / Node 22.17.0 | 33 | 0 | 0 |
| New batch, unprivileged Linux PHP 8.2.36 / Node 22.24.0 | 33 | 0 | 0 |
| Existing 21 backend HTTP suites, parents included | 557 | 0 | 0 |
| Frontend regression | 244 | 0 | 0 |
| Loopback SMTP | 3 | 0 | 0 |
| UI token/contrast | 3 | 0 | 0 |
| Existing PHP check scripts | 9 | 0 | 0 |
| PHP syntax: app/web/batch/tests + config.example.php | 109 + 1 | 0 | 0 |

MySQL was 8.0.46 on Linux. The nine PHP scripts cover configuration, database (49 assertions), mail (79),
work-time (96), shared define (7 catalogues/list regression), registration (92), forgot-password limiter
(22), temporary passwords (512 structural samples + 3 bcrypt checks), and password-change policy (39).
Composer strict validate/locked install/audit, npm ci/audit, ESLint, Prettier, production build, actionlint
and `git diff --check` passed. The strict-boundary mutation (`<` to `<=` in all three eligibility checks)
was rejected by the 24-hour preservation test; the original was restored and the complete batch suite
passed again. An initial Windows fixture read hit its mandatory log lock; reading after releasing that
lock fixed the fixture while retaining all assertions. A private shell runner's trailing CR produced a
wrapper error after all checks; its line endings were corrected and shell syntax rechecked. Individual
check exit codes and TAP summaries above were verified, and the final batch reruns exited 0.

Exact regression commands (isolated service/API workers as described in each suite below):

```sh
composer validate --strict --working-dir=final-api
composer install --working-dir=final-api --no-interaction --prefer-dist --no-progress
composer audit --working-dir=final-api
find final-api/app final-api/web final-api/batch tests -type f -name '*.php' -print0 | xargs -0 -n 1 php -l
php -l final-api/config.example.php
actionlint .github/workflows/ci.yml
for f in tests/config.php tests/database.php tests/mail.php tests/work-time.php tests/shared-define.php tests/hr-registration-validation.php tests/hr-forgot-password-rate.php tests/hr-temporary-password.php tests/hr-password-change-validation.php; do php "$f" || exit 1; done
for f in tests/*http.test.mjs tests/inactive-users-batch.test.mjs tests/mail-smtp.test.mjs tests/ui-tokens.test.mjs; do node --test "$f" || exit 1; done
git diff --check
# From final-frontend:
npm ci
npm test
npm run lint
npm run format:check
npm run build
```

The CI workflow now includes the batch suite and PHP syntax under `final-api/batch`. Remote CI, browser/UI
automation, real external inbox delivery and installed scheduler execution were **not executed** for #63;
there is no new frontend or auth behavior. No destructive command ran against the real development DB.
For safe manual verification, use the isolated suite above first. To exercise the CLI directly, use a
separate API/avatar/log copy configured to a disposable schema, seed 25h/24h/recent/active/locked rows,
run `php /absolute/private-api/batch/delete_inactive_users.php` from another directory, inspect its exit
code/log/rows/files, then rerun for `deleted 0 users`. Never copy real avatars into this fixture.
See [execution, logging and scheduling](development.md#inactive-hr-cleanup-batch-issue-63) for Linux cron
and Windows Task Scheduler instructions; neither scheduler was enabled. A log storage failure can only
be reported to stderr, and an uncertain commit requires operator reconciliation, never automatic replay.

### HR password change (No5, Issue #62)

Issue #61 is merged through PR #64. Run with the same PHP 8.2/MySQL 8.0 test environment as the profile
suite below, including native Argon2id support, Node 22, Composer dependencies and a test account able to
create/drop isolated schemas. No SMTP or development configuration is changed.

```sh
php tests/hr-password-change-validation.php
node --test tests/hr-password-change-http.test.mjs
# Frontend checks from final-frontend:
npm ci
npm test
npm run lint
npm run format:check
npm run build
# From root, Playwright available via NODE_PATH, installed Chromium or BROWSER_PATH:
node tests/hr-password-change-browser.mjs
node tests/hr-profile-browser.mjs
```

The new HTTP suite has 36 cases plus its parent (37 TAP tests). It uses a random `hrm_login_test_*`
schema, private sessions/API/avatar files and bounded workers, reusing the #61 harness with trusted test-only
setup/router hooks. Schema and files are removed even on failure. CLI fixture operations reject non-test
database names. No test fault is reachable from the production web root or request parameters.

Coverage includes missing/incorrect current, required new/confirmation, 7/8/32/33 code-point boundaries,
letters/digits, Unicode and four-byte characters, spaces without normalization, equality, mismatched
confirmation, malformed/array/null/NUL/oversized values, extra fields, role/tenant/CSRF/method/body contracts
and account revocation. Protected-column digests and credential fingerprints verify exact preservation on
failure without exposing hashes or plaintext. Login accepts the new password and rejects the old. Both
bcrypt and Argon2id current hashes are exercised; every new credential is Argon2id.

Native cookies/session files verify ID regeneration, deletion of the old ID, preserved identity/login time/CSRF,
continued protected writes and the unchanged policy for other devices. Real SessionHandler write/destroy
failures are armed after commit only in the private router, including a private marker for same-origin browser
faults. Tests verify committed credentials survive renewal failure, the browser is invalidated, and native
warning text does not leak IDs. Trigger rollback, unconfirmed commit before/after and failed rollback are tested.
performance_schema barriers verify two waiting writers, an actual No2 reset using a controlled in-memory
transport, Admin lock/delete and a concurrent profile edit. There is no external SMTP delivery.

Frontend tests verify independent local form state, validation, pending/double-submit, field errors, success,
confirmed rollback/rate failures, secret cleanup, session change/disposal and stale responses. Real API-client
cases include malformed/truncated 200 JSON, invalid 201/299 envelopes, empty 204 and invalid session payloads;
all unconfirmed outcomes block retries until reauthentication. A regression catches synchronous profile
watchers issuing obsolete GETs when invalidation clears CSRF before identity: identity is now removed first,
preserving the post-commit explanation on Login without changing authorization policy.

Final local verification (2026-12-30):

| Check | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Password-change policy/rate assertions | 39 | 0 | 0 |
| Password-change HTTP (included in total below) | 37 | 0 | 0 |
| All 21 backend HTTP suites, parents included | 557 | 0 | 0 |
| All frontend tests, including 16 password-form cases and the invalidation regression | 244 | 0 | 0 |
| Loopback SMTP tests | 3 | 0 | 0 |
| UI token/contrast tests | 3 | 0 | 0 |
| Password browser checks | 29 | 0 | 0 |
| Profile browser / existing Home regression | 27 / 69 | 0 | 0 |

Backend regression ran unprivileged on Linux PHP 8.2.36, Node 22.24.0 and MySQL 8.0.46; supplementary
Windows PHP 8.2.12/Node 22.17.0 HTTP runs also passed. Chrome 142 checked 1440px, 390px, 200% zoom and
keyboard behavior using disposable fixtures. The browser begins with a fixture temporary bcrypt credential,
checks wrong-current and success, old/new Login, independent dirty name/preview, protected profile saving
after renewal, pending state and mobile success. A committed save with truncated JSON requires explicit
reauthentication; a real native write failure after commit explains that the new password must be used.
Pinia and Web Storage are checked for absence of fixture passwords. Review images remain local under
`.local/password-change-review/`; no screenshot contains a visible password.

All nine PHP check scripts passed: configuration, database (49 assertions), mail (79), work-time (96),
shared define (7 catalogues/list regression), registration validation (92), forgot-password limiter (22),
temporary passwords (512 structural samples plus 3 bcrypt checks), and the new 39-assertion policy suite.
PHP syntax passed for 104 app/web/test files plus config.example.php. Composer strict validate/locked
install/audit, actionlint, npm ci/audit, ESLint, Prettier, build and git diff --check passed. An intentional
7-character-policy mutation was rejected and restored; the invalidation ordering test was red before the
fix and green afterward. Earlier fixture SMTP/proxy synchronization and lint failures were corrected;
assertions were retained and no failing tests were skipped.

Remote CI and actual external inbox delivery were not executed or claimed. No #63 batch, No17 employee
password change, schema change or global session revocation is included. Pending reset requests remain
eligible for a later Admin reset; per-session throttling is not distributed abuse protection. Unconfirmed
commit/session-storage failures require reauthentication or operator reconciliation, never automatic replay.

Manual UI: start isolated fixtures, login HR, open My Profile, leave an invalid/dirty name and selected image
in the information form, then change password independently. Verify wrong-current/required/length/confirmation
errors, keyboard focus and visibility toggle; successful change clears passwords, retains profile draft and
allows a CSRF-protected profile save. Logout: old password fails and new succeeds. Repeat at 390px. For a lost
acknowledgement, expect disabled password fields and the explicit reauthentication action. Use only private
fixtures to simulate DB/session failures. No5 passed both #61 and #62 checks on the integrated baseline.

### HR profile (No5, Issue #61)

Run from the repository root with PHP 8.2 (pdo_mysql, mbstring, fileinfo, gd), Node 22 and a test
MySQL 8.0 service. Supply `DB_HOST=127.0.0.1`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and optionally
`PHP_BIN`. Do not point destructive fixtures at the development database. The new harness creates a random
`hrm_login_test_*` schema, isolated copies of the API/avatar tree, sessions and workers under `.local/`,
with SMTP disabled. It drops its schema and removes only its own temporary directory on exit/failure.

```sh
node --test tests/hr-profile-http.test.mjs
cd final-frontend
npm ci
npm test
npm run lint
npm run format:check
npm run build
cd ..
node --test tests/ui-tokens.test.mjs
# Make Playwright available to Node (e.g. NODE_PATH); use its installed Chromium,
# or set BROWSER_PATH to a local compatible Chrome executable. Keep port 5198 free.
node tests/hr-profile-browser.mjs
```

The profile HTTP suite has 41 cases plus the parent (42 TAP tests). It verifies own-session reads/writes,
two companies and three roles, invalid/mismatched/inactive/locked/deleted sessions, CSRF/method/content type,
all forbidden fields, Unicode 50/51 including supplementary code points, malformed text/arrays/control,
no-op saves and protected-column digests. File cases include JPG/JPEG/PNG/GIF, exact 2 MiB, excessive file
and PHP upload limits, fake MIME/extension, traversal/array upload, NULL/legacy/shared/missing images,
symlinks and cleanup failures. Real triggers test rollback compensation. Test-only PDO faults in the private
API copy simulate commit acknowledgement loss, failed rollback and revocation after commit; no fault hook
is installed in production. Two workers wait on an externally held user row; performance_schema verifies
both lock waits before release. The winning avatar survives, superseded files disappear, and lock/delete
that wins prevents the write. Native identity, CSRF and logged_in_at remain synchronized.

Frontend tests exercise loading/retry, Unicode/file validation, object URL disposal, errors preserving drafts,
confirmed rollback retry, cleanup warnings, canonical session/header refresh, stale bootstrap/session/route
responses and lost-response read-back without replay. Browser checks run real Login → My Profile → name/avatar
save → header update → reload → logout/login, validation/focus/pending, actual DB failure, 1440px/390px/mobile
save, 200% zoom, network loss/reconciliation, initial-load retry and empty Web Storage. The existing five-account
Home/browser regression also runs. Screenshots are local review artifacts in `.local/hr-profile-review/`.

PR #64 P2 follow-up: an HTTP 2xx response is not an acknowledged save when its JSON cannot be parsed,
its API envelope is invalid, or its application acknowledgement is unsuccessful. The profile composable
now marks these errors uncertain, using the existing explicit reload flow. A failed read-back keeps saving
blocked; only a successful canonical read clears uncertainty. Mutations are never replayed automatically.
The change is limited to profile error classification; shared API, validation, confirmed rollback/storage
errors, CSRF, session invalidation and network behavior retain their existing contracts.

The new regression cases use the real profile service/API client with controlled Fetch responses:
malformed and truncated JSON at HTTP 200, invalid envelopes at 201 and 299, and an unsuccessful
acknowledgement at 202. Every case verifies blocking a second save, failed reconciliation retaining the
draft/uncertainty, successful reconciliation reading canonical data without replay, and a subsequent
explicit save succeeding. An additional case preserves confirmed avatar-storage-failure retry behavior.
The original name-validation, rollback, CSRF, network, stale-session and route-disposal tests remain enabled.

Follow-up results: profile suite **15 passed, 0 failed, 0 skipped** (included in the complete frontend suite
of **227 passed, 0 failed, 0 skipped**); UI token/contrast **3 passed, 0 failed, 0 skipped**. ESLint,
Prettier, production build and `git diff --check` passed. The five new 2xx cases failed on the original code;
inverting the new 2xx boundary also produced the expected 5 failures, and restoring it returned all 15 to
green. Backend HTTP/PHP and browser suites were not rerun for this frontend-only classification fix;
the following full-feature verification is the earlier #61 record, not a claim of a new backend/browser run.

Local verification recorded 2026-12-30 (Linux PHP 8.2.36 / Node 22.24.0 / MySQL 8.0.46, plus Windows PHP 8.2.12
for the new suite and Chrome 142 browser checks):

| Check | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Profile HTTP, final Windows and Linux runs | 42 each | 0 | 0 |
| All 20 backend HTTP suites, including profile (TAP counts include parents) | 520 | 0 | 0 |
| Loopback SMTP suite | 3 | 0 | 0 |
| UI token/contrast suite | 3 | 0 | 0 |
| Frontend automated suite | 221 | 0 | 0 |
| Profile browser checks | 27 | 0 | 0 |
| Existing Home browser checks | 69 | 0 | 0 |

The HTTP total includes Admin list 66/actions 62/reset 43, API 4, company settings 12, departments 9,
employee attendance 18/delete 6/edit 7/password 58/resend 6/registration 8/search 5,
HR activation 54/forgot-password 36/profile 42/registration 18, login 29/session 27 and shared upload 10.
PHP scripts also passed: config precedence (1 script), database (49 assertions), mail (79), work-time (96),
shared define (7 catalogues plus employee-list regression), registration validation (92), rate limiter (22),
temporary-password structure (512 samples plus 3 bcrypt checks). PHP syntax passed for 99 app/web/test files
plus config.example.php. Composer strict validation, locked install and audit passed (no advisories), as did
actionlint 1.7.7, npm ci (no audit findings), ESLint, Prettier, production build and git diff --check.

Earlier diagnostic runs exposed a fixture FK/last_login baseline error, a browser avatar URL misuse and
rollback metadata blocking retry; these were corrected and covered by final green reruns. The existing
unwritable-storage test initially failed as root; it passed unchanged under an unprivileged Linux user.
A deliberate `>50` → `>=50` mutation failed the 50-code-point case (40 pass, 2 fail including parent),
then the restored source passed all 42. These expected/diagnostic failures are separate from final results.
No assertions were weakened and no failing cases were skipped. Remote CI, actual external inbox delivery
and #62/#63/No17 were not executed or claimed; they are outside #61. There is no outstanding #61 blocker.

Manual review: sign in with an isolated fixture HR account, open My Profile from the header using mouse or
ArrowDown/Enter, verify read-only email and default/current avatar, submit blank/51-character names, then
save a valid name and JPG/PNG/GIF. Check immediate header changes, reload and logout/login persistence.
Repeat at 390px, use Tab/Enter and verify error focus. Simulate a dropped save response only on disposable
fixtures: saving must stay blocked until “Tải lại hồ sơ” reads current data. The #62 password section is now
independent; submitting profile information must never submit its password fields.
Pending cleanup or an uncertain transaction requires maintenance reconciliation, not automatic file deletion/retry.

Set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` as appropriate for your test environment,
or use the ignored local PHP configuration. Environment variables take precedence. Set `PHP_BIN` if PHP is
not on PATH (PowerShell example: `$env:PHP_BIN='C:\xampp\php\php.exe'`). No PHP `.env` loader is used.

```sh
php tests/config.php
php tests/mail.php
node --test tests/mail-smtp.test.mjs
php tests/work-time.php
php tests/database.php
node --test tests/login-http.test.mjs tests/session-http.test.mjs
node --test tests/department-management-http.test.mjs
node --test tests/employee-attendance-http.test.mjs
node --test tests/company-settings-http.test.mjs
node --test tests/employee-password-http.test.mjs
php tests/hr-forgot-password-rate.php
node --test tests/hr-forgot-password-http.test.mjs
node --test tests/admin-company-accounts-http.test.mjs
node --test tests/company-account-actions-http.test.mjs
```

Configuration tests cover precedence and empty values. Database tests create a random `hrm_phase0_test_*`
database and verify schema/seed import, table/record counts, bcrypt, UNIQUE/FK constraints, tenant isolation,
history preservation, employment dates, attendance calculations and approved full-day/half-day leave.

The login/session suites create their own `hrm_login_test_*` databases, private session directories under
`.local/` and PHP servers on available ports. They stop their servers in cleanup. Coverage includes five demo
accounts across three roles/two tenants; HR/Admin collision ordering; validation/status failures; session ID
regeneration, identity/metadata/last-login; restore/logout; CSRF bootstrap/rotation/cross-session failures;
malformed/multiple contexts; role matrix and forged client authority; deleted/locked/resigned accounts;
tenant-wide revocation; password removal; metadata refresh and temporary database failure.

`tests/login-fixture.php` and `tests/session-fixture.php` are CLI-only, limited to test database/session paths.
Role and tenant SQL checks call the real helpers through those fixtures, without a test endpoint or an auth
bypass in the public application. New business APIs must add their own cross-tenant and employee-ownership cases.

### Shared avatar and catalogues (#33)

Run `php tests/shared-define.php` and `node --test tests/shared-upload-http.test.mjs` with PHP Fileinfo,
GD and PDO SQLite enabled. The HTTP harness starts a loopback PHP server, generates disposable
images and uses a scratch document root and SQLite database. It exercises actual multipart uploads
and a caller transaction. The test router lives outside the deployed web root.
The suite also verifies generated basenames through the existing company-deletion cleanup helper
and preserves root-directory images still referenced by legacy employee avatars.

For browser acceptance, sign in as a fixture HR account against the isolated API and open
`/hr/employees`. Inspect the response to `GET /index.php?route=employees` and confirm that the table
displays the matching title, level, contract label and skills in database order. Repeat at desktop
and mobile widths. For the existing avatar consumer, use a fixture HR account with a generated
basename and verify its image on `/admin/accounts`, then check the null/missing fallback.

### HR company settings tests (No6)

`node --test tests/company-settings-http.test.mjs` uses a private `hrm_company_settings_test_*`
database, an isolated PHP server and real login/session cookies. The suite verifies HR-only scope across
two tenants, method/CSRF and revoked sessions, malformed JSON, validation boundaries, read-only confirmation,
unchanged saves, write failure rollback, immutable code and persisted `TIME`/`NULL`/ISO/decimal values.
A fixed historical `updated` value makes repeated-save timestamp checks independent of wall-clock
boundaries; a rejecting BEFORE UPDATE trigger proves that canonical no-ops issue no UPDATE.
Changed-field and persisted-second cases verify real writes still occur. An owned company-row lock
and Performance Schema lock-wait observation verify that the decision uses a concurrent writer's committed values.
It checks that the employee attendance API reads the new schedule, a fresh check-in/check-out calculates
minutes with it and historical rows and employee quotas are preserved. The suite drops its fixture
database and stops its server in cleanup.
The frontend suite covers real route metadata, the authenticated client adapter, read-only confirmation,
stale responses and unconfirmed saves. Desktop and mobile browser acceptance is tracked separately.

### Department management tests (No7)

Run `node --test tests/department-management-http.test.mjs` with the isolated localhost MySQL test
service. The suite drops its private database, stops its loopback PHP server and removes its session
directory at the end. The fixture has 23 matching departments in one company and a matching code and name
in another. It also includes a former manager and departments with active, resigned or no employees.

The suite checks Unicode and literal wildcard search, 10/20 pagination and tenant-specific totals,
role and CSRF enforcement, foreign and missing IDs, unchanged and duplicate codes, invalid fields,
manager eligibility, create regression, and deletion with and without employee references. It holds
transactions open while a second connection reaches the expected SQL statement to verify concurrent
employee moves, resignations and duplicate codes. The HTTP assertions check persisted state after the
transaction completes. The existing session suite also covers T2 list and create.

For the #69 popup regression, run the following from the repository root with the frontend
dependencies installed and a private localhost SQL service. Set `PHP_BIN` when PHP is outside
`PATH`, `DB_PORT`, `DB_USER` and `DB_PASSWORD` for the private service, and `BROWSER_PATH` when
using a local Chromium or Edge executable. The harness binds Vite to port 5269 and allocates a private
PHP port, schema and session directory.

```sh
node final-frontend/node_modules/playwright/cli.js install --only-shell chromium
node tests/department-popup-browser.mjs
node --test tests/department-management-http.test.mjs tests/login-http.test.mjs tests/session-http.test.mjs tests/ui-tokens.test.mjs
npm --prefix final-frontend test
```

The browser regression uses real PHP responses. It checks keyboard focus and dismissal, detail retry,
required and duplicate fields, a cross-tenant manager rejection, duplicate-submit prevention, list
refresh and page correction, a lost acknowledgement after a real write, expiry, direct form routes
and delete. It exercises a 390px viewport and 200% CSS zoom in Chromium. For manual review, repeat
create and edit from a filtered later page, tab through the popup in both directions, dismiss with
Escape and confirm focus returns to the trigger. At 200% browser zoom, check that the form scrolls
within the dialog and that both actions remain reachable by keyboard.

For browser review, use HR's `/hr/departments` on an isolated backend. Exercise code and name search,
clearing the filter, page size changes, the new and edit routes, permissions with both tenants, and
cancel, rejection, success and last-page correction on deletion. Check keyboard focus and horizontal
table scrolling on mobile. The standalone Vite dev fixture at `/departments-preview.html` can exercise
empty, retry and uncertain responses via `?scenario=empty`, `?scenario=error` and
`?scenario=delete-uncertain` respectively.

### Employee directory tests (No8)

Run `node --test tests/employee-search-http.test.mjs` with the isolated localhost MySQL test
service. The harness creates and removes its own database and session directory, starts PHP on a
loopback port and uses real login cookies. It checks overlapping data in two tenants, access after
an account lock, scoped options, literal Unicode search, combined filters, active versus explicit
empty status, result fields, and 10/20 pagination with over 20 matching employees.

Run `npm test` in `final-frontend` for filter application, page size and numbering, clear and retry,
request cancellation and tenant changes. For browser acceptance, sign in as fixture HR at desktop
and mobile widths, apply the filters, page through results, change the page size, clear the filters
and reload the route. Check keyboard access to the skill and status controls, and retry each request
after an induced connection failure. The dev-only preview at `/employees-preview.html` offers
`?scenario=empty` and `?scenario=error` for mock states.

Run `node --test tests/employee-delete-http.test.mjs` on the same localhost service for conditional
deletion. It uses two PHP listeners, private sessions and a temporary API copy with disposable avatar
files. It checks role, CSRF, tenant, stale sessions, all leave statuses, rollback, concurrent writers,
repeat deletion, manager references, skill links and avatar cleanup. The frontend suite checks a
single DELETE per confirmation, read-only reconciliation, and last-page correction with applied filters.

For browser acceptance, search for a fixture employee and cancel with Escape and the Hủy button.
Confirm deletion of an employee without history, try one with history, and delete the last match on
the last page. Verify focus restoration, filters and page size on desktop and mobile. Simulate a lost
DELETE response and verify that only the list is requested again.

### Employee registration tests (No9)

Run `node --test tests/employee-registration-http.test.mjs` with PHP 8.2+ (including GD, Fileinfo,
OpenSSL, PDO MySQL and Argon2id), Composer-installed API dependencies, Node 22+ and `openssl` on
PATH. Point the test DB settings at a disposable loopback MySQL service. The harness creates a
random database and private PHP, session and upload directories, and binds TLS SMTP to loopback.
The HTTP suite uses two PHP processes for concurrent writes. It checks auth, CSRF, tenant
options, input boundaries, avatar integrity, rollback, auto/manual code and email races, DB
visibility at SMTP delivery, mail rejection and missing configuration, No13 token consumption
and employee login.

For real browser acceptance, start `node tests/employee-registration-harness.mjs http://127.0.0.1:5173`
from the repository root and keep its standard input open. It prints the isolated API base URL and
the private `mailFile` JSON path. In a second terminal, set `VITE_API_BASE_URL` to that API base
URL and run `npm run dev -- --strictPort --port 5173` from `final-frontend`. Use `127.0.0.1` for
both URLs. The harness removes its database, captured mail and API directory on EOF, SIGINT or
SIGTERM.

Log in using the TechNova HR account from the fixture seed. Open the employee list and select
**Đăng ký nhân viên**. Use a new email under `example.test`, choose a department and enter the
required fields. Confirm, edit, verify retention and save on desktop and mobile with different
emails. The capture is an array of `{recipient, raw, accepted}` records. Find the matching accepted
record, decode its MIME body, and open the `/employee/password?token=…` link in a fresh browser
context. Set a fixture password, verify replay is blocked, then log in with company code
`technova` and the new email. Keep the capture and link local to the fixture.

### Employee edit tests (No10, #54)

Run the following from the repository root with the same disposable MySQL 8, PHP 8.2,
Node 22 and Composer dependencies as the No9 fixture. Set `DB_PORT` to the disposable MySQL
port and `PHP_BIN` if the fixture PHP executable is outside PATH.

```sh
node --test tests/employee-edit-http.test.mjs
node tests/employee-edit-browser.mjs
```

Install the frontend dependencies before running the browser command. It uses Playwright with
Chromium, starts its own loopback API and Vite instances and tests 1440 px and 390 px layouts.
Set `PLAYWRIGHT_MODULE` to an absolute Playwright package directory when Playwright is installed
in a separate workspace. Set `PLAYWRIGHT_CHANNEL=msedge` to use an installed Edge browser.
For manual reproduction, use the No9 harness and Vite commands above, then select **Sửa** on
employee `NV0002`. After saving resignation, clear the directory's default active-status filter
to see the updated row.

The HTTP suite covers role and tenant access, CSRF, field validation, confirmation without writes,
rollback after an injected skill-write failure, avatar reference cleanup, competing editors,
resignation, history, leave balance and password-link revocation. Both suites use the No9
fixture's isolated database, sessions, avatar directory and loopback-only mail transport.

### Employee password resend tests (No10, #55)

Use the same disposable MySQL 8, PHP 8.2, Node 22, frontend dependencies and Playwright settings
as the employee edit tests. The fixture starts loopback-only TLS SMTP with isolated sessions
and a fresh database. It accepts only fixture addresses under `.test`.

```sh
node --test tests/employee-password-resend-http.test.mjs
node tests/employee-password-resend-browser.mjs
```

The HTTP suite covers authorization, tenant and CSRF guards, invite/reset templates and No13
links, password preservation, expiration and replay, concurrent writes, rollback, SMTP rejection
and acknowledgement loss. The Playwright suite covers both 1440 px and 390 px, saved recipient
confirmation, keyboard cancellation, dirty and stale guards, duplicate-submit prevention,
login around a reset, and a lost HTTP response after commit. SMTP acceptance is verified by
the loopback fixture. Inbox verification requires a separate authorized mailbox run.

### HR activation tests (No4)

No3 registration (#29) is not required to run No4 independently. Use PHP 8.2, Node 22 and disposable
MySQL 8 with CREATE DATABASE plus SELECT on Performance Schema lock/threads tables. Set `PHP_BIN`
to the local executable (e.g. `C:/xampp/php/php.exe` on Windows) and the DB environment to that test
service; do not use production data. Run:

```sh
node --test tests/hr-activation-http.test.mjs
cd final-frontend
npm test
```

The CLI-only fixture refuses DB names outside `hrm_activation_test_<12 random hex>`. It creates
multiple companies, status-0 valid/expired/NULL-expiry/deleted targets, active/locked targets and real
Admin/HR/Employee login accounts. Synthetic tokens travel only through private parent pipes/RAM;
tests never print token-bearing assertions or store token maps/screenshots. PHP workers have private
`.local/activation-*` sessions/logs, retained for inspection, and no SMTP configuration. Only owned
children/transactions are stopped; pending HTTP and same-worker GET barriers complete before reset,
including after assertions or fetches fail. All readiness, HTTP, lock observations and cleanup are bounded.

54 HTTP tests (53 scenarios plus parent) cover bootstrap/CSRF/method/JSON/origin/privacy, malformed or
spoofed input, distinct invalid/expired/service outcomes, duplicate tokens across statuses, unchanged
password/reset/company/other-tenant data, clearing token/expiry, replay, initial denied HR Login and
successful Login after activation. Sessions/cookies/CSRF survive all three link outcomes for each role;
a raw locked-HR session is preserved without revalidation. Fixed **connection-local** MySQL timestamps
verify expiry one second before, exactly equal, and one second after NOW(), without a public clock switch.

Independent PHP workers test replacement/deletion/status/expiry changes during an actual lock wait,
including natural time expiry while blocked. Two consumers with different cookies **and with the same
cookie** each yield exactly one 200 and one 404. Performance Schema `data_lock_waits`, `data_locks` and
`threads` match the owned blocker, exact private schema and users PRIMARY/token-index entry; no
INNODB_TRX cache polling or sleep-only race proof is used. Fixture owners explicitly materialize the
old secondary-index lock before replacement/deletion so implicit-lock conversion cannot misattribute
its thread to the waiter. Production locks the PRIMARY row before the token range to avoid consumer
deadlocks while clearing the token index. A real bounded InnoDB timeout, deliberate lost HTTP response,
zero affected rows, SQL failure and assertion-cleanup exercise verify no false success and later progress.

For browser review, start `node tests/hr-activation-browser.mjs` interactively with the same disposable
DB environment and a free port 5173. It owns PHP/Vite and a nonce-protected loopback launcher outside
the app. Its printed launch prefix followed by `valid`, `beta`, `expired`, `active`, `locked`,
`null_expiry`, `deleted` or `missing` redirects using the actual `mail_token_url` helper. It never
prints the activation token or adds a production route/issuance bypass. Do not log the final URL.
`tests/hr-activation-browser.js` supplies DevTools helpers. CLI stdin accepts:

```json
{"action":"inspect"}
{"action":"reset"}
{"action":"hold"}
{"action":"observe"}
{"action":"release"}
{"action":"login","email":"hr1@activation.test","expected":200}
{"action":"stop"}
```

Use isolated browser contexts. Fixture Admin is `activation-admin`, HR accounts are `hr1@activation.test`
etc., Employee is `employee@activation.test` with company `activation-2`; initial test-only password is
`ActivationFixture@123`. Hold gates target 1, observe proves its real HTTP lock wait, release commits the
holder without activating. It can demonstrate loading, the 5-second service timeout and intentional retry.
Reset must follow settled operations; Stop drains work and closes only owned servers/launcher/Vite.
No real SMTP credentials, email sends, registration UI or expired-account cleanup are involved.

Review on 2026-12-14: Windows PHP 8.2.12/Node 22.17.0/MySQL 8.0.39 passed **54/54**; Ubuntu 24.04,
PHP 8.2.36/Node 22.24.0/MySQL 8.0.46 passed **54/54 on three consecutive runs**, zero skips.
Both environments passed the existing **321/321 HTTP** tests (56 auth/session/business, 58 No13,
36 No1, 66 Admin list, 62 actions, 43 HR reset), **160/160 frontend** (142 existing plus 18 No4),
49 DB assertions, configuration check, 22 rate-limit assertions, 512 generator samples/3 bcrypt checks,
79 mail assertions, 3 SMTP loopback tests, 4 generic HTTP and 3 UI-token/contrast tests. Composer strict
validation/audit, locked frontend install, ESLint, Prettier, production builds, PHP syntax (54 files),
actionlint and diff checks passed. Making expiry strictly greater in the conditional UPDATE broke the
exact-boundary assertion; restoring the original passed the before/equal/after boundary matrix again.
These are local/CI-equivalent results, not a new remote GitHub Actions run.

Actual browser used Vue/PHP/isolated MySQL and helper-generated links: automatic activation/DB clear,
real HR Login, preserved Admin identity and Login→existing Home redirect, replay and hard-refresh invalid,
expired vs missing, unavailable registration-again notice without a dead link, real DB timeout/retry,
Offline/retry and Slow 3G success. 1440/1024/768/390/320px had no page overflow; terminal status focus,
keyboard Login navigation/visible outline and empty Web Storage were checked. Loading had no duplicate
submit control. Expected 404/410/503/Offline network errors occurred, with no application exceptions.
No sensitive screenshots or URL artifacts are committed; this is not a complete assistive-technology audit.

The above is the historical independent No4 baseline. No3 now issues/persists its 24-hour token and connects
`/register` (`hr-register`) to No4/Login and expired-account replacement. See the current
[No3 acceptance results](#hr-company-registration-tests-no3), [handover](development.md#hr-activation-and-no3-handover) and
[deployment token-URL privacy requirements](authentication.md#hr-account-activation-no4).

### HR company registration tests (No3)

Issue #29 was merged in PR #43. Run from the repository
root with PHP8.2 (`pdo_mysql`, `mbstring`, `fileinfo`, `gd`, `openssl`, sessions and Argon2id), Node22,
installed Composer dependencies and a disposable MySQL8 server. Set `PHP_BIN`, `DB_HOST`, `DB_PORT`,
`DB_USER`, `DB_PASSWORD` to that disposable service; never production/developer data.

```powershell
php tests/hr-registration-validation.php
node --test tests/hr-registration-http.test.mjs
node tests/hr-registration-browser.mjs
```

The validation script has **92/92 checks**. HTTP has **18/18 tests**, zero failures/skips, on Windows PHP8.2.12
and Ubuntu24.04 PHP8.2.36, Node22, MySQL8.0. Fixtures use private random schemas/sessions/avatar roots,
five PHP processes and nonce-authenticated loopback mail held only in RAM. They never load local SMTP
credentials or submit external mail. Tokens/passwords are checked for absence from PHP logs. Pending
requests drain with bounded deadlines, servers close, schemas drop and scratch data is removed in teardown.

Coverage includes read-only confirmation, canonical validation, malformed/scalar/unknown/security fields,
CSRF/method/origin/authenticated-role denial with session preservation, duplicate email/code/status rules,
schema defaults and full Unicode hashes, actual multipart JPG/JPEG/PNG/GIF bytes, MIME/size/traversal rejection,
strict created-time boundary and dependencies, same/new-code expired replacements, old/new avatar lifecycle,
forced token collision, insert/config/mail failure, three commit-acknowledgement faults and pending cleanup.
Genuine InnoDB wait observation proves concurrent email/code/replacement arbitration, activation winning,
created-time refresh winning and replacement invalidating the old activation link. No4 activation followed
by real Login is checked; inactive Login is denied. No attendance/work-time schema or algorithm is changed.

The interactive browser launcher prints only local origins and a private launcher address. It uses the same
controlled fixture, starts Vite and accepts JSON commands on stdin (`mail`, `inspect`, `stop`); keep stdin
open. `stop` closes owned servers and removes fixture data. Synthetic mail is never external. Use a fresh
isolated browser context. Do not export token-bearing URLs/network bodies into reports or screenshots.

Browser verification covered HR Login → registration → validation → confirmation → edit (retained fields)
→ confirmation → completion → No4 activation → successful HR Home Login. It also covered duplicate email
field focus, authenticated `/register?forbidden=1` redirect, mail failure without false completion and with
disabled repeat writes, expired-link registration-again and committed replacement. Keyboard Tab moves to
Edit from the confirmation heading; required errors focus the first invalid field; terminal status receives
focus. Checked page overflow at 320/390/768/1024/1440px. Web Storage was empty after the successful flow.
These are targeted browser checks, not a complete assistive-technology audit.

Full Windows and Linux regression: **444/444 Node backend/SMTP/UI-token tests** per environment, zero failures,
cancelled tests or skips; frontend **197/197** per environment. This includes 18 registration, 54 activation,
58 employee-password, 36 HR-forgot, 43 HR-reset, 66 Admin-list, 62 Admin-actions, 29 Login, 27 session,
9 department, 10 attendance, 12 company-settings (including no-op timestamp boundary), 10 upload,
3 SMTP, 4 API and 3 UI-token tests. PHP validation/config/database/catalogue checks pass, including
96 work-time, 79 shared-mail, 22 rate-limit checks, 512 temporary-password structural samples and 3 hash
checks. Composer strict validation/install/audit pass; no dependency advisories. ESLint, Prettier,
production build, PHP syntax, actionlint and `git diff --check` pass.

An initial local orchestration script mistakenly requested an unsupported fixture `drop` operation after
all backend suites had passed. This was a runner cleanup error, not a test failure; the runner was corrected,
remaining frontend checks were run separately, and owned fixture data/services were cleaned. Development
RED runs exposed missing routes, fixture setup/lock-observation mistakes and mail-error text replacement;
those were corrected and relevant checks rerun without weakening assertions or adding skips.

**Historical No3 inbox attempt (blocked).** One authorized registration submission used the existing ignored
SMTP configuration and approved inbox. It returned 502 (transport failure), so no completion was claimed.
Gmail searches found no matching received message. A separate connection-only diagnostic sent zero messages
and identified DNS resolution failure before connection/TLS/authentication. No second email was attempted.
Real inbox Vietnamese content/link, activation and Login therefore remain unverified; controlled-transport
coverage does not substitute for them. No SMTP credentials, activation tokens or real account password is
committed or included in reports. Human review and a working SMTP hostname are still required before
real inbox acceptance can be completed. The isolated acceptance database/services are removed, and no
approved-recipient account rows remain. Automatic safety review blocked recursive removal of one ignored
local acceptance scratch directory (code copies and static logs, no SMTP configuration, mail bodies or
activation tokens). Its path is listed in the delivery report for manual removal; it is outside Git.

### Employee password tests (No13)

`node --test tests/employee-password-http.test.mjs` creates a fresh `hrm_password_test_*` database and private
session/log directory under `.local/`, then runs two independent PHP workers plus an unavailable-DB server.
The CLI-only `tests/employee-password-fixture.php` refuses all other DB names. It imports schema/seed and
adds its own companies/users/departments/employees; No13 never needs No9/No10 or SMTP to run these tests.
Generated tokens stay in memory/private fixture files; no token-issuing production endpoint is installed.

Coverage includes uniform invalid links, malformed input, Vietnamese validation, 8/32-character and long
Unicode passwords, exact expiry boundary, persisted hashes/cleared columns, old/new real login, token/status
changes, concurrent consumption across two PHP workers, tenant isolation with identical emails, duplicate
tokens, CSRF/method/origin/cache/referrer policy, preserved sessions including locked HR, DB failures and logs.
Row-lock barriers also commit token replacement, expiry and resignation between the model's read and UPDATE;
the HTTP request must be observed waiting on an actual InnoDB row lock before the fixture releases it.
The observer uses `performance_schema.data_lock_waits`/`data_locks` and `threads` to match the exact blocker
connection, test schema, `employees.PRIMARY` row and HTTP password UPDATE. The test DB account therefore
needs SELECT on those Performance Schema tables (CI's disposable root already has it). Polling is asynchronous;
readiness, observation, subprocesses and HTTP requests have finite deadlines. The locker commits only after
that live edge is confirmed; errors roll it back or terminate that owned child. Cleanup settles the HTTP
request and reaches a same-worker GET barrier before resetting data, including after a fetch rejection.
Per-test teardown also drains pending HTTP work and restores fixtures, even when an assertion fails.
Frontend `npm test` also covers composable loading/retry/uncertain POSTs/stale responses/unmount and public
router deep links for anonymous/Admin/HR/Employee visitors. Use PHP with native `argon2id` support.

For browser review, create a **new** isolated fixture database (PowerShell, from the repo root):

```powershell
New-Item -ItemType Directory -Force .local/password-browser-sessions | Out-Null
$env:DB_NAME='hrm_password_test_'+[Guid]::NewGuid().ToString('N').Substring(0,12)
'{}' | php tests/employee-password-fixture.php create > .local/password-browser.json
php -d "session.save_path=$((Resolve-Path .local/password-browser-sessions).Path)" -S 127.0.0.1:8019 -t final-api/web
```

Keep this terminal's DB configuration. In another terminal, set `VITE_API_BASE_URL=http://127.0.0.1:8019`
and run Vite from `final-frontend/`. Use tokens only from the ignored fixture JSON to open a valid link.
Paste `tests/employee-password-browser.js` into DevTools, then call
`employeePasswordBrowserTest(tokens, 'invite')` / `employeePasswordBrowserTest(tokens, 'reset')`, where
`tokens` is the fixture JSON's token map. The harness is a manual review script, never imported by the app.
It consumes its invitation/reset tokens, so create a new database before repeating the full flow. Never
commit fixture JSON, passwords, raw links or screenshots containing tokens/passwords. Check the persisted
result without printing a hash/token, e.g. pipe `{"kind":"invite","candidate":"BrowserInvite@123"}` to
`php tests/employee-password-fixture.php inspect` (the candidate is a test-only password).

Also test hard refresh/direct link, loading with throttling, Offline/retry, keyboard Tab/Space/Enter and
focus indicators at desktop/mobile widths. Both No13 and existing Login must use the real isolated PHP/MySQL
backend. Stop owned test servers afterward. The standalone No13 fixture retains its database for
inspection. The No9 and No10 suites exercise the email link through loopback SMTP. An authorized
inbox run is still pending.

PR #23 CI investigation: the original `INNODB_TRX`/`PROCESSLIST` observer could keep returning a stale
snapshot despite a real row-lock wait. MySQL's [cache update rule](https://github.com/mysql/mysql-server/blob/mysql-8.0.46/storage/innobase/trx/trx0i_s.cc#L767-L787)
requires more than 100 ms since the last read, and each read restarts that clock. Linux PHP fixture calls
measured roughly 24–49 ms plus the 50 ms poll delay; Windows measured 144–366 ms before the same delay.
Fast polling could therefore postpone refresh on Linux. A probe showed the exact live lock edge and correct
process-list database while the legacy query returned zero; Argon2id/HTTP had already reached the UPDATE.
The old cleanup then skipped awaiting the save/reset after a failed assertion, contaminating the later
duplicate-token and Unicode tests. Those cases passed independently on fresh fixtures. Production code,
password hashing, UPDATE predicates and CI enforcement remain unchanged.

### HR forgot-password tests (No1)

`php tests/hr-forgot-password-rate.php` runs 22 deterministic assertions with an internal fake clock:
five/six attempts, rolling expiry, exactly 600 seconds, blocked attempts, stale/future state, isolation and
bounded history. No HTTP clock override is installed. `node --test tests/hr-forgot-password-http.test.mjs`
runs 36 tests (35 cases plus parent) with a fresh `hrm_forgot_test_*` DB, private sessions/logs, two PHP
workers and an unavailable-DB worker. The CLI fixture imports only schema and creates all its own HR,
Admin, Employee and company data; it does not depend on demo/No13 seeds, SMTP or No2 implementation.

Assertions check actual DB state and protected-field fingerprints, uniform responses for all eligibility
cases, shared email across account types, pending timestamps, 100/101-character validation, CSRF/CORS,
malformed input counting, 429/Retry-After, expired/stale sessions, eight simultaneous submissions with only
five accepted, unchanged identities/cookies/nonce across all roles, old-password login and generic DB 503.
A loopback SMTP trap verifies zero connections; logs must contain no submitted email/password/token.
The single status-race test observes the exact `users.PRIMARY` row 1 UPDATE wait through Performance Schema,
then commits the account lock. It needs the same Performance Schema SELECT permissions as No13.
Every test drains pending work and crosses worker barriers before resetting fixtures; child readiness,
observation, HTTP and cleanup have deadlines. Only owned processes are stopped. Test DBs are retained.

For browser review, create fresh fixtures and private sessions as for No13, replacing its DB prefix with
`hrm_forgot_test_`, fixture with `tests/hr-forgot-password-fixture.php`, and PHP port with 8020. Pipe `{}`
on stdin to `create` (it emits no credentials). Start Vite with `VITE_API_BASE_URL=http://127.0.0.1:8020`.
In a fresh browser context open `/login`, paste `tests/hr-forgot-password-browser.js` into DevTools and run
`hrForgotPasswordBrowserTest()`. Its 27 assertions exercise real components/API/login and consume five
anonymous attempts plus the sixth 429. The isolated fixture-only password is `ForgotFixture@123`;
do not use it for real accounts. Inspect DB flags/timestamps with `{}` piped to fixture `inspect` using the
same `DB_NAME`. Also verify mobile/keyboard, direct-link refresh and Offline/explicit retry manually.

Issue #20 review (2026-12-14): Windows PHP 8.2.12/MySQL 8.0.39 and Ubuntu 24.04 PHP 8.2.36/Node 22.24.0/
MySQL 8.0.46 both passed **36/36 HTTP and 22/22 rate assertions**; Linux also passed No13 **58/58**
and auth/session/business **56/56**, with zero skipped tests.
Regression: **56** auth/session/department/employee/attendance tests, **58** No13 tests, **93** frontend tests,
**49** DB assertions, **79** mail assertions, **3** SMTP loopback tests, configuration check, **4** HTTP and
**3** UI-token/contrast tests; PHP syntax (38 files), Composer validation/audit, ESLint, Prettier, production
build and actionlint passed. A temporary inclusive-expiry mutation failed the exact-boundary assertion;
the restored limiter passed all 22 assertions. Browser: 27 harness assertions, persisted HR flag/timestamp
and old-password login, unchanged Admin/Employee identity, desktop 1440/mobile 390/320 without overflow,
keyboard focus/error, direct-link refresh, Slow 3G loading/duplicate prevention and Offline/explicit retry.
These are local results, not a new remote GitHub Actions run. No2 Admin processing
and real mail delivery remain outside this workflow.

Lint every PHP source/test file. Bash:

```sh
find final-api/app final-api/web tests -type f -name '*.php' -print0 | xargs -0 -r -n 1 php -l
php -l final-api/config.example.php
```

PowerShell equivalent:

```powershell
Get-ChildItem final-api/app,final-api/web,tests -Recurse -File -Filter *.php | ForEach-Object {
  php -l $_.FullName
  if ($LASTEXITCODE -ne 0) { throw "PHP syntax check failed: $($_.FullName)" }
}
php -l final-api/config.example.php
```

### Admin company-account tests (No2)

`node --test tests/admin-company-accounts-http.test.mjs` runs 66 tests (65 cases plus parent) against a new
`hrm_accounts_test_*` DB. The CLI-only fixture imports schema without demo seeds and creates 27 HR accounts
in 27 companies, all statuses, pending flags, Unicode/special/long names, exact created ties and differing
seconds in one minute, safe/missing/unsafe avatar basenames, one Admin and one Employee. It requires only
the existing test DB credentials, PHP 8.2/Node 22/MySQL 8.0 and no SMTP/Performance Schema instrumentation.

Coverage: anonymous/wrong-role/forged/invalid/revoked/logged-out sessions, cross-company scope and exact
seven-field allowlist; local timestamp formatting/order, status 0/1/2/all, email OR name/Unicode/collation,
literal `%`/`_`/backslash/quotes/`!`, combined AND filters, pending 0/1, matching totals, page sizes 10/20,
last/empty/out-of-range pages, no duplicates/missing IDs, malformed/oversized queries, read-only DB snapshots,
method/CORS checks and generic DB 503 preserving identity. The No1 integration submits a real forgot-password
request, inspects flag/timestamp/protected password/token fingerprints, finds the HR in the Admin pending
filter and authenticates with the old password. Tests drain outstanding requests and reach an idle-worker
barrier before restoring fixtures; readiness, HTTP, fixture calls and owned-process cleanup have deadlines.
No concurrent row-lock machinery is needed for this list. Databases are retained for inspection.

Frontend `npm test` covers presentation/status/pending/avatar, initial/draft/applied/cleared filters,
status 0, combined search, pagination/numbering, validation/empty/errors/retry/malformed payloads, duplicate
in-flight requests, stale results/errors/unmount and session changes; route tests cover Admin navigation
and anonymous/HR/Employee restrictions. Query state resets to defaults on hard refresh, as existing lists.

For browser review, use a fresh DB with the fixture prefix above, pipe `{}` to
`php tests/admin-company-accounts-fixture.php create`, and start PHP with a private session directory under
`.local/` on 8021. In a second terminal use `VITE_API_BASE_URL=http://127.0.0.1:8021` for Vite. The fixture-only
password is `AccountsFixture@123`; Admin login ID `accounts-admin`, active HR `hr.active@accounts.test`,
Employee `employee@accounts.test` with company code `account-2`. Paste
`tests/admin-company-accounts-browser.js` into DevTools and run `adminCompanyAccountsBrowserTest()` from
a fresh browser context at `/login`. It consumes the initial No1 flag state, so create a new DB to repeat.
It optionally checks a temporary `/avatar/accounts-fixture.png` if installed for manual review; never commit
this image or private logs/sessions/fixture output. Inspect safely with `{}` piped to fixture `inspect`.
Also check real missing-file fallback, keyboard, Offline/retry, refresh and desktop/tablet/mobile layout.

Issue #21 verification (2026-12-14): new API **66/66** on Windows PHP 8.2.12/Node 22.17.0/MySQL 8.0.39.
Ubuntu 24.04/PHP 8.2.36/Node 22.24.0/MySQL 8.0.46 passed the five HTTP suites **216/216** (66 new, 58 No13,
36 No1 and 56 auth/session/business), zero skipped. A status 0 filter mutation failed the targeted DB assertion;
After restoring the model, the final suite passed 66/66. Windows regressions passed 150/150 (the other four HTTP suites).
Also passed: frontend 111/111, database 49 assertions, mail 79 assertions, SMTP loopback 3/3, No1 limiter 22/22,
config, generic HTTP 4/4, UI-token/contrast 3/3, PHP syntax 41 files, Composer validate/audit, ESLint, Prettier,
production build, actionlint and diff checks. Browser harness passed 36 assertions with the temporary PNG:
real Admin Login/Home/sidebar, filters/pages/counts, avatar fallback/rendering, No1→pending integration and
HR/Employee login/route/API denial. Manual 1440/1024/768/390/320 checks found no page overflow; long 100-character
email wrapped inside the scrolling table. Keyboard focus/Enter, hard refresh defaults, Offline/explicit retry,
Slow 3G loading/cleared rows, one request for duplicate submits and canceled searches preserving focus were verified. These are local results,
not a new remote GitHub Actions run. See #26/#27 for mutations, #33 for uploads and #80 for image preview.

### Company-account action tests (No2)

`node --test tests/company-account-actions-http.test.mjs` runs 62 tests (61 cases plus parent). It creates a
fresh `hrm_account_actions_test_*` DB from schema, independent of demo/list fixtures, with 21 companies/users,
all HR statuses, empty companies/departments, active/resigned/passwordless Employees, history and two tenants
with working logins. CLI fixture modes reject any other DB prefix. Native sessions, PHP workers and avatar
storage are private directories under `.local/`. No real development avatar or SMTP is used.

Coverage includes Admin/HR/Employee/anonymous/invalid/revoked sessions, CSRF/methods/malformed and oversized
IDs, forged authority/metadata, conditional status changes, independent-worker lock/unlock contenders,
unchanged credentials/tokens/reset/history, live pre-lock HR/NV session revocation and fresh-login policies.
Deletion tests assert actual user/department/company graph changes, any Employee blocking (including only
resigned), trigger-induced rollback after child deletes, FK-conflict rollback, repeat/two-Admin deletion and
a lock request racing deletion. Avatar cases exercise post-commit removal, rollback preservation, NULL/empty/
missing names, traversal/URL rejection, links both inside/outside storage, configured-root symlink/junction,
shared user/Employee references and honest pending cleanup. A schema-valid legacy Employee with zero ID
still blocks deletion and preserves its shared avatar; presence checks cannot use numeric truthiness.
Unlink failure is injected at the internal
removal boundary after a real transaction commit, with a real temporary file preserved; a nonregular-file
cleanup failure also goes through actual HTTP. This is not a test of every OS permission configuration.

The race helper follows corrected No13 infrastructure: asynchronous Performance Schema `data_lock_waits`,
`data_locks`, `threads` observation, exact blocker/requester/schema and intended company/department/user
row locks. An Employee INSERT already holding a parent FK lock commits before a waiting deletion, which
then refuses. Another barrier holds a department while deletion has already checked Employees and removed
the user inside its transaction; a later INSERT or status UPDATE must be observed actually blocked before
release. Assertions enforce a valid committed graph/rollback, not timing guesses. All children have finite
deadlines and finally/teardown rollback/release; outstanding HTTP and same-worker idle barriers settle before
fixture restoration. Cleanup aggregates errors with the original assertion first. No INNODB_TRX polling,
disabled FKs, test endpoints, transaction sleeps or destructive fixture changes outside the isolated DB.
The DB test account needs SELECT on these Performance Schema tables, as for No13.

Frontend tests cover visibility/exact confirmations/cancel, three successful writes and refresh, repeated
submit prevention, Employee/conflict/CSRF/session/unknown-outcome feedback, pending cleanup after commit,
stale responses/unmount/role changes and safe refresh with failed or concurrent reads. Existing list tests
remain intact; new cases preserve applied filters/page size, abort stale reads and correct the emptied final
page, including a stale count. No password-reset action is added.

For browser review, create a fresh fixture with this prefix and a **private temporary** `AVATAR_DIRECTORY`,
then start PHP with private sessions on 8026 and Vite with `VITE_API_BASE_URL=http://127.0.0.1:8026`.
Only create test files in that private directory (e.g. `blocked.png`, `resigned.png`, `page-last.png`);
never point the helper at real development avatars for testing. Fixture-only password `ActionFixture@123`:
Admin `actions-admin`; HR `hr1@actions.test`; Employee `employee11@actions.test`, company `action-1`.
`employee12` is resigned; `employee13` has no password. Separate browser contexts are required for live HR,
Employee and Admin sessions. Paste `tests/company-account-actions-browser.js`; `companyActionBrowser()`
returns real UI helpers for login/search/open/confirm. Open/cancel/confirm only test-owned fixture accounts.
Use company 21 (departments 211/212, avatar `page-last.png`) as the sole row on page 2 at size 20, then verify
page 1/size 20/filter/total after deletion using fixture `inspect` and the private file. Companies 1/3 must reject
deletion for active/resigned employees. Check stale state, Offline/verify (no write retry), keyboard and widths.
The fixture is consumptive; create a new private DB before repeating all browser flows. Stop owned servers;
private DB/storage/logs remain available for inspection and must not be committed.

Issue #26 verification (2026-12-14): **62/62** on Windows PHP 8.2.12/Node 22.17.0/MySQL 8.0.39 and three consecutive
**62/62** runs on Ubuntu 24.04/PHP 8.2.36/Node 22.24.0/MySQL 8.0.46, zero skips. Regression **216/216** on both
platforms: 56 auth/session/business, 58 No13, 36 No1 and 66 No2 list. Frontend **133/133**, database 49 assertions,
mail 79 assertions, SMTP loopback 3/3, limiter 22/22, config, generic HTTP 4/4, UI-token/contrast 3/3, PHP syntax 45
files, Composer validate/audit, ESLint, Prettier, production build, actionlint and diff checks passed.
A disposable-model mutation allowing status 0 through lock/unlock failed both unactivated-account assertions;
the original model was restored and its full suite passed again.
Browser verified all lock/unlock/delete/rejection/authorization flows through real UI/PHP/MySQL, persisted
graph and private avatar removal, pre-lock HR/NV session loss, denied locked logins, eligible old-password
login after unlock and resigned/passwordless restrictions. Dialog cancel/Escape sent zero writes and restored
focus; Shift+Tab trapped focus. 1440/768/390/320 layouts had no page/modal overflow. Slow 3G disabled controls,
prevented duplicate writes and waited for confirmation; Offline showed uncertain outcome and read-only
verification without resending. Stale-row conflicts required refresh; size 20/page 2 final-row deletion returned
to page 1 with applied filter/size preserved. Expected 403/401/409/Offline network errors were observed, not
application exceptions. These are local results, not a new remote Actions run. Shared uploads were integrated in PR #42. Issue #27 password resetting is verified below.

### Admin HR password-reset tests (No2)

Install locked Composer dependencies first. Set DB host/port/user/password to a local disposable MySQL 8
service with CREATE DATABASE and Performance Schema lock-observer privileges; never a production DB.
Set `PHP_BIN` to the PHP 8.2 executable on Windows (`C:/xampp/php/php.exe` when applicable).

```sh
php tests/hr-temporary-password.php
node --test tests/hr-password-reset-http.test.mjs
```

The suite creates `hrm_hr_reset_test_<random>` databases and private `.local/hr-reset-*` session/log
directories, retained for inspection. A router outside `final-api/web`, explicitly passed only to owned
CLI servers, injects the existing shared mail transport. Production has no HTTP/header/config fake-mail
switch. A nonce-authenticated loopback control peer captures bodies only in RAM, uses `.test` recipients,
and models acceptance/rejection/exception/configuration failure/delay. It never connects external SMTP,
persists generated credentials or changes owner configuration. Assertion failures report static labels,
never secret-bearing values. All pending HTTP is drained before reset; owned child processes, sockets
and transactions have bounded cleanup; no unrelated processes or databases are removed.

43 HTTP tests (42 scenarios plus parent) cover live roles/revocation/CSRF/validation/spoofing, exact
subject/body/current recipient, guarded affected-row success, bcrypt/new/old Login behavior, status 0/2,
unrelated state/timestamp preservation, rollback/no-mail-before-update, failure/explicit retry, two
commit uncertainty outcomes, complete No1→No2 list→reset→Login integration and pending-list rollback.
Deterministic mail gates and real Performance Schema `data_lock_waits`/`data_locks`/`threads` edges
verify independent workers waiting on the exact fixture company/user PRIMARY row. Races include two
Admins, failure followed by a waiting explicit attempt, No1 before/after reset, lock/unlock and deletion
in both orders. A real 5-second InnoDB wait timeout checks rollback and subsequent progress. There is
no transaction-cache polling or sleep-only concurrency proof. Generator tests run 512 structural samples
and 3 bcrypt checks; security comes from inspecting CSPRNG construction, not a uniqueness assertion.

For manual browser checks, run `node tests/hr-password-reset-browser.mjs` interactively with the same
disposable DB environment; it prints only nonsecret server/DB metadata and starts Vue on port 5173.
Use fresh browser contexts and fixture Admin `reset-admin`, initial password `ResetFixture@123`, HR
`hr1@reset.test` etc. `hr2@reset.test` starts without a request; 3 is locked and 4 unactivated.
`tests/hr-password-reset-browser.js` provides DevTools helpers. Trusted CLI stdin commands:

```json
{"action":"configure","mode":"reject"}
{"action":"configure","mode":"accept","gate":true}
{"action":"release"}
{"action":"inspect"}
{"action":"verify"}
{"action":"reset"}
{"action":"stop"}
```

`verify` checks the latest captured credential against persisted hash and real Login API, returning only
booleans/nonsecret state; it never sends that password to Admin Vue or browser tools. `old-login` checks
the fixture's original login after rollback. Drain/release mail before fixture reset. Stop terminates only
owned PHP/Vite/peer processes. No screenshots or raw transport data should be committed.

Review on 2026-12-14: Windows PHP 8.2.12/MySQL 8.0.39 passed 43/43 new HTTP tests; Ubuntu 24.04,
PHP 8.2.36/Node 22.24.0/MySQL 8.0.46 passed 43/43 on three consecutive runs (zero skips).
Existing HTTP suites passed 278/278 on both systems: 56 auth/session/department/employee/attendance,
58 No13, 36 No1, 66 Admin list and 62 lock/unlock/delete. Frontend passed 142/142 (all 133 existing plus
9 reset tests). Further checks passed: 512 generator samples/3 bcrypt checks, 49 DB assertions,
1 configuration check, 22 rate-limit assertions, 79 mail assertions, 3 SMTP loopback tests on each
system, 4 generic HTTP checks, 3 UI-token/contrast tests and PHP syntax across 51 files.
Composer strict validation/audit, ESLint, Prettier, production build, actionlint and diff checks passed.
A targeted mutation bypassing mail failure detection incorrectly committed a new hash/cleared flag;
the rollback assertion detected it. Restoring the original model passed the rollback check again.
These are local and Docker CI-equivalent results; no new remote GitHub Actions run was performed.
Browser used actual Vue/PHP/isolated MySQL: No1 public form → pending filter → Cancel (zero mail/DB
change, focus restored) → success → pending removal; old credential failed the Login form, while the
generated credential passed Login API within private transport memory. Mail rejection preserved pending
state/old login, deliberate retry succeeded. Two isolated Admin contexts proved stale conflict/read
refresh without second mail. Lock/unlock/delete still worked. 1440/768/390/320px contained the page/modal;
Shift+Tab focus trap, Escape/restoration, busy/repeated-click guard, Offline verification without replay,
Slow 3G success, and empty browser storage were checked. Expected 401/409/502/Offline network errors
occurred; no generated passwords entered browser tooling. This is not a full assistive-technology audit.

External inbox acceptance remains pending: securely configure the existing shared service outside Git,
use an authorized test mailbox and isolated HR account, submit No1, process through Admin, verify actual
receipt, old login failure and new login success. Never send to seeded real addresses. This task used no
real credentials/mail and did not modify the owner's mail configuration. Business logic/shared-service
integration and loopback SMTP are separate evidence from inbox delivery. Required email references
the No5 profile and change-password form integrated through PRs #64 and #65.

### Mail tests and real SMTP verification

Run `composer install --working-dir=final-api --no-interaction --prefer-dist` first, with PHP `openssl` and
`mbstring`. `php tests/mail.php` uses an in-memory SMTP peer to test MIME/UTF-8, STARTTLS/SMTPS, certificate
options, auth/delivery/config failures, injection, HTML escaping, trusted URLs, encoding and redacted errors.
`node --test tests/mail-smtp.test.mjs` uses only loopback TCP peers for actual connection failure, read timeout
and STARTTLS refusal (no credentials/body sent before TLS). Neither command contacts an external provider.
The existing DB/login/session/attendance tests must also pass with `SMTP_HOST` empty, confirming mail is lazy.

Actual mailbox verification is a separate manual step, **not verified by these automated tests**:

1. Obtain an explicitly authorized test inbox and SMTP provider/app credentials. Never send to seed accounts.
2. Install locked dependencies; fill `SMTP_HOST`, `SMTP_PORT`, `SMTP_ENCRYPTION`, `SMTP_USERNAME`,
   `SMTP_PASSWORD`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`, `SMTP_TIMEOUT`, `FRONTEND_PUBLIC_URL` in
   ignored `final-api/config.local.php` or the process environment. Use provider-authorized sender settings;
   configure PHP/OpenSSL trusted CA certificates. Full settings: [mail contract](development.md#shared-email-service).
3. From the repo root, explicitly set the authorized recipient and run the CLI-only smoke script:

   ```powershell
   $env:MAIL_TEST_RECIPIENT='your-authorized-test-mailbox@example.com'
   php tests/mail-smoke.php
   Remove-Item Env:MAIL_TEST_RECIPIENT
   ```

   Bash: `MAIL_TEST_RECIPIENT='your-authorized-test-mailbox@example.com' php tests/mail-smoke.php`.
   If PHP is not on PATH, use its full executable path. No SMTP secrets go on the command line.
4. Confirm actual inbox receipt (also check spam), Vietnamese subject/body, text/HTML alternatives and the
   configured host/subpath with one URL-encoded `token`. The token is synthetic/unpersisted and cannot activate
   an account; the implemented Vue destination should reject this synthetic link. Do not
   interpret SMTP acceptance alone as mailbox delivery or workflow completion. Record outcome without tokens,
   message bodies or credentials; diagnose provider login/firewall/CA settings without enabling raw SMTP logs.

CI installs/audits the backend lockfile and runs both deterministic mail suites, never the smoke script.

### HTTP integration servers

`tests/api-http.test.mjs` is read-only and expects two running PHP servers: normal health 200 and unavailable
database 503. Use a separate, empty test database imported using the [setup procedure](../README.md#database).
Start the normal server at 8000, then a second server with a process-local invalid DB port at 8001.
Do not change the normal server's database configuration to simulate failure.

```sh
php -S 127.0.0.1:8000 -t final-api/web
```

Second terminal (Bash):

```sh
DB_PORT=1 php -S 127.0.0.1:8001 -t final-api/web
```

PowerShell alternative, in that second terminal only:

```powershell
$env:DB_PORT='1'
php -S 127.0.0.1:8001 -t final-api/web
```

Third terminal, after confirming the health endpoints return 200/503 respectively:

```sh
node --test tests/api-http.test.mjs
```

Override `API_TEST_URL` / `API_DOWN_TEST_URL` if those ports are occupied. Checks cover the starter envelope,
PHP/MySQL traversal, CORS/preflight/credentials, rejected origins, methods, 404, private file exposure and 503
without configuration leakage. Stop both servers when finished; reset the invalid `DB_PORT` before reusing
that terminal for normal development.

## Frontend and UI checks

From `final-frontend/`:

```sh
npm ci
npm run lint
npm run format:check
npm test
npm run build
```

`npm test` includes API-client, login validation, auth/session-store and router/navigation suites, including
the workspace route-registry tests. It covers entry/login/Home, all role combinations, protected Foundation,
unavailable navigation, real-component registration, active-menu metadata, safe session presentation and
the eagerly loaded retry view. ESLint/Prettier check code style; the build verifies the production bundle.
Stop Vite before `npm ci` on Windows to release native module file locks.

From the repository root:

```sh
node --test tests/ui-tokens.test.mjs
git diff --check
```

Token tests compare all original JSON values, semantic Tailwind mappings and WCAG AA normal-text contrast.
Runtime CSS remains the single color source. The original `subtle` token is preserved; placeholders use
`muted` because subtle-on-white is approximately 4.45:1, below the 4.5:1 normal-text target.

## Continuous integration

The [CI workflow](../.github/workflows/ci.yml) runs on pull requests (including drafts) targeting `main`,
pushes to `main`, and manual dispatch. It has no path filters, uses read-only repository permissions, and
cancels older runs for the same PR/ref. Jobs run in parallel on Ubuntu 24.04:

| Check           | Runtime and steps                                                                                                                                                                                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Backend CI**  | PHP 8.2 with pdo_mysql/mbstring/session/fileinfo/openssl, Composer 2 locked install/validation/audit, Node.js 22, disposable MySQL 8.0; schema/seed, PHP syntax/config/database, deterministic mail, login/session, HTTP integration, failure logs and unconditional server cleanup; 15-minute timeout |
| **Frontend CI** | Node.js 22, npm lockfile cache/install, ESLint, Prettier, frontend tests, UI-token/contrast checks and production build; 10-minute timeout                                                                                                                                              |

MySQL uses a disposable `hrm_ci` database and service-only credentials; its root account needs CREATE DATABASE
for random test fixtures. Backend startup waits for actual health 200/503 responses, not a fixed sleep.
Local checks can use environment-only configuration without `config.local.php` or `.env.local`.
The workflow does not change rulesets or deployment. #80 adds the cross-module journey to Backend CI.
The separate [Browser acceptance workflow](../.github/workflows/browser.yml) runs only by manual dispatch,
with PHP 8.2, Node 22, MySQL 8, locked dependencies, Chromium and all ten sequential browser runners.
It has read-only permissions and a 15-minute timeout. See [dispatch instructions](#pr-81-follow-up).
Interactive launchers, DevTools helpers outside the runners,
native zoom checks and real inbox checks remain separate. See [the run ledger](#final-acceptance).

## Browser verification

Run against Vite and a dedicated PHP/MySQL test database, using the real five [demo accounts](../README.md#demo-accounts).
The browser harnesses issue real API requests without response interception. A PowerShell setup example,
after setting your MySQL connection variables, is:

```powershell
$env:DB_NAME='hrm_login_test_'+[Guid]::NewGuid().ToString('N').Substring(0,12)
php tests/login-fixture.php create
New-Item -ItemType Directory -Force .local/browser-sessions | Out-Null
$sessions=(Resolve-Path .local/browser-sessions).Path
php -d "session.save_path=$sessions" -S 127.0.0.1:8012 -t final-api/web
```

Keep that backend running. In a second terminal, from the repository root:

```powershell
$env:VITE_API_BASE_URL='http://127.0.0.1:8012'
Set-Location final-frontend
npm run dev
```

Open the app and paste the named function definitions from these files into DevTools Console before calling
them. They are review harnesses, not app routes/modules or business data:

| Harness                                       | How to run / purpose                                                                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [login-browser.js](../tests/login-browser.js) | `await loginBrowserTest()`; validation, visibility/loading/focus, five real logins, safe storage and role destinations                                              |
| [home-browser.js](../tests/home-browser.js)   | `await homeBrowserTest()`; five accounts, header/tenant metadata, role menu, disabled links, authenticated login redirect, wrong-role block and real logout         |
| [browser-smoke.js](../tests/browser-smoke.js) | After login, open dev `/foundation`, then `await foundationSmokeTest()`; modal focus/trap/cancel/backdrop, field error, search/empty/reset, pagination and overflow |

The Home harness ends logged out; log in again before Foundation or offline checks.
Component integration checks can be imported explicitly through Vite in the Console:

```js
await (await import("/src/layouts/layouts.browser.test.js")).runLayoutTests();
await (
  await import("/src/layouts/workspace.browser.test.js")
).runWorkspaceComponentTests();
```

Run on desktop and mobile. Fixtures are never imported into the application bundle. Checks include role
menus/header, Admin without Profile, avatar 32px/fallback, AuthLayout slots and SVG decoding, form choices,
table loading, confirm waiting for caller, unavailable profiles/navigation, dropdown arrows/Home/End/Tab/Escape,
outside click, drawer open/close/navigation and restored focus.

For offline recovery, log in, enable DevTools Offline, then run `await homeOfflineBrowserTest()` from the
Home harness. It must preserve identity and show retry. Disable Offline and press **Thử lại** to restore Home.
Also verify refresh/direct URLs, anonymous access to `/foundation`, real logout, invalid/locked/resigned
sessions and tenant separation. Use only the dedicated fixture database for account-revocation scenarios;
revalidation can be triggered with `auth.initialize({force:true})` on the existing auth store.

Inspect 1440px desktop, 1024px laptop, 390px mobile and 320px narrow mobile. Check no body overflow, internal table
scroll only where intended, actual keyboard tab order, visible focus, skip link, drawer/modal Escape and
restoration, required/hint/disabled/readonly states, long Vietnamese names and avatar/preview behavior.
Foundation's connection button must reach PHP/MySQL. Normal flows should have no console errors;
intentional wrong credentials, revoked sessions and Offline will produce expected 401/403/network failures.
Do not replace missing business APIs with hardcoded data or fake authentication for review.

## Recorded verification

These are implementation-review records carried forward from the previous README and UI guidelines,
not new application test runs for the documentation refactor. Verified local runtime: PHP 8.2.12,
Node.js 22.17/npm 11.2 and MySQL 8.0.39; PHP 8.6/Node.js 26 remain unverified.

| Review             | Retained results                                                                                                                                                                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial foundation | PHP syntax/config/database constraints/hash, 5 API-client tests, 4 HTTP checks, lint/format/build, health 200, unavailable database 503 and Vue recovery; UI smoke and no body overflow at 320/768/1024/1440                                                                  |
| UI foundation      | 3 token/contrast tests, 20 desktop/21 mobile layout checks and 10 smoke assertions; production verification before Foundation became dev-only; unchanged backend/schema/seed/API client/dependencies                                                                          |
| Role workspaces    | 47 login/session, 4 HTTP, 27 frontend, 3 token tests plus locked install/lint/format/build/diff checks; 69 Home assertions for five accounts on desktop/mobile, 26 login assertions, 39/45 workspace checks, legacy layouts 20/21 and 10 Foundation smoke assertions per size |

Foundation review also covered 1440×900, 1024×768, 390×844, 320px, 720×450 reflow and 844×390 landscape;
internal table keyboard scrolling, first-tab skip link/main focus, drawer Escape/hash navigation, page-size
reset, avatar preview and AuthLayout were checked. Smoke checks target the open dialog and the 19-item
component catalog's pagination. The 720px case demonstrates reflow, not native browser 200%
zoom certification; no complete screen-reader or cross-browser audit was recorded. Faulty-image fixtures
were removed after checks; normal-state console was clean.

Workspace review additionally verified refresh for all five accounts, identical employee email across tenants,
session revocation from MySQL, offline/retry and real Vue → PHP → MySQL health 200. The old README recorded
local validation before that implementation was pushed; it does not establish a current remote CI result.
Future upload/business APIs still need their own tests as they are implemented.

Shared mail review (2026-12-14): PHP 8.2.12/MySQL 8.0.39; 79 mail assertions, 3 loopback SMTP tests,
49 database assertions, configuration check, 56 login/session/business integration tests, 4 HTTP checks,
58 frontend tests and 3 UI-token tests passed. All 30 application/test/example PHP files passed syntax checks;
Composer strict validation/install/audit, npm locked install/lint/format/build, actionlint 1.7.12 and
`git diff --check` passed. Inverting the TLS-mode validation guard caused the mail suite to fail as expected;
restoring it returned the suite to green. Login/session/business/health checks ran with SMTP unconfigured.
No external SMTP delivery or new GitHub Actions run was performed; an authorized mailbox and provider
credentials remain required for the manual smoke procedure above. No browser/UI changes were made.

No13 review (2026-12-14): 52 new PHP/MySQL HTTP tests, 56 existing auth/session/business tests,
79 mail assertions, 3 SMTP loopback tests, 49 DB assertions, configuration check, 4 HTTP and 3 UI-token tests,
and 77 frontend tests passed. PHP syntax (33 files), Composer validation/install/audit, ESLint, Prettier,
production build, actionlint and diff checks passed. A mutation removing the UPDATE token guard was caught
by the deterministic row-lock replacement test; the restored implementation passed the full suite.
Browser review used isolated fixtures: 23 invitation assertions at desktop and 26 reset assertions at mobile,
with real Login and persisted password/token checks. Hard refresh/deep link, loading under throttling,
Offline/retry for both preview and an uncertain POST, keyboard Tab/Space/Enter/focus and no horizontal overflow
at 320/390/768/1024/1440px were verified. Expected 404/401/Offline requests emitted their browser network
errors; normal rendering had no application exceptions. This is fixture-based verification, not real email
delivery, No9/No10 integration, a new remote Actions run or a complete assistive-technology audit.

PR #23 CI fix review (2026-12-14): reproduced the legacy observer failures/cascading fixtures on Ubuntu 24.04,
PHP 8.2.36, Node 22.24.0 and MySQL 8.0.46 using the same MySQL image digest as the failing Actions run.
The fixed suite retained all original 52 tests and added six cleanup fault cases: observation/readiness
timeout, assertion failure, HTTP rejection and early/unexpected child exit. Five consecutive Linux runs
passed **58/58 each**, with zero skips; Windows PHP 8.2.12/MySQL 8.0.39 also passed **58/58**.
The duplicate-token/Unicode cases passed independently with clean fixtures. Removing the UPDATE token
predicate in a disposable container failed only the replacement-race subtest (plus its parent); later tests
still passed, demonstrating both security coverage and cleanup isolation. The original model was restored.
Regression checks passed: 56 auth/session/business tests, 79 mail assertions, 3 SMTP loopback tests,
49 DB assertions, configuration check, 4 HTTP and 3 UI-token tests, 77 frontend tests, PHP syntax (33 files),
Composer validation/audit, ESLint, Prettier, production build and diff checks. Only tests and this guide changed.
The original [Backend CI run](https://github.com/duongkienvn/team_21_no_5/actions/runs/49199833987) remains failed;
the local fix has not been pushed or verified by a new remote Actions run.

### Existing review screenshots

| Surface       | Desktop                                        | Laptop                                    | Mobile / other                                                                           |
| ------------- | ---------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| Foundation    | [Desktop](ui/review/foundation-desktop.png)    | [Laptop](ui/review/foundation-laptop.png) | [Mobile](ui/review/foundation-mobile.png), [overview](ui/review/foundation-overview.png) |
| Login         | [Desktop](ui/review/login-desktop.png)         | [Laptop](ui/review/login-laptop.png)      | [Mobile](ui/review/login-mobile.png)                                                     |
| Admin Home    | [Desktop](ui/review/home-admin-desktop.png)    | —                                         | [Mobile](ui/review/home-admin-mobile.png)                                                |
| HR Home       | [Desktop](ui/review/home-hr-desktop.png)       | —                                         | [Mobile](ui/review/home-hr-mobile.png)                                                   |
| Employee Home | [Desktop](ui/review/home-employee-desktop.png) | —                                         | [Mobile](ui/review/home-employee-mobile.png)                                             |

Older T2 review images show the navigation at that milestone. See the [updated HR Home](ui/review/final-hr-home.png). The reference design uses the
kit's fictional names/active demo links. Kit screenshots are [references](ui/screen-specs.md), not delivered
business features; remaining visual decisions and limitations are in [UI guidelines](ui/ui-guidelines.md).

### Employee attendance history and Home (No14)

`tests/work-time.php` checks time, calendar and status boundaries with a fixed
clock input. The employee attendance HTTP suite starts two PHP workers and
creates a random `hrm_employee_attendance_test_*` database with two tenants.
It drops the database and clears its private session directory during cleanup.
Independent sessions race while a CLI fixture holds the employee lock, then
the tests verify the single check-in and the winning first or repeated checkout
in the database. A CLI-only injected clock checks grace, partial break overlap
and midnight, including a date change while resolving a checkout. The tests
also cover CSRF, authorization, spoofed IDs/time/IP, history, saved totals,
and employees whose HR account was locked or whose employment ended.

The frontend suite checks the shared store, clock cleanup, stale responses,
mutation recovery and history refresh. For browser review at desktop and
mobile widths, sign in as an employee, record check-in from Home and checkout
from today's controls in history. Return to Home and cancel, then confirm a
checkout update. Verify the new history and summary, then perform an update
with a past month open and verify the selection is preserved. If simulating a
lost POST response, verify from the fixture that the mutation was delivered
and that the UI reconciles with GET before another write. Use only a
disposable database when verifying these write flows.

### No11 and No16 integration

Run `node --test tests/employee-attendance-http.test.mjs` with the isolated
MySQL service and PHP environment above. CI already runs this suite. The
No11 fixture counts SELECTs on one connection and compares the 20-person
page with employee history. For Chromium, make Playwright available to Node
(e.g. NODE_PATH), install its Chromium, leave loopback ports 5196 and 8196
free and run `node tests/attendance-browser.mjs`. It creates a disposable
database and separate sessions and disables outbound SMTP.
The same suite exercises No11 edits with two sessions for the unique HR,
a concurrent employee punch, deletion under lock and a forced trigger failure.
The browser script checks Cancel, save, stale detail and lost connectivity.

No16 cases in this suite cover both calendars, a fixed leap-day clock,
overlap, annual reservations, rollback, simultaneous submissions, deletion
and settings changes. Run Composer install first. The CLI fixture injects
a controlled transport and checks commit visibility, recipient and escaping.
HTTP workers disable SMTP. The browser run also exercises Foundation and
Home, employee history after HR edits, confirmation and revision, mail
warnings, pending counts, revoked sessions and a lost create response.
Use PHP 8.2 with Argon2id for the separate registration and password suites.

### HR leave review (No12)

Run the existing CI entry point `node --test tests/employee-attendance-http.test.mjs`
on MySQL 8.0 after Composer install. The fixture creates a random database,
uses separate PHP sessions and drops it during cleanup. Tests exercise scoped
filters, pagination, annual reservations and historical records. Two workers
wait on a held employee row for duplicate and opposing decisions and concurrent
creation. The fixture also changes entitlement or employment under lock to
simulate No10 until #54 is available. A failing trigger checks rollback.
Worker logs count attempts with SMTP disabled. A separate injected transport
checks the committed row, recipient, escaping, failures and unknown delivery.

Run `node tests/attendance-browser.mjs` using the Chromium setup above for
1440px and 390px checks. It drives employee creation through HR decisions,
lost replies, stale lists, quota warnings, session revocation and the same half-day symbol in No11 and No14. Run
`npm test` in final-frontend for route protection. External inbox verification
requires an authorized test recipient and SMTP settings outside CI. Never
send to the fixture addresses.

### Member C T5

Run `node --test tests/employee-attendance-http.test.mjs` against a dedicated
MariaDB/MySQL server with test database privileges. Run `node tests/attendance-browser.mjs`
with Playwright and Chromium available (ports 5196 and 8196). Both create and
drop random fixture databases. For No15 (#71), log in as an employee, create a
half-day request, open Đơn nghỉ của tôi, switch years quickly and refresh.
Check reserved days, history, empty state and the link back to creation.

For #72 cancel a pending request, then an approved future request. Check
the new balance, audit fields and HR review. Try again and test a request
starting today. The fixture captures mail after commit, simulates a lost commit
acknowledgement and exercises concurrent cancellation and review. Chromium
tests Escape, double confirmation and loss of the HTTP response. No live inbox.

For #73 filter the grid as HR and press Enter on an editable day. Escape
returns focus to the cell. Save a valid change, verify totals and reopen in
a second tab to exercise stale versions. The browser suite also checks page
two, a double click, a lost response after a write, malformed JSON envelopes,
session expiry, mobile layout and CSS zoom at 200% on desktop.

For #74 start on page two, change a draft filter without submitting, then
select **Xuất CSV**. Compare every page of the applied grid with the file.
Submit a filter matching nobody and verify a header-only file. Expire the
HR session and check that the app redirects without downloading JSON.
The HTTP test compares day symbols and totals, including 28–31 day months,
and commits an independent change between batches to check snapshot isolation.

Local verification on 2026-12-30 used PHP 8.2 with Argon2id, MySQL 8.0
and the locked PHPMailer 7.5.2 in an isolated CI copy. The 9 PHP checks
in the workflow and syntax checks on 111 files passed. Running
`node --test --test-reporter=spec --test-concurrency=3 tests/*.test.mjs`
passed 603/603 including the UI token tests. The final attendance HTTP
rerun passed 22/22. Chromium passed at 1440px and 390px. LibreOffice
headless imported 23 rows by 38 columns for the February 2024 fixture.
Frontend tests passed 245/245 on Node 22. Lint, format, build and Composer
validate/audit passed with the locked dependencies.

MariaDB 10.4 lacks the MySQL 8 performance_schema tables used by other
race tests. Some XAMPP PHP builds also lack Argon2id. The No12 lock test
allows the HTTP client 9 seconds to observe the database's 5-second lock
timeout before the fixture's 10-second deadline. It still requires 409,
an unchanged pending request and zero mail attempts.
