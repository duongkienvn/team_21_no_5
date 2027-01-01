<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/employee_transaction.php';
require_once __DIR__ . '/../common/password_change.php';

final class EmployeePasswordChangeModel
{
    public function __construct(private PDO $db) {}

    public function change(int $cid, int $eid, #[SensitiveParameter] array $values): void
    {
        $rolledBack = false;
        try {
            employee_transaction(
                $this->db,
                $cid,
                $eid,
                null,
                function () use ($cid, $eid, $values): void {
                    // Use a locking read of the latest credential under the existing employee and HR locks.
                    $query = $this->db->prepare('SELECT password FROM employees WHERE company_id = ? AND id = ? FOR UPDATE');
                    $query->execute([$cid, $eid]);
                    $hash = password_change_hash($values, $query->fetchColumn());
                    $update = $this->db->prepare(
                        'UPDATE employees SET password = ?, updated = NOW() WHERE company_id = ? AND id = ? AND status = 1'
                    );
                    $update->execute([$hash, $cid, $eid]);
                    if ($update->rowCount() !== 1) {
                        throw new RuntimeException('Password change not applied.');
                    }
                },
                static function () use (&$rolledBack): void {
                    $rolledBack = true;
                }
            );
        } catch (Throwable $error) {
            if ($rolledBack) {
                if ($error instanceof ApiException && $error->status !== 409) {
                    throw $error;
                }
                error_log('Employee password change rolled back.');
                throw new ApiException(503, 'Chưa thể đổi mật khẩu. Vui lòng thử lại.',
                    ['reason' => 'password_change_unavailable']);
            }
            error_log('Employee password change outcome unconfirmed.');
            throw new ApiException(503, 'Chưa xác định được kết quả đổi mật khẩu. Hãy đăng nhập lại để kiểm tra.',
                ['reason' => 'outcome_unknown']);
        }
    }
}
