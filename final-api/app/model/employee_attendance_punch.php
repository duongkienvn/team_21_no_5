<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/api.php';
require_once __DIR__ . '/../common/work_time.php';

final class EmployeeAttendancePunchModel
{
    public function __construct(private PDO $db, private ?Closure $clock = null)
    {
    }

    /**
     * The expectation describes a previously displayed snapshot. The server
     * assigns the work date, the timestamp and the actor independently.
     */
    public function record(
        int $companyId,
        int $employeeId,
        ?string $ip,
        string $expectedDate,
        ?array $expectedCheckout,
    ): string {
        $scope = ['cid' => $companyId, 'eid' => $employeeId];
        $this->db->beginTransaction();
        try {
            // Serialize writers for this employee even when today's row does not exist.
            $account = $this->db->prepare(
                'SELECT status, join_date, resign_date, password IS NOT NULL AS has_password
                 FROM employees WHERE company_id = :cid AND id = :eid FOR UPDATE'
            );
            $account->execute($scope);
            $employee = $account->fetch();
            if (!$employee || (int) $employee['status'] !== 1 || !(int) $employee['has_password']) {
                throw new ApiException(403, 'Phiên đăng nhập không còn hợp lệ.', ['auth' => 'invalid_session']);
            }

            $config = $this->db->prepare(
                'SELECT c.work_start, c.work_end, c.break_start, c.break_end, c.late_grace_minutes, c.work_days
                 FROM companies c JOIN users u ON u.company_id = c.id
                 WHERE c.id = :cid AND u.status = 1 LOCK IN SHARE MODE'
            );
            $config->execute(['cid' => $companyId]);
            $company = $config->fetch();
            if (!$company) {
                throw new ApiException(403, 'Phiên đăng nhập không còn hợp lệ.', ['auth' => 'invalid_session']);
            }
            $schedule = work_time_config($company);

            $now = $this->serverTime($expectedDate);
            $dayScope = $scope + ['day' => $now->format('Y-m-d')];
            $record = $this->findAttendance($dayScope, $expectedCheckout !== null);
            // HR editing can hold the attendance row independently of the employee lock.
            $now = $this->serverTime($expectedDate);
            if ($dayScope['day'] < $employee['join_date']
                || ($employee['resign_date'] !== null && $dayScope['day'] > $employee['resign_date'])) {
                throw new ApiException(409, 'Ngày hôm nay nằm ngoài thời gian làm việc của bạn.', [
                    'attendance' => 'outside_employment',
                ]);
            }

            if ($expectedCheckout === null) {
                $this->checkIn($dayScope, $record, $now, $ip, $schedule);
            } else {
                $this->checkOut($dayScope, $record, $now, $ip, $schedule, $expectedCheckout);
            }

            $this->db->commit();
            return $dayScope['day'];
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $error;
        }
    }

    private function serverTime(string $expectedDate): DateTimeImmutable
    {
        $zone = new DateTimeZone('Asia/Ho_Chi_Minh');
        $now = $this->clock === null ? new DateTimeImmutable('now', $zone) : ($this->clock)()->setTimezone($zone);
        if ($now->format('Y-m-d') !== $expectedDate) {
            throw new ApiException(409, 'Ngày chấm công đã thay đổi. Vui lòng kiểm tra trạng thái hôm nay.', [
                'attendance' => 'date_changed',
            ]);
        }

        return $now;
    }

    private function findAttendance(array $scope, bool $lock): array|false
    {
        $read = $this->db->prepare(
            'SELECT check_in, check_out FROM attendances
             WHERE employee_id = :eid AND work_date = :day AND company_id = :cid' . ($lock ? ' FOR UPDATE' : '')
        );
        $read->execute($scope);
        return $read->fetch();
    }

    private function checkIn(
        array $scope,
        array|false $record,
        DateTimeImmutable $now,
        ?string $ip,
        array $schedule,
    ): void {
        if ($record) {
            $this->duplicateCheckIn($record);
        }
        $timestamp = $now->format('Y-m-d H:i:s');
        $minutes = work_time_attendance($scope['day'], $timestamp, null, $schedule);
        $insert = $this->db->prepare(
            'INSERT INTO attendances (company_id, employee_id, work_date, check_in, check_in_ip, late_minutes)
             VALUES (:cid, :eid, :day, :stamp, :ip, :late)'
        );
        try {
            $insert->execute($scope + ['stamp' => $timestamp, 'ip' => $ip, 'late' => $minutes['late_minutes']]);
        } catch (PDOException $error) {
            if ((int) ($error->errorInfo[1] ?? 0) !== 1062) {
                throw $error;
            }
            $existing = $this->findAttendance($scope, true);
            if (!$existing) {
                throw $error;
            }
            $this->duplicateCheckIn($existing);
        }
    }

    private function duplicateCheckIn(array $record): never
    {
        if ($record['check_in'] === null) {
            throw new ApiException(409, 'Hôm nay đã có bản ghi thiếu giờ vào. Vui lòng liên hệ HR để sửa công.', [
                'attendance' => 'record_without_check_in',
            ]);
        }
        $time = substr($record['check_in'], 11, 5);
        throw new ApiException(409, "Bạn đã check-in hôm nay lúc $time.", [
            'attendance' => 'already_checked_in',
        ]);
    }

    private function checkOut(
        array $scope,
        array|false $record,
        DateTimeImmutable $now,
        ?string $ip,
        array $schedule,
        array $expected,
    ): void {
        if (!isset($record['check_in'])) {
            throw new ApiException(409, 'Bạn chưa check-in hôm nay.', ['attendance' => 'not_checked_in']);
        }

        $checkIn = $scope['day'] . ' ' . $expected['check_in'];
        $checkOut = $expected['check_out'] === null ? null : $scope['day'] . ' ' . $expected['check_out'];
        if ($record['check_in'] !== $checkIn || $record['check_out'] !== $checkOut) {
            $this->checkoutConflict();
        }

        $timestamp = $now->format('Y-m-d H:i:s');
        if ($timestamp <= $checkIn || ($checkOut !== null && $timestamp <= $checkOut)) {
            throw new ApiException(409, 'Giờ ra mới phải sau giờ vào và giờ ra đã lưu. Vui lòng thử lại sau.', [
                'attendance' => 'checkout_too_soon',
            ]);
        }
        $minutes = work_time_attendance($scope['day'], $checkIn, $timestamp, $schedule);
        $update = $this->db->prepare(
            'UPDATE attendances SET check_out = :stamp, check_out_ip = :ip, early_minutes = :early, work_minutes = :work
             WHERE employee_id = :eid AND work_date = :day AND company_id = :cid'
        );
        $update->execute($scope + [
            'stamp' => $timestamp, 'ip' => $ip, 'early' => $minutes['early_minutes'], 'work' => $minutes['work_minutes'],
        ]);
        if ($update->rowCount() !== 1) {
            $this->checkoutConflict();
        }
    }

    private function checkoutConflict(): never
    {
        throw new ApiException(409, 'Dữ liệu chấm công đã thay đổi. Kiểm tra giờ đã lưu trước khi thao tác lại.', [
            'attendance' => 'checkout_conflict',
        ]);
    }
}
