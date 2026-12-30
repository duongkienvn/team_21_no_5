<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/api.php';
require_once __DIR__ . '/../common/upload.php';

function hr_profile_name(mixed $name): string
{
    if (!is_string($name) || !mb_check_encoding($name, 'UTF-8')
        || preg_match('/\p{Cc}/u', $name)) {
        throw new ApiException(422, 'Hãy kiểm tra thông tin.', ['name' => 'Hãy nhập tên hiển thị.']);
    }
    $name = preg_replace('/\A\s+|\s+\z/u', '', $name);
    if ($name === '') {
        throw new ApiException(422, 'Hãy kiểm tra thông tin.', ['name' => 'Hãy nhập tên hiển thị.']);
    }
    if (mb_strlen($name, 'UTF-8') > 50) {
        throw new ApiException(422, 'Hãy kiểm tra thông tin.', ['name' => 'Không nhập quá 50 ký tự.']);
    }
    return $name;
}

final class HrProfileModel
{
    public function __construct(private PDO $db) {}

    /** Authority comes only from the already verified native session. */
    public function update(array $identity, string $name, array $files, ?string $length, array $fields): string
    {
        $newAvatar = null;
        $commitStarted = false;
        try {
            if (!$this->db->beginTransaction()) { throw new RuntimeException('Transaction unavailable.'); }
            $params = ['id' => $identity['id'], 'cid' => $identity['company_id']];
            $query = $this->db->prepare('SELECT avatar, status FROM users WHERE id = :id AND company_id = :cid FOR UPDATE');
            $query->execute($params);
            $row = $query->fetch();
            if (!$row || (int) $row['status'] !== 1) {
                throw new ApiException(403, 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.', ['auth' => 'invalid_session']);
            }
            $newAvatar = avatar_upload_persist(AVATAR_UPLOAD_HR, $files, $length, $fields);
            $update = $this->db->prepare('UPDATE users SET name = :name, avatar = :avatar, updated = NOW()
                WHERE id = :id AND company_id = :cid AND status = 1');
            $update->execute($params + ['name' => $name, 'avatar' => $newAvatar ?? $row['avatar']]);
            // A no-op is valid: the locked row, rather than affected_rows, proves eligibility.
            $commitStarted = true;
            if (!$this->db->commit()) { throw new RuntimeException('Commit unconfirmed.'); }
        } catch (Throwable $error) {
            $rolledBack = false;
            try {
                if ($this->db->inTransaction()) { $rolledBack = $this->db->rollBack(); }
            } catch (Throwable) { /* An uncertain transaction must retain its possible reference. */ }
            if (!$commitStarted && $rolledBack) {
                $cleanup = avatar_upload_cleanup_new(AVATAR_UPLOAD_HR, $newAvatar);
                if ($error instanceof ApiException || $error instanceof AvatarUploadException) { throw $error; }
                error_log('HR profile update rolled back.');
                throw new ApiException(503, 'Chưa thể cập nhật hồ sơ. Vui lòng thử lại.',
                    ['reason' => 'profile_unavailable', 'avatar_cleanup' => $cleanup]);
            }
            error_log('HR profile transaction outcome unconfirmed.');
            throw new ApiException(503, 'Chưa xác định được kết quả cập nhật. Hãy tải lại hồ sơ trước khi thử lại.',
                ['reason' => 'outcome_unknown']);
        }
        // Never compensate a committed save, even if maintenance cannot remove the old file.
        return $newAvatar === null ? 'none'
            : avatar_upload_cleanup_replaced($this->db, AVATAR_UPLOAD_HR, $row['avatar']);
    }
}
