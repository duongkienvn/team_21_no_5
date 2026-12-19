<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/attendance_edit.php';

final class AttendanceEditController
{
    public function handle(bool $save): never
    {
        require_method([$save ? 'POST' : 'GET']);
        $hr = require_role('hr')['identity'];
        $input = $save ? read_json_body() : $_GET;
        $eid = positive_integer($input['employee_id'] ?? null, 'employee_id');
        $date = $input['date'] ?? null;
        try {
            if ((string) $eid !== (string) $input['employee_id'] || !is_string($date) || $date < '1000-01-01'
                || work_time_date($date) > new DateTimeImmutable()) {
                throw new InvalidArgumentException();
            }
        } catch (InvalidArgumentException) {
            throw new ApiException(422, 'Không thể sửa công ngày này.', ['date' => 'Không thể sửa công ngày này.']);
        }
        $model = new AttendanceEditModel(db());
        if (!$save) {
            json_response(true, 'Chi tiết chấm công.', $model->detail($hr['company_id'], $eid, $date));
        }

        $reason = employee_reason($input['edited_reason'] ?? null, 255, 'edited_reason', 'Hãy nhập lý do sửa công.');
        $version = $input['version'] ?? null;
        if (!is_string($version) || !preg_match('/^[a-f0-9]{64}$/D', $version)) {
            throw new ApiException(422, 'Hãy tải lại chi tiết chấm công.');
        }
        $times = [];
        foreach (['check_in', 'check_out'] as $key) {
            $value = $input[$key] ?? null;
            if (array_key_exists($key, $input) && $value === null) {
                $times[$key] = null;
                continue;
            }
            try {
                work_time_seconds($value, $key);
            } catch (InvalidArgumentException) {
                throw new ApiException(422, 'Giờ không hợp lệ.', [$key => 'Nhập giờ theo định dạng HH:mm hoặc HH:mm:ss.']);
            }
            $times[$key] = "$date $value" . (strlen($value) === 5 ? ':00' : '');
            if ($times[$key] > date('Y-m-d H:i:s')) {
                throw new ApiException(422, 'Không thể sửa công ngày này.', [$key => 'Không chọn giờ trong tương lai.']);
            }
        }
        if ($times['check_out'] !== null && (!$times['check_in'] || $times['check_out'] <= $times['check_in'])) {
            throw new ApiException(422, 'Giờ ra phải sau giờ vào.', ['check_out' => 'Giờ ra phải sau giờ vào.']);
        }
        $model->save($hr, $eid, $date, $version, $times, $reason);
        json_response(true, 'Đã lưu chấm công.', ['employee_id' => $eid, 'date' => $date]);
    }
}
