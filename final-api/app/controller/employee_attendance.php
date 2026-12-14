<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/employee_attendance.php';

final class EmployeeAttendanceController
{
    public function show(array $query, bool $history): never
    {
        require_method(['GET']);
        $identity = require_role('employee')['identity'];
        $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Ho_Chi_Minh'));
        $month = null;
        if ($history) {
            $month = array_key_exists('month', $query) ? $query['month'] : $now->format('Y-m');
            if (!is_string($month) || !preg_match('/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/D', $month)
                || $month > $now->format('Y-m')) {
                throw new ApiException(422, 'Vui lòng kiểm tra tháng công.', [
                    'month' => 'Nhập tháng theo định dạng YYYY-MM và không chọn tháng trong tương lai.',
                ]);
            }
        }

        $model = new EmployeeAttendanceModel(db());
        $data = $model->read($identity['company_id'], $identity['id'], $now, $month);
        if ($data === null) {
            auth_invalid_session();
        }
        json_response(true, 'Đã tải dữ liệu chấm công.', $data);
    }
}
