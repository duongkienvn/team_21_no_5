# Team 21 · No5 HRM

Nền tảng đồ án HRM SaaS nhiều công ty. **Phase 0** có health-check, schema/seed; **Phase 0.1** áp dụng UI Foundation Quiet Workspace. **Issue #2** bổ sung đăng nhập chung Admin/HR/Nhân viên qua PHP Session và MySQL thật; chưa có CRUD nghiệp vụ.

PHP thuần + PDO/MySQL; Vue 3.5, JavaScript, Vite, Vue Router, Pinia, Tailwind CSS 4 và Fetch. Không cần Composer ở Phase 0.

## Môi trường

| Thành phần | Bản mốc trong tài liệu | Đã kiểm thử trên máy |
|---|---|---|
| PHP | 8.6.0 / 8.6.x | 8.2.12, `pdo_mysql`, `mbstring`, `session`, `fileinfo` |
| Node.js | 26.14.0 / 26.x LTS | 22.17.0 |
| npm | Không chỉ định | 11.2.0 |
| Vue | 3.5.47 / 3.5.x | 3.5.47 |
| MySQL | Không chỉ định | 8.0.39 |

PHP/Node bản mốc chưa có trên máy; chưa xác nhận chạy đúng hai bản mốc này. Source hiện chạy với PHP ≥8.2; tooling frontend cần Node `^20.19.0`, `^22.13.0` hoặc ≥24. Dùng `npm ci` để giữ đúng lockfile. Thư mục XAMPP có PHP nhưng không nằm trong PATH thì thay `php` bằng đường dẫn tới `php.exe`.

## Database và backend

1. Tạo **database mới, trống** tên `hrm`, InnoDB/utf8mb4. Schema không chọn DB và không xóa dữ liệu cũ. Không import vào database đang dùng; seed chỉ chạy một lần.
2. Trong MySQL client, tạo DB và import bằng đường dẫn tuyệt đối của checkout (dùng `/` trên Windows):

   ```sql
   CREATE DATABASE hrm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   USE hrm;
   SOURCE D:/path/to/team_21_no_5/database/schema.sql;
   SOURCE D:/path/to/team_21_no_5/database/seed.sql;
   ```

3. Copy `final-api/config.example.php` thành `final-api/config.local.php`, sửa kết nối. Có thể dùng biến môi trường `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` thay thế; env ưu tiên hơn local file. Không tự nạp `.env` PHP. DB mặc định `hrm`; timezone PHP/MySQL session `Asia/Ho_Chi_Minh` / `+07:00`.
4. Từ **gốc repository**:

   ```sh
   php -S 127.0.0.1:8000 -t final-api/web
   ```

5. Kiểm tra `http://127.0.0.1:8000/index.php?route=health`: 200 khi PHP/DB kết nối, 503 nếu DB không khả dụng. JSON giữ starter `{success,code,message,data,errors}`. Có thêm `POST index.php?route=login`; các route khác 404, chưa public API announcement mẫu.

Document root luôn là `final-api/web`, kể cả Apache/Nginx; không chạy server ở gốc repo hay `final-api`. Bốn file starter `api.php`, hai controller và model announcement giữ nguyên; `db.php` chỉ đổi cấu hình kết nối và timezone. Không tạo bảng announcements vì No5 chỉ có 9 bảng.

`CORS_ORIGINS` là danh sách origin cụ thể, ngăn bằng dấu phẩy, mặc định localhost/127.0.0.1:5173, có credentials. Dùng nhất quán `127.0.0.1` hoặc `localhost` cho cả hai server để cookie SameSite hoạt động. Production đặt origin thật, HTTPS và `SESSION_SECURE=true`; session strict/only-cookie/HttpOnly/SameSite=Lax. Issue #3 sẽ bổ sung CSRF và kiểm tra quyền dùng chung.

## Frontend

```sh
cd final-frontend
npm ci
```

Copy `.env.example` thành `.env.local`, đặt `VITE_API_BASE_URL=http://127.0.0.1:8000`, rồi:

```sh
npm run dev
```

Mở `http://127.0.0.1:5173`. Nút **Kiểm tra kết nối** gọi PHP và MySQL thật. Khu thử component chỉ là kiểm tra giao diện, không giả lập dữ liệu nhân sự. Alias `@` trỏ `src`; tokens ở `src/assets/tokens.css`. API client có JSON/FormData/credentials, lỗi status/validation/network và hook cho session/CSRF ở phase sau; không tự retry thao tác ghi.

UI: [Quiet Workspace + audit 11 component](docs/ui/ui-guidelines.md), [đặc tả màn hình và 6 ảnh tham chiếu](docs/ui/screen-specs.md), [tokens gốc](docs/ui/design-tokens.json). Tokens runtime ở `src/assets/tokens.css`, map Tailwind 4 qua `main.css`; CSS tách primitives/layout/showcase. AppLayout nhận session/menu từ phase authentication; AuthLayout chỉ cung cấp slot. [Ảnh Foundation desktop](docs/ui/review/foundation-desktop.png), [laptop](docs/ui/review/foundation-laptop.png), [mobile](docs/ui/review/foundation-mobile.png).

## Dữ liệu và tài khoản demo

Mật khẩu demo chung: **`Demo@123`** (DB chỉ lưu bcrypt; tài khoản chưa đặt password để NULL). Đăng nhập tại `http://127.0.0.1:5173/login`.

| Vai trò | Mã công ty | Login ID / email |
|---|---|---|
| Admin | bỏ trống | `admin` |
| HR TechNova | bỏ trống | `hr@technova.test` |
| HR CodeWave | bỏ trống | `hr@codewave.test` |
| NV TechNova | `technova` | `employee01@example.test` |
| NV CodeWave | `codewave` | `employee01@example.test` |

Seed: 1 Admin, 2 HR hoạt động, 2 công ty, 8 phòng, 40 NV, 11 skills, 80 liên kết kỹ năng, **1.608 công tháng 10–11/2026**, 16 đơn đủ 4 trạng thái/4 loại, nửa ngày. Mỗi công ty có `NV0019` đã nghỉ, `NV0020` chưa đặt password và vào làm 01/12; công dừng đúng ngày nghỉ, không công khi nghỉ cả ngày đã duyệt. Tất cả dữ liệu là giả, ngày cố định để đối chiếu được.

TechNova: 08:30–17:30, nghỉ12:00–13:00, T2–T6. CodeWave: 09:00–18:00, nghỉ12:30–13:15, T3–T7. Ngày nghỉ/nửa ngày được phản ánh trong seed. Công ngày thường đủ giờ là 480/495 phút tương ứng; muộn tính từ đầu ca khi vượt grace5 phút. Nửa ngày nghỉ vẫn có thể ghi muộn/sớm theo công thức công gốc, ưu tiên ký hiệu phép khi hiển thị. Có công thiếu check-out và HR sửa.

Điều chỉnh kỹ thuật duy nhất ở cột từ Phase 0: thêm `admins.last_login` nullable vì luồng login yêu cầu. Issue #2 giữ bcrypt hiện tại cho Admin và dùng `password_verify`, vì starter không cung cấp thuật toán cũ; không đoán hoặc chuyển đổi hash cũ. Composite FK chặn tham chiếu chéo tenant; RESTRICT giữ lịch sử, chỉ `employee_skills` cascade khi xóa NV hợp lệ.

## Đăng nhập và contract bàn giao Issue #3

`POST /index.php?route=login`, JSON `{ "company_code": "", "username": "admin", "password": "Demo@123" }`. Mã công ty tùy chọn, tối đa 20 ký tự; username bắt buộc tối thiểu 4, password bắt buộc tối thiểu 6. Có mã công ty chỉ thử nhân viên trong tenant đó, yêu cầu NV đang làm/đã đặt password và HR hoạt động. Bỏ trống mã: tìm HR trước; chỉ thử Admin khi không tìm thấy HR, không fallback khi HR sai password hoặc trạng thái.

Thành công 200: envelope starter, `data: { identity, company }`. `company` là `null` với Admin, hoặc `{id, code, name}` từ DB với HR/NV. Session ID được tái sinh; chỉ một trong ba khóa dưới đây tồn tại, `identity` trả về đúng cấu trúc khóa đó. Không trả password/hash/token/session ID trong JSON.

| Khóa PHP Session | Identity |
|---|---|
| `admin` | `id, login_id, role: admin, logged_in_at` |
| `user` | `id, company_id, email, name, avatar, role: hr, logged_in_at` |
| `employee` | `id, company_id, code, name, role: employee, logged_in_at` |

`logged_in_at` và DB `last_login` cùng mốc `Y-m-d H:i:s`, timezone +07:00. Lỗi: 422 validation (`errors` theo tên trường), 401 sai thông tin/nhân viên không hợp lệ, 403 HR chưa kích hoạt/bị khóa sau khi xác minh password, 405 sai method; JSON lỗi không tạo ngữ cảnh xác thực mới. Các lỗi xác thực employee dùng chung thông báo để không lộ tình trạng tenant/tài khoản.

Pinia chỉ giữ identity/company trong bộ nhớ; password chỉ tồn tại trong form/request và bị xóa sau lần gửi, không lưu credential hoặc session ID vào browser storage. `/login/result/:role` chỉ hiển thị kết quả thật vừa nhận; reload quay lại login. Foundation vẫn ở `/`. Khôi phục session, logout, revalidate trạng thái, authorization/tenant helpers và CSRF thuộc Issue #3; Home/navigation đầy đủ thuộc Issue #4. Đăng ký/quên password hiển thị chưa khả dụng (T4), chưa nối nghiệp vụ.

Ảnh review login: [desktop 1440](docs/ui/review/login-desktop.png), [laptop 1024](docs/ui/review/login-laptop.png), [mobile 390](docs/ui/review/login-mobile.png).

## Kiểm tra

Workflow [CI](.github/workflows/ci.yml) chạy hai job song song **Backend CI** và **Frontend CI** trên Ubuntu 24.04 khi PR (kể cả Draft) vào `main`, push `main` hoặc chạy thủ công. Hai tên job này là status checks dự kiến cho ruleset; workflow không lọc đường dẫn. Run cũ của cùng PR/ref được hủy khi có run mới. Chưa cấu hình ruleset hoặc deployment.

Backend dùng PHP 8.2 (`pdo_mysql`, `mbstring`, `session`, `fileinfo`), Node 22 cho HTTP tests và MySQL 8.0 service riêng. Credentials `ci-only-password` chỉ dành cho service dùng một lần; root cần tạo các DB test ngẫu nhiên. Workflow chờ query MySQL thành công, tạo `hrm_ci`, import schema/seed, chạy syntax/config/database/login tests, rồi chạy HTTP tests với hai PHP server: health 200 ở8000 và DB unavailable503 ở8001. Có timeout, log khi lỗi và cleanup server luôn chạy. Frontend dùng Node 22, npm cache theo lockfile, `npm ci`, lint, format check, `npm test`, token/contrast tests và build; không tự sửa lỗi. Browser checks vẫn chạy thủ công.

Để chạy các checks tương ứng ở local, dùng các lệnh dưới đây và đặt `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` trỏ **database kiểm thử riêng**; tài khoản MySQL cần quyền CREATE DATABASE. Tạo DB trống/import schema và seed như hướng dẫn backend. Không cần `config.local.php`/`.env.local` khi đã cung cấp env. `PHP_BIN` chọn PHP executable cho login tests; `API_TEST_URL`/`API_DOWN_TEST_URL` chọn hai server cho HTTP tests. Trong Bash có thể kiểm tra syntax bằng `find final-api tests -type f -name '*.php' -print0 | xargs -0 -r -n 1 php -l`. CI chỉ được xác nhận chạy remote sau khi workflow được push và GitHub Actions thực thi.

Từ gốc repo:

```sh
php tests/config.php
php tests/database.php
```

Test DB dùng cấu hình local/env để kết nối server và **tạo database mới tên ngẫu nhiên `hrm_phase0_test_*`**, cần quyền CREATE DATABASE. Không import vào DB đã có, không tự xóa database kiểm thử; in tên để kiểm tra thủ công. Test import, số lượng, bcrypt, UNIQUE/FK, tenant, lịch sử và tính phút seed. Chạy PHP syntax check toàn bộ `.php` bằng `php -l`.

Trong `final-frontend`:

```sh
npm test
npm run lint
npm run format:check
npm run build
```

HTTP integration: chạy backend bình thường ở8000, một backend riêng ở8001 với env `DB_PORT` trỏ cổng không có MySQL (ví dụ1), rồi từ gốc repo chạy `node --test tests/api-http.test.mjs`. Test không ghi DB; kiểm tra200/503, JSON, CORS/preflight/credentials,405/404 và file private. Có thể đổi `API_TEST_URL` / `API_DOWN_TEST_URL`. Không đổi cấu hình server8000 để mô phỏng lỗi.

Login integration: `node --test tests/login-http.test.mjs` (đặt `PHP_BIN` nếu PHP ngoài PATH). Test tự tạo DB `hrm_login_test_*`, session directory riêng và PHP server trên cổng trống; không sửa DB demo, không tự xóa DB kiểm thử. Bao phủ cả 3 vai trò/2 tenant, trạng thái, collision HR/Admin, validation, session regeneration/identity và `last_login`. `tests/login-fixture.php` chỉ chạy CLI và chỉ cho phép tên DB kiểm thử. Browser: với Vite dev trỏ backend dùng DB login test riêng, chạy hàm `loginBrowserTest` trong `tests/login-browser.js`; test gọi PHP thật và xác minh 5 tài khoản, lỗi/loading/focus/visibility và đích đến theo role.

UI smoke: trên trang Foundation, dán hàm trong `tests/browser-smoke.js` vào DevTools Console rồi chạy `await foundationSmokeTest()`. Kiểm tra focus modal (Tab/Shift+Tab/cancel/backdrop), input lỗi, tìm kiếm/empty, phân trang và tràn ngang; không cần thêm test framework.

Phase 0.1: từ gốc repo chạy `node --test tests/ui-tokens.test.mjs` để đối chiếu toàn bộ token/contrast. Với Vite dev đang chạy, trong Console chạy `await (await import('/src/layouts/layouts.browser.test.js')).runLayoutTests()` để kiểm tra role menu/header, form choices, ảnh fallback, loading và confirm. Fixture chỉ tồn tại trong file test, không được import vào app hoặc build. Kết quả và sai khác với kit được ghi tại [UI guidelines](docs/ui/ui-guidelines.md#9-kiểm-chứng-phase-01).

Đã kiểm chứng: PHP syntax/config, import MySQL thật/constraints/hash, 5 API client tests, 4 HTTP integration tests, lint/format/build, health200 và lỗi DB503/phục hồi qua Vue. UI smoke pass; đã xem desktop1440/mobile390 và đo không tràn ở320/768/1024/1440, console sạch sau phục hồi. Runtime PHP8.6/Node26 chưa được kiểm chứng. Quyền nghiệp vụ/session/CSRF/mail/upload kiểm thử ở phase tương ứng.

[Phân công chi tiết A/B/C và checklist T2/T4/T5](docs/assignments.md) · [Đặc tả No5](docs/specifications/No5_quan_ly_nhan_su_hrm.md) · [Yêu cầu chung](docs/specifications/assigne_list.md)
