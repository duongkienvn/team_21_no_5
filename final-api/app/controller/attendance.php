<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/attendance.php';

final class AttendanceController
{
    public function index(array $query): never
    {
        require_method(['GET']);
        require_role('hr');
        $companyId = auth_company_id();

        $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Ho_Chi_Minh'));
        $currentMonth = $now->format('Y-m');
        $month = $query['month'] ?? $currentMonth;
        if (!is_string($month) || !preg_match('/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/D', $month)
            || $month > $currentMonth) {
            throw new ApiException(422, 'Vui lòng kiểm tra tháng công.', [
                'month' => 'Nhập tháng theo định dạng YYYY-MM và không chọn tháng trong tương lai.',
            ]);
        }

        $start = new DateTimeImmutable($month . '-01');
        $export = $query['route'] === 'attendance-export';
        if ($export && array_diff(array_keys($query), ['route', 'month', 'department_id', 'q'])) {
            throw new ApiException(422, 'Tham số xuất bảng công không hợp lệ.');
        }
        $pagination = pagination_params($query + ['per_page' => 20]);
        if ($export || $query['route'] === 'attendance-grid') {
            require_once __DIR__ . '/../model/attendance_grid.php';
            foreach (['page', 'department_id', 'per_page'] as $key) {
                if (isset($query[$key]) && (!is_string($query[$key]) || !preg_match('/^[1-9][0-9]*$/D', $query[$key]))) {
                    throw new ApiException(422, 'Tham số không hợp lệ.', [$key => 'Hãy nhập số nguyên dương.']);
                }
            }
            if ($pagination['per_page'] !== 20) {
                throw new ApiException(422, 'Mỗi trang gồm 20 nhân viên.');
            }
            $department = isset($query['department_id']) ? positive_integer($query['department_id'], 'department_id') : null;
            $model = new AttendanceGridModel(db());
            $keyword = search_keyword($query);
            if ($export) {
                require_once __DIR__ . '/attendance_csv.php';
                attendance_csv($model, $companyId, $start, $now, $department, $keyword, $pagination);
            }
            $grid = $model->read($companyId, $start, $now, $department, $keyword, $pagination);
            json_response(true, 'Đã tải bảng công.', $grid);
        }
        $model = new AttendanceModel(db());
        $result = $model->listForMonth(
            $companyId,
            $start->format('Y-m-d'),
            $start->modify('+1 month')->format('Y-m-d'),
            $pagination
        );

        json_response(true, 'Đã tải dữ liệu chấm công.', ['month' => $month] + $result);
    }
}
