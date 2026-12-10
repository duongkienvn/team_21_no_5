# No5 — Quản lý nhân sự (HRM)

> Đặc tả chức năng đề No5, sinh bởi `tools/no5_hrm.py`. Đề cũ *Quản lý sự kiện* khó hình dung với sinh viên nên đã đổi sang **HRM theo mô hình SaaS** cho công ty IT. Mỗi mục `##` là một màn hình; tên màn hình có tiền tố **[Admin]** / **[HR]** / **[NV]** theo quyền được vào.
> Bản giao diện (màu sắc, bố cục màn hình): [No5_quan_ly_nhan_su_hrm.html](No5_quan_ly_nhan_su_hrm.html).

## folder

**QUẢN LÝ NHÂN SỰ (HRM)**

Đặc tả chức năng: giao diện, điều kiện kiểm tra, thao tác và ánh xạ dữ liệu.

**Mô hình SaaS:** một hệ thống dùng chung cho nhiều công ty IT. Mỗi công ty là một **tenant**: tự đăng ký, có dữ liệu riêng (phòng ban, nhân viên, chấm công, nghỉ phép), công ty này không thấy dữ liệu công ty khác. Mọi bảng nghiệp vụ có `company_id`.

Ba loại tài khoản:

| Vai trò | Bảng | Đăng nhập bằng | Được làm |
|---|---|---|---|
| **Admin** (quản trị hệ thống) | admins (tạo sẵn trong DB) | login_id | Chỉ quản lý tài khoản công ty (khóa / mở khóa / xóa / reset mật khẩu HR). Không xem dữ liệu nhân sự của công ty |
| **HR** (tài khoản quản trị của 1 công ty) | users + companies | email | Tự đăng ký công ty, kích hoạt qua email; cấu hình công ty, quản lý phòng ban, nhân viên, xem bảng công, duyệt nghỉ phép |
| **Nhân viên (NV)** | employees | **Mã công ty** + email | Không tự đăng ký: HR tạo, hệ thống gửi email mời đặt mật khẩu. Tự chấm công, xem công của mình, xin nghỉ phép, xem hồ sơ |

**Quy tắc phân quyền SaaS (áp dụng cho mọi màn hình / API):**

1. Quyền kiểm tra **phía server** ở đầu mỗi trang / API; ẩn menu chỉ là giao diện.
2. `company_id` và `employee_id` luôn lấy từ **session**, không bao giờ nhận từ form / URL / JSON gửi lên.
3. Đọc / sửa / xóa theo ID luôn kèm `AND company_id = :cid` (HR) hoặc `AND employee_id = :eid` (NV). ID của công ty khác / nhân viên khác → xử lý như không tồn tại (chống IDOR).
4. Khóa tài khoản HR = khóa cả công ty: nhân viên của công ty đó cũng không đăng nhập được. Nhân viên Đã nghỉ việc không đăng nhập được.
5. Mỗi request đọc lại trạng thái tài khoản từ DB (không tin session cũ).

Luồng nhập liệu nhiều bước: NHẬP THÔNG TIN → XÁC NHẬN THÔNG TIN → HOÀN TẤT. Chấm công, duyệt đơn, sửa công: thao tác trực tiếp / popup, không qua bước xác nhận.

**Danh mục nội dung:**

- DB — Cấu trúc dữ liệu và các điểm cần xác nhận
- No1.Login + Home
- No2.[Admin] Quản lý user (tài khoản công ty) > tìm kiếm
- No3.[HR] Đăng ký
- No4.[HR] Kích hoạt email
- No5.[HR] Hồ sơ
- No6.[HR] Công ty > Cấu hình
- No7.[HR] Phòng ban
- No8.[HR] Nhân viên > tìm kiếm
- No9.[HR] Nhân viên > Đăng ký
- No10.[HR] Nhân viên > Sửa
- No11.[HR] Chấm công > Bảng công tháng
- No12.[HR] Nghỉ phép > Duyệt đơn
- No13.[NV] Đặt mật khẩu
- No14.[NV] Chấm công
- No15.[NV] Nghỉ phép > Đơn của tôi
- No16.[NV] Nghỉ phép > Tạo đơn
- No17.[NV] Hồ sơ của tôi
- BATCH — Xóa user chưa kích hoạt (cron)

## DB

### CẤU TRÚC DỮ LIỆU — QUẢN LÝ NHÂN SỰ (HRM)

#### admins

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | login_id | varchar(20) |  |  | o |  |
| 3 | password | varchar(64) |  |  |  |  |
| 4 | actived_flag | int(1) | 1 |  |  | 0: Chưa kích hoạt; 1: Đã kích hoạt |
| 5 | reset_password_token | varchar(100) |  |  |  |  |
| 6 | updated | datetime |  |  |  |  |
| 7 | created | datetime |  |  |  |  |

#### companies

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | code | varchar(20) |  |  | o | Mã công ty (chữ thường, số, -); nhân viên nhập khi đăng nhập |
| 3 | name | varchar(100) |  |  |  | Tên công ty |
| 4 | work_start | time | 08:30 |  |  | Giờ bắt đầu làm |
| 5 | work_end | time | 17:30 |  |  | Giờ kết thúc |
| 6 | break_start | time | 12:00 |  |  | Nghỉ trưa từ (NULL = không nghỉ trưa) |
| 7 | break_end | time | 13:00 |  |  | Nghỉ trưa đến |
| 8 | late_grace_minutes | int(2) | 5 |  |  | Số phút cho phép đi muộn |
| 9 | work_days | varchar(20) | 1,2,3,4,5 |  |  | Ngày làm việc, mã ISO 1 = T2 … 7 = CN |
| 10 | annual_leave_days | decimal(3,1) | 12 |  |  | Số ngày phép năm mặc định |
| 11 | updated | datetime |  |  |  |  |
| 12 | created | datetime |  |  |  |  |

#### skills

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | code | varchar(20) |  |  | o | Mã kỹ năng: PHP, JAVA, JS, PY, NET, FE, MOBILE, SQL, AWS, JP, EN |
| 3 | name | varchar(50) |  |  |  | Tên hiển thị |
| 4 | sort_order | int(3) | 0 |  |  | Thứ tự hiển thị |

#### departments

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | company_id | int(10) |  |  |  | companies.id — tenant; mọi truy vấn đều lọc theo cột này |
| 3 | code | varchar(10) |  |  |  | Mã phòng ban; UNIQUE (company_id, code) |
| 4 | name | varchar(100) |  |  |  |  |
| 5 | manager_id | int(10) |  |  |  | employees.id — trưởng phòng; NULL được |
| 6 | description | varchar(500) |  |  |  |  |
| 7 | updated | datetime |  |  |  |  |
| 8 | created | datetime |  |  |  |  |

#### employees

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | company_id | int(10) |  |  |  | companies.id — tenant; mọi truy vấn đều lọc theo cột này |
| 3 | department_id | int(10) |  |  |  | departments.id (cùng company_id) |
| 4 | code | varchar(10) |  |  |  | Mã nhân viên; UNIQUE (company_id, code) |
| 5 | name | varchar(100) |  |  |  | Họ và tên |
| 6 | email | varchar(100) |  |  |  | Email đăng nhập; UNIQUE (company_id, email) |
| 7 | password | varchar(255) |  |  |  | password_hash(); NULL = chưa đặt mật khẩu |
| 8 | password_token | varchar(64) |  |  |  | Token link đặt mật khẩu (mời / đặt lại); rỗng sau khi dùng |
| 9 | token_expired | datetime |  |  |  | Hạn token = lúc gửi + 72 giờ |
| 10 | phone | varchar(11) |  |  |  |  |
| 11 | birthday | date |  |  |  |  |
| 12 | gender | int(1) |  |  |  | 1: Nam; 2: Nữ; 3: Khác |
| 13 | avatar | varchar(250) |  |  |  | Tên tệp ảnh |
| 14 | job_title | int(2) |  |  |  | 1: Developer … 9: Khác |
| 15 | level | int(1) |  |  |  | 1: Intern … 7: Manager |
| 16 | contract_type | int(1) |  |  |  | 1: Thử việc; 2: Chính thức; 3: Part-time; 4: Freelance |
| 17 | join_date | date |  |  |  | Ngày vào làm |
| 18 | leave_days_per_year | decimal(3,1) |  |  |  | Số ngày phép năm |
| 19 | status | int(1) | 1 |  |  | 1: Đang làm; 2: Đã nghỉ việc |
| 20 | resign_date | date |  |  |  |  |
| 21 | last_login | datetime |  |  |  |  |
| 22 | updated | datetime |  |  |  |  |
| 23 | created | datetime |  |  |  |  |

#### employee_skills

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | employee_id | int(10) |  |  |  | employees.id |
| 3 | skill_code | varchar(20) |  |  |  | skills.code; UNIQUE (employee_id, skill_code) |

#### attendances

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | company_id | int(10) |  |  |  | companies.id — tenant; mọi truy vấn đều lọc theo cột này |
| 3 | employee_id | int(10) |  |  |  | employees.id |
| 4 | work_date | date |  |  |  | Ngày công; UNIQUE (employee_id, work_date) |
| 5 | check_in | datetime |  |  |  | Giờ vào (giờ server) |
| 6 | check_out | datetime |  |  |  | Giờ ra; NULL = chưa check-out |
| 7 | check_in_ip | varchar(45) |  |  |  | $_SERVER['REMOTE_ADDR'] lúc check-in |
| 8 | check_out_ip | varchar(45) |  |  |  |  |
| 9 | late_minutes | int(4) | 0 |  |  | Số phút đi muộn (tính lúc check-in theo cấu hình công ty) |
| 10 | early_minutes | int(4) | 0 |  |  | Số phút về sớm (tính lúc check-out) |
| 11 | work_minutes | int(4) | 0 |  |  | Số phút làm việc (trừ nghỉ trưa) |
| 12 | edited_by | int(10) |  |  |  | users.id của HR sửa công; NULL = chưa sửa |
| 13 | edited_reason | varchar(255) |  |  |  | Lý do sửa công |
| 14 | updated | datetime |  |  |  |  |
| 15 | created | datetime |  |  |  |  |

#### leave_requests

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | company_id | int(10) |  |  |  | companies.id — tenant; mọi truy vấn đều lọc theo cột này |
| 3 | employee_id | int(10) |  |  |  | employees.id |
| 4 | leave_type | int(1) |  |  |  | 1: Phép năm; 2: Nghỉ ốm; 3: Nghỉ không lương; 4: Việc riêng có lương |
| 5 | start_date | date |  |  |  |  |
| 6 | end_date | date |  |  |  |  |
| 7 | half_day | int(1) | 0 |  |  | 0: Cả ngày; 1: Buổi sáng; 2: Buổi chiều (chỉ khi start_date = end_date) |
| 8 | days | decimal(4,1) |  |  |  | Số ngày nghỉ (đã trừ ngày không làm việc; nửa ngày = 0,5) |
| 9 | reason | varchar(500) |  |  |  | Lý do |
| 10 | status | int(1) | 1 |  |  | 1: Chờ duyệt; 2: Đã duyệt; 3: Từ chối; 4: Đã hủy |
| 11 | approved_by | int(10) |  |  |  | users.id của HR duyệt / từ chối |
| 12 | approved_at | datetime |  |  |  |  |
| 13 | reject_reason | varchar(255) |  |  |  |  |
| 14 | updated | datetime |  |  |  |  |
| 15 | created | datetime |  |  |  |  |

#### users

| STT | Tên trường | Kiểu dữ liệu | Mặc định | Khóa chính | Khóa duy nhất | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | id | int(10) | 1 | o |  | Tự động tăng |
| 2 | email | varchar(100) |  |  | o | Dùng để đăng nhập. User tự đăng ký: bắt buộc |
| 3 | password | varchar(255) |  |  |  | password_hash(); không lưu mật khẩu gốc |
| 4 | name | varchar(50) |  |  |  | Tên hiển thị |
| 5 | avatar | varchar(250) |  |  |  | Tên tệp ảnh trong web/avatar; rỗng = ảnh mặc định |
| 6 | status | int(1) | 0 |  |  | 0: Chưa kích hoạt; 1: Hoạt động; 2: Bị khóa |
| 7 | activation_token | varchar(64) |  |  |  | bin2hex(random_bytes(32)); rỗng sau khi kích hoạt |
| 8 | token_expired | datetime |  |  |  | Hạn link kích hoạt = thời điểm đăng ký + 24 giờ |
| 9 | last_login | datetime |  |  |  | Lần đăng nhập gần nhất |
| 10 | reset_requested | int(1) | 0 |  |  | 1: user đang yêu cầu cấp lại mật khẩu; 0: không có yêu cầu |
| 11 | reset_requested_at | datetime |  |  |  | Thời điểm yêu cầu cấp lại mật khẩu gần nhất |
| 12 | company_id | int(10) |  |  | o | companies.id — công ty mà tài khoản HR này quản lý (1 – 1) |
| 13 | updated | datetime |  |  |  |  |
| 14 | created | datetime |  |  |  | Thời điểm đăng ký (batch dùng trường này) |

### ĐỐI CHIẾU NGHIỆP VỤ

Các quyết định thiết kế đã chọn cho đề quản lý nhân sự (HRM):

- **Đổi đề**: Bỏ toàn bộ sự kiện, lịch trình, comment, lịch sử sự kiện. Giữ nguyên phần tài khoản: đăng nhập gộp, đăng ký, kích hoạt email, hồ sơ, batch; bảng users không còn gộp người dùng do admin nhập (mode mới).
- **Tenant**: User (HR) và công ty: 1 – 1 (users.company_id). Đăng ký = tạo companies + users trong 1 transaction. Một công ty chỉ có 1 tài khoản HR (chưa hỗ trợ nhiều HR).
- **Nhân viên không nằm trong bảng users**: Tách bảng employees vì nhân viên thuộc 1 công ty, đăng nhập bằng mã công ty + email (email chỉ duy nhất trong công ty), không tự đăng ký, không bị batch xóa.
- **Giờ chấm công**: Luôn lấy giờ **server** (date_default_timezone_set('Asia/Ho_Chi_Minh')), không nhận giờ từ trình duyệt. Mỗi nhân viên mỗi ngày 1 bản ghi attendances.
- **Đi muộn / về sớm**: Đi muộn khi check-in > giờ bắt đầu + số phút cho phép; số phút muộn tính từ giờ bắt đầu. Về sớm khi check-out < giờ kết thúc. Giờ làm = check-out − check-in − phần giao với nghỉ trưa.
- **Ngày phép**: Số ngày nghỉ chỉ tính ngày làm việc theo cấu hình công ty. Phép còn lại = phép năm − (đơn Phép năm Đã duyệt + Chờ duyệt trong năm). Chưa xử lý ngày lễ, phép tồn năm trước, thâm niên.
- **Sửa công**: Chỉ HR sửa giờ vào / ra (bắt buộc lý do), lưu edited_by / edited_reason; nhân viên thấy ghi chú “HR đã sửa”.
- **Danh mục**: Chức danh, cấp bậc, loại hợp đồng, loại nghỉ dùng mã cố định trong code (define.php). Kỹ năng định nghĩa trong DB (bảng skills, nhập sẵn bằng SQL) vì hay thêm mới.
- **Admin / user**: admin dùng bảng admins, tạo sẵn bằng SQL, không có màn hình đăng ký. User thường tự đăng ký, lưu ở bảng users. Session tách riêng: $_SESSION['admin'] và $_SESSION['user']; trang của admin không nhận session user và ngược lại.
- **Kích hoạt email**: user tự đăng ký có status = 0, chỉ đăng nhập được sau khi bấm link trong email (token dùng 1 lần, hạn 24 giờ). Batch mỗi giờ xóa user status = 0 đăng ký quá 1 ngày.
- **Mật khẩu user**: password_hash() / password_verify(). Bảng admins giữ cơ chế cũ của đề.
- **Quên mật khẩu**: user chỉ gửi yêu cầu (bật cờ users.reset_requested), hệ thống KHÔNG tự gửi email. Gửi yêu cầu bao nhiêu lần cũng chỉ là 1 cờ. Admin bấm Reset mật khẩu ở màn hình quản lý user thì mới sinh mật khẩu ngẫu nhiên, gửi email cho user và tắt cờ (nút Reset biến mất).
- **Xem ảnh trong danh sách**: ở mọi bảng danh sách có ảnh (avatar, ảnh sản phẩm / thiết bị...), bấm vào ảnh thì mở popup xem ảnh cỡ lớn ngay trên màn hình (không chuyển trang); popup có nút Đóng / × để đóng, bấm ra ngoài cũng đóng.
- **Khóa tài khoản**: status = 2. Mỗi request của user đọc lại status từ DB, bị khóa thì hủy session ngay (không đợi đăng xuất).

## No1.Login + Home

### LOGIN + HOME

### ĐĂNG NHẬP

> **Màn hình mẫu:** Mã công ty (chỉ nhân viên) · Người dùng · Mật khẩu · Quên mật khẩu

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mã công ty | Ô nhập văn bản |  | Không bắt buộc (nhân viên: bắt buộc)<br>Tối đa 20 ký tự | "Mã công ty, email hoặc mật khẩu không đúng" | Có nhập: đăng nhập với vai trò **nhân viên**. Bỏ trống: HR hoặc admin. Xem mục Phân quyền khi đăng nhập. |
| 2 | Người dùng | Ô nhập văn bản |  | Bắt buộc<br>Tối thiểu 4 ký tự<br>Kiểm tra tồn tại | "Hãy nhập login id"<br>"Hãy nhập login id tối thiểu 4 ký tự"<br>"login id và password không đúng" | User nhập email, admin nhập login_id. Xem mục Phân quyền khi đăng nhập. |
| 3 | Mật khẩu | Ô nhập mật khẩu |  | Bắt buộc<br>Tối thiểu 6 ký tự | "Hãy nhập password"<br>"Hãy nhập mật khẩu tối thiểu 6 ký tự" |  |

#### 2) Đặc tả thao tác

##### 2.1) Quên mật khẩu

Di chuyển tới khối QUÊN MẬT KHẨU (nhập email) ngay dưới TRANG CHỦ của màn hình này.

##### 2.2) Đăng nhập

Khi nhấn vào đăng nhập, sẽ tiến hành gửi biểu mẫu. Sau khi gửi biểu mẫu, PHP tiến hành validate theo rule validation ở phần "Đặc tả giao diện".

Trường hợp không có lỗi nào, thì di chuyển sang TRANG CHỦ (HR) hoặc TRANG CHỦ (ADMIN) theo quyền

Trường hợp có lỗi, thì hiển thị nội dung lỗi bên trên item có lỗi & hiển thị lại giá trị đã input

#### Phân quyền khi đăng nhập

Hệ thống có 3 loại tài khoản nhưng dùng **chung một màn hình ĐĂNG NHẬP** (màn hình này):

| Loại | Bảng | Nhập | Sau khi đăng nhập |
|---|---|---|---|
| Nhân viên | employees (+ companies) | **Mã công ty** + email + mật khẩu | $_SESSION['employee'] (id, company_id, code, name, role = 'employee'); sang TRANG CHỦ (NHÂN VIÊN) |
| HR | users (+ companies) | email + mật khẩu (Mã công ty bỏ trống) | $_SESSION['user'] (id, company_id, email, name, avatar, role = 'hr'); sang TRANG CHỦ (HR) |
| Admin | admins | login_id + mật khẩu (Mã công ty bỏ trống) | $_SESSION['admin'] (id, login_id, role = 'admin'); sang TRANG CHỦ (ADMIN) |

Thứ tự kiểm tra khi nhấn Đăng nhập (sau khi validate bắt buộc / độ dài):

| Bước | Điều kiện | Xử lý |
|---|---|---|
| 1 | **Có nhập Mã công ty** | Tìm companies WHERE code = :code; rồi employees WHERE company_id = :cid AND email = :email. password_verify(); kiểm tra employees.status = 1, employees.password không NULL và tài khoản HR của công ty có users.status = 1. Không thỏa bất kỳ điều kiện nào: “Mã công ty, email hoặc mật khẩu không đúng.” (không nói rõ sai ở đâu). Đúng: đăng nhập **nhân viên**. Không thử tiếp bảng users / admins |
| 2 | Không nhập Mã công ty | **Tìm trong bảng users trước** theo email: có thì password_verify(), kiểm tra users.status như các đề khác (0: chưa kích hoạt, 2: bị khóa) → đăng nhập **HR** |
| 3 | Không có trong users | Tìm admins theo login_id, kiểm tra mật khẩu → đăng nhập **admin**. Sai / không có: “Tài khoản hoặc mật khẩu không đúng.” |

- Đăng nhập thành công: session_regenerate_id(true); cập nhật last_login của bảng tương ứng.
- Mỗi màn hình chỉ nhận đúng 1 loại session: [Admin] chỉ $_SESSION['admin'], [HR] chỉ $_SESSION['user'], [NV] chỉ $_SESSION['employee']. Sai vai trò: chuyển về ĐĂNG NHẬP (API trả 403).
- Nhân viên quên mật khẩu: link Quên mật khẩu là của HR. Nhân viên liên hệ HR; HR bấm **Gửi email đặt lại mật khẩu** ở màn hình Nhân viên > Sửa.

| Màn hình | Admin | HR | Nhân viên |
|---|---|---|---|
| Quản lý user (tài khoản công ty) | ✔ | | |
| Hồ sơ HR, Cấu hình công ty, Phòng ban, Nhân viên, Bảng công, Duyệt nghỉ phép | | ✔ (chỉ công ty mình) | |
| Chấm công, Đơn nghỉ của tôi, Tạo đơn nghỉ, Hồ sơ của tôi | | | ✔ (chỉ dữ liệu của mình) |
| Đặt mật khẩu (link trong email) | | | không cần đăng nhập, dùng token |

> **Ghi chú:** Trong thực tế, người ta **không gộp** màn hình đăng nhập của user và admin làm một vì lý do bảo mật (trang quản trị thường tách URL riêng, giới hạn IP / VPN, bật xác thực 2 bước, không để lộ đường vào trang quản trị cho người dùng thường, và tránh việc dò tài khoản admin qua form đăng nhập công khai). Ở đề này gộp chung một màn hình đăng nhập **để luyện phần phân quyền** (kiểm tra bảng nào trước, lưu quyền vào session, chặn truy cập sai quyền).

### TRANG CHỦ (ADMIN)

> **Màn hình mẫu:** [Header phải: avatar tròn · admin001 ▾ → Logout] · Quản lý user · Tìm kiếm

#### 1) Đặc tả giao diện

Thông tin người đăng nhập nằm ở **góc phải header** của màn hình (không còn hiển thị trong thân trang):

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Diễn giải |
|---|---|---|---|---|
| 1 | Avatar | Hình ảnh tròn 32 × 32 px | Admin không có ảnh đại diện: luôn dùng icon mặc định | Chưa có ảnh: icon mặc định hình người màu xám mờ (kiểu Facebook) |
| 2 | Tên đăng nhập | Nút (mở menu con) | admins.login_id | Bấm vào tên: mở / đóng menu con; bấm ra ngoài thì đóng |
| 3 | Thời gian đăng nhập | Nhãn hiển thị (dòng đầu menu con) | Thời điểm đăng nhập thành công, định dạng Y-m-d H:i |  |
| 4 | Logout | Mục menu con |  | Xóa $_SESSION['admin'], chuyển về màn hình ĐĂNG NHẬP |

Menu con của admin chỉ có Logout (không có My Profile vì tài khoản admin được cấu hình trực tiếp trong DB).

#### 2) Đặc tả thao tác

Các link di chuyển đến các màn hình/chức năng tương ứng (Quản lý user).

Các màn hình nghiệp vụ yêu cầu người dùng đăng nhập trước khi truy cập.

Nếu truy cập trực tiếp URL khi chưa đăng nhập, chuyển về màn hình ĐĂNG NHẬP.

### TRANG CHỦ (HR)

> **Màn hình mẫu:** [Header phải: avatar tròn · user001 ▾ → My Profile / Logout] · Công ty · Phòng ban · Nhân viên · Chấm công · Nghỉ phép · Tài khoản

#### 1) Đặc tả giao diện

Bố cục giống TRANG CHỦ (ADMIN). Khác biệt:

| STT | Mục | TRANG CHỦ (ADMIN) | TRANG CHỦ (HR) |
|---|---|---|---|
| 1 | Tên login ở header | admins.login_id (vd admin001) | users.name (vd user001) |
| 2 | Avatar ở header | icon mặc định | web/avatar/{users.avatar}; rỗng thì icon mặc định |
| 3 | Menu con ở header | Chỉ có Logout | My Profile (chuyển sang màn hình User > Hồ sơ) và Logout |
| 4 | Menu Quản lý user | Có | **Không có** |

Menu của TRANG CHỦ (HR) gồm: Công ty (Cấu hình), Phòng ban, Nhân viên, Chấm công (Bảng công tháng), Nghỉ phép (Duyệt đơn), Hồ sơ. Màn hình [Admin] và [NV] không hiển thị và tự chặn quyền phía server.

#### 2) Đặc tả thao tác

Các link di chuyển đến màn hình tương ứng. Logout: xóa $_SESSION['user'], chuyển về màn hình ĐĂNG NHẬP.

### TRANG CHỦ (NHÂN VIÊN)

> **Màn hình mẫu:** [Header phải: avatar · tên nhân viên ▾ → Hồ sơ của tôi / Logout] · Chấm công · Nghỉ phép · Tài khoản · [Khối chấm công nhanh] · Phép năm còn lại

#### 1) Đặc tả giao diện

| STT | Mục | Nội dung |
|---|---|---|
| 1 | Header | employees.avatar (rỗng: icon mặc định) + employees.name; dòng đầu menu con: mã nhân viên · tên công ty. Menu con: Hồ sơ của tôi, Logout |
| 2 | Menu | Chấm công (Chấm công / Lịch sử), Nghỉ phép (Đơn của tôi, Tạo đơn), Tài khoản (Hồ sơ của tôi) |
| 3 | Khối chấm công nhanh | Giống khối chấm công của màn hình [NV] Chấm công: giờ hiện tại, trạng thái hôm nay, nút Check-in hoặc Check-out |
| 4 | Phép năm còn lại | Số ngày phép năm còn lại của năm hiện tại (cách tính ở [NV] Nghỉ phép > Đơn của tôi) + số đơn đang chờ duyệt |

#### 2) Đặc tả thao tác

Các link di chuyển đến màn hình tương ứng. Check-in / Check-out: giống màn hình [NV] Chấm công. Logout: xóa $_SESSION['employee'], về ĐĂNG NHẬP.

### QUÊN MẬT KHẨU (HR)

> **Màn hình mẫu:** Email · Gửi yêu cầu · Đăng nhập

#### 0) Trạng thái khởi tạo

Không cần đăng nhập. Hiển thị biểu mẫu trống.

Màn hình này KHÔNG gửi email. Chỉ ghi nhận yêu cầu để admin xử lý ở màn hình quản lý user (admin bấm Reset mật khẩu thì hệ thống mới sinh mật khẩu ngẫu nhiên và gửi email).

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Email | Ô nhập văn bản |  | Bắt buộc<br>Đúng định dạng email | "Hãy nhập email."<br>"Email không đúng định dạng." |  |

#### 2) Đặc tả thao tác

##### 2.1) Gửi yêu cầu

Validate phía PHP. Hợp lệ thì tìm users theo email:

| STT | Trường hợp | Xử lý |
|---|---|---|
| 1 | Có user, status = 1 | UPDATE users SET reset_requested = 1, reset_requested_at = NOW(). Đã có yêu cầu trước đó thì chỉ cập nhật thời điểm — vẫn là 1 yêu cầu |
| 2 | Không có user / chưa kích hoạt / bị khóa | Không xử lý gì |

Cả 2 trường hợp đều hiển thị cùng một thông báo: “Đã ghi nhận yêu cầu. Nếu email đã đăng ký, mật khẩu mới sẽ được gửi tới email sau khi quản trị viên xác nhận.” (không để lộ email có tồn tại hay không).

Chống gửi liên tục: cùng phiên gửi quá 5 lần trong 10 phút thì báo “Vui lòng thử lại sau.”


## No2.[Admin] Quản lý user (tài khoản công ty) > tìm kiếm

### QUẢN LÝ USER > TÌM KIẾM (ADMIN)

> **Màn hình mẫu:** Trạng thái · Từ khóa · Yêu cầu reset · Tìm kiếm

#### Số user tìm thấy: XXX

**Màn hình mẫu — bảng danh sách:**

| STT | Avatar | Email | Tên hiển thị | Trạng thái | Ngày đăng ký | Thao tác |
|---|---|---|---|---|---|---|
| 1 | (ảnh) | user01@example.com | Nguyễn Văn An | Chưa kích hoạt | 2026-11-25 08:00 | Xóa |
| 2 | (ảnh) | user02@example.com | Trần Văn Hoa | Chưa kích hoạt | 2026-11-25 09:07 | Xóa |
| 3 | (ảnh) | user03@example.com | Lê Văn Dung | Chưa kích hoạt | 2026-11-25 10:14 | Xóa |
| 4 | (ảnh) | user04@example.com | Phạm Thị Minh | Chưa kích hoạt | 2026-11-25 11:21 | Xóa |
| 5 | (ảnh) | user05@example.com | Hoàng Thị Hải | Bị khóa | 2026-11-05 12:28 | Mở khóa / Xóa |
| 6 | (ảnh) | user06@example.com | Vũ Thị Cường | Hoạt động | 2026-11-06 13:35 | Khóa / Xóa |
| 7 | (ảnh) | user07@example.com | Đặng Minh Lan | Hoạt động | 2026-11-07 14:42 | Reset mật khẩu / Khóa / Xóa |

#### 0) Trạng thái khởi tạo

Bắt buộc đăng nhập admin. Lấy tất cả users, sắp xếp created giảm dần; phân trang 10 / 20 dòng.

#### 1) Đặc tả giao diện

##### 1.1) Bộ lọc tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Trạng thái | Danh sách chọn | {0: Chưa kích hoạt, 1: Hoạt động, 2: Bị khóa} |  |  | Bỏ trống = tất cả |
| 2 | Từ khóa | Ô nhập văn bản |  |  |  |  |
| 3 | Yêu cầu reset | Ô chọn | Không chọn |  |  | Chọn: chỉ lấy users có reset_requested = 1 |

##### 1.2) Kết quả tìm kiếm

Bấm vào ảnh trong danh sách: mở popup XEM ẢNH hiển thị ảnh cỡ lớn (ảnh gốc, không phải ảnh thu nhỏ) ngay trên màn hình; popup có nút Đóng và nút × ở góc phải, bấm ra ngoài popup cũng đóng.

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Số kết quả tìm kiếm | Nhãn hiển thị | Số bản ghi thỏa mãn điều kiện |
| 2 | Avatar | Hình ảnh | web/avatar/{users.avatar} |
| 3 | Email | Nhãn hiển thị | users.email |
| 4 | Tên hiển thị | Nhãn hiển thị | users.name |
| 5 | Trạng thái | Nhãn hiển thị | tên của users.status |
| 6 | Ngày đăng ký | Nhãn hiển thị | users.created, Y-m-d H:i |
| 7 | Reset mật khẩu | nút | Chỉ hiển thị khi users.reset_requested = 1 (user yêu cầu nhiều lần vẫn chỉ 1 nút) |
| 8 | Khóa / Mở khóa | nút | Hoạt động: Khóa; Bị khóa: Mở khóa; Chưa kích hoạt: không hiển thị |
| 9 | Xóa | nút |  |

#### 2) Đặc tả thao tác

##### 2.0) Tìm kiếm

| STT | biểu mẫu search | Kiểu so sánh | trường tương ứng trong DB |
|---|---|---|---|
| 1 | Trạng thái | chính xác ( = ) | users.status |
| 2 | Từ khóa | gần đúng ( LIKE %% ) | users.email hoặc users.name |
| 3 | Yêu cầu reset | chính xác ( = 1 ) khi được chọn | users.reset_requested |

##### 2.1) Khóa / Mở khóa

Khóa: hộp thoại “Bạn có chắc chắn muốn khóa tài khoản {email}?”; OK: UPDATE users.status = 2. User đang đăng nhập bị đăng xuất ở request kế tiếp và không đăng nhập lại được.

Mở khóa: hộp thoại “Mở khóa tài khoản {email}?”; OK: UPDATE users.status = 1.

Chỉ áp dụng cho user status 1 / 2; điều kiện UPDATE có kèm status hiện tại để tránh xử lý trùng.

##### 2.2) Xóa

Hộp thoại “Bạn có chắc chắn muốn xóa tài khoản {email}?”. Cancel: đóng hộp thoại. OK: kiểm tra ràng buộc bên dưới, xóa bản ghi users, xóa tệp avatar trong web/avatar, tải lại danh sách.

User = tài khoản HR của một công ty. Không cho xóa công ty đã có nhân viên (employees.company_id): “Công ty đã có dữ liệu nhân viên, không thể xóa. Hãy khóa tài khoản.” Khóa tài khoản HR = khóa cả công ty: nhân viên của công ty đó cũng không đăng nhập được. Công ty chưa có nhân viên: xóa user và bản ghi companies (cùng departments) trong 1 transaction.

##### 2.4) Reset mật khẩu

Chỉ hiển thị với user có reset_requested = 1. Hộp thoại “Cấp lại mật khẩu cho {email}? Mật khẩu mới sẽ được gửi qua email.”. OK: xử lý theo bảng dưới; xong tải lại danh sách — nút Reset mật khẩu không còn hiển thị.

| Bước | Xử lý |
|---|---|
| 1 | Sinh mật khẩu ngẫu nhiên 10 ký tự gồm chữ hoa, chữ thường, số (dùng random_int(), không dùng rand()) |
| 2 | beginTransaction; UPDATE users SET password = password_hash(mật khẩu mới), reset_requested = 0 WHERE id = :id AND reset_requested = 1 (không cập nhật được dòng nào = đã có admin khác xử lý: báo và dừng) |
| 3 | Gửi email mật khẩu mới (app/common/mail.php) |
| 4 | Gửi thành công: commit, báo “Đã gửi mật khẩu mới tới {email}.”. Gửi lỗi: rollBack (giữ nguyên mật khẩu cũ và cờ yêu cầu), ghi error_log(), báo “Không gửi được email, vui lòng thử lại.” |

Email mật khẩu mới

| STT | Mục | Nội dung |
|---|---|---|
| 1 | Người nhận | users.email |
| 2 | Tiêu đề | [Quản lý nhân sự (HRM)] Mật khẩu mới của bạn |
| 3 | Nội dung | Xin chào {name},<br>Theo yêu cầu của bạn, quản trị viên đã cấp lại mật khẩu.<br>Mật khẩu mới: {mật khẩu mới}<br>Hãy đăng nhập và đổi mật khẩu ngay tại màn hình Hồ sơ.<br>Nếu bạn không yêu cầu, hãy liên hệ quản trị viên. |

Mật khẩu gốc chỉ nằm trong biến tạm để gửi email; không lưu DB, không ghi log, không hiển thị cho admin.


## No3.[HR] Đăng ký

### USER > ĐĂNG KÝ TÀI KHOẢN

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Tên công ty · Mã công ty · Email · Mật khẩu · Nhập lại mật khẩu · Tên hiển thị · Avatar

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu trống.

Không cần đăng nhập. User đang đăng nhập thì chuyển sang màn hình Hồ sơ.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Tên công ty | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 100 ký tự | Hãy nhập tên công ty.<br>Không nhập quá 100 ký tự. | Lưu companies.name. |
| 2 | Mã công ty | Ô nhập văn bản |  | Bắt buộc<br>3–20 ký tự<br>Chỉ gồm chữ thường a–z, số, dấu gạch ngang<br>Không trùng trên toàn hệ thống | Hãy nhập mã công ty.<br>Mã công ty từ 3 đến 20 ký tự.<br>Mã công ty chỉ gồm chữ thường, số và dấu gạch ngang.<br>Mã công ty đã được sử dụng. | Lưu companies.code. Nhân viên nhập mã này khi đăng nhập, nên **không cho đổi** sau khi đăng ký. |
| 3 | Email | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 100 ký tự<br>Đúng định dạng email<br>Không trùng | Hãy nhập email.<br>Không nhập quá 100 ký tự.<br>Email không đúng định dạng.<br>Email đã được đăng ký. | Kiểm tra định dạng bằng filter_var(FILTER_VALIDATE_EMAIL). |
| 4 | Mật khẩu | Ô nhập mật khẩu |  | Bắt buộc<br>Từ 8 đến 32 ký tự<br>Có ít nhất 1 chữ và 1 số | Hãy nhập mật khẩu.<br>Mật khẩu từ 8 đến 32 ký tự.<br>Mật khẩu phải có cả chữ và số. |  |
| 5 | Nhập lại mật khẩu | Ô nhập mật khẩu |  | Bắt buộc<br>Giống Mật khẩu | Hãy nhập lại mật khẩu.<br>Mật khẩu nhập lại không khớp. | Không lưu vào DB. |
| 6 | Tên hiển thị | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 50 ký tự | Hãy nhập tên hiển thị.<br>Không nhập quá 50 ký tự. |  |
| 7 | Avatar | Chọn tệp |  | Không bắt buộc<br>Định dạng jpg, jpeg, png, gif<br>Dung lượng tối đa 2MB | Avatar phải là ảnh jpg, jpeg, png hoặc gif.<br>Avatar không vượt quá 2MB. | Kiểm tra cả phần mở rộng và kiểu MIME thật. Lưu web/avatar với tên mới (uniqid()), DB chỉ lưu tên tệp. |

Trường hợp email đã tồn tại nhưng là tài khoản chưa kích hoạt và đã đăng ký quá 1 ngày (batch chưa kịp xóa): xóa bản ghi cũ (và tệp avatar cũ) rồi cho đăng ký lại, không báo trùng.

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Tên công ty · Mã công ty · Email · Mật khẩu · Nhập lại mật khẩu · Tên hiển thị · Avatar

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Tên công ty | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Mã công ty | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Email | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Mật khẩu | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Nhập lại mật khẩu | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 6 | Tên hiển thị | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 7 | Avatar | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Đăng ký

Thêm bản ghi mới (INSERT). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc thêm dữ liệu (INSERT)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | users | email | giá trị của item "Email" |
| 2 | users | password | password_hash() của item "Mật khẩu" |
| 3 | users | name | giá trị của item "Tên hiển thị" |
| 4 | users | avatar | tên tệp mới trong web/avatar, hoặc rỗng nếu không chọn |
| 5 | users | status | 0 (chưa kích hoạt) |
| 6 | users | activation_token | bin2hex(random_bytes(32)) |
| 7 | users | token_expired | thời điểm hiện tại + 24 giờ |
| 8 | companies | code / name | giá trị item "Mã công ty" / "Tên công ty"; các cột cấu hình lấy mặc định (08:30–17:30, nghỉ trưa 12:00–13:00, muộn 5 phút, T2–T6, 12 ngày phép) |
| 9 | users | company_id | id của companies vừa INSERT (INSERT companies rồi users trong 1 transaction) |

Gửi email kích hoạt (sau khi INSERT thành công)

| STT | Mục | Nội dung |
|---|---|---|
| 1 | Người nhận | users.email vừa đăng ký |
| 2 | Tiêu đề | [Quản lý nhân sự (HRM)] Kích hoạt tài khoản |
| 3 | Nội dung | Xin chào {name},<br>Bạn vừa đăng ký tài khoản bằng email này. Bấm vào liên kết sau để kích hoạt (hiệu lực 24 giờ; quá hạn tài khoản sẽ bị xóa):<br>http://localhost/final-api/user/activate.php?token={activation_token}<br>Nếu bạn không đăng ký, hãy bỏ qua email này. |

Gửi email dùng hàm chung trong app/common/mail.php. Gửi thất bại: xóa bản ghi vừa INSERT, ghi error_log() và báo “Không gửi được email kích hoạt, vui lòng thử lại sau.” (không in lỗi chi tiết ra màn hình).

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Đăng ký thành công. Email kích hoạt đã được gửi tới {email}. Vui lòng bấm vào liên kết trong email trong vòng 24 giờ. · Đến trang đăng nhập


## No4.[HR] Kích hoạt email

### USER > KÍCH HOẠT EMAIL

> **Màn hình mẫu:** Kích hoạt tài khoản thành công · Đăng nhập · Liên kết không hợp lệ · Liên kết đã hết hạn · Đăng ký lại

#### 0) Trạng thái khởi tạo

User mở link activate.php?token=... trong email. Lấy token từ $_GET['token'] và tìm users có activation_token = :token AND status = 0 (prepared statement). Không cần đăng nhập.

#### 1) Đặc tả giao diện

| STT | Trường hợp | Điều kiện | Hiển thị |
|---|---|---|---|
| 1 | Thành công | Tìm thấy bản ghi và token_expired ≥ thời điểm hiện tại | “Kích hoạt tài khoản thành công. Bạn có thể đăng nhập.” + link Đăng nhập |
| 2 | Không hợp lệ | Không có token, hoặc không tìm thấy (sai token / đã kích hoạt / đã bị batch xóa) | “Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.” |
| 3 | Hết hạn | Tìm thấy nhưng token_expired < thời điểm hiện tại | “Liên kết kích hoạt đã hết hạn. Vui lòng đăng ký lại.” + link Đăng ký |

#### 2) Đặc tả thao tác

##### 2.1) Kích hoạt (trường hợp 1)

Quy tắc cập nhật dữ liệu (UPDATE)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | users | status | 1 |
| 2 | users | activation_token | "" (token chỉ dùng 1 lần) |
| 3 | users | token_expired | NULL |

##### 2.2) Hết hạn (trường hợp 3)

Không gửi lại link: tài khoản chưa kích hoạt quá 1 ngày sẽ bị batch xóa; user đăng ký lại bằng cùng email (xem No3 — trường hợp email cũ chưa kích hoạt quá 1 ngày).


## No5.[HR] Hồ sơ

### USER > HỒ SƠ

### 1) THÔNG TIN TÀI KHOẢN

> **Màn hình mẫu:** Email · Tên hiển thị · Avatar · Cập nhật

#### 0) Trạng thái khởi tạo

Bắt buộc đăng nhập user. Hiển thị thông tin của chính user đang đăng nhập (lấy id từ session, không nhận id trên URL).

Mở từ mục My Profile trong menu con ở góc phải header (bấm vào tên user).

Thông tin người đăng nhập nằm ở **góc phải header** của màn hình (không còn hiển thị trong thân trang):

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Diễn giải |
|---|---|---|---|---|
| 1 | Avatar | Hình ảnh tròn 32 × 32 px | web/avatar/{users.avatar} | Chưa có ảnh: icon mặc định hình người màu xám mờ (kiểu Facebook) |
| 2 | Tên đăng nhập | Nút (mở menu con) | users.name | Bấm vào tên: mở / đóng menu con; bấm ra ngoài thì đóng |
| 3 | Thời gian đăng nhập | Nhãn hiển thị (dòng đầu menu con) | Thời điểm đăng nhập thành công, định dạng Y-m-d H:i |  |
| 4 | My Profile | Mục menu con |  | Chuyển sang màn hình Hồ sơ (màn hình này) |
| 5 | Logout | Mục menu con |  | Xóa $_SESSION['user'], chuyển về màn hình ĐĂNG NHẬP (No1) |

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Email | Nhãn hiển thị | users.email |  |  | Không cho đổi email |
| 2 | Tên hiển thị | Ô nhập văn bản | users.name | Bắt buộc<br>Tối đa 50 ký tự | Hãy nhập tên hiển thị.<br>Không nhập quá 50 ký tự. |  |
| 3 | Avatar | Chọn tệp | users.avatar (hiển thị ảnh hiện tại) | Không bắt buộc (bỏ trống = giữ ảnh cũ)<br>Định dạng jpg, jpeg, png, gif<br>Tối đa 2MB | Avatar phải là ảnh jpg, jpeg, png hoặc gif.<br>Avatar không vượt quá 2MB. |  |

#### 2) Đặc tả thao tác

##### 2.1) Cập nhật

Validate phía PHP. Hợp lệ: UPDATE users.name (và users.avatar nếu chọn ảnh mới, xóa tệp ảnh cũ), cập nhật lại $_SESSION['user'], hiển thị “Đã cập nhật hồ sơ.”

### 2) ĐỔI MẬT KHẨU

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mật khẩu hiện tại | Ô nhập mật khẩu |  | Bắt buộc<br>Đúng mật khẩu hiện tại | "Hãy nhập mật khẩu hiện tại."<br>"Mật khẩu hiện tại không đúng." | password_verify() với users.password |
| 2 | Mật khẩu mới | Ô nhập mật khẩu |  | Bắt buộc<br>Từ 8 đến 32 ký tự<br>Có chữ và số<br>Khác mật khẩu hiện tại | "Hãy nhập mật khẩu mới."<br>"Mật khẩu từ 8 đến 32 ký tự."<br>"Mật khẩu phải có cả chữ và số."<br>"Mật khẩu mới phải khác mật khẩu hiện tại." |  |
| 3 | Nhập lại mật khẩu mới | Ô nhập mật khẩu |  | Bắt buộc<br>Giống Mật khẩu mới | "Hãy nhập lại mật khẩu mới."<br>"Mật khẩu nhập lại không khớp." |  |

#### 2) Đặc tả thao tác

##### 2.1) Đổi mật khẩu

Hợp lệ: UPDATE users.password = password_hash(mật khẩu mới), session_regenerate_id(true), hiển thị “Đã đổi mật khẩu.”


## No6.[HR] Công ty > Cấu hình

### CÔNG TY > CẤU HÌNH

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Mã công ty · Tên công ty · Giờ bắt đầu làm · Giờ kết thúc · Nghỉ trưa từ · Nghỉ trưa đến · Số phút cho phép đi muộn · Ngày làm việc · Số ngày phép năm mặc định

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu với giá trị hiện tại của công ty.

**Quyền: chỉ HR (user).** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin, nhân viên hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu theo công ty (SaaS):** mọi câu truy vấn departments / employees / attendances / leave_requests đều có điều kiện `company_id = :cid` (lấy từ session, không lấy từ form / URL); ID không thuộc công ty của HR thì xử lý như **không tồn tại**.

Không có ID trên URL: luôn lấy bản ghi companies WHERE id = company_id của HR đang đăng nhập.

Đổi cấu hình chỉ áp dụng cho các lần chấm công **từ thời điểm lưu**; số phút đi muộn / về sớm đã lưu của ngày cũ không tính lại.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mã công ty | Nhãn hiển thị (tự tính) | companies.code |  |  | Chỉ hiển thị (dùng để nhân viên đăng nhập, không sửa được). |
| 2 | Tên công ty | Ô nhập văn bản | companies.name | Bắt buộc<br>Tối đa 100 ký tự | Hãy nhập tên công ty.<br>Không nhập quá 100 ký tự. |  |
| 3 | Giờ bắt đầu làm | Ô chọn giờ | companies.work_start | Bắt buộc<br>Định dạng H:i | Hãy nhập giờ bắt đầu.<br>Giờ không hợp lệ. |  |
| 4 | Giờ kết thúc | Ô chọn giờ | companies.work_end | Bắt buộc<br>Sau giờ bắt đầu | Hãy nhập giờ kết thúc.<br>Giờ kết thúc phải sau giờ bắt đầu. |  |
| 5 | Nghỉ trưa từ | Ô chọn giờ | companies.break_start | Không bắt buộc<br>Trong khoảng giờ làm | Giờ nghỉ trưa phải nằm trong giờ làm. |  |
| 6 | Nghỉ trưa đến | Ô chọn giờ | companies.break_end | Bắt buộc nếu có Nghỉ trưa từ<br>Sau Nghỉ trưa từ, trong giờ làm | Hãy nhập giờ kết thúc nghỉ trưa.<br>Giờ nghỉ trưa không hợp lệ. |  |
| 7 | Số phút cho phép đi muộn | Ô nhập số | companies.late_grace_minutes | Bắt buộc<br>Số nguyên 0–60 | Hãy nhập số phút.<br>Số phút phải từ 0 đến 60. | Check-in trước hoặc bằng giờ bắt đầu + số phút này: không tính đi muộn. |
| 8 | Ngày làm việc | Ô chọn (chọn nhiều) | Giá trị đã lưu (work_days) của bản ghi đang sửa | Bắt buộc ít nhất 1 ngày | Hãy chọn ít nhất 1 ngày làm việc. | Lưu dạng chuỗi số ISO 1–7 (1 = T2 … 7 = CN), vd "1,2,3,4,5". Ngày không làm việc không tính vắng, không trừ phép. |
| 9 | Số ngày phép năm mặc định | Ô nhập số | companies.annual_leave_days | Bắt buộc<br>0–30, bước 0,5 | Hãy nhập số ngày phép.<br>Số ngày phép từ 0 đến 30, bước 0,5. | Giá trị mặc định khi tạo nhân viên mới (sửa riêng từng người ở màn hình nhân viên). |

##### 1.2) Kiểm tra liên quan nhiều trường

Chỉ kiểm tra khi các trường ở 1.1 đã hợp lệ; lỗi hiển thị phía trên biểu mẫu.

| STT | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|
| 1 | Giờ kết thúc > Giờ bắt đầu; khoảng nghỉ trưa nằm trong giờ làm và Nghỉ trưa đến > Nghỉ trưa từ | Khung giờ làm việc không hợp lệ. |

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Mã công ty · Tên công ty · Giờ bắt đầu làm · Giờ kết thúc · Nghỉ trưa từ · Nghỉ trưa đến · Số phút cho phép đi muộn · Ngày làm việc · Số ngày phép năm mặc định

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Mã công ty | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Tên công ty | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Giờ bắt đầu làm | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Giờ kết thúc | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Nghỉ trưa từ | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 6 | Nghỉ trưa đến | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 7 | Số phút cho phép đi muộn | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 8 | Ngày làm việc | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 9 | Số ngày phép năm mặc định | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Cập nhật

Cập nhật bản ghi được chọn (UPDATE). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc cập nhật dữ liệu (UPDATE)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | companies | name | giá trị của item "Tên công ty" |
| 2 | companies | work_start / work_end / break_start / break_end | các giờ đã nhập (kiểu time) |
| 3 | companies | late_grace_minutes | giá trị đã nhập |
| 4 | companies | work_days | chuỗi mã ngày, vd 1,2,3,4,5 |
| 5 | companies | annual_leave_days | giá trị đã nhập |
| 6 | companies | (điều kiện) | WHERE id = :cid — không nhận id từ form |

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Bạn đã cập nhật thành công cấu hình công ty. · Trở về trang chủ


## No7.[HR] Phòng ban

### PHÒNG BAN

> **Màn hình mẫu:** Từ khóa · Tìm kiếm · Thêm mới · [Danh sách] · Sửa · Xóa · Popup THÊM / SỬA PHÒNG BAN

#### Số phòng ban tìm thấy: XXX

**Màn hình mẫu — bảng danh sách:**

| STT | Mã | Tên phòng ban | Trưởng phòng | Số nhân viên | Thao tác |
|---|---|---|---|---|---|
| 1 | DEV | Phòng Phát triển | Phạm Thị Minh | 18 |  |
| 2 | QA | Phòng Kiểm thử | Đặng Minh Lan | 9 |  |
| 3 | BA | Phòng Phân tích nghiệp vụ | Ngô Thu Khoa | 5 |  |
| 4 | PMO | Phòng Quản lý dự án | Lê Đức Hoa | 4 |  |

#### 0) Trạng thái khởi tạo

**Quyền: chỉ HR (user).** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin, nhân viên hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu theo công ty (SaaS):** mọi câu truy vấn departments / employees / attendances / leave_requests đều có điều kiện `company_id = :cid` (lấy từ session, không lấy từ form / URL); ID không thuộc công ty của HR thì xử lý như **không tồn tại**.

Lấy các bản ghi từ departments và hiển thị theo đặc tả kết quả tìm kiếm. Sắp xếp giảm dần theo ID bản ghi.

Có phân trang: mặc định 10 dòng / trang, cho chọn 10 hoặc 20 dòng / trang.

#### 1) Đặc tả giao diện

##### 1.1) Bộ lọc tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|---|---|---|
| 1 | Từ khóa | Ô nhập văn bản |  |  |  |

##### 1.2) Kết quả tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Diễn giải |
|---|---|---|---|---|
| 1 | Số kết quả tìm kiếm | Nhãn hiển thị | Số bản ghi thỏa mãn điều kiện tìm kiếm |  |
| 2 | STT | Nhãn hiển thị | Số thứ tự tăng dần của bản ghi |  |
| 3 | Mã | Nhãn hiển thị | departments.code |  |
| 4 | Tên phòng ban | Nhãn hiển thị | departments.name |  |
| 5 | Trưởng phòng | Nhãn hiển thị | employees.name của departments.manager_id; rỗng hiển thị “—” |  |
| 6 | Số nhân viên | Nhãn hiển thị | COUNT employees đang làm (status = 1) thuộc phòng ban |  |
| 7 | Xóa | nút |  | Thực hiện chức năng xóa |
| 8 | Sửa | nút |  | Thực hiện chức năng edit |

#### 2) Đặc tả thao tác

##### 2.0) Tìm kiếm

Khi nhấn Tìm kiếm, gửi bộ lọc và truy vấn bảng departments cùng các bảng liên quan theo điều kiện bên dưới. Trường bỏ trống thì không lọc theo trường đó.

| STT | biểu mẫu search | Kiểu so sánh | trường tương ứng trong DB |
|---|---|---|---|
| 1 | (luôn có) | chính xác ( = ) | departments.company_id = công ty của HR |
| 2 | Từ khóa | gần đúng ( LIKE %% ) | departments.code hoặc departments.name |

##### 2.1) Xóa

Khi nhấn Xóa, hiển thị hộp thoại: “Bạn có chắc chắn muốn xóa phòng ban {thông tin bản ghi được chọn}?”

Nếu nhấn Cancel: sẽ đóng hộp thoại và ko xử lý gì

Nếu chọn OK, xóa bản ghi được chọn trong DB và tải lại danh sách.

Không cho xóa phòng ban còn nhân viên (kể cả đã nghỉ việc): “Phòng ban còn nhân viên, không thể xóa.”

Câu DELETE luôn kèm company_id = :cid.

##### 2.2) Thêm mới / Sửa (popup)

Phòng ban ít trường nên **không có màn hình đăng ký / sửa riêng**: bấm Thêm mới hoặc Sửa mở popup THÊM / SỬA PHÒNG BAN ngay trên danh sách (Sửa: điền sẵn dữ liệu lấy bằng fetch GET department.php?id=…, kiểm tra cùng company_id).

Bấm Lưu: fetch POST department.php (JSON). Server validate theo bảng dưới; lỗi trả `{success: false, errors: {...}}`, popup hiện lỗi dưới từng ô và không đóng. Hợp lệ: INSERT / UPDATE (WHERE id = :id AND company_id = :cid), đóng popup, tải lại danh sách và hiện thông báo “Đã lưu phòng ban {tên}.”. Không có bước xác nhận.

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mã phòng ban | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 10 ký tự<br>Chữ in hoa, số<br>Không trùng trong công ty | Hãy nhập mã phòng ban.<br>Không nhập quá 10 ký tự.<br>Mã chỉ gồm chữ in hoa và số.<br>Mã phòng ban đã tồn tại. |  |
| 2 | Tên phòng ban | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 100 ký tự | Hãy nhập tên phòng ban.<br>Không nhập quá 100 ký tự. |  |
| 3 | Trưởng phòng | Danh sách chọn | employees đang làm của công ty, hiển thị “mã – tên” | Không bắt buộc<br>Là nhân viên đang làm của công ty | Trưởng phòng không hợp lệ. | Thêm mới phòng ban khi chưa có nhân viên: để trống, gán sau. |
| 4 | Mô tả | Ô nhập nhiều dòng |  | Không bắt buộc<br>Tối đa 500 ký tự | Không nhập quá 500 ký tự. |  |

Quy tắc lưu dữ liệu

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | departments | company_id | công ty của HR đang đăng nhập (session) |
| 2 | departments | code / name / description | giá trị các item tương ứng |
| 3 | departments | manager_id | ID nhân viên được chọn (đã kiểm tra cùng công ty) hoặc NULL |

Đóng popup: nút Hủy, × hoặc bấm ra nền mờ (không lưu).


## No8.[HR] Nhân viên > tìm kiếm

### NHÂN VIÊN > TÌM KIẾM

> **Màn hình mẫu:** Từ khóa · Phòng ban · Chức danh · Kỹ năng · Trạng thái

#### Số nhân viên tìm thấy: XXX

**Màn hình mẫu — bảng danh sách:**

| STT | Mã | Họ và tên | Phòng ban | Chức danh | Cấp bậc | Kỹ năng | Hợp đồng | Ngày vào làm | Trạng thái | Thao tác |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | NV0093 | <a href="#@nvedit">Phạm Thị Minh</a> | Phòng Phát triển | Developer | Intern | PHP, React / Vue, Tiếng Anh | Thử việc | 2019-01-01 | <span class="tg ok">Đang làm</span> |  |
| 2 | NV0092 | <a href="#@nvedit">Hoàng Thị Hải</a> | Phòng Phát triển | Developer | Middle | .NET, Tiếng Nhật | Chính thức | 2020-02-02 | <span class="tg ok">Đang làm</span> |  |
| 3 | NV0091 | <a href="#@nvedit">Vũ Thị Cường</a> | Phòng Phát triển | Developer | Intern | Python, AWS | Chính thức | 2021-03-03 | <span class="tg ok">Đang làm</span> |  |
| 4 | NV0090 | <a href="#@nvedit">Đặng Minh Lan</a> | Phòng Kiểm thử | Tester / QA | Middle | JavaScript, SQL | Chính thức | 2022-04-04 | <span class="tg ok">Đang làm</span> |  |

#### 0) Trạng thái khởi tạo

**Quyền: chỉ HR (user).** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin, nhân viên hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu theo công ty (SaaS):** mọi câu truy vấn departments / employees / attendances / leave_requests đều có điều kiện `company_id = :cid` (lấy từ session, không lấy từ form / URL); ID không thuộc công ty của HR thì xử lý như **không tồn tại**.

Lấy các bản ghi từ employees và hiển thị theo đặc tả kết quả tìm kiếm. Sắp xếp giảm dần theo ID bản ghi.

Có phân trang: mặc định 10 dòng / trang, cho chọn 10 hoặc 20 dòng / trang.

#### 1) Đặc tả giao diện

##### 1.1) Bộ lọc tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|---|---|---|
| 1 | Từ khóa | Ô nhập văn bản |  |  |  |
| 2 | Phòng ban | Danh sách chọn | departments của công ty |  |  |
| 3 | Chức danh | Danh sách chọn |  |  |  |
| 4 | Kỹ năng | Ô chọn (chọn nhiều) | skills (có ít nhất 1 kỹ năng được chọn) |  |  |
| 5 | Trạng thái | Ô chọn (chọn nhiều) | Mặc định chọn Đang làm |  |  |

##### 1.2) Kết quả tìm kiếm

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Diễn giải |
|---|---|---|---|---|
| 1 | Số kết quả tìm kiếm | Nhãn hiển thị | Số bản ghi thỏa mãn điều kiện tìm kiếm |  |
| 2 | STT | Nhãn hiển thị | Số thứ tự tăng dần của bản ghi |  |
| 3 | Mã | Nhãn hiển thị | employees.code |  |
| 4 | Họ và tên | Nhãn hiển thị | employees.name — link sang màn hình Sửa |  |
| 5 | Phòng ban | Nhãn hiển thị | departments.name |  |
| 6 | Chức danh / Cấp bậc / Hợp đồng | Nhãn hiển thị | tên hiển thị của mã tương ứng |  |
| 7 | Kỹ năng | Nhãn hiển thị | skills.name (JOIN employee_skills.skill_code) nối bằng dấu phẩy |  |
| 8 | Ngày vào làm | Nhãn hiển thị | employees.join_date |  |
| 9 | Trạng thái | Nhãn hiển thị | nhãn Đang làm / Đã nghỉ việc |  |
| 10 | Xóa | nút |  | Thực hiện chức năng xóa |
| 11 | Sửa | nút |  | Thực hiện chức năng edit |

#### 2) Đặc tả thao tác

##### 2.0) Tìm kiếm

Khi nhấn Tìm kiếm, gửi bộ lọc và truy vấn bảng employees cùng các bảng liên quan theo điều kiện bên dưới. Trường bỏ trống thì không lọc theo trường đó.

| STT | biểu mẫu search | Kiểu so sánh | trường tương ứng trong DB |
|---|---|---|---|
| 1 | (luôn có) | chính xác ( = ) | employees.company_id = công ty của HR |
| 2 | Từ khóa | gần đúng ( LIKE %% ) | employees.code, name, email hoặc phone |
| 3 | Phòng ban | chính xác ( = ) | employees.department_id |
| 4 | Chức danh | chính xác ( = ) | employees.job_title |
| 5 | Kỹ năng | EXISTS employee_skills có skill_code IN (các ô được chọn) | employee_skills.skill_code |
| 6 | Trạng thái | IN (các ô được chọn) | employees.status |

##### 2.1) Xóa

Khi nhấn Xóa, hiển thị hộp thoại: “Bạn có chắc chắn muốn xóa nhân viên {thông tin bản ghi được chọn}?”

Nếu nhấn Cancel: sẽ đóng hộp thoại và ko xử lý gì

Nếu chọn OK, xóa bản ghi được chọn trong DB và tải lại danh sách.

Không cho xóa nhân viên đã có chấm công hoặc đơn nghỉ phép: “Nhân viên đã có dữ liệu chấm công / nghỉ phép, không thể xóa. Hãy chuyển trạng thái Đã nghỉ việc.”

Nhân viên đang là trưởng phòng: xóa xong đặt departments.manager_id = NULL. Câu DELETE kèm company_id = :cid.

##### 2.2) Sửa

Khi nhấn Sửa, chuyển sang màn hình sửa nhân viên. Truyền ID bản ghi được chọn trên URL để tải đúng dữ liệu.


## No9.[HR] Nhân viên > Đăng ký

### NHÂN VIÊN > ĐĂNG KÝ

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Mã nhân viên · Họ và tên · Email đăng nhập · Số điện thoại · Ngày sinh · Giới tính · Ảnh đại diện · Phòng ban · Chức danh · Cấp bậc · Kỹ năng · Loại hợp đồng · Ngày vào làm · Số ngày phép / năm

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu trống.

**Quyền: chỉ HR (user).** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin, nhân viên hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu theo công ty (SaaS):** mọi câu truy vấn departments / employees / attendances / leave_requests đều có điều kiện `company_id = :cid` (lấy từ session, không lấy từ form / URL); ID không thuộc công ty của HR thì xử lý như **không tồn tại**.

Các giá trị của phòng ban: departments WHERE company_id = :cid. Kỹ năng: tất cả bảng skills.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mã nhân viên | Ô nhập văn bản |  | Không bắt buộc khi thêm (bắt buộc khi sửa)<br>Tối đa 10 ký tự<br>Chữ in hoa, số<br>Không trùng trong công ty | Hãy nhập mã nhân viên.<br>Không nhập quá 10 ký tự.<br>Mã chỉ gồm chữ in hoa và số.<br>Mã nhân viên đã tồn tại. | Để trống khi thêm: tự sinh NV + 4 chữ số = số lớn nhất của công ty + 1 (sinh trong transaction). |
| 2 | Họ và tên | Ô nhập văn bản |  | Bắt buộc<br>Tối đa 100 ký tự | Hãy nhập họ và tên.<br>Không nhập quá 100 ký tự. |  |
| 3 | Email đăng nhập | Ô nhập văn bản |  | Bắt buộc<br>Đúng định dạng email<br>Không trùng trong công ty | Hãy nhập email.<br>Email không đúng định dạng.<br>Email đã được dùng cho nhân viên khác. | Nhân viên đăng nhập bằng Mã công ty + email này. Email chỉ cần duy nhất trong 1 công ty (UNIQUE (company_id, email)). Thêm mới: gửi email mời đặt mật khẩu tới địa chỉ này. |
| 4 | Số điện thoại | Ô nhập văn bản |  | Không bắt buộc<br>10–11 chữ số, bắt đầu bằng 0 | Số điện thoại không hợp lệ. |  |
| 5 | Ngày sinh | Ô chọn ngày |  | Không bắt buộc<br>Tuổi từ 16 đến 70 | Ngày sinh không hợp lệ (tuổi từ 16 đến 70). |  |
| 6 | Giới tính | Nút chọn một | {1: Nam, 2: Nữ, 3: Khác} | Bắt buộc | Hãy chọn giới tính. |  |
| 7 | Ảnh đại diện | Chọn tệp |  | Không bắt buộc<br>jpg, jpeg, png; tối đa 2MB | Ảnh phải là jpg, jpeg, png và không quá 2MB. | Lưu web/avatar/employee, DB chỉ lưu tên tệp. |
| 8 | Phòng ban | Danh sách chọn | departments của công ty | Bắt buộc<br>Thuộc công ty của HR | Hãy chọn phòng ban.<br>Phòng ban không hợp lệ. |  |
| 9 | Chức danh | Danh sách chọn | {1: Developer, 2: Tester / QA, 3: BA, 4: PM, 5: Designer, 6: DevOps, 7: HR, 8: Kế toán, 9: Khác} | Bắt buộc | Hãy chọn chức danh. |  |
| 10 | Cấp bậc | Danh sách chọn | {1: Intern, 2: Fresher, 3: Junior, 4: Middle, 5: Senior, 6: Lead, 7: Manager} | Bắt buộc | Hãy chọn cấp bậc. |  |
| 11 | Kỹ năng | Ô chọn (chọn nhiều) | Các bản ghi bảng skills (sắp theo sort_order) | Không bắt buộc<br>Giá trị phải có trong bảng skills | Kỹ năng không hợp lệ. | Danh mục kỹ năng định nghĩa trong DB (skills: code + name), bảng nối employee_skills chỉ lưu skill_code. |
| 12 | Loại hợp đồng | Danh sách chọn | {1: Thử việc, 2: Chính thức, 3: Part-time, 4: Freelance} | Bắt buộc | Hãy chọn loại hợp đồng. |  |
| 13 | Ngày vào làm | Ô chọn ngày |  | Bắt buộc<br>Không sau hôm nay + 60 ngày | Hãy nhập ngày vào làm.<br>Ngày vào làm không hợp lệ. |  |
| 14 | Số ngày phép / năm | Ô nhập số | Mặc định: companies.annual_leave_days | Bắt buộc<br>0–30, bước 0,5 | Hãy nhập số ngày phép.<br>Số ngày phép từ 0 đến 30, bước 0,5. | Số ngày phép năm của năm hiện tại (Thử việc / Freelance thường đặt 0). |

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Mã nhân viên · Họ và tên · Email đăng nhập · Số điện thoại · Ngày sinh · Giới tính · Ảnh đại diện · Phòng ban · Chức danh · Cấp bậc · Kỹ năng · Loại hợp đồng · Ngày vào làm · Số ngày phép / năm

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Mã nhân viên | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Họ và tên | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Email đăng nhập | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Số điện thoại | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Ngày sinh | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 6 | Giới tính | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 7 | Ảnh đại diện | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 8 | Phòng ban | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 9 | Chức danh | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 10 | Cấp bậc | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 11 | Kỹ năng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 12 | Loại hợp đồng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 13 | Ngày vào làm | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 14 | Số ngày phép / năm | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Đăng ký

Thêm bản ghi mới (INSERT). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc thêm dữ liệu (INSERT)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | employees | company_id | công ty của HR (session) |
| 2 | employees | code / name / email / phone / birthday / gender / department_id / job_title / level / contract_type / join_date / leave_days_per_year | giá trị các item tương ứng (mã trống thì tự sinh) |
| 3 | employees | avatar | tên tệp mới trong web/avatar/employee hoặc rỗng |
| 4 | employee_skills | employee_id, skill_code | mỗi kỹ năng được chọn 1 bản ghi (Sửa: xóa cũ rồi thêm lại) |
| 5 | employees | status | 1 (Đang làm) |
| 6 | employees | password | NULL (chưa đặt mật khẩu) |
| 7 | employees | password_token | bin2hex(random_bytes(32)) |
| 8 | employees | token_expired | thời điểm hiện tại + 72 giờ |

Gửi email mời đặt mật khẩu (sau khi INSERT thành công)

| STT | Mục | Nội dung |
|---|---|---|
| 1 | Người nhận | employees.email vừa tạo |
| 2 | Tiêu đề | [Quản lý nhân sự (HRM)] Mời bạn đặt mật khẩu tài khoản nhân viên |
| 3 | Nội dung | Tên nhân viên, tên công ty, **mã công ty**, email đăng nhập, link employee_password.php?token={password_token} (hiệu lực 72 giờ, dùng 1 lần) |

INSERT employees + employee_skills trong 1 transaction; gửi email sau khi commit. Gửi email thất bại: vẫn giữ nhân viên, báo “Đã tạo nhân viên nhưng chưa gửi được email mời. Hãy bấm Gửi lại email ở màn hình Sửa.” (ghi error_log()).

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Bạn đã đăng ký thành công nhân viên. · Trở về trang chủ


## No10.[HR] Nhân viên > Sửa

### NHÂN VIÊN > SỬA

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Mã nhân viên · Họ và tên · Email đăng nhập · Số điện thoại · Ngày sinh · Giới tính · Ảnh đại diện · Phòng ban · Chức danh · Cấp bậc · Kỹ năng · Loại hợp đồng · Ngày vào làm · Số ngày phép / năm · Trạng thái · Ngày nghỉ việc

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu với các giá trị tương ứng trong DB của bản ghi được chọn (ID truyền trên URL). Nếu ID không tồn tại, quay về màn hình tìm kiếm.

**Quyền: chỉ HR (user).** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin, nhân viên hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu theo công ty (SaaS):** mọi câu truy vấn departments / employees / attendances / leave_requests đều có điều kiện `company_id = :cid` (lấy từ session, không lấy từ form / URL); ID không thuộc công ty của HR thì xử lý như **không tồn tại**.

Các giá trị của phòng ban: departments WHERE company_id = :cid. Kỹ năng: tất cả bảng skills.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mã nhân viên | Ô nhập văn bản | employees.code | Không bắt buộc khi thêm (bắt buộc khi sửa)<br>Tối đa 10 ký tự<br>Chữ in hoa, số<br>Không trùng trong công ty | Hãy nhập mã nhân viên.<br>Không nhập quá 10 ký tự.<br>Mã chỉ gồm chữ in hoa và số.<br>Mã nhân viên đã tồn tại. | Để trống khi thêm: tự sinh NV + 4 chữ số = số lớn nhất của công ty + 1 (sinh trong transaction). |
| 2 | Họ và tên | Ô nhập văn bản | employees.name | Bắt buộc<br>Tối đa 100 ký tự | Hãy nhập họ và tên.<br>Không nhập quá 100 ký tự. |  |
| 3 | Email đăng nhập | Ô nhập văn bản | employees.email | Bắt buộc<br>Đúng định dạng email<br>Không trùng trong công ty | Hãy nhập email.<br>Email không đúng định dạng.<br>Email đã được dùng cho nhân viên khác. | Nhân viên đăng nhập bằng Mã công ty + email này. Email chỉ cần duy nhất trong 1 công ty (UNIQUE (company_id, email)). Thêm mới: gửi email mời đặt mật khẩu tới địa chỉ này. |
| 4 | Số điện thoại | Ô nhập văn bản | employees.phone | Không bắt buộc<br>10–11 chữ số, bắt đầu bằng 0 | Số điện thoại không hợp lệ. |  |
| 5 | Ngày sinh | Ô chọn ngày | employees.birthday | Không bắt buộc<br>Tuổi từ 16 đến 70 | Ngày sinh không hợp lệ (tuổi từ 16 đến 70). |  |
| 6 | Giới tính | Nút chọn một | employees.gender | Bắt buộc | Hãy chọn giới tính. |  |
| 7 | Ảnh đại diện | Chọn tệp | employees.avatar | Không bắt buộc<br>jpg, jpeg, png; tối đa 2MB | Ảnh phải là jpg, jpeg, png và không quá 2MB. | Lưu web/avatar/employee, DB chỉ lưu tên tệp. |
| 8 | Phòng ban | Danh sách chọn | employees.department_id | Bắt buộc<br>Thuộc công ty của HR | Hãy chọn phòng ban.<br>Phòng ban không hợp lệ. |  |
| 9 | Chức danh | Danh sách chọn | employees.job_title | Bắt buộc | Hãy chọn chức danh. |  |
| 10 | Cấp bậc | Danh sách chọn | employees.level | Bắt buộc | Hãy chọn cấp bậc. |  |
| 11 | Kỹ năng | Ô chọn (chọn nhiều) | Giá trị đã lưu (employee_skills) của bản ghi đang sửa | Không bắt buộc<br>Giá trị phải có trong bảng skills | Kỹ năng không hợp lệ. | Danh mục kỹ năng định nghĩa trong DB (skills: code + name), bảng nối employee_skills chỉ lưu skill_code. |
| 12 | Loại hợp đồng | Danh sách chọn | employees.contract_type | Bắt buộc | Hãy chọn loại hợp đồng. |  |
| 13 | Ngày vào làm | Ô chọn ngày | employees.join_date | Bắt buộc<br>Không sau hôm nay + 60 ngày | Hãy nhập ngày vào làm.<br>Ngày vào làm không hợp lệ. |  |
| 14 | Số ngày phép / năm | Ô nhập số | employees.leave_days_per_year | Bắt buộc<br>0–30, bước 0,5 | Hãy nhập số ngày phép.<br>Số ngày phép từ 0 đến 30, bước 0,5. | Số ngày phép năm của năm hiện tại (Thử việc / Freelance thường đặt 0). |
| 15 | Trạng thái | Nút chọn một | employees.status | Bắt buộc | Hãy chọn trạng thái. | Chỉ có ở màn hình Sửa. Đã nghỉ việc: không đăng nhập được, không hiện ở chấm công các tháng sau ngày nghỉ việc; dữ liệu cũ vẫn giữ. |
| 16 | Ngày nghỉ việc | Ô chọn ngày | employees.resign_date | Bắt buộc khi Đã nghỉ việc<br>≥ Ngày vào làm | Hãy nhập ngày nghỉ việc.<br>Ngày nghỉ việc phải sau ngày vào làm. |  |

##### 1.2) Kiểm tra liên quan nhiều trường

Chỉ kiểm tra khi các trường ở 1.1 đã hợp lệ; lỗi hiển thị phía trên biểu mẫu.

| STT | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|
| 1 | Trạng thái = Đã nghỉ việc thì phải có Ngày nghỉ việc ≥ Ngày vào làm | Ngày nghỉ việc không hợp lệ. |

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

##### 2.2) Gửi email đặt mật khẩu

Nút ở cuối biểu mẫu (chỉ khi nhân viên Đang làm). Nhãn: “Gửi lại email mời” nếu employees.password còn NULL, “Gửi email đặt lại mật khẩu” nếu đã có mật khẩu. Hộp thoại xác nhận → sinh password_token mới, token_expired = +72 giờ (token cũ hết hiệu lực), gửi email giống email mời; mật khẩu cũ vẫn dùng được cho tới khi nhân viên đặt mật khẩu mới. Thông báo “Đã gửi email tới {email}.”

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Mã nhân viên · Họ và tên · Email đăng nhập · Số điện thoại · Ngày sinh · Giới tính · Ảnh đại diện · Phòng ban · Chức danh · Cấp bậc · Kỹ năng · Loại hợp đồng · Ngày vào làm · Số ngày phép / năm · Trạng thái · Ngày nghỉ việc

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Mã nhân viên | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Họ và tên | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Email đăng nhập | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Số điện thoại | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Ngày sinh | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 6 | Giới tính | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 7 | Ảnh đại diện | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 8 | Phòng ban | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 9 | Chức danh | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 10 | Cấp bậc | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 11 | Kỹ năng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 12 | Loại hợp đồng | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 13 | Ngày vào làm | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 14 | Số ngày phép / năm | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 15 | Trạng thái | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 16 | Ngày nghỉ việc | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Cập nhật

Cập nhật bản ghi được chọn (UPDATE). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc cập nhật dữ liệu (UPDATE)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | employees | company_id | công ty của HR (session) |
| 2 | employees | code / name / email / phone / birthday / gender / department_id / job_title / level / contract_type / join_date / leave_days_per_year | giá trị các item tương ứng (mã trống thì tự sinh) |
| 3 | employees | avatar | tên tệp mới trong web/avatar/employee hoặc rỗng |
| 4 | employee_skills | employee_id, skill_code | mỗi kỹ năng được chọn 1 bản ghi (Sửa: xóa cũ rồi thêm lại) |
| 5 | employees | status / resign_date | giá trị các item tương ứng |

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Bạn đã cập nhật thành công nhân viên. · Trở về trang chủ


## No11.[HR] Chấm công > Bảng công tháng

### CHẤM CÔNG > BẢNG CÔNG THÁNG

> **Màn hình mẫu:** Tháng · Phòng ban · Từ khóa · Xem · Export CSV · [Lưới: nhân viên × ngày trong tháng, ký hiệu trạng thái] · [Cột tổng] · Popup chi tiết / sửa công

#### 0) Trạng thái khởi tạo

**Quyền: chỉ HR (user).** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin, nhân viên hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu theo công ty (SaaS):** mọi câu truy vấn departments / employees / attendances / leave_requests đều có điều kiện `company_id = :cid` (lấy từ session, không lấy từ form / URL); ID không thuộc công ty của HR thì xử lý như **không tồn tại**.

Mặc định tháng hiện tại, tất cả phòng ban. Lấy employees của công ty **đang làm trong tháng** (join_date ≤ cuối tháng và (resign_date NULL hoặc ≥ đầu tháng)), sắp theo phòng ban rồi mã nhân viên; phân trang 20 nhân viên / trang. Lấy attendances và leave_requests Đã duyệt của các nhân viên đó trong tháng (2 câu truy vấn, không truy vấn từng ô).

#### 1) Đặc tả giao diện

##### 1.1) Bộ lọc

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Tháng | Ô chọn tháng | Tháng hiện tại | Bắt buộc<br>Không sau tháng hiện tại | Hãy chọn tháng.<br>Không chọn tháng trong tương lai. |  |
| 2 | Phòng ban | Danh sách chọn | departments của công ty |  |  | Không chọn = tất cả |
| 3 | Từ khóa | Ô nhập văn bản |  |  |  | Mã hoặc tên nhân viên |

##### 1.2) Lưới bảng công

| STT | Thành phần | Nội dung |
|---|---|---|
| 1 | Hàng | Mỗi nhân viên 1 hàng: Mã, Họ và tên (cố định bên trái) |
| 2 | Cột ngày | Ngày 1 → cuối tháng, tiêu đề có số ngày + thứ; ngày không làm việc (theo companies.work_days) tô nền xám |
| 3 | Ô | Ký hiệu trạng thái ngày (bảng 1.3). Ngày tương lai để trống. Rê chuột hiện tooltip giờ vào – ra |
| 4 | Cột tổng | Công (số ngày có đủ giờ vào và ra, cộng 0,5 với ngày nửa ngày phép có làm nửa còn lại), Muộn (lần), Sớm (lần), Phép (ngày có lương: Phép năm + Nghỉ ốm + Việc riêng có lương), KL (ngày không lương), Vắng (ngày) |
| 5 | Chú giải | Dòng giải thích các ký hiệu dưới lưới |

##### 1.3) Quy tắc ký hiệu (xét theo thứ tự, gặp điều kiện đầu tiên thì dừng)

| STT | Ký hiệu | Điều kiện |
|---|---|---|
| 1 | (nền xám) | Không phải ngày làm việc và không có chấm công |
| 2 | P / ½P / KL | Có đơn nghỉ Đã duyệt phủ ngày đó (KL: loại Nghỉ không lương; ½P: half_day ≠ 0) |
| 3 | • | Ngày hôm nay, đã check-in, chưa check-out |
| 4 | T | Ngày đã qua, có check-in nhưng không có check-out |
| 5 | M / S | late_minutes > 0 (M); early_minutes > 0 (S); cả hai thì hiển thị “MS” |
| 6 | ✓ | Có đủ giờ vào, ra, không muộn / sớm |
| 7 | V | Ngày làm việc đã qua (hoặc hôm nay sau giờ kết thúc), không chấm công, không có đơn Đã duyệt |

#### 2) Đặc tả thao tác

##### 2.1) Xem

Gửi bộ lọc, tải lại lưới.

##### 2.2) Bấm vào ô ngày (popup CHI TIẾT / SỬA CÔNG)

Mở popup: nhân viên, ngày, giờ vào / ra hiện tại, IP, số phút muộn / sớm, đơn nghỉ (nếu có), lần sửa gần nhất. HR được sửa Giờ vào, Giờ ra (ô chọn giờ) và **bắt buộc** nhập Lý do sửa (tối đa 255 ký tự). Không cho sửa ngày tương lai.

| STT | Kiểm tra | Thông báo lỗi |
|---|---|---|
| 1 | Lý do sửa bắt buộc | Hãy nhập lý do sửa công. |
| 2 | Có Giờ ra thì phải có Giờ vào và Giờ ra > Giờ vào | Giờ ra phải sau giờ vào. |
| 3 | Ngày ≤ hôm nay; nhân viên thuộc công ty | Không thể sửa công ngày này. |

Lưu: fetch POST attendance.php (action = edit). Chưa có bản ghi thì INSERT, có thì UPDATE; tính lại late_minutes, early_minutes, work_minutes theo cấu hình hiện tại; ghi edited_by = HR, edited_reason. Thành công: đóng popup, cập nhật ô và cột tổng của hàng đó.

##### 2.3) Export CSV

Xuất bảng công theo bộ lọc (tất cả nhân viên, không chỉ trang đang xem): tên tệp attendance_{YYYY-mm}.csv, UTF-8 có BOM, fputcsv(). Cột: Mã, Họ và tên, Phòng ban, các ngày 1…n (ký hiệu), Công, Muộn, Sớm, Phép, KL, Vắng. Chống CSV injection như các đề khác.


## No12.[HR] Nghỉ phép > Duyệt đơn

### NGHỈ PHÉP > DUYỆT ĐƠN

> **Màn hình mẫu:** Trạng thái · Loại nghỉ · Phòng ban · Từ khóa · Từ ngày · Đến ngày · Tìm kiếm · [Danh sách đơn] · Duyệt · Từ chối (popup nhập lý do)

#### 0) Trạng thái khởi tạo

**Quyền: chỉ HR (user).** Kiểm tra $_SESSION['user'] và users.status = 1 ở đầu trang / API (phía server); admin, nhân viên hoặc chưa đăng nhập thì chuyển về màn hình ĐĂNG NHẬP (API trả lỗi 403). **Dữ liệu theo công ty (SaaS):** mọi câu truy vấn departments / employees / attendances / leave_requests đều có điều kiện `company_id = :cid` (lấy từ session, không lấy từ form / URL); ID không thuộc công ty của HR thì xử lý như **không tồn tại**.

Mặc định lọc trạng thái Chờ duyệt, sắp ngày gửi tăng dần (đơn cũ lên đầu). Phân trang 10 / 20.

#### 1) Đặc tả giao diện

##### 1.1) Bộ lọc

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Trạng thái | Ô chọn (chọn nhiều) | Chọn sẵn Chờ duyệt |  |  | IN leave_requests.status |
| 2 | Loại nghỉ | Danh sách chọn | {1 … 4} |  |  |  |
| 3 | Phòng ban | Danh sách chọn | departments của công ty |  |  |  |
| 4 | Từ khóa | Ô nhập văn bản |  |  |  | Mã / tên nhân viên |
| 5 | Từ ngày / Đến ngày | Ô chọn ngày |  | Từ ≤ Đến | Từ ngày phải trước hoặc bằng Đến ngày. | Lọc đơn có khoảng nghỉ giao với khoảng này |

##### 1.2) Kết quả

| STT | Cột | Nguồn dữ liệu |
|---|---|---|
| 1 | Ngày gửi | leave_requests.created (Y-m-d) |
| 2 | Nhân viên | employees.code – name; phòng ban |
| 3 | Loại nghỉ | tên hiển thị leave_type |
| 4 | Thời gian | start_date – end_date; 1 ngày thì kèm (sáng) / (chiều) |
| 5 | Số ngày | leave_requests.days |
| 6 | Lý do | leave_requests.reason (cắt 50 ký tự, rê chuột xem đủ) |
| 7 | Phép còn lại | Chỉ với loại Phép năm: phép còn lại của nhân viên **trước** khi duyệt đơn này; < số ngày của đơn thì chữ đỏ |
| 8 | Trạng thái | nhãn màu; Từ chối kèm lý do |
| 9 | Thao tác | Duyệt, Từ chối — chỉ hiện với đơn Chờ duyệt |

#### 2) Đặc tả thao tác

##### 2.1) Duyệt

Hộp thoại “Duyệt đơn {loại} của {tên} ({thời gian}, {số ngày} ngày)?”. OK: fetch POST leave.php (action = approve). Server kiểm tra đơn thuộc công ty và còn Chờ duyệt (UPDATE … WHERE id = :id AND company_id = :cid AND status = 1, kiểm tra số dòng bị ảnh hưởng để tránh 2 lần duyệt). Loại Phép năm: kiểm tra lại phép còn lại ≥ số ngày, thiếu thì báo “Nhân viên không đủ ngày phép năm.” Thành công: status = 2, approved_by, approved_at; gửi email báo nhân viên; cập nhật dòng trên bảng.

##### 2.2) Từ chối

Mở popup nhập **Lý do từ chối** (bắt buộc, tối đa 255 ký tự). Lưu: status = 3, reject_reason, approved_by, approved_at; gửi email báo nhân viên kèm lý do.


## No13.[NV] Đặt mật khẩu

### NHÂN VIÊN > ĐẶT MẬT KHẨU

> **Màn hình mẫu:** Công ty · Nhân viên · Email (chỉ đọc) · Mật khẩu · Nhập lại mật khẩu · Lưu mật khẩu · [Hoàn tất] · [Liên kết không hợp lệ / hết hạn]

#### 0) Trạng thái khởi tạo

Không cần đăng nhập. Mở từ link trong email mời / email đặt lại mật khẩu: employee_password.php?token=…

Tìm employees WHERE password_token = :token AND token_expired >= NOW() AND status = 1. Không có: hiển thị khối LIÊN KẾT KHÔNG HỢP LỆ (không nói rõ lý do là sai hay hết hạn). Đang đăng nhập với vai trò khác: vẫn cho đặt mật khẩu nhưng không tự đăng nhập.

#### 1) Đặc tả giao diện

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Công ty | Nhãn hiển thị | companies.name (mã công ty) |  |  | Nhắc nhân viên mã công ty dùng để đăng nhập |
| 2 | Nhân viên | Nhãn hiển thị | employees.code – name |  |  |  |
| 3 | Email | Nhãn hiển thị | employees.email |  |  |  |
| 4 | Mật khẩu | Ô nhập mật khẩu |  | Bắt buộc<br>8–32 ký tự<br>Có chữ và số | Hãy nhập mật khẩu.<br>Mật khẩu từ 8 đến 32 ký tự.<br>Mật khẩu phải có cả chữ và số. |  |
| 5 | Nhập lại mật khẩu | Ô nhập mật khẩu |  | Bắt buộc<br>Giống Mật khẩu | Hãy nhập lại mật khẩu.<br>Mật khẩu nhập lại không khớp. |  |

#### 2) Đặc tả thao tác

##### 2.1) Lưu mật khẩu

Kiểm tra lại token (còn hạn). Hợp lệ: UPDATE employees SET password = password_hash(…), password_token = NULL, token_expired = NULL. Hiển thị HOÀN TẤT: “Đặt mật khẩu thành công. Đăng nhập với Mã công ty {code} và email {email}.” + link Đăng nhập.


## No14.[NV] Chấm công

### NHÂN VIÊN > CHẤM CÔNG

> **Màn hình mẫu:** [Khối chấm công: giờ hiện tại · trạng thái hôm nay · Check-in / Check-out] · Tháng · [Thẻ tổng hợp tháng] · [Lịch sử chấm công trong tháng]

#### 0) Trạng thái khởi tạo

**Quyền: chỉ nhân viên.** Kiểm tra $_SESSION['employee'] ở đầu trang / API; mỗi request đọc lại employees.status = 1 (đang làm) và tài khoản HR của công ty còn hoạt động, không thỏa thì hủy session, về ĐĂNG NHẬP. **Nhân viên chỉ thấy dữ liệu của chính mình:** điều kiện `employee_id = :eid AND company_id = :cid` lấy từ session.

Lấy cấu hình giờ làm của công ty, bản ghi attendances hôm nay của nhân viên và lịch sử tháng hiện tại.

#### 1) Đặc tả giao diện

##### 1.1) Khối chấm công

| STT | Thành phần | Nội dung |
|---|---|---|
| 1 | Đồng hồ | Giờ **server** lúc tải trang (H:i:s), JavaScript chạy tiếp từng giây chỉ để hiển thị; ngày + thứ |
| 2 | Trạng thái hôm nay | Chưa check-in / Đã check-in lúc H:i (đúng giờ hoặc muộn N phút) / Đã check-out lúc H:i (làm X giờ Y phút) / Đang nghỉ phép (đơn đã duyệt) |
| 3 | Nút | Chưa check-in: **Check-in**. Đã check-in: **Check-out** (được bấm lại để cập nhật giờ ra). Không phải ngày làm việc: vẫn cho chấm công, ghi chú “Ngoài ngày làm việc” |
| 4 | Giờ làm công ty | companies.work_start – work_end, nghỉ trưa, số phút cho phép muộn |

##### 1.2) Tổng hợp tháng và lịch sử

| STT | Thành phần | Nội dung |
|---|---|---|
| 1 | Tháng | Ô chọn tháng, mặc định tháng hiện tại; không chọn tháng tương lai |
| 2 | Thẻ | Ngày công · Đi muộn (lần, tổng phút) · Về sớm (lần) · Nghỉ phép (ngày) · Phép năm còn lại |
| 3 | Bảng | Mỗi ngày trong tháng (đến hôm nay) 1 dòng: Ngày, Thứ, Giờ vào, Giờ ra, Giờ làm, Muộn (phút), Sớm (phút), Trạng thái (ký hiệu như bảng công của HR), Ghi chú (“HR đã sửa: {lý do}”, tên đơn nghỉ…). Ngày không làm việc: chữ xám |

#### 2) Đặc tả thao tác

##### 2.1) Check-in

fetch POST attendance.php (action = check_in), **không gửi giờ** từ trình duyệt. Server:

1) employee_id, company_id lấy từ session; work_date = ngày hiện tại của server; 2) đã có bản ghi hôm nay → báo “Bạn đã check-in hôm nay lúc H:i.”; 3) INSERT attendances (check_in = NOW(), check_in_ip, late_minutes = max(0, phút(check_in − work_start)) nếu check_in > work_start + late_grace_minutes, ngược lại 0). UNIQUE (employee_id, work_date) chặn bấm 2 lần cùng lúc. Trả JSON, cập nhật khối trạng thái không tải lại trang.

##### 2.2) Check-out

fetch POST attendance.php (action = check_out). Chưa check-in hôm nay → “Bạn chưa check-in hôm nay.” Có: UPDATE check_out = NOW(), check_out_ip, early_minutes = max(0, phút(work_end − check_out)), work_minutes = (check_out − check_in) − phần giao với nghỉ trưa. Bấm lại: ghi đè giờ ra mới (hộp thoại xác nhận “Cập nhật giờ ra thành H:i?”).

Quên check-out qua ngày: không check-out bù được; ngày đó hiện “T” (thiếu giờ ra), nhân viên báo HR sửa công.


## No15.[NV] Nghỉ phép > Đơn của tôi

### NGHỈ PHÉP > ĐƠN CỦA TÔI

> **Màn hình mẫu:** Năm · [Thẻ: Phép năm · Đã dùng · Chờ duyệt · Còn lại] · Tạo đơn · [Danh sách đơn] · Hủy

#### 0) Trạng thái khởi tạo

**Quyền: chỉ nhân viên.** Kiểm tra $_SESSION['employee'] ở đầu trang / API; mỗi request đọc lại employees.status = 1 (đang làm) và tài khoản HR của công ty còn hoạt động, không thỏa thì hủy session, về ĐĂNG NHẬP. **Nhân viên chỉ thấy dữ liệu của chính mình:** điều kiện `employee_id = :eid AND company_id = :cid` lấy từ session.

Mặc định năm hiện tại. Lấy leave_requests của nhân viên có start_date trong năm, sắp created giảm dần.

#### 1) Đặc tả giao diện

| STT | Thành phần | Nội dung |
|---|---|---|
| 1 | Năm | Danh sách chọn: các năm từ năm vào làm đến năm hiện tại |
| 2 | Phép năm | employees.leave_days_per_year |
| 3 | Đã dùng | SUM(days) đơn Phép năm Đã duyệt trong năm |
| 4 | Chờ duyệt | SUM(days) đơn Phép năm Chờ duyệt trong năm |
| 5 | Còn lại | Phép năm − Đã dùng − Chờ duyệt (đơn chờ duyệt được giữ chỗ để không xin vượt phép) |
| 6 | Bảng | Ngày gửi, Loại nghỉ, Thời gian, Số ngày, Lý do, Trạng thái (Từ chối kèm lý do), Người duyệt / ngày duyệt, Thao tác |
| 7 | Hủy | Hiện với đơn Chờ duyệt, hoặc Đã duyệt mà start_date > hôm nay |

#### 2) Đặc tả thao tác

##### 2.1) Tạo đơn

Chuyển sang Nghỉ phép > Tạo đơn.

##### 2.2) Hủy

Hộp thoại xác nhận. fetch POST leave.php (action = cancel): kiểm tra đơn của chính nhân viên (employee_id từ session) và còn điều kiện hủy; status = 4. Hủy đơn Đã duyệt: gửi email báo HR. Cập nhật bảng và các thẻ.


## No16.[NV] Nghỉ phép > Tạo đơn

### NGHỈ PHÉP > TẠO ĐƠN

### 1) NHẬP THÔNG TIN

> **Màn hình mẫu:** Loại nghỉ · Từ ngày · Đến ngày · Buổi · Số ngày nghỉ · Lý do

#### 0) Trạng thái khởi tạo

Hiển thị biểu mẫu trống.

**Quyền: chỉ nhân viên.** Kiểm tra $_SESSION['employee'] ở đầu trang / API; mỗi request đọc lại employees.status = 1 (đang làm) và tài khoản HR của công ty còn hoạt động, không thỏa thì hủy session, về ĐĂNG NHẬP. **Nhân viên chỉ thấy dữ liệu của chính mình:** điều kiện `employee_id = :eid AND company_id = :cid` lấy từ session.

Hiển thị Phép năm còn lại phía trên biểu mẫu. Ngày làm việc của công ty truyền sang JavaScript để tính số ngày nghỉ khi chọn ngày.

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Loại nghỉ | Danh sách chọn | {1: Phép năm, 2: Nghỉ ốm, 3: Nghỉ không lương, 4: Việc riêng có lương} | Bắt buộc | Hãy chọn loại nghỉ. |  |
| 2 | Từ ngày | Ô chọn ngày |  | Bắt buộc<br>Không trước hôm nay quá 7 ngày | Hãy chọn từ ngày.<br>Chỉ được xin nghỉ bù tối đa 7 ngày trước hôm nay. |  |
| 3 | Đến ngày | Ô chọn ngày |  | Bắt buộc<br>≥ Từ ngày<br>Cùng năm với Từ ngày | Hãy chọn đến ngày.<br>Đến ngày phải sau hoặc bằng Từ ngày.<br>Đơn nghỉ không được kéo sang năm sau, hãy tách 2 đơn. |  |
| 4 | Buổi | Nút chọn một | Mặc định: Cả ngày | Bắt buộc<br>Chọn Sáng / Chiều chỉ khi Từ ngày = Đến ngày | Nghỉ nửa ngày chỉ áp dụng cho đơn 1 ngày. |  |
| 5 | Số ngày nghỉ | Nhãn hiển thị (tự tính) |  |  |  | Tự tính (JavaScript để xem, server tính lại): số ngày làm việc (theo companies.work_days) từ Từ ngày đến Đến ngày; nửa ngày = 0,5. |
| 6 | Lý do | Ô nhập nhiều dòng |  | Bắt buộc<br>Tối đa 500 ký tự | Hãy nhập lý do.<br>Không nhập quá 500 ký tự. |  |

##### 1.2) Kiểm tra liên quan nhiều trường

Chỉ kiểm tra khi các trường ở 1.1 đã hợp lệ; lỗi hiển thị phía trên biểu mẫu.

| STT | Điều kiện kiểm tra | Thông báo lỗi |
|---|---|---|
| 1 | Số ngày nghỉ > 0 (khoảng chọn có ít nhất 1 ngày làm việc) | Khoảng thời gian chọn không có ngày làm việc. |
| 2 | Không trùng với đơn Chờ duyệt / Đã duyệt khác của nhân viên (khoảng ngày giao nhau; 2 đơn nửa ngày khác buổi trong cùng ngày thì được) | Đã có đơn nghỉ khác trong khoảng thời gian này. |
| 3 | Loại Phép năm: Số ngày ≤ Phép năm còn lại | Bạn chỉ còn {n} ngày phép năm. |

#### 2) Đặc tả thao tác

##### 2.1) Xác nhận

Khi nhấn Xác nhận, gửi biểu mẫu và kiểm tra dữ liệu phía server (PHP) theo các điều kiện trong phần Đặc tả giao diện.

Nếu dữ liệu không hợp lệ, hiển thị thông báo lỗi tại trường tương ứng và giữ lại giá trị đã nhập.

Nếu dữ liệu hợp lệ, chuyển sang bước XÁC NHẬN THÔNG TIN.

### 2) XÁC NHẬN THÔNG TIN

> **Màn hình mẫu:** Loại nghỉ · Từ ngày · Đến ngày · Buổi · Số ngày nghỉ · Lý do

#### 0) Trạng thái khởi tạo

Hiển thị các giá trị đã nhập ở bước NHẬP THÔNG TIN (chỉ đọc).

#### 1) Đặc tả giao diện

##### 1.1) Các trường thông tin

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu |
|---|---|---|---|
| 1 | Loại nghỉ | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 2 | Từ ngày | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 3 | Đến ngày | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 4 | Buổi | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 5 | Số ngày nghỉ | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |
| 6 | Lý do | Nhãn hiển thị | Giá trị đã nhập ở bước NHẬP THÔNG TIN |

#### 2) Đặc tả thao tác

##### 2.1) Đăng ký

Thêm bản ghi mới (INSERT). Trước khi lưu, kiểm tra lại các điều kiện không trùng; khi lưu thành công, chuyển sang bước HOÀN TẤT.

Quy tắc thêm dữ liệu (INSERT)

| STT | Bảng | Trường | Giá trị lưu |
|---|---|---|---|
| 1 | leave_requests | company_id, employee_id | lấy từ session nhân viên |
| 2 | leave_requests | leave_type / start_date / end_date / reason | giá trị các item tương ứng |
| 3 | leave_requests | half_day | 0 cả ngày; 1 sáng; 2 chiều |
| 4 | leave_requests | days | số ngày server tính lại |
| 5 | leave_requests | status | 1 (Chờ duyệt) |
| 6 | (email) |  | Sau khi lưu: gửi email báo HR của công ty (users.email): nhân viên, loại, thời gian, số ngày, lý do, link màn hình Duyệt đơn |

##### 2.2) Sửa lại

Quay lại bước NHẬP THÔNG TIN và giữ các giá trị đã nhập.

### 3) HOÀN TẤT

> **Màn hình mẫu:** Bạn đã đăng ký thành công đơn nghỉ. · Trở về trang chủ


## No17.[NV] Hồ sơ của tôi

### NHÂN VIÊN > HỒ SƠ CỦA TÔI

> **Màn hình mẫu:** [Thông tin công việc — chỉ đọc] · Số điện thoại · Ảnh đại diện · Cập nhật · Đổi mật khẩu (Mật khẩu hiện tại · Mật khẩu mới · Nhập lại) · Đổi mật khẩu

#### 0) Trạng thái khởi tạo

**Quyền: chỉ nhân viên.** Kiểm tra $_SESSION['employee'] ở đầu trang / API; mỗi request đọc lại employees.status = 1 (đang làm) và tài khoản HR của công ty còn hoạt động, không thỏa thì hủy session, về ĐĂNG NHẬP. **Nhân viên chỉ thấy dữ liệu của chính mình:** điều kiện `employee_id = :eid AND company_id = :cid` lấy từ session.

Lấy employees WHERE id = :eid (session) JOIN departments, companies, employee_skills.

#### 1) Đặc tả giao diện

##### 1.1) Thông tin công việc (chỉ đọc — do HR quản lý)

| STT | Tên trường | Nguồn dữ liệu |
|---|---|---|
| 1 | Công ty | companies.name (mã công ty) |
| 2 | Mã nhân viên | employees.code |
| 3 | Họ và tên | employees.name |
| 4 | Email đăng nhập | employees.email |
| 5 | Phòng ban | departments.name |
| 6 | Chức danh / Cấp bậc | tên hiển thị job_title / level |
| 7 | Kỹ năng | skills.name nối bằng dấu phẩy |
| 8 | Loại hợp đồng / Ngày vào làm | contract_type / join_date |

##### 1.2) Thông tin nhân viên tự sửa

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Số điện thoại | Ô nhập văn bản | employees.phone | Không bắt buộc<br>10–11 chữ số, bắt đầu bằng 0 | Số điện thoại không hợp lệ. |  |
| 2 | Ảnh đại diện | Chọn tệp | ảnh hiện tại | Không bắt buộc<br>jpg, jpeg, png; tối đa 2MB | Ảnh phải là jpg, jpeg, png và không quá 2MB. | Bỏ trống: giữ ảnh cũ; ảnh mới thay thì xóa tệp cũ |

##### 1.3) Đổi mật khẩu

| STT | Tên trường | Kiểu dữ liệu | Giá trị ban đầu / Nguồn dữ liệu | Điều kiện kiểm tra | Thông báo lỗi | Diễn giải |
|---|---|---|---|---|---|---|
| 1 | Mật khẩu hiện tại | Ô nhập mật khẩu |  | Bắt buộc<br>Đúng mật khẩu hiện tại (password_verify) | Hãy nhập mật khẩu hiện tại.<br>Mật khẩu hiện tại không đúng. |  |
| 2 | Mật khẩu mới | Ô nhập mật khẩu |  | Bắt buộc<br>8–32 ký tự, có chữ và số<br>Khác mật khẩu hiện tại | Hãy nhập mật khẩu mới.<br>Mật khẩu từ 8 đến 32 ký tự, có cả chữ và số.<br>Mật khẩu mới phải khác mật khẩu hiện tại. |  |
| 3 | Nhập lại mật khẩu mới | Ô nhập mật khẩu |  | Bắt buộc<br>Giống Mật khẩu mới | Mật khẩu nhập lại không khớp. |  |

#### 2) Đặc tả thao tác

Cập nhật: UPDATE employees SET phone, avatar WHERE id = :eid (chỉ 2 cột này, không nhận cột khác từ form). Đổi mật khẩu: kiểm tra mật khẩu hiện tại, UPDATE password = password_hash(); session_regenerate_id(true). Hai form gửi riêng, mỗi form báo kết quả riêng.


## BATCH.Xóa user chưa kích hoạt

### BATCH > XÓA USER CHƯA KÍCH HOẠT

Chương trình chạy nền (cron), không có giao diện.

| STT | Mục | Nội dung |
|---|---|---|
| 1 | Tệp | final-api/batch/delete_inactive_users.php |
| 2 | Lịch chạy | Mỗi giờ, phút 0. Linux: crontab `0 * * * * php /var/www/final-api/batch/delete_inactive_users.php`. Windows / XAMPP: Task Scheduler chạy `C:\xampp\php\php.exe C:\xampp\htdocs\final-api\batch\delete_inactive_users.php` mỗi 1 giờ |
| 3 | Cách chạy | Chỉ chạy bằng PHP CLI: đầu tệp kiểm tra php_sapi_name() !== 'cli' thì exit (không cho gọi qua trình duyệt) |
| 4 | Đối tượng | users có status = 0 AND created < NOW() - INTERVAL 1 DAY |
| 5 | Nhật ký | Ghi 1 dòng mỗi lần chạy vào final-api/batch/log/delete_inactive_users.log: “Y-m-d H:i:s  deleted N users” hoặc “Y-m-d H:i:s  ERROR …” |

#### Xử lý

| Bước | Xử lý |
|---|---|
| 1 | Kết nối DB (app/common/db.php), beginTransaction |
| 2 | SELECT id, email, avatar FROM users WHERE status = 0 AND created < NOW() - INTERVAL 1 DAY |
| 3 | DELETE FROM users WHERE status = 0 AND created < NOW() - INTERVAL 1 DAY |
| 4 | commit; sau đó xóa các tệp avatar (nếu có) trong web/avatar của những user vừa xóa |
| 5 | Ghi nhật ký số user đã xóa; exit(0) |
| 6 | Lỗi (try / catch PDOException): rollBack, ghi error_log() và nhật ký ERROR, exit(1) |

Điều kiện status = 0 nằm trong cả câu DELETE: user kích hoạt đúng lúc batch đang chạy không bị xóa nhầm.

Kiểm thử: tạo user status = 0 với created lùi 25 giờ, chạy `php delete_inactive_users.php` bằng tay, kiểm tra bản ghi đã bị xóa và nhật ký có dòng deleted 1 users.
