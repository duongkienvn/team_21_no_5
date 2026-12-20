<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/define.php';
require_once __DIR__ . '/../common/employee_transaction.php';

final class EmployeeModel
{
    public function __construct(private PDO $db)
    {
    }

    public function delete(int $companyId, int $employeeId, int $hrId): ?string
    {
        $scope = [$companyId, $employeeId];
        try {
            return employee_transaction($this->db, $companyId, $employeeId, $hrId, function (array $employee) use ($scope): ?string {
                // Current reads see history committed before we acquired the same employee lock as its writers.
                foreach (['attendances', 'leave_requests'] as $table) {
                    $history = $this->db->prepare(
                        "SELECT id FROM $table WHERE company_id = ? AND employee_id = ? LIMIT 1 LOCK IN SHARE MODE"
                    );
                    $history->execute($scope);
                    if ($history->fetchColumn() !== false) {
                        throw new ApiException(
                            409,
                            'Nhân viên đã có dữ liệu chấm công / nghỉ phép, không thể xóa. Hãy chuyển trạng thái Đã nghỉ việc.',
                            ['reason' => 'has_history']
                        );
                    }
                }

                $clearManager = $this->db->prepare('UPDATE departments SET manager_id = NULL WHERE company_id = ? AND manager_id = ?');
                $clearManager->execute($scope);
                $delete = $this->db->prepare('DELETE FROM employees WHERE company_id = ? AND id = ?');
                $delete->execute($scope);
                if ($delete->rowCount() !== 1) {
                    throw new ApiException(409, 'Dữ liệu đã thay đổi. Vui lòng tải lại.');
                }
                return $employee['avatar'];
            });
        } catch (PDOException $exception) {
            if ((int) ($exception->errorInfo[1] ?? 0) === 1451) {
                throw new ApiException(409, 'Dữ liệu đã thay đổi hoặc đang được cập nhật. Vui lòng tải lại.');
            }
            throw $exception;
        }
    }

    public function listForCompany(int $companyId, array $pagination, array $filters): array
    {
        $conditions = ['e.company_id = ?'];
        $values = [$companyId];
        if ($filters['keyword'] !== '') {
            $pattern = '%' . strtr($filters['keyword'], ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
            $conditions[] = "(e.code LIKE ? ESCAPE '!' OR e.name LIKE ? ESCAPE '!'
                            OR e.email LIKE ? ESCAPE '!' OR e.phone LIKE ? ESCAPE '!')";
            array_push($values, $pattern, $pattern, $pattern, $pattern);
        }
        if ($filters['department'] !== null) {
            $conditions[] = 'e.department_id = ?';
            $values[] = $filters['department'];
        }
        if ($filters['job_title'] !== null) {
            $conditions[] = 'e.job_title = ?';
            $values[] = $filters['job_title'];
        }
        if ($filters['skill'] !== []) {
            $placeholders = $this->placeholders($filters['skill']);
            $conditions[] = "EXISTS (SELECT 1 FROM employee_skills es
                                     WHERE es.employee_id = e.id AND es.skill_code IN ($placeholders))";
            array_push($values, ...$filters['skill']);
        }
        if ($filters['status'] !== []) {
            $placeholders = $this->placeholders($filters['status']);
            $conditions[] = "e.status IN ($placeholders)";
            array_push($values, ...$filters['status']);
        }

        $statement = $this->db->prepare(
            'WITH matched AS (
                SELECT e.id, e.code, e.name, d.name AS department_name, e.job_title,
                       e.level, e.contract_type, e.join_date, e.status
                FROM employees e
                JOIN departments d ON d.company_id = e.company_id AND d.id = e.department_id
                WHERE ' . implode(' AND ', $conditions) . '
             ), page_rows AS (
                SELECT * FROM matched ORDER BY id DESC LIMIT ? OFFSET ?
             ), summary AS (
                SELECT COUNT(*) AS total FROM matched
             )
             SELECT page_rows.*, summary.total
             FROM summary LEFT JOIN page_rows ON TRUE
             ORDER BY page_rows.id DESC'
        );
        array_push($values, $pagination['per_page'], $pagination['offset']);
        foreach ($values as $index => $value) {
            $statement->bindValue($index + 1, $value, is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR);
        }
        $statement->execute();
        $total = 0;
        $items = [];
        while ($item = $statement->fetch(PDO::FETCH_ASSOC)) {
            $total = (int) $item['total'];
            if ($item['id'] !== null) {
                unset($item['total']);
                $items[] = $item;
            }
        }

        if ($items !== []) {
            $skills = $this->skillsForEmployees($companyId, array_column($items, 'id'));
            foreach ($items as &$employee) {
                $employee['id'] = (int) $employee['id'];
                $employee['job_title'] = EMPLOYEE_JOB_TITLES[$employee['job_title']] ?? '—';
                $employee['level'] = EMPLOYEE_LEVELS[$employee['level']] ?? '—';
                $employee['skills'] = $skills[$employee['id']] ?? [];
                $employee['contract_type'] = EMPLOYEE_CONTRACT_TYPES[$employee['contract_type']] ?? '—';
                $employee['status'] = (int) $employee['status'];
            }
            unset($employee);
        }

        return [
            'items' => $items,
            'pagination' => [
                'page' => $pagination['page'],
                'per_page' => $pagination['per_page'],
                'total' => $total,
                'total_pages' => max(1, (int) ceil($total / $pagination['per_page'])),
            ],
        ];
    }

    public function hasDepartment(int $companyId, int $departmentId): bool
    {
        $statement = $this->db->prepare('SELECT 1 FROM departments WHERE company_id = ? AND id = ?');
        $statement->execute([$companyId, $departmentId]);
        return $statement->fetchColumn() !== false;
    }

    public function departmentOptions(int $companyId): array
    {
        $statement = $this->db->prepare('SELECT id AS value, name AS label FROM departments WHERE company_id = ? ORDER BY name, id');
        $statement->execute([$companyId]);
        return array_map(
            static fn(array $row): array => ['value' => (int) $row['value'], 'label' => $row['label']],
            $statement->fetchAll(PDO::FETCH_ASSOC)
        );
    }

    public function skillOptions(): array
    {
        return $this->db->query('SELECT code AS value, name AS label FROM skills ORDER BY sort_order, id')
            ->fetchAll(PDO::FETCH_ASSOC);
    }

    private function placeholders(array $values): string
    {
        return implode(', ', array_fill(0, count($values), '?'));
    }

    private function skillsForEmployees(int $companyId, array $employeeIds): array
    {
        $placeholders = $this->placeholders($employeeIds);
        $statement = $this->db->prepare(
            "SELECT es.employee_id, s.name
             FROM employee_skills es
             JOIN employees e ON e.id = es.employee_id
             JOIN skills s ON s.code = es.skill_code
             WHERE e.company_id = ? AND es.employee_id IN ($placeholders)
             ORDER BY es.employee_id, s.sort_order, s.id"
        );
        $statement->execute([$companyId, ...$employeeIds]);

        $skills = [];
        while ($row = $statement->fetch(PDO::FETCH_ASSOC)) {
            $skills[$row['employee_id']][] = $row['name'];
        }
        return $skills;
    }
}
