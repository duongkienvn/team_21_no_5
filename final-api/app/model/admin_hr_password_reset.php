<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/hr_temporary_password.php';
require_once __DIR__ . '/../common/mail.php';

final class AdminHrPasswordResetModel
{
    public const SUBJECT = '[Quản lý nhân sự (HRM)] Mật khẩu mới của bạn';
    private ?Closure $transport;

    public function __construct(private PDO $db, ?callable $transport = null)
    {
        // Only a trusted PHP caller may inject the existing mail_send transport, never HTTP input/config.
        $this->transport = $transport === null ? null : Closure::fromCallable($transport);
    }

    /** Only nonsecret recipient metadata leaves this method. */
    public function reset(int $id): string
    {
        $password = $text = $hash = '';
        $accepted = $committing = $writeStarted = false;
        $oldWait = null;
        try {
            $oldWait = (int) $this->db->query('SELECT @@SESSION.innodb_lock_wait_timeout')->fetchColumn();
            $this->db->exec('SET SESSION innodb_lock_wait_timeout=5');
            $this->db->beginTransaction();
            $query = $this->db->prepare('SELECT company_id FROM users WHERE id=:id');
            $query->execute(['id' => $id]);
            $companyId = $query->fetchColumn();
            if ($companyId === false) { $this->notFound(); }
            // Same parent-before-user order as deletion; a shared parent lock suffices to prevent deletion.
            $query = $this->db->prepare('SELECT id FROM companies WHERE id=:id FOR SHARE');
            $query->execute(['id' => (int) $companyId]);
            if ($query->fetchColumn() === false) { $this->notFound(); }
            $query = $this->db->prepare('SELECT company_id,email,name,reset_requested FROM users WHERE id=:id FOR UPDATE');
            $query->execute(['id' => $id]);
            $account = $query->fetch();
            if (!$account) { $this->notFound(); }
            if ((int) $account['company_id'] !== (int) $companyId) {
                throw new ApiException(409, 'Tài khoản đã thay đổi. Hãy tải lại danh sách.', ['reason' => 'concurrent_change']);
            }
            if ((int) $account['reset_requested'] !== 1) { $this->notPending(); }
            // Eligibility is deliberately independent of status; reset cannot activate/unlock an account.
            $password = hr_temporary_password();
            $hash = password_hash($password, PASSWORD_BCRYPT);
            $query = $this->db->prepare('UPDATE users SET password=:hash,reset_requested=0 WHERE id=:id AND reset_requested=1');
            $writeStarted = true;
            $query->execute(['hash' => $hash, 'id' => $id]);
            if ($query->rowCount() !== 1) { $this->notPending(); }
            $text = hr_password_reset_text($account['name'], $password);
            $result = mail_send($account['email'], self::SUBJECT, $text, null, $this->transport);
            if ($result['success'] !== true) {
                // The shared transport code cannot prove whether an interrupted SMTP submission was accepted.
                $outcome = in_array($result['error'], ['configuration', 'invalid_message'], true) ? 'not_submitted' : 'unknown';
                throw new ApiException(502, 'Không gửi được email, vui lòng thử lại.', ['reason' => 'mail_failed', 'mail_outcome' => $outcome]);
            }
            $accepted = true;
            $committing = true;
            if ($this->db->commit() !== true) { throw new RuntimeException('Commit not confirmed.'); }
            return $account['email'];
        } catch (Throwable $failure) {
            $rolledBack = false;
            if ($this->db->inTransaction()) {
                try { $rolledBack = $this->db->rollBack(); } catch (Throwable) { /* Uncertain state is handled below. */ }
            } elseif (!$writeStarted) { $rolledBack = true; }
            if ($accepted || $committing || ($writeStarted && !$rolledBack)) {
                error_log('HR password reset outcome requires reconciliation.');
                throw new ApiException(503, 'Chưa xác định được kết quả cấp lại mật khẩu. Hãy tải lại trạng thái và kiểm tra việc gửi email trước khi thao tác lại.', ['reason' => 'reset_outcome_unknown']);
            }
            if ($failure instanceof ApiException) { throw $failure; }
            if ($failure instanceof PDOException && in_array((int) ($failure->errorInfo[1] ?? 0), [1205, 1213, 1451, 1452], true)) {
                throw new ApiException(409, 'Tài khoản đang được xử lý hoặc đã thay đổi. Hãy tải lại danh sách.', ['reason' => 'concurrent_change']);
            }
            error_log('HR password reset service unavailable.');
            throw new ApiException(503, 'Không thể cấp lại mật khẩu lúc này. Vui lòng thử lại.', ['reason' => 'reset_service_unavailable']);
        } finally {
            // Drop temporary references; never serialize credentials, mail content or caught exceptions.
            $password = $text = $hash = '';
            if ($oldWait !== null) {
                try { $this->db->exec('SET SESSION innodb_lock_wait_timeout=' . $oldWait); } catch (Throwable) { /* Preserve the operation result. */ }
            }
        }
    }

    private function notFound(): never
    {
        throw new ApiException(404, 'Tài khoản không tồn tại hoặc đã bị xóa.', ['reason' => 'account_not_found']);
    }
    private function notPending(): never
    {
        throw new ApiException(409, 'Yêu cầu đã được xử lý hoặc tài khoản không có yêu cầu cấp lại mật khẩu.', ['reason' => 'reset_not_pending']);
    }
}
