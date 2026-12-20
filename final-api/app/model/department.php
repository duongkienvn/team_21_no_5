<?php
declare(strict_types=1);

final class DepartmentModel
{
    public function __construct(private PDO $db)
    {
    }

    public function listForCompany(int $companyId, array $pagination, string $keyword = ''): array
    {
        $search = $keyword === '' ? '' : " AND (code LIKE :code_pattern ESCAPE '!' OR name LIKE :name_pattern ESCAPE '!')";

        $statement = $this->db->prepare(
            'WITH matched AS (
                SELECT id, company_id, code, name, manager_id
                FROM departments
                WHERE company_id = :company_id' . $search . '
             ), page_rows AS (
                SELECT id, company_id, code, name, manager_id FROM matched
                ORDER BY id DESC LIMIT :limit OFFSET :offset
             ), summary AS (
                SELECT COUNT(*) AS total FROM matched
             )
             SELECT d.id, d.code, d.name, manager.name AS manager_name, summary.total,
                    COUNT(employee.department_id) AS employee_count
             FROM summary
             LEFT JOIN page_rows d ON TRUE
             LEFT JOIN employees manager
               ON manager.company_id = d.company_id AND manager.id = d.manager_id
             LEFT JOIN employees employee
               ON employee.company_id = d.company_id AND employee.department_id = d.id
               AND employee.status = 1
             GROUP BY d.id, d.code, d.name, manager.name, summary.total
             ORDER BY d.id DESC'
        );
        $statement->bindValue(':company_id', $companyId, PDO::PARAM_INT);
        if ($keyword !== '') {
            $pattern = '%' . strtr($keyword, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
            $statement->bindValue(':code_pattern', $pattern);
            $statement->bindValue(':name_pattern', $pattern);
        }
        $statement->bindValue(':limit', $pagination['per_page'], PDO::PARAM_INT);
        $statement->bindValue(':offset', $pagination['offset'], PDO::PARAM_INT);
        $statement->execute();

        $total = 0;
        $items = [];
        foreach ($statement->fetchAll() as $item) {
            $total = (int) $item['total'];
            if ($item['id'] === null) {
                continue;
            }
            unset($item['total']);
            $item['id'] = (int) $item['id'];
            $item['employee_count'] = (int) $item['employee_count'];
            $items[] = $item;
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

    public function managerOptions(int $companyId): array
    {
        $query = $this->db->prepare(
            'SELECT id, code, name FROM employees WHERE company_id = :company_id AND status = 1 ORDER BY code ASC, id ASC'
        );
        $query->execute(['company_id' => $companyId]);
        $rows = $query->fetchAll();
        foreach ($rows as &$row) {
            $row['id'] = (int) $row['id'];
        }
        return $rows;
    }

    public function create(int $companyId, array $department): int
    {
        $this->db->beginTransaction();
        try {
            if (!$this->lockActiveManager($companyId, $department['manager_id'])) {
                $this->invalidManager();
            }
            $query = $this->db->prepare(
                'INSERT INTO departments (company_id, code, name, manager_id, description)
                 VALUES (:company_id, :code, :name, :manager_id, :description)'
            );
            $this->write($query, ['company_id' => $companyId] + $department);
            $id = (int) $this->db->lastInsertId();
            $this->db->commit();
            return $id;
        } finally {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
        }
    }

    public function detail(int $companyId, int $id): array
    {
        $query = $this->db->prepare(
            'SELECT d.id, d.code, d.name, d.description, d.manager_id, manager.name AS manager_name
             FROM departments d
             LEFT JOIN employees manager
               ON manager.company_id = d.company_id AND manager.id = d.manager_id
             WHERE d.company_id = :company_id AND d.id = :id'
        );
        $query->execute(['company_id' => $companyId, 'id' => $id]);
        $department = $query->fetch();
        if (!$department) {
            $this->notFound();
        }
        $department['id'] = (int) $department['id'];
        if ($department['manager_id'] !== null) {
            $department['manager_id'] = (int) $department['manager_id'];
        }
        return $department;
    }

    public function update(int $companyId, int $id, array $department): array
    {
        $scope = ['company_id' => $companyId, 'id' => $id];
        $this->db->beginTransaction();
        try {
            // Employee deletion takes the employee lock before clearing department references.
            $validManager = $this->lockActiveManager($companyId, $department['manager_id']);
            $target = $this->db->prepare(
                'SELECT id FROM departments WHERE company_id = :company_id AND id = :id FOR UPDATE'
            );
            $target->execute($scope);
            if ($target->fetchColumn() === false) {
                $this->notFound();
            }

            if (!$validManager) {
                $this->invalidManager();
            }

            $query = $this->db->prepare(
                'UPDATE departments SET code = :code, name = :name, manager_id = :manager_id, description = :description
                 WHERE company_id = :company_id AND id = :id'
            );
            $this->write($query, $scope + $department);
            // The row lock proved existence even when an identical update affects zero rows.
            $saved = $this->detail($companyId, $id);
            $this->db->commit();
            return $saved;
        } finally {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
        }
    }

    public function delete(int $companyId, int $id): void
    {
        // InnoDB checks fk_employee_department under the same locks as this atomic DELETE.
        // A concurrent employee assignment and the deletion cannot both commit.
        $query = $this->db->prepare('DELETE FROM departments WHERE company_id = :company_id AND id = :id');
        try {
            $query->execute(['company_id' => $companyId, 'id' => $id]);
        } catch (PDOException $exception) {
            if ($exception->getCode() === '23000' && (int) ($exception->errorInfo[1] ?? 0) === 1451) {
                throw new ApiException(409, 'Phòng ban còn nhân viên, không thể xóa.');
            }
            throw $exception;
        }
        if ($query->rowCount() !== 1) {
            $this->notFound();
        }
    }

    private function write(PDOStatement $query, array $params): void
    {
        try {
            $query->execute($params);
        } catch (PDOException $exception) {
            [$state, $driverCode, $detail] = ($exception->errorInfo ?? []) + [null, null, ''];
            if ($state === '23000' && (int) $driverCode === 1062
                && preg_match("/['`](?:[^'`]+\\.)?uq_department_code['`]\\s*$/i", $detail)) {
                throw new ApiException(422, 'Vui lòng kiểm tra thông tin phòng ban.', [
                    'code' => 'Mã phòng ban đã tồn tại.',
                ]);
            }
            throw $exception;
        }
    }

    private function lockActiveManager(int $companyId, ?int $id): bool
    {
        if ($id === null) {
            return true;
        }
        // A shared current read keeps the employee eligible until this write commits.
        $manager = $this->db->prepare(
            'SELECT id FROM employees WHERE company_id = :company_id AND id = :id AND status = 1 LOCK IN SHARE MODE'
        );
        $manager->execute(['company_id' => $companyId, 'id' => $id]);
        return $manager->fetchColumn() !== false;
    }

    private function invalidManager(): never
    {
        throw new ApiException(422, 'Vui lòng kiểm tra thông tin phòng ban.', [
            'manager_id' => 'Trưởng phòng không hợp lệ.',
        ]);
    }

    private function notFound(): never
    {
        throw new ApiException(404, 'Không tìm thấy phòng ban.');
    }
}
