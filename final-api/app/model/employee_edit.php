<?php
declare(strict_types=1);

require_once __DIR__ . '/employee_registration.php';
require_once __DIR__ . '/../common/employee_transaction.php';

final class EmployeeEditModel
{
    private EmployeeRegistrationModel $registration;

    public function __construct(private PDO $db)
    {
        $this->registration = new EmployeeRegistrationModel($db);
    }

    private function employee(int $companyId, int $id): array
    {
        // Read fields and skills in one SQL snapshot. Credential changes and last_login are
        // independent of the editable profile and must not invalidate a draft.
        $query = $this->db->prepare(
            'SELECT e.id, e.code, e.name, e.email, e.phone, e.birthday, e.gender, e.avatar, e.department_id,
                    e.job_title, e.level, e.contract_type, e.join_date, e.leave_days_per_year, e.status, e.resign_date,
                    e.password IS NOT NULL AS has_password, s.code AS skill
             FROM employees e
             LEFT JOIN employee_skills es ON es.employee_id = e.id
             LEFT JOIN skills s ON s.code = es.skill_code
             WHERE e.company_id = ? AND e.id = ? ORDER BY s.sort_order, s.id'
        );
        $query->execute([$companyId, $id]);
        $rows = $query->fetchAll();
        if ($rows === []) {
            throw new ApiException(404, 'Không tìm thấy nhân viên.');
        }
        $employee = $rows[0];
        unset($employee['skill']);
        foreach (['id', 'gender', 'department_id', 'job_title', 'level', 'contract_type', 'status'] as $field) {
            $employee[$field] = (int) $employee[$field];
        }
        $employee['skills'] = array_values(array_filter(array_column($rows, 'skill'), 'is_string'));
        $employee['leave_days_per_year'] = (float) $employee['leave_days_per_year'];
        $employee['has_password'] = (bool) $employee['has_password'];
        return $employee;
    }

    private function snapshot(array $employee): string
    {
        unset($employee['has_password']);
        return hash('sha256', json_encode($employee, JSON_THROW_ON_ERROR));
    }

    private function options(int $companyId): array
    {
        return $this->registration->options($companyId) + ['statuses' => enum_options(EMPLOYEE_STATUSES)];
    }

    public function detail(int $companyId, int $id): array
    {
        $employee = $this->employee($companyId, $id);
        return [
            'employee' => $employee,
            'options' => $this->options($companyId),
            'snapshot' => $this->snapshot($employee),
            'password_email_version' => employee_password_email_version($employee),
        ];
    }

    private function verifySnapshot(array $employee, string $snapshot): void
    {
        if (!hash_equals($this->snapshot($employee), $snapshot)) {
            throw new ApiException(409, 'Thông tin nhân viên đã thay đổi. Hãy kiểm tra hồ sơ mới nhất.',
                ['reason' => 'stale_edit']);
        }
    }

    private function checkManager(int $companyId, int $id, int $status, bool $lock = false): void
    {
        if ($status === 1) {
            return;
        }
        // No7 locks its candidate employee before changing a department's manager.
        $query = $this->db->prepare('SELECT id FROM departments WHERE company_id = ? AND manager_id = ? LIMIT 1'
            . ($lock ? ' LOCK IN SHARE MODE' : ''));
        $query->execute([$companyId, $id]);
        if ($query->fetchColumn() !== false) {
            throw new ApiException(422, 'Vui lòng kiểm tra thông tin nhân viên.', [
                'status' => 'Hãy đổi hoặc bỏ trưởng phòng ở phòng ban đang quản lý trước khi cho nhân viên nghỉ việc.',
            ]);
        }
    }

    public function validate(int $companyId, int $id, string $snapshot, array $values, ?string $extension): array
    {
        $employee = $this->employee($companyId, $id);
        $this->verifySnapshot($employee, $snapshot);
        $values = $this->registration->validate($companyId, $values, employeeId: $id);
        $this->checkManager($companyId, $id, $values['status']);
        $options = $this->options($companyId);
        $labels = [];
        foreach (['department_id' => 'departments', 'gender' => 'genders', 'job_title' => 'job_titles',
            'level' => 'levels', 'contract_type' => 'contract_types', 'status' => 'statuses', 'skills' => 'skills']
            as $field => $catalogue) {
            $choices = array_column($options[$catalogue], 'label', 'value');
            $labels[$field] = $field === 'skills'
                ? array_map(static fn(string $code): ?string => $choices[$code] ?? null, $values['skills'])
                : ($choices[$values[$field]] ?? null);
        }
        return ['values' => $values + ['avatar' => $employee['avatar']], 'labels' => $labels, 'avatar_extension' => $extension];
    }

    public function update(
        int $companyId, int $id, int $hrId, string $snapshot, array $values, array $files, ?string $length, array $fields
    ): array {
        $newAvatar = null;
        $oldAvatar = null;
        $rolledBack = false;
        $operation = function () use (
            $companyId, $id, $snapshot, $values, $files, $length, $fields, &$newAvatar, &$oldAvatar
        ): array {
            $employee = $this->employee($companyId, $id);
            $this->verifySnapshot($employee, $snapshot);
            $values = $this->registration->validate($companyId, $values, lock: true, employeeId: $id);
            $this->checkManager($companyId, $id, $values['status'], lock: true);
            $oldAvatar = $employee['avatar'];
            $newAvatar = avatar_upload_persist(AVATAR_UPLOAD_EMPLOYEE, $files, $length, $fields);
            $skills = $values['skills'];
            unset($values['skills']);
            $revoke = $values['email'] !== $employee['email'] || ($employee['status'] !== 2 && $values['status'] === 2)
                ? ', password_token = NULL, token_expired = NULL' : '';
            $update = $this->db->prepare(
                'UPDATE employees SET code = :code, name = :name, email = :email, phone = :phone,
                 birthday = :birthday, gender = :gender, avatar = :avatar, department_id = :department_id,
                 job_title = :job_title, level = :level, contract_type = :contract_type, join_date = :join_date,
                 leave_days_per_year = :leave_days_per_year, status = :status, resign_date = :resign_date'
                . $revoke . ' WHERE company_id = :company_id AND id = :id'
            );
            try {
                $update->execute($values + ['company_id' => $companyId, 'id' => $id, 'avatar' => $newAvatar ?? $oldAvatar]);
            } catch (PDOException $error) {
                EmployeeRegistrationModel::throwDuplicateField($error);
                throw $error;
            }
            if ($skills !== $employee['skills']) {
                $this->db->prepare('DELETE FROM employee_skills WHERE employee_id = ?')->execute([$id]);
                $insert = $this->db->prepare('INSERT INTO employee_skills (employee_id, skill_code) VALUES (?, ?)');
                foreach ($skills as $code) {
                    $insert->execute([$id, $code]);
                }
            }
            return $this->employee($companyId, $id);
        };
        $afterRollback = static function () use (&$newAvatar, &$rolledBack): void {
            $rolledBack = true;
            avatar_upload_cleanup_new(AVATAR_UPLOAD_EMPLOYEE, $newAvatar);
        };
        try {
            $result = employee_transaction($this->db, $companyId, $id, $hrId, $operation, $afterRollback);
        } catch (ApiException|AvatarUploadException $error) {
            throw $error;
        } catch (Throwable $error) {
            if (!$rolledBack) {
                throw $error;
            }
            error_log('Employee edit rolled back.');
            throw new ApiException(503, 'Chưa thể cập nhật thông tin nhân viên. Vui lòng thử lại.',
                ['reason' => 'edit_unavailable']);
        }
        if ($newAvatar !== null) {
            avatar_upload_cleanup_replaced($this->db, AVATAR_UPLOAD_EMPLOYEE, $oldAvatar);
        }
        return ['employee' => $result, 'snapshot' => $this->snapshot($result)];
    }
}
