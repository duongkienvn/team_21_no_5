# UI Guidelines — Team 21 · No5 HRM

**Phiên bản:** 1.0 · Định hướng thiết kế đề xuất · 10/12/2026

## 1. Mục tiêu và nguồn sự thật

Phong cách **Quiet Workspace**: SaaS quản trị nhân sự hiện đại, sáng, gọn, có mật độ thông tin hợp lý. Sidebar navy, nền xám xanh rất nhạt, primary xanh dương, chữ dễ đọc, đường viền mảnh. Dữ liệu và thao tác quan trọng hơn trang trí. Giao diện tiếng Việt; dùng các thuật ngữ HR, Check-in, Check-out đúng đề. Không thêm dark mode, biểu đồ, dashboard analytics, thông báo, đổi tenant, tự đăng ký NV hoặc các tính năng ngoài phạm vi.

Nguồn nghiệp vụ chính thức: [đặc tả No5](../specifications/No5_quan_ly_nhan_su_hrm.md) và mục No5 của [assigne_list.md](../specifications/assigne_list.md); HTML của giảng viên là tài liệu tham khảo. Bản prototype dùng dữ liệu hư cấu, không phải API contract hay chương trình nghiệp vụ. Khi có khác biệt, giữ đặc tả giảng viên. Đặc biệt: HR Home đã bỏ tổng quan hôm nay (ghi chú giảm tải 29/11); Admin chỉ quản lý tài khoản công ty, không có hồ sơ Admin; login chung, không có role selector. Chỉ nhân viên nhập mã công ty.

## 2. Design tokens

Nguồn trực quan: `prototype/styles.css` (`:root`); nguồn máy đọc: `design-tokens.json`. Khi áp dụng vào Vue/Tailwind, dùng CSS variables làm nguồn duy nhất; map vào Tailwind theo phiên bản đang dùng. Không sao chép màu trực tiếp vào từng view.

| Token | Hex | Công dụng |
|---|---|---|
| primary | #2458D6 | CTA, link, active focus |
| primary-hover | #1B46B5 | hover CTA |
| primary-soft | #EDF3FF | nền active nhẹ |
| sidebar | #14243D | sidebar và khối nhận diện login |
| sidebar-text | #C4D0E2 | nav thường |
| ink | #17243A | tiêu đề, nội dung |
| muted | #52637A | nội dung phụ |
| subtle | #69798D | ghi chú |
| bg | #F5F7FA | nền workspace |
| surface | #FFFFFF | card, input, header |
| line | #DFE5EE | phân tách, viền |
| success / bg | #146C48 / #E7F6EE | hoạt động, thành công |
| warning / bg | #8A5409 / #FFF3DB | chờ duyệt, chưa kích hoạt |
| danger / bg | #B42332 / #FCEBEC | khóa, từ chối, lỗi |
| neutral-bg | #EEF1F5 | nghỉ việc, trạng thái trung tính |

Font stack: Inter nếu đã có local font hỗ trợ tiếng Việt, fallback Segoe UI, Arial, sans-serif. Không buộc tải font CDN. Body 14px/1.55, table 13px, helper 12px, caption 11–12px, h1 28px/1.25 (24px mobile), h2 17px, h3 15px. Font weight 400/600/700. Dùng tabular-nums cho giờ và số liệu. Spacing 4/8/12/16/20/24/32; card padding 20–24px desktop, 16px mobile; control cao 40px, nút icon 36px, CTA auth 44px. Radius 7px control, 10px card, 12px dialog. Shadow nhẹ, không gradient. Icon nét 1.7, 19–20px; dùng cùng một bộ icon. Không dùng emoji làm icon chức năng. Không bắt buộc cài thêm thư viện chỉ để đổi icon.

## 3. Layout

- Auth: một form dùng chung, panel thương hiệu tối bên trái, form tối đa 400px bên phải. Dưới 760px ẩn phần minh họa, giữ brand và form. Mã công ty để trống cho HR/Admin; không thêm role selector hoặc Remember me không có trong đề. Quên mật khẩu dành cho HR; hướng dẫn NV liên hệ HR. Login giữ input theo đặc tả, không log mật khẩu.
- AppShell: sidebar 228px (204px dưới 1100px), header 64px, body nền bg, content padding 30px (14px mobile), max-width 1550px. Header bên phải: avatar 32px, tên, menu con. Admin dùng icon mặc định và chỉ Logout; HR có My Profile/Logout, NV có Hồ sơ của tôi/Logout. Header dropdown chứa thông tin đăng nhập/mã NV và tên công ty theo No1. Đóng dropdown khi click ngoài, Escape; keyboard focus đầy đủ.
- Admin navigation: Trang chủ, Quản lý tài khoản công ty. Không hiển thị dữ liệu HR nghiệp vụ.
- HR navigation: Trang chủ, Công ty, Phòng ban, Nhân viên, Bảng công tháng, Duyệt nghỉ phép, Hồ sơ. Trang chủ chỉ có lối tắt nghiệp vụ, không có KPI/analytics. Không thêm bộ chọn công ty.
- NV navigation: Trang chủ, Chấm công (lịch sử trong cùng màn hình), Đơn của tôi, Tạo đơn nghỉ, Hồ sơ của tôi. Home có khối chấm công nhanh và phép còn lại + số đơn chờ duyệt (đề No1); tái sử dụng khối No14 do C phụ trách. Không hiện menu HR/Admin.
- Ẩn menu chỉ là UX; backend phải kiểm tra quyền và tenant. Không dùng dữ liệu client để xác định quyền. Không copy thanh UI LAB phía trên vào ứng dụng thật.

## 4. Shared components

Tái sử dụng tên component đã có trong Phase 0; tên dưới đây chỉ là contract đề xuất, không bắt buộc tạo lại. Vue props/events phải có nghĩa, dùng slot cho nội dung biến đổi. Không đưa business logic vào Base component.

| Component | Contract/variants | Quy tắc |
|---|---|---|
| BaseButton | primary, secondary, ghost, danger; size sm/md; disabled/loading; icon slot | Loading khóa click lặp, giữ chiều rộng; type button mặc định |
| BaseInput / Select / Textarea | label, modelValue, required, hint, error, disabled | Label liên kết id; lỗi sát trường, ưu tiên vị trí trên control như đặc tả; aria-invalid/describedby; không chỉ đổi màu |
| Checkbox / Radio | v-model, label | Nhóm dùng fieldset/legend hoặc tương đương; multi-select dùng checkbox đúng nghiệp vụ |
| BaseBadge | success, warning, danger, neutral, info | Luôn có text; enum map ở feature, không suy từ màu |
| BaseCard / PageHeader | title, description, action slot | Phân cấp h1 duy nhất; không lồng nhiều card |
| DataTable | columns, rows, loading, empty, row/actions slots | Table semantic; mobile scroll riêng, không ẩn cột bắt buộc; loading giữ header; STT theo trang |
| Pagination | page, pageSize, total; change event | 10/20 cho danh sách admin/NV; reset trang về 1 khi filter; HR bảng công 20 NV/trang |
| BaseModal / ConfirmDialog | open, title, description, confirm/cancel, danger | Focus trap, Escape, click ngoài, restore focus; không tự submit khi mở |
| Avatar / ImagePreview | src, fallback, alt, size | Avatar 32px header; ảnh trong bảng bấm mở ảnh gốc, có Đóng/×/click ngoài |
| Alert / Toast | info/success/warning/danger | Lỗi field không chỉ toast; toast aria-live; không tuyên bố success khi chưa có response thật |
| Loading / EmptyState | loading, message, retry | Skeleton hoặc spinner; empty khác với lỗi mạng; không dùng dữ liệu giả thay API |
| AppShell / Sidebar / Header | role, menu, slots | Menu theo role từ server session; mobile drawer đóng khi chuyển màn hình |
| Stepper | current 1–3 | Nhập → Xác nhận → Hoàn tất, giữ dữ liệu khi quay lại |
| AttendancePanel | serverTime, todayStatus, schedule, action slot | C sở hữu logic; A tái dùng trên Employee Home |

## 5. Screen patterns

Danh sách: page title + mô tả + CTA nếu đề yêu cầu → card bộ lọc → số kết quả → table + pagination. Tìm kiếm khi bấm Tìm kiếm, reset bộ lọc về mặc định. Không tự thêm filter/sort không yêu cầu. Cột nhiều: scroll ngang trong card, hàng tên/ID cố định nếu nghiệp vụ yêu cầu. Dùng ngày và giờ thống nhất; format theo đặc tả màn hình (VD Admin Y-m-d H:i). Xóa/khóa/duyệt cần dialog hoặc thao tác đúng đề; server là nguồn quyết định điều kiện hiển thị và kết quả.

Form nhiều bước: bước 1 nhập thông tin, bước 2 chỉ đọc, bước 3 kết quả thật; kiểm tra phía server trước khi sang bước 2, revalidate khi ghi DB. Quay lại giữ form, kể cả xử lý ảnh theo cơ chế upload thực tế. Không ghi dữ liệu ở bước xác nhận trước khi người dùng bấm thao tác cuối. Chấm công, duyệt đơn, sửa công là thao tác trực tiếp (popup sửa công là NC T5 theo bảng phân công).

Trạng thái: invalid/error có lỗi text cụ thể của đề; loading, empty, success, forbidden/session expired, network error đều phải có thiết kế. Các API chưa hoàn thành không được trả success giả. Nút xử lý async disable khi pending; API xử lý race.

## 6. Responsive và accessibility

- Desktop 1440px làm chuẩn; laptop 1024px giữ cột nội dung có min-width 0; mobile 390px drawer sidebar và form một cột. Không để body tràn ngang; chỉ vùng table/preview được phép scroll ngang. Preview navigation là công cụ review, không thuộc sản phẩm.
- Tiêu đề, label, control, status có độ tương phản mục tiêu WCAG AA; primary text trên trắng, trắng trên primary; không dùng màu làm tín hiệu duy nhất. Kiểm tra lại contrast ở bản Vue sau tích hợp.
- Keyboard: tab theo thứ tự tự nhiên, focus outline rõ; link là navigation, button là action; aria-label cho icon button; dialog focus/restore; label/fieldset chuẩn. Thông báo lỗi đọc được bằng screen reader.
- Giảm chuyển động khi prefers-reduced-motion; không animation trang trí. Kiểm tra tiếng Việt đủ dấu, tên dài, 200% zoom, mobile landscape và nội dung dài.

## 7. Ownership & scope

A — Kiên: nền tảng UI, API client/router, Login/No1, Admin/No2 và các màn tài khoản; B — Nguyễn Trung Hiếu: Header/Avatar/menu con, No6–10, No17; C — Vũ Viết Tấn: Table/Pagination, No11–12/14–16, khối chấm công nhanh. Đây là phân công kỹ thuật nội bộ đã trao đổi; nếu `docs/assignments.md` trong repo có chi tiết khác, giữ nguyên ownership đã chốt tại đó và phối hợp trước khi sửa file chung.

Phase 0 chỉ làm nền tảng và style guide. Sáu màn hình trong kit là mẫu tham khảo, không phải yêu cầu phải dựng route nghiệp vụ mới trong Phase 0. Đọc [screen-specs.md](screen-specs.md) để biết ánh xạ chính xác. Không đưa dữ liệu mock, thanh UI LAB, link demo hoặc logic giả lập của kit vào production.

## 8. Audit trước Phase 0.1 và quyết định tích hợp

Audit tại commit `24a15a1`, trước khi sửa 11 component. Giữ tên, v-model và slot đang dùng; `error` tiếp tục được nhận như alias của `danger`.

| Component hiện có | Đã có | Cần nâng cấp theo kit |
|---|---|---|
| BaseButton | primary/secondary/danger, pending/disabled | ghost, sm/md, icon slot, loading giữ kích thước |
| BaseInput | label/id, v-model, lỗi dưới control | required/hint/disabled/readonly, lỗi trên control và liên kết trợ năng |
| BaseSelect | label/id, options, lỗi | đồng bộ field contract với Input, hint/required/disabled |
| BaseAlert | 4 tone, role status/alert | icon, title, danger alias, border và màu đúng kit |
| BaseBadge | 5 màu trạng thái | palette kit, chấm trạng thái và text bắt buộc ở caller |
| BaseCard | title/description/actions | header chia viền, body/flush layout dùng cho table |
| BaseTable | caption/th/td, cell/empty slots, scroll | pending giữ header, row/index slots, cột wrap tùy chọn |
| BasePagination | page/perPage/total, prev/next | số trang hiện tại, tùy chọn page size, event change, reset khi đổi size |
| BaseModal | native dialog, Escape/backdrop, trap/restore focus | description, confirm/cancel/pending, dùng lại cho drawer và ảnh gốc |
| BaseLoading | spinner, aria-busy | skeleton tùy chọn, cùng typography/spacing |
| BaseEmpty | title/description/slot | icon, retry slot, phân biệt lỗi với empty |

Chỉ thêm phần chưa có: field framing dùng chung, textarea, lựa chọn checkbox/radio dùng một BaseChoice, avatar tích hợp xem ảnh bằng BaseModal, stepper, page header, icon nét thống nhất và Auth/App Layout. Không tạo DataTable/ConfirmDialog/ImagePreview trùng component hiện có.

`AppLayout` nhận `session` và `menu` từ caller ở phase authentication; không tự tạo phiên hay suy quyền từ localStorage. Chỉ là trình bày: backend vẫn phải xác thực và cấp quyền. Menu theo role chỉ lọc dữ liệu điều hướng được caller cung cấp; route nghiệp vụ chưa có không được dựng link giả. Không có session thì shell Foundation không hiển thị tài khoản giả. Header Admin luôn icon mặc định, chỉ Đăng xuất; link hồ sơ HR/NV chỉ xuất hiện khi caller cung cấp đích thật. AuthLayout chỉ có slot và nhận diện, chưa có form login hay route auth.

Foundation giữ health-check thật và dùng dữ liệu tài liệu component/màu sắc để showcase; các trạng thái tĩnh được ghi rõ là ví dụ UI, không tuyên bố đã lưu nghiệp vụ. AttendancePanel thuộc C và chưa được tạo vì cần dữ liệu giờ server/nghiệp vụ No14, không tạo đồng hồ hoặc trạng thái công giả.

Tokens runtime tập trung trong `final-frontend/src/assets/tokens.css`, map Tailwind 4 bằng `@theme inline`. JSON trong thư mục này giữ bản gốc của kit; test kiểm tra runtime khớp toàn bộ token JSON. Không thêm font CDN/dependency. Ở mobile nâng target tương tác lên 44px; desktop giữ control40/icon36 theo kit. Khung Foundation dùng menu tài liệu thay menu nghiệp vụ và không có thanh UI LAB.

## 9. Kiểm chứng Phase 0.1

- Lint, Prettier, production build, 5 API client tests, 4 HTTP integration tests, PHP syntax/config và kiểm thử import MySQL/seed/FK/UNIQUE/bcrypt đều pass. Không sửa backend, schema, seed, API client hoặc dependency.
- 3 kiểm thử UI tokens: khớp toàn bộ JSON gốc; CSS dùng một nguồn màu; các cặp text/nền dùng trong app đạt contrast AA 4,5:1. Không thay token `subtle`; placeholder dùng `muted` vì `subtle` trên trắng chỉ đạt khoảng4,45:1.
- Component/layout browser tests: 20 checks desktop, thêm 1 check Auth Layout gọn trên mobile. Bao gồm menu/header ba role, Admin không có Profile, account Escape, href RouterLink, slots auth không có login giả, ảnh SVG decode, choices v-model, table loading, avatar fallback, confirm chờ caller. Fixture không có trong build.
- 10 kiểm tra smoke Phase 0 được giữ lại (điều chỉnh selector dialog đang mở và số trang theo catalog19 mục): modal focus/Tab/Shift+Tab/cancel/backdrop/restore, field error, search/empty/reset, pagination, overflow. Pass trên bản production.
- Đã kiểm tra Chromium tại1440×900,1024×768,390×844; bổ sung320px,720×450 (reflow tương đương vùng nội dung ở zoom200%) và844×390 landscape. Không tràn ngang body; bảng trang2 cuộn nội bộ bằng ArrowRight. Skip link là điểm Tab đầu tiên; focus tới main, drawer đóng bằng Escape/chuyển hash; form required/hint/disabled/readonly, đổi page size về trang1, avatar preview và Auth Layout đã được kiểm tra.
- Kết nối Vue → PHP → MySQL trả200 trên bản build; console không có lỗi ở trạng thái bình thường. Kiểm thử lỗi ảnh dùng fixture riêng và được dọn sau test. Chưa audit screen reader/cross-browser đầy đủ; kiểm tra720px là reflow, không chứng nhận browser zoom native.
- Ảnh review: [overview](review/foundation-overview.png), [desktop](review/foundation-desktop.png), [laptop](review/foundation-laptop.png), [mobile](review/foundation-mobile.png). Sáu ảnh trong [screen specs](screen-specs.md) là tài liệu tham chiếu, không là chức năng đã hoàn thành.

Sai khác có chủ đích: Foundation giữ menu tài liệu và không gán tài khoản/công ty giả; không có UI LAB, form login hoặc sáu route nghiệp vụ. Header mobile64px theo guidelines (prototype60px), target mobile44px. Auth panel dùng fallback font hệ thống nếu máy không có Inter, không tải CDN. SVG minh họa tách từ kit được thêm namespace để dùng như asset độc lập. Không tạo AttendancePanel cho tới khi C cung cấp dữ liệu giờ server và nghiệp vụ thật.
