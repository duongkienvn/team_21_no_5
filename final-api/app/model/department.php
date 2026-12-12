<?php
declare(strict_types=1);

final class DepartmentModel
{
    public function __construct(private PDO $db)
    {
    }

    public function listForCompany(int $companyId, array $pagination): array
    {
        $count = $this->db->prepare('SELECT COUNT(*) FROM departments WHERE company_id = :company_id');
        $count->bindValue(':company_id', $companyId, PDO::PARAM_INT);
        $count->execute();
        $total = (int) $count->fetchColumn();

        $statement = $this->db->prepare(
            'SELECT d.id, d.code, d.name, manager.name AS manager_name,
                    COUNT(employee.department_id) AS employee_count
             FROM (
                 SELECT id, company_id, code, name, manager_id
                 FROM departments
                 WHERE company_id = :company_id
                 ORDER BY id DESC LIMIT :limit OFFSET :offset
             ) d
             LEFT JOIN employees manager
               ON manager.company_id = d.company_id AND manager.id = d.manager_id
             LEFT JOIN employees employee
               ON employee.company_id = d.company_id AND employee.department_id = d.id
               AND employee.status = 1
             GROUP BY d.id, d.code, d.name, manager.name
             ORDER BY d.id DESC'
        );
        $statement->bindValue(':company_id', $companyId, PDO::PARAM_INT);
        $statement->bindValue(':limit', $pagination['per_page'], PDO::PARAM_INT);
        $statement->bindValue(':offset', $pagination['offset'], PDO::PARAM_INT);
        $statement->execute();

        $items = $statement->fetchAll(PDO::FETCH_ASSOC);
        foreach ($items as $index => $item) {
            $items[$index]['id'] = (int) $item['id'];
            $items[$index]['employee_count'] = (int) $item['employee_count'];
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
}
