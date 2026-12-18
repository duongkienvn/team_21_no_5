<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/employee_transaction.php';
require_once __DIR__ . '/../common/work_time.php';
require_once __DIR__ . '/../common/define.php';

final class AttendanceEditModel
{
    public function __construct(private PDO $db) {}

    private function checkDate(array $employee, string $date): void
    {
        if ($date < $employee['join_date'] || ($employee['resign_date'] !== null && $date > $employee['resign_date'])) {
            throw new ApiException(422, 'Không thể sửa công ngày này.');
        }
    }

    private function snapshot(array $scope, bool $lock): array
    {
        $read = $this->db->prepare(
            'SELECT id, check_in, check_out, check_in_ip, check_out_ip, late_minutes, early_minutes, work_minutes,
                    edited_by, edited_reason, updated FROM attendances
             WHERE company_id=? AND employee_id=? AND work_date=?' . ($lock ? ' FOR UPDATE' : '')
        );
        $read->execute($scope);
        $record = $read->fetch() ?: null;
        // updated has only second precision. Bind the entire saved state and the empty slot to this date.
        return ['version' => hash('sha256', json_encode([$scope, $record], JSON_THROW_ON_ERROR)), 'record' => $record];
    }

    public function detail(int $cid, int $eid, string $date): array
    {
        $employee = $this->db->prepare('SELECT id, name, code, join_date, resign_date FROM employees WHERE company_id=? AND id=?');
        $employee->execute([$cid, $eid]);
        $person = $employee->fetch();
        if (!$person) {
            throw new ApiException(404, 'Không tìm thấy nhân viên.');
        }
        $this->checkDate($person, $date);
        $snapshot = $this->snapshot([$cid, $eid, $date], false);
        $editor = null;
        if (isset($snapshot['record']['edited_by'])) {
            $actor = $this->db->prepare('SELECT name FROM users WHERE company_id=? AND id=?');
            $actor->execute([$cid, $snapshot['record']['edited_by']]);
            $editor = $actor->fetchColumn();
        }
        $leave = $this->db->prepare(
            'SELECT leave_type,half_day,start_date,end_date FROM leave_requests
             WHERE company_id=? AND employee_id=? AND status=2 AND ? BETWEEN start_date AND end_date ORDER BY half_day,id'
        );
        $leave->execute([$cid, $eid, $date]);
        $requests = [];
        foreach ($leave as $row) {
            $requests[] = $row + ['type' => LEAVE_TYPES[$row['leave_type']], 'period' => LEAVE_HALF_DAYS[$row['half_day']]];
        }
        return $snapshot + ['employee' => $person, 'date' => $date, 'editor' => $editor, 'approved_leave' => $requests];
    }

    public function save(array $hr, int $eid, string $date, string $version, array $times, string $reason): void
    {
        $scope = [$hr['company_id'], $eid, $date];
        employee_transaction($this->db, $hr['company_id'], $eid, $hr['id'],
            function (array $person, array $settings) use ($scope, $date, $hr, $version, $times, $reason): void {
                $this->checkDate($person, $date);
                $snapshot = $this->snapshot($scope, true);
                if (!hash_equals($snapshot['version'], $version)) {
                    throw new ApiException(409, 'Bản ghi đã thay đổi. Hãy tải lại trước khi sửa.', ['attendance' => 'stale']);
                }
                $values = $times + work_time_attendance($date, $times['check_in'], $times['check_out'], work_time_config($settings))
                    + ['edited_by' => $hr['id'], 'edited_reason' => $reason];
                if ($snapshot['record']) {
                    if (array_intersect_key($snapshot['record'], $values) === $values) {
                        return;
                    }
                    $sql = 'UPDATE attendances SET check_in=?,check_out=?,late_minutes=?,early_minutes=?,work_minutes=?,
                            edited_by=?,edited_reason=? WHERE company_id=? AND employee_id=? AND work_date=?';
                } else {
                    if (!$times['check_in']) {
                        throw new ApiException(422, 'Hãy nhập giờ vào.', ['check_in' => 'Hãy nhập giờ vào.']);
                    }
                    $sql = 'INSERT INTO attendances(check_in,check_out,late_minutes,early_minutes,work_minutes,
                            edited_by,edited_reason,company_id,employee_id,work_date) VALUES (?,?,?,?,?,?,?,?,?,?)';
                }
                $write = $this->db->prepare($sql);
                $write->execute([...array_values($values), ...$scope]);
                if ($write->rowCount() !== 1) {
                    throw new ApiException(409, 'Không thể lưu thay đổi. Vui lòng tải lại.');
                }
            });
    }
}
