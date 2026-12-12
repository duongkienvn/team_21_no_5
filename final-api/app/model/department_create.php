<?php
declare(strict_types=1);

final class DepartmentCreateModel
{
    public function __construct(private PDO $db) {}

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
        $insert = 'INSERT INTO departments (company_id, code, name, manager_id, description) ';
        if ($department['manager_id'] === null) {
            $sql = $insert . 'VALUES (:company_id, :code, :name, :manager_id, :description)';
        } else {
            // Insert only if the selected employee is currently active in this tenant.
            $sql = $insert . 'SELECT company_id, :code, :name, id, :description FROM employees '
                . 'WHERE company_id = :company_id AND id = :manager_id AND status = 1';
        }

        $query = $this->db->prepare($sql);
        try {
            $query->execute(['company_id' => $companyId] + $department);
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

        if ($query->rowCount() === 0) {
            throw new ApiException(422, 'Vui lòng kiểm tra thông tin phòng ban.', [
                'manager_id' => 'Chọn một nhân viên đang hoạt động trong công ty.',
            ]);
        }
        return (int) $this->db->lastInsertId();
    }
}
