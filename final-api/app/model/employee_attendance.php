<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/attendance_calendar.php';

final class EmployeeAttendanceModel
{
    public function __construct(private PDO $db)
    {
    }

    public function read(int $companyId, int $employeeId, DateTimeImmutable $now, ?string $month): ?array
    {
        $scope = ['cid' => $companyId, 'eid' => $employeeId];
        $employees = $this->db->prepare(
            'SELECT e.join_date, e.resign_date, e.leave_days_per_year,
                    c.work_start, c.work_end, c.break_start, c.break_end, c.late_grace_minutes, c.work_days
             FROM employees e JOIN companies c ON c.id = e.company_id
             WHERE e.company_id = :cid AND e.id = :eid'
        );
        $employees->execute($scope);
        $employee = $employees->fetch();
        if (!$employee) {
            return null;
        }

        $today = $now->format('Y-m-d');
        $first = $month === null ? $now->setTime(0, 0) : work_time_date("$month-01");
        $last = $month === null ? $today : $first->format('Y-m-t');
        $range = ['first' => $first->format('Y-m-d'), 'last' => $last];

        $records = $this->db->prepare(
            'SELECT work_date, check_in, check_out, late_minutes, early_minutes, work_minutes, edited_reason
             FROM attendances WHERE company_id = :cid AND employee_id = :eid AND work_date BETWEEN :first AND :last'
        );
        $records->execute($scope + ['first' => $range['first'], 'last' => min($last, $today)]);
        $attendance = array_column($records->fetchAll(), null, 'work_date');

        $approved = $this->db->prepare(
            'SELECT leave_type, half_day, start_date, end_date FROM leave_requests
             WHERE company_id = :cid AND employee_id = :eid AND status = 2
               AND start_date <= :last AND end_date >= :first'
        );
        $approved->execute($scope + $range);
        $requests = $approved->fetchAll();

        $year = (int) $now->format('Y');
        $leave = $this->db->prepare(
            'SELECT COUNT(CASE WHEN status = 1 THEN 1 END) AS pending_count,
                    COALESCE(SUM(CASE WHEN leave_type = 1 AND start_date BETWEEN :first AND :last
                                THEN days END), 0) AS annual_reserved
             FROM leave_requests WHERE company_id = :cid AND employee_id = :eid AND status IN (1, 2)'
        );
        $leave->execute($scope + ['first' => "$year-01-01", 'last' => "$year-12-31"]);
        $quota = $leave->fetch();

        $schedule = work_time_config($employee);
        $data = [
            'current_month' => $now->format('Y-m'),
            'leave' => [
                'year' => $year,
                'annual_remaining' => ((int) ($employee['leave_days_per_year'] * 2)
                    - (int) ($quota['annual_reserved'] * 2)) / 2,
                'pending_count' => (int) $quota['pending_count'],
            ],
        ];

        $calendar = attendance_calendar($first, $last, $now, $schedule, $employee, $attendance, $requests);
        $days = $calendar['days'];

        if ($month === null) {
            $missed = $this->db->prepare(
                'SELECT 1 FROM attendances WHERE company_id = :cid AND employee_id = :eid
                 AND work_date < :today AND check_in IS NOT NULL AND check_out IS NULL LIMIT 1'
            );
            $missed->execute($scope + ['today' => $today]);
            $current = $days[0];
            $record = $attendance[$today] ?? null;
            $employed = $today >= $employee['join_date']
                && ($employee['resign_date'] === null || $today <= $employee['resign_date']);
            $action = null;
            if ($employed) {
                if ($record === null) {
                    $action = 'check-in';
                } elseif ($current['check_in'] !== null) {
                    $action = $current['check_out'] === null ? 'check-out' : 'repeat-check-out';
                }
            }

            return $data + [
                'server_time' => $now->format(DATE_ATOM),
                'schedule' => [
                    'work_start' => $employee['work_start'],
                    'work_end' => $employee['work_end'],
                    'break_start' => $employee['break_start'],
                    'break_end' => $employee['break_end'],
                    'late_grace_minutes' => $schedule['grace_minutes'],
                    'work_days' => $schedule['weekdays'],
                ],
                'today' => $current + [
                    'action' => $action,
                    'has_record' => $record !== null,
                    'within_employment' => $employed,
                ],
                'has_missing_checkout' => $missed->fetchColumn() !== false,
            ];
        }

        return $data + ['month' => $month] + $calendar;
    }
}
