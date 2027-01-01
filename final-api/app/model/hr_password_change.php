<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/password_change.php';

final class HrPasswordChangeModel
{
    public function __construct(private PDO $db) {}

    public function change(array $identity, #[SensitiveParameter] array $values): void
    {
        $committing = false;
        $oldWait = null;
        $hash = '';
        try {
            $oldWait = (int) $this->db->query('SELECT @@SESSION.innodb_lock_wait_timeout')->fetchColumn();
            $this->db->exec('SET SESSION innodb_lock_wait_timeout=5');
            if (!$this->db->beginTransaction()) { throw new RuntimeException('Transaction unavailable.'); }
            $params = ['id' => $identity['id'], 'cid' => $identity['company_id']];
            $query = $this->db->prepare('SELECT password,status FROM users WHERE id=:id AND company_id=:cid FOR UPDATE');
            $query->execute($params);
            $row = $query->fetch();
            if (!$row || (int) $row['status'] !== 1) {
                throw new ApiException(403, 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.', ['auth' => 'invalid_session']);
            }
            $hash = password_change_hash($values, $row['password']);
            $update = $this->db->prepare('UPDATE users SET password=:password,updated=NOW() WHERE id=:id AND company_id=:cid AND status=1');
            $update->execute($params + ['password' => $hash]);
            if ($update->rowCount() !== 1) { throw new RuntimeException('Password change not applied.'); }
            $committing = true;
            if (!$this->db->commit()) { throw new RuntimeException('Commit unconfirmed.'); }
        } catch (Throwable $error) {
            $rolledBack = false;
            try { if ($this->db->inTransaction()) { $rolledBack = $this->db->rollBack(); } } catch (Throwable) {}
            if (!$committing && $rolledBack) {
                if ($error instanceof ApiException) { throw $error; }
                error_log('HR password change rolled back.');
                throw new ApiException(503, 'Chưa thể đổi mật khẩu. Vui lòng thử lại.', ['reason' => 'password_change_unavailable']);
            }
            error_log('HR password change outcome unconfirmed.');
            throw new ApiException(503, 'Chưa xác định được kết quả đổi mật khẩu. Không gửi lại; hãy đăng nhập lại để kiểm tra.',
                ['reason' => 'outcome_unknown']);
        } finally {
            $hash = ''; $values = [];
            if ($oldWait !== null) {
                try { $this->db->exec('SET SESSION innodb_lock_wait_timeout=' . $oldWait); } catch (Throwable) {}
            }
        }
    }
}
