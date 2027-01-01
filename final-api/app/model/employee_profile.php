<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/api.php';
require_once __DIR__ . '/../common/define.php';
require_once __DIR__ . '/../common/employee_transaction.php';
require_once __DIR__ . '/../common/upload.php';

final class EmployeeProfileModel
{
    public function __construct(private PDO $db) {}

    public function detail(int $cid, int $eid): array
    {
        $query = $this->db->prepare(
            'SELECT e.code, e.name, e.email, e.phone, e.avatar, e.job_title, e.level, e.contract_type, e.join_date,
                    d.name AS department, c.code AS company_code, c.name AS company_name, s.name AS skill
             FROM employees e
             JOIN companies c ON c.id = e.company_id
             JOIN users u ON u.company_id = e.company_id AND u.status = 1
             LEFT JOIN departments d ON d.id = e.department_id AND d.company_id = e.company_id
             LEFT JOIN employee_skills es ON es.employee_id = e.id
             LEFT JOIN skills s ON s.code = es.skill_code
             WHERE e.company_id = ? AND e.id = ? AND e.status = 1 AND e.password IS NOT NULL
             ORDER BY s.sort_order, s.id'
        );
        $query->execute([$cid, $eid]);
        $rows = $query->fetchAll();
        if ($rows === []) {
            throw new ApiException(403, 'Phiên đăng nhập không còn hợp lệ.', ['auth' => 'invalid_session']);
        }
        $profile = $rows[0];
        $profile['company'] = ['id' => $cid, 'code' => $profile['company_code'], 'name' => $profile['company_name']];
        unset($profile['company_code'], $profile['company_name'], $profile['skill']);
        $profile['skills'] = array_values(array_filter(array_column($rows, 'skill'), 'is_string'));
        foreach (['job_title' => EMPLOYEE_JOB_TITLES, 'level' => EMPLOYEE_LEVELS, 'contract_type' => EMPLOYEE_CONTRACT_TYPES] as $field => $labels) {
            $profile[$field] = enum_label($labels, $profile[$field]);
        }
        return $profile;
    }

    public function update(int $cid, int $eid, ?string $phone, array $files, ?string $length, array $fields): array
    {
        $newAvatar = $oldAvatar = null;
        $rolledBack = false;
        $operation = function (array $employee) use ($cid, $eid, $phone, $files, $length, $fields, &$newAvatar, &$oldAvatar): array {
            $oldAvatar = $employee['avatar'];
            $newAvatar = avatar_upload_persist(AVATAR_UPLOAD_EMPLOYEE, $files, $length, $fields);
            $query = $this->db->prepare('UPDATE employees SET phone = ?, avatar = ? WHERE company_id = ? AND id = ?');
            $query->execute([$phone, $newAvatar ?? $oldAvatar, $cid, $eid]);
            return $this->detail($cid, $eid);
        };
        $afterRollback = static function () use (&$newAvatar, &$rolledBack): void {
            $rolledBack = true;
            avatar_upload_cleanup_new(AVATAR_UPLOAD_EMPLOYEE, $newAvatar);
        };
        try {
            $profile = employee_transaction($this->db, $cid, $eid, null, $operation, $afterRollback);
        } catch (ApiException|AvatarUploadException $error) {
            throw $error;
        } catch (Throwable $error) {
            if (!$rolledBack) {
                throw $error;
            }
            error_log('Employee profile update rolled back.');
            throw new ApiException(503, 'Chưa thể cập nhật hồ sơ. Vui lòng thử lại.',
                ['reason' => 'profile_unavailable']);
        }
        $cleanup = $newAvatar === null ? 'none'
            : avatar_upload_cleanup_replaced($this->db, AVATAR_UPLOAD_EMPLOYEE, $oldAvatar);
        return [$profile, $cleanup];
    }
}
