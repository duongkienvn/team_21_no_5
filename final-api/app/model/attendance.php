<?php
declare(strict_types=1);

final class AttendanceModel
{
    public function __construct(private PDO $db)
    {
    }

    public function listForMonth(int $companyId, string $start, string $end, array $pagination): array
    {
        $scope = '
            FROM attendances a
            JOIN employees e ON e.company_id = a.company_id AND e.id = a.employee_id
            JOIN departments d ON d.company_id = e.company_id AND d.id = e.department_id
            WHERE a.company_id = :company_id AND a.work_date >= :start AND a.work_date < :end';
        $params = ['company_id' => $companyId, 'start' => $start, 'end' => $end];

        $count = $this->db->prepare('SELECT COUNT(*)' . $scope);
        $count->execute($params);
        $total = (int) $count->fetchColumn();

        $statement = $this->db->prepare(
            'SELECT e.code AS employee_code, e.name AS employee_name, d.name AS department_name,
                    a.work_date, a.check_in, a.check_out, a.late_minutes, a.early_minutes, a.work_minutes'
            . $scope . ' ORDER BY a.work_date, e.code, e.id LIMIT :limit OFFSET :offset'
        );
        $statement->bindValue(':company_id', $companyId, PDO::PARAM_INT);
        $statement->bindValue(':start', $start);
        $statement->bindValue(':end', $end);
        $statement->bindValue(':limit', $pagination['per_page'], PDO::PARAM_INT);
        $statement->bindValue(':offset', $pagination['offset'], PDO::PARAM_INT);
        $statement->execute();

        return [
            'items' => $statement->fetchAll(),
            'pagination' => [
                'page' => $pagination['page'],
                'per_page' => $pagination['per_page'],
                'total' => $total,
                'total_pages' => max(1, (int) ceil($total / $pagination['per_page'])),
            ],
        ];
    }
}
