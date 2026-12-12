<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/define.php';

final class EmployeeModel
{
    public function __construct(private PDO $db)
    {
    }

    public function listActive(int $companyId, array $pagination): array
    {
        $scope = ' WHERE e.company_id = :company_id AND e.status = 1';
        $count = $this->db->prepare('SELECT COUNT(*) FROM employees e' . $scope);
        $count->execute(['company_id' => $companyId]);
        $total = (int) $count->fetchColumn();

        $items = [];
        if ($pagination['offset'] < $total) {
            $statement = $this->db->prepare(
                'SELECT e.id, e.code, e.name, d.name AS department_name, e.job_title,
                        e.level, e.contract_type, e.join_date, e.status
                 FROM employees e
                 JOIN departments d ON d.company_id = e.company_id AND d.id = e.department_id'
                . $scope . ' ORDER BY e.id DESC LIMIT :limit OFFSET :offset'
            );
            $statement->bindValue(':company_id', $companyId, PDO::PARAM_INT);
            $statement->bindValue(':limit', $pagination['per_page'], PDO::PARAM_INT);
            $statement->bindValue(':offset', $pagination['offset'], PDO::PARAM_INT);
            $statement->execute();
            $items = $statement->fetchAll(PDO::FETCH_ASSOC);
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

    private function skillsForEmployees(int $companyId, array $employeeIds): array
    {
        $placeholders = implode(', ', array_fill(0, count($employeeIds), '?'));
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
