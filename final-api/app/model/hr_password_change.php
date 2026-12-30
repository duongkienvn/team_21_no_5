<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/api.php';

/** Same Unicode letter/ASCII digit policy as No13/No3; never normalize secrets. */
function hr_password_change_validate(#[SensitiveParameter] array $input): array
{
    $errors = [];
    $required = ['current_password' => 'Hãy nhập mật khẩu hiện tại.',
        'new_password' => 'Hãy nhập mật khẩu mới.', 'confirm_password' => 'Hãy nhập lại mật khẩu mới.'];
    foreach ($required as $field => $message) {
        $value = array_key_exists($field, $input) ? $input[$field] : '';
        if (!is_string($value) || strlen($value) > 4096 || !mb_check_encoding($value, 'UTF-8') || str_contains($value, "\0")) {
            $errors[$field] = 'Giá trị phải là chuỗi văn bản hợp lệ.';
        } elseif ($value === '') { $errors[$field] = $message; }
    }
    if (array_diff(array_keys($input), array_keys($required)) !== []) {
        $errors['fields'] = 'Biểu mẫu có trường không được phép.';
    }
    if (!isset($errors['new_password'])) {
        $length = mb_strlen($input['new_password'], 'UTF-8');
        if ($length < 8 || $length > 32) { $errors['new_password'] = 'Mật khẩu từ 8 đến 32 ký tự.'; }
        elseif (!preg_match('/\p{L}/u', $input['new_password']) || !preg_match('/[0-9]/', $input['new_password'])) {
            $errors['new_password'] = 'Mật khẩu phải có cả chữ và số.';
        }
    }
    if (!isset($errors['confirm_password']) && $input['confirm_password'] !== ($input['new_password'] ?? null)) {
        $errors['confirm_password'] = 'Mật khẩu nhập lại không khớp.';
    }
    if ($errors) { throw new ApiException(422, 'Vui lòng kiểm tra mật khẩu.', $errors); }
    return array_intersect_key($input, $required);
}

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
            if (!password_verify($values['current_password'], $row['password'])) {
                throw new ApiException(422, 'Vui lòng kiểm tra mật khẩu.', ['current_password' => 'Mật khẩu hiện tại không đúng.']);
            }
            if (password_verify($values['new_password'], $row['password'])) {
                throw new ApiException(422, 'Vui lòng kiểm tra mật khẩu.', ['new_password' => 'Mật khẩu mới phải khác mật khẩu hiện tại.']);
            }
            if (!in_array('argon2id', password_algos(), true)) { throw new RuntimeException('Password hashing unavailable.'); }
            $hash = password_hash($values['new_password'], PASSWORD_ARGON2ID);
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
