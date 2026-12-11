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

        $currentMonth = date('Y-m');
        $month = $query['month'] ?? $currentMonth;
        if (!is_string($month) || !preg_match('/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/D', $month)
            || $month > $currentMonth) {
            throw new ApiException(422, 'Vui lòng kiểm tra tháng công.', [
                'month' => 'Nhập tháng theo định dạng YYYY-MM và không chọn tháng trong tương lai.',
            ]);
        }

        $start = new DateTimeImmutable($month . '-01');
        $pagination = pagination_params($query + ['per_page' => 20]);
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
