<?php
declare(strict_types=1);

require_once __DIR__ . '/leave_balance.php';
require_once __DIR__ . '/../common/define.php';
require_once __DIR__ . '/../common/employee_transaction.php';
require_once __DIR__ . '/leave_overlap.php';

final class HrLeaveModel
{
    public function __construct(private PDO $db, private int $cid) {}

    private function rows(string $sql, array $params): array
    {
        $statement = $this->db->prepare($sql);
        $statement->execute($params);
        return $statement->fetchAll();
    }

    public function options(): array
    {
        return [
            'statuses' => enum_options(LEAVE_STATUSES), 'types' => enum_options(LEAVE_TYPES),
            'departments' => $this->rows('SELECT id AS value,name AS label FROM departments WHERE company_id=? ORDER BY name,id', [$this->cid]),
        ];
    }

    public function listing(array $filter): array
    {
        $this->db->beginTransaction();
        try {
            $result = $this->page($filter);
            $this->db->commit();
            return $result;
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $error;
        }
    }

    private function page(array $filter): array
    {
        $scope = ' FROM leave_requests l
            JOIN employees e ON e.company_id=l.company_id AND e.id=l.employee_id
            JOIN departments d ON d.company_id=e.company_id AND d.id=e.department_id
            LEFT JOIN users u ON u.company_id=l.company_id AND u.id=l.approved_by
            WHERE l.company_id=?';
        $params = [$this->cid];
        if ($filter['department_id'] !== null && !$this->rows(
            'SELECT id FROM departments WHERE company_id=? AND id=?', [$this->cid, $filter['department_id']]
        )) {
            throw new ApiException(404, 'Không tìm thấy phòng ban.');
        }
        if ($filter['statuses']) {
            $scope .= ' AND l.status IN (' . implode(',', array_fill(0, count($filter['statuses']), '?')) . ')';
            array_push($params, ...$filter['statuses']);
        }
        foreach (['department_id'=>'d.id=', 'leave_type'=>'l.leave_type=', 'from'=>'l.end_date>=', 'to'=>'l.start_date<='] as $field => $sql) {
            if ($filter[$field] !== null) {
                $scope .= " AND $sql?";
                $params[] = $filter[$field];
            }
        }
        if ($filter['q'] !== '') {
            $scope .= ' AND (LOCATE(?,e.code)>0 OR LOCATE(?,e.name)>0)';
            array_push($params, $filter['q'], $filter['q']);
        }
        $total = (int) $this->rows('SELECT COUNT(*) AS n' . $scope, $params)[0]['n'];
        $size = $filter['per_page'];
        $items = $this->rows(
            'SELECT l.id,DATE(l.created) AS created,e.code,e.name,d.name AS department_name,
                    l.leave_type,l.start_date,l.end_date,l.half_day,l.days,l.reason,l.status,l.reject_reason,
                    l.approved_by,l.approved_at,u.name AS approver' . $scope .
            ' ORDER BY l.created,l.id LIMIT ' . (int) $size . ' OFFSET ' . (int) $filter['offset'], $params
        );
        $balances = $this->balances($items);
        foreach ($items as &$item) {
            $item['days'] = (float) $item['days'];
            $item['type'] = LEAVE_TYPES[$item['leave_type']];
            $item['period'] = LEAVE_HALF_DAYS[$item['half_day']];
            $item['status_label'] = LEAVE_STATUSES[$item['status']];
            $item['before_balance'] = $item['leave_type'] === 1
                ? leave_before_balance($item, (float) $balances[$item['id']]) : null;
            $item['insufficient'] = $item['before_balance'] !== null && $item['before_balance'] < $item['days'];
        }
        return ['items' => $items, 'pagination' => [
            'page' => $filter['page'], 'per_page' => $size, 'total' => $total, 'total_pages' => max(1, (int) ceil($total / $size)),
        ]];
    }

    private function balances(array $items): array
    {
        $ids = array_column(array_filter($items, fn ($item) => $item['leave_type'] === 1), 'id');
        if (!$ids) {
            return [];
        }
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $rows = $this->rows(
            "SELECT l.id,e.leave_days_per_year - COALESCE(SUM(r.days),0) AS remaining
             FROM leave_requests l JOIN employees e ON e.company_id=l.company_id AND e.id=l.employee_id
             LEFT JOIN leave_requests r ON r.company_id=l.company_id AND r.employee_id=l.employee_id
                AND r.leave_type=1 AND r.status IN (1,2) AND YEAR(r.start_date)=YEAR(l.start_date)
             WHERE l.company_id=? AND l.id IN ($marks) GROUP BY l.id,e.leave_days_per_year",
            [$this->cid, ...$ids]
        );
        return array_column($rows, 'remaining', 'id');
    }

    public function decide(int $id, int $hrId, bool $approve, ?string $reason): array
    {
        // Resolve the parent without acquiring a leave lock ahead of No16.
        $owner = $this->rows(
            'SELECT l.employee_id FROM leave_requests l JOIN employees e
             ON e.company_id=l.company_id AND e.id=l.employee_id WHERE l.company_id=? AND l.id=?',
            [$this->cid, $id]
        );
        if (!$owner) {
            throw new ApiException(404, 'Không tìm thấy đơn nghỉ.');
        }
        $eid = $owner[0]['employee_id'];
        return employee_transaction($this->db, $this->cid, $eid, $hrId,
            function (array $person) use ($id, $eid, $hrId, $approve, $reason): array {
                $key = [$this->cid, $eid, $id];
                $scope = ' WHERE company_id=? AND employee_id=? AND id=?';
                $row = $this->rows(
                    'SELECT leave_type,start_date,end_date,half_day,days,status FROM leave_requests' . $scope . ' FOR UPDATE', $key
                )[0] ?? throw new ApiException(404, 'Không tìm thấy đơn nghỉ.');
                if ($row['status'] !== 1) {
                    throw new ApiException(409, 'Đơn đã được xử lý hoặc đã hủy.');
                }
                if ($approve) {
                    check_leave_overlap($this->db, $this->cid, $eid, $row['start_date'], $row['end_date'], $row['half_day'], true, $id);
                    if ($row['leave_type'] === 1) {
                        $balance = leave_balance($this->db, $this->cid, $eid, (int) substr($row['start_date'], 0, 4),
                            $person['leave_days_per_year'], true);
                        if (leave_before_balance($row, $balance['annual_remaining']) < (float) $row['days']) {
                            throw new ApiException(422, 'Nhân viên không đủ ngày phép năm.');
                        }
                    }
                }
                $write = $this->db->prepare(
                    'UPDATE leave_requests SET status=?,approved_by=?,approved_at=NOW(),reject_reason=?' . $scope . ' AND status=1'
                );
                $write->execute([$approve ? 2 : 3, $hrId, $approve ? null : $reason, ...$key]);
                if ($write->rowCount() !== 1) {
                    throw new ApiException(409, 'Đơn đã được xử lý hoặc đã hủy.');
                }
                $decision = $this->rows(
                    'SELECT id,status,approved_by,approved_at,reject_reason FROM leave_requests' . $scope, $key
                )[0];
                $recipient = $this->rows(
                    'SELECT e.email,e.name,c.name AS company FROM employees e JOIN companies c ON c.id=e.company_id
                     WHERE e.company_id=? AND e.id=? LOCK IN SHARE MODE', [$this->cid, $eid]
                )[0];
                return [$decision, $recipient + $row];
            });
    }
}
