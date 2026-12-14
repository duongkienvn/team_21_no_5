<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/employee_attendance.php';
require_once __DIR__ . '/../model/employee_attendance_punch.php';

final class EmployeeAttendanceController
{
    public function show(array $query, bool $history): never
    {
        require_method(['GET']);
        $identity = require_role('employee')['identity'];
        $now = $this->now();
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

    public function record(bool $checkout): never
    {
        require_method(['POST']);
        $identity = require_role('employee')['identity'];
        $input = read_json_body();
        $date = $input['expected_date'] ?? null;
        try {
            if (!is_string($date)) {
                throw new InvalidArgumentException('Invalid expected date.');
            }
            work_time_date($date);
        } catch (InvalidArgumentException) {
            throw new ApiException(422, 'Vui lòng tải lại ngày chấm công.', ['expected_date' => 'Ngày không hợp lệ.']);
        }

        $expectation = null;
        if ($checkout) {
            $expectation = [];
            foreach (['check_in', 'check_out'] as $punch) {
                $field = 'expected_' . $punch;
                $time = $input[$field] ?? null;
                if (!array_key_exists($field, $input) || ($time !== null && (
                    !is_string($time) || !preg_match('/^(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$/D', $time)
                ))) {
                    throw new ApiException(422, 'Vui lòng tải lại trạng thái chấm công.', [$field => 'Giờ đã lưu không hợp lệ.']);
                }
                $expectation[$punch] = $time;
            }
        }

        $punch = new EmployeeAttendancePunchModel(db());
        $ip = filter_var($_SERVER['REMOTE_ADDR'] ?? '', FILTER_VALIDATE_IP) ?: null;
        try {
            $recordedDate = $punch->record($identity['company_id'], $identity['id'], $ip, $date, $expectation);
        } catch (ApiException $error) {
            if (($error->errors['auth'] ?? null) === 'invalid_session') {
                auth_invalid_session();
            }
            if ($error->status !== 409) {
                throw $error;
            }
            json_response(false, $error->getMessage(), $this->overview($identity), 409, $error->errors);
        }

        json_response(true, $checkout ? 'Đã lưu giờ ra.' : 'Đã lưu giờ vào.', [
            'recorded_date' => $recordedDate,
        ] + $this->overview($identity));
    }

    private function overview(array $identity): array
    {
        $data = (new EmployeeAttendanceModel(db()))->read($identity['company_id'], $identity['id'], $this->now(), null);
        if ($data === null) {
            auth_invalid_session();
        }

        return $data;
    }

    private function now(): DateTimeImmutable
    {
        return new DateTimeImmutable('now', new DateTimeZone('Asia/Ho_Chi_Minh'));
    }
}
