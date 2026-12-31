<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/attendance_calendar.php';

final class AttendanceGridModel
{
    public function __construct(private PDO $db) {}

    private function rows(string $sql, array $params): array
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);
        return $statement->fetchAll();
    }

    public function read(int $cid, DateTimeImmutable $first, DateTimeImmutable $now, ?int $department, string $q, array $page,
        ?callable $exportRow = null): array
    {
        // One consistent snapshot for count, page, schedule and both batches.
        $this->db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $this->db->beginTransaction();
        try {
            $company = $this->rows(
                'SELECT work_start, work_end, break_start, break_end, late_grace_minutes, work_days FROM companies WHERE id=?',
                [$cid]
            );
            $schedule = work_time_config($company[0]);
            $departments = $this->rows('SELECT id, name FROM departments WHERE company_id=? ORDER BY name,id', [$cid]);
            if ($department !== null && !in_array($department, array_column($departments, 'id'), true)) {
                throw new ApiException(404, 'Không tìm thấy phòng ban.', ['department_id' => 'Phòng ban không hợp lệ.']);
            }
            $start = $first->format('Y-m-d');
            $last = $first->format('Y-m-t');
            $scope = ' FROM employees e JOIN departments d ON d.company_id=e.company_id AND d.id=e.department_id
                       WHERE e.company_id=? AND e.join_date<=? AND (e.resign_date IS NULL OR e.resign_date>=?)';
            $params = [$cid, $last, $start];
            if ($department !== null) {
                $scope .= ' AND e.department_id=?';
                $params[] = $department;
            }
            if ($q !== '') {
                $scope .= ' AND (LOCATE(?,e.code)>0 OR LOCATE(?,e.name)>0)';
                array_push($params, $q, $q);
            }
            $total = (int) $this->rows('SELECT COUNT(*) AS n' . $scope, $params)[0]['n'];
            $items = [];
            if ($exportRow === null) {
                $items = $this->batch($scope, $params, (int) $page['offset'], $cid, $first, $last, $now, $schedule);
            } else {
                for ($offset = 0; $offset < $total; $offset += 20) {
                    $batch = $this->batch($scope, $params, $offset, $cid, $first, $last, $now, $schedule);
                    if (count($batch) !== min(20, $total - $offset)) {
                        throw new RuntimeException('Incomplete attendance snapshot.');
                    }
                    foreach ($batch as $item) {
                        $exportRow($item);
                    }
                }
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $error;
        }

        $headers = [];
        for ($day = $first; $day->format('Y-m-d') <= $last; $day = $day->modify('+1 day')) {
            $date = $day->format('Y-m-d');
            $headers[] = ['date' => $date, 'weekday' => (int) $day->format('N'), 'is_work_day' => is_work_day($date, $schedule)];
        }
        return [
            'current_month' => $now->format('Y-m'), 'month' => $first->format('Y-m'),
            'calendar' => $headers, 'departments' => $departments, 'items' => $items,
            'pagination' => ['page' => $page['page'], 'per_page' => 20, 'total' => $total, 'total_pages' => max(1, (int) ceil($total / 20))],
        ];
    }

    private function batch(string $scope, array $params, int $offset, int $cid, DateTimeImmutable $first,
        string $last, DateTimeImmutable $now, array $schedule): array
    {
        $start = $first->format('Y-m-d');
        $employees = $this->rows(
            'SELECT e.id, e.name, e.code, e.join_date, e.resign_date, d.name AS department_name' . $scope .
            ' ORDER BY d.name,d.id,e.code,e.id LIMIT 20 OFFSET ' . $offset, $params
        );
        $attendance = $leave = [];
        if ($employees) {
            $ids = array_column($employees, 'id');
            $marks = implode(',', array_fill(0, count($ids), '?'));
            foreach ($this->rows(
                "SELECT employee_id, work_date, check_in, check_out, late_minutes, early_minutes, work_minutes
                 FROM attendances WHERE company_id=? AND work_date BETWEEN ? AND ? AND employee_id IN ($marks)",
                [$cid, $start, min($last, $now->format('Y-m-d')), ...$ids]
            ) as $row) {
                $attendance[$row['employee_id']][$row['work_date']] = $row;
            }
            foreach ($this->rows(
                "SELECT employee_id, leave_type, half_day, start_date, end_date FROM leave_requests
                 WHERE company_id=? AND status=2 AND start_date<=? AND end_date>=? AND employee_id IN ($marks)",
                [$cid, $last, $start, ...$ids]
            ) as $row) {
                $leave[$row['employee_id']][] = $row;
            }
        }
        $items = [];
        foreach ($employees as $employee) {
            $id = $employee['id'];
            $calendar = attendance_calendar($first, $last, $now, $schedule, $employee,
                $attendance[$id] ?? [], $leave[$id] ?? [], true);
            $summary = $calendar['summary'];
            $calendar['summary']['paid_leave_days'] = $summary['leave_days'] - $summary['unpaid_leave_days'];
            $calendar['summary']['absent_days'] = array_count_values(array_column($calendar['days'], 'status'))['V'] ?? 0;
            $items[] = $employee + $calendar;
        }
        return $items;
    }
}
