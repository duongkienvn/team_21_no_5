# Team 21 · No5 HRM

Nền tảng đồ án HRM SaaS nhiều công ty. **Phase 0** có health-check, schema/seed; **Phase 0.1** áp dụng UI Foundation Quiet Workspace. **Issue #2/#3** có login chung, session/CSRF, logout và authorization/tenant helpers qua PHP Session/MySQL thật; chưa có CRUD nghiệp vụ.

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

5. Kiểm tra `http://127.0.0.1:8000/index.php?route=health`: 200 khi PHP/DB kết nối, 503 nếu DB không khả dụng. JSON giữ starter `{success,code,message,data,errors}`. Auth allowlist gồm `POST login`, `GET session`, `POST logout` qua `index.php?route=...`; các route khác 404, chưa public API announcement mẫu.

Document root luôn là `final-api/web`, kể cả Apache/Nginx; không chạy server ở gốc repo hay `final-api`. Bốn file starter `api.php`, hai controller và model announcement giữ nguyên; `db.php` chỉ đổi cấu hình kết nối và timezone. Không tạo bảng announcements vì No5 chỉ có 9 bảng.

`CORS_ORIGINS` là danh sách origin cụ thể, ngăn bằng dấu phẩy, mặc định localhost/127.0.0.1:5173, có credentials. Dùng nhất quán `127.0.0.1` hoặc `localhost` cho cả hai server để cookie SameSite hoạt động. Production đặt origin thật, HTTPS và `SESSION_SECURE=true`; session strict/only-cookie/HttpOnly/SameSite=Lax. CSRF token độc lập với CORS/SameSite, gửi bằng `X-CSRF-Token`.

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

## Auth contract dùng chung — Issue #2/#3

Trước login gọi `GET /index.php?route=session` với credentials để lấy cookie HttpOnly và `data.csrf_token`. Sau đó `POST /index.php?route=login`, header `X-CSRF-Token`, JSON `{ "company_code": "", "username": "admin", "password": "Demo@123" }`. Mã công ty tùy chọn, tối đa 20 ký tự; username bắt buộc tối thiểu 4, password bắt buộc tối thiểu 6. Có mã công ty chỉ thử nhân viên trong tenant đó, yêu cầu NV đang làm/đã đặt password và HR hoạt động. Bỏ trống mã: tìm HR trước; chỉ thử Admin khi không tìm thấy HR, không fallback khi HR sai password hoặc trạng thái.

Login thành công và GET session đều trả envelope starter với `data: { authenticated, role, identity, company, display_name, avatar, employee_code, logged_in_at, csrf_token }`. `company` là `null` với Admin, hoặc `{id, code, name}` từ DB với HR/NV. Metadata tên/avatar/mã NV lấy từ DB; `avatar` là tên file hoặc null, không tự ghép URL vào SQL. Identity giữ cấu trúc Issue #2 dưới đây; NV có avatar ở metadata ngoài identity. Không trả password/hash, activation/reset/password token hoặc session ID. CSRF token là token duy nhất được trả, chỉ giữ trong bộ nhớ frontend.

| Khóa PHP Session | Identity |
|---|---|
| `admin` | `id, login_id, role: admin, logged_in_at` |
| `user` | `id, company_id, email, name, avatar, role: hr, logged_in_at` |
| `employee` | `id, company_id, code, name, role: employee, logged_in_at` |

`logged_in_at` và DB `last_login` cùng mốc `Y-m-d H:i:s`, timezone +07:00. Mỗi browser giữ thời điểm login riêng, không thay bằng `last_login` của browser khác. Login tái sinh session ID, xóa toàn bộ pre-session/context cũ và tạo CSRF token mới từ `random_bytes(32)`. Token ổn định trong phiên, kiểm tra bằng `hash_equals`; không nhận token qua query/body hoặc ghi vào logs. GET session chưa đăng nhập trả 200, `authenticated:false`, identity/company/metadata null và token của pre-session để chống login CSRF. Đây là bootstrap công khai, không cấp quyền nghiệp vụ. Session hợp lệ từ Issue #2 có thể nhận token khi restore; session sai cấu trúc/nhiều role bị hủy.

`POST /index.php?route=logout`, header `X-CSRF-Token`, JSON `{}`: revalidate và kiểm tra CSRF trước khi xóa context/token, hủy session file và expire cookie cùng policy; 200 với `data:null`. Chỉ phiên hiện tại bị hủy; cookie/token cũ không cấp lại quyền. Health/preflight không mở hoặc đọc session.

| HTTP / `errors.auth` | Frontend xử lý |
|---|---|
| 403 `unauthenticated` | API bảo vệ chưa có tài khoản; về login |
| 403 `invalid_session` | Context sai, account mất/khóa/nghỉ hoặc tenant không hợp lệ; hủy phiên, về login |
| 403 `forbidden` | Đúng phiên nhưng sai role; giữ identity, hiển thị thiếu quyền; role guard đưa về login theo No1 |
| 403 `csrf` | Thiếu/sai/token phiên khác; giữ identity, refresh token trước lần thử lại, không tự retry thao tác ghi |
| 401 / 403 lỗi login | Giữ thông báo Issue #2; sai credentials không tạo ngữ cảnh mới, không xóa phiên đang có |
| 422 / 405 / 404 | Validation theo field / sai method / resource không tồn tại hoặc ngoài tenant |
| Network / 5xx | Hiển thị lỗi và cho retry; giữ identity gần nhất, không coi là logout |

Nhân viên sai công ty/email/password/trạng thái vẫn dùng một thông báo chung. JSON lỗi giữ `{success:false,code,message,data:null,errors}`.

### PHP helpers cho B/C

Mọi endpoint đi qua allowlist và policy trong `final-api/web/index.php`. Include `app/common/auth.php`; không tự gọi session hoặc đọc actor/tenant từ request. Helpers có tham số PDO tùy chọn để dùng cùng connection/transaction; mặc định `db()`.

| Helper | Kết quả / lỗi |
|---|---|
| `auth_start(): void` | Mở session với cookie policy hiện có |
| `auth_current(?PDO): ?array` | `{identity,company,avatar}` đã đọc lại DB; null nếu anonymous; invalid thì hủy và ném 403 |
| `auth_is_authenticated(?PDO): bool` | Kiểm tra account bằng revalidation; invalid vẫn ném 403 |
| `require_auth(?PDO): array` | Yêu cầu account hợp lệ, tự kiểm tra CSRF khi method thay đổi trạng thái |
| `require_role(string\|array, ?PDO): array` | Như trên và role phải thuộc allowlist; sai role403 |
| `auth_company_id(?PDO): int` | Tenant đã xác minh của HR/NV; Admin403 |
| `auth_employee_id(?PDO): int` | ID chính NV; HR/Admin403 |
| `auth_require_csrf(): void` | Kiểm tra header với token phiên; login gọi trực tiếp, API bảo vệ được `require_auth/role` gọi tự động |
| `auth_csrf_token(): string` | Sinh/lấy nonce của session; chỉ auth controller dùng để bootstrap/trả metadata |
| `auth_destroy(): void` | Xóa phiên/cookie hiện tại; chỉ gọi sau kiểm tra quyền/CSRF phù hợp |

Mỗi lần gọi helper bảo vệ đều đọc lại account từ DB: Admin active, HR status1, NV status1/đã đặt password/HR cùng công ty status1. Không cache trạng thái account giữa các request. DB lỗi không hủy một session đang hợp lệ. `auth_login`, `auth_payload`, validator và cookie configurator là phần nội bộ của auth controller; không gọi với dữ liệu client.

Ví dụ endpoint **chỉ HR**, nhận resource ID làm mục tiêu nhưng không nhận tenant làm quyền:

```php
require_method(['GET']);
require_role('hr');
$query = db()->prepare('SELECT id, name FROM employees WHERE company_id=:cid AND id=:id');
$query->execute(['cid' => auth_company_id(), 'id' => $requestedId]);
$employee = $query->fetch();
if (!$employee) { throw new ApiException(404, 'Not found.'); }
```

Với endpoint **chỉ NV**, luôn scope theo cả tenant và chính NV:

```php
require_method(['GET']);
require_role('employee');
$query = db()->prepare('SELECT id, name FROM employees WHERE company_id=:cid AND id=:eid');
$query->execute(['cid' => auth_company_id(), 'eid' => auth_employee_id()]);
```

POST/PUT/PATCH/DELETE: gọi `require_method` rồi `require_role` trước validation/model/write; helper tự kiểm tra CSRF. Scope SELECT/UPDATE/DELETE, cả JOIN và ownership bằng `:cid`/`:eid` từ helpers; resource ngoài tenant trả404, không suy ra quyền từ composite FK. Admin chỉ gọi nghiệp vụ tài khoản công ty với `require_role('admin')`, không được dùng tenant helper để xem HR/NV. Các ví dụ trên là contract để B/C tích hợp, chưa tạo endpoint nghiệp vụ.

### Vue store và guard

`main.js` nối một lần `auth.connect()` vào API client hiện có. Dùng `useAuthStore()` và `api` từ `src/services/api.js`: `await auth.initialize()` (dedup/memoize), `auth.initialize({force:true})` để revalidate, `auth.login(credentials)`, `auth.logout()`. State: identity/company/avatar/CSRF trong bộ nhớ, initialized/initializing/loading; getters authenticated/role/status. Password chỉ ở form/request và bị xóa sau gửi; không dùng localStorage/sessionStorage. API tự gửi credentials và CSRF cho request ghi; lỗi invalid session xóa auth state, 403 forbidden và network/5xx không xóa. Request cũ không ghi đè phiên mới hoặc phục hồi identity sau logout.

Route nghiệp vụ đăng ký `meta: {requiresAuth:true, roles:['hr']}` hoặc `roles:['employee']`/`['admin']`; bỏ `roles` khi mọi tài khoản được phép. Guard chờ restore trước khi điều hướng; chưa login về `/login?redirect=...`, sai role về login với reason `forbidden`; network/5xx tới `/auth/unavailable` có retry. Return path chỉ nhận đường dẫn nội bộ. Route kiểm chứng hiện tại `/login/result/:role` dùng thêm `roleParam:'role'`, restore được khi refresh, có kiểm tra phiên/logout thật; chưa phải Home.

B/C gọi `await api.post('route-cua-minh', form)` hoặc `api.put/delete` sau guard; bắt `ApiError` để hiện validation/forbidden/network bằng component sẵn có. Header Issue #4 lấy tên từ identity.name/login_id, avatar từ `auth.avatar`, mã NV từ identity.code, company từ auth.company và thời gian từ identity.logged_in_at. Foundation vẫn ở `/`; Home/sidebar/navigation do Issue #4 tích hợp. Đăng ký/quên password chưa khả dụng (T4).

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

Session/authorization: `node --test tests/session-http.test.mjs`. Test tạo DB/session/server riêng, kiểm tra restore/logout, metadata, malformed/multiple contexts, CSRF lifecycle, role matrix, khóa/xóa/nghỉ việc, ảnh hưởng theo tenant và DB lỗi. Role/tenant SQL được thử qua CLI-only fixture gọi chính helpers, không cài test endpoint/bypass vào app. CI chạy cả hai HTTP auth suites; `npm test` cũng chạy session store và router guard tests. Các business API của B/C cần bổ sung ca ID chéo tenant khi được triển khai.

UI smoke: trên trang Foundation, dán hàm trong `tests/browser-smoke.js` vào DevTools Console rồi chạy `await foundationSmokeTest()`. Kiểm tra focus modal (Tab/Shift+Tab/cancel/backdrop), input lỗi, tìm kiếm/empty, phân trang và tràn ngang; không cần thêm test framework.

Phase 0.1: từ gốc repo chạy `node --test tests/ui-tokens.test.mjs` để đối chiếu toàn bộ token/contrast. Với Vite dev đang chạy, trong Console chạy `await (await import('/src/layouts/layouts.browser.test.js')).runLayoutTests()` để kiểm tra role menu/header, form choices, ảnh fallback, loading và confirm. Fixture chỉ tồn tại trong file test, không được import vào app hoặc build. Kết quả và sai khác với kit được ghi tại [UI guidelines](docs/ui/ui-guidelines.md#9-kiểm-chứng-phase-01).

Đã kiểm chứng: PHP syntax/config, import MySQL thật/constraints/hash, 5 API client tests, 4 HTTP integration tests, lint/format/build, health200 và lỗi DB503/phục hồi qua Vue. UI smoke pass; đã xem desktop1440/mobile390 và đo không tràn ở320/768/1024/1440, console sạch sau phục hồi. Runtime PHP8.6/Node26 chưa được kiểm chứng. Quyền nghiệp vụ/session/CSRF/mail/upload kiểm thử ở phase tương ứng.

[Phân công chi tiết A/B/C và checklist T2/T4/T5](docs/assignments.md) · [Đặc tả No5](docs/specifications/No5_quan_ly_nhan_su_hrm.md) · [Yêu cầu chung](docs/specifications/assigne_list.md)
