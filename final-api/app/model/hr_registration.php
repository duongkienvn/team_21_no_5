<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/hr_registration.php';
require_once __DIR__ . '/../common/mail.php';
require_once __DIR__ . '/../common/upload.php';

final class HrRegistrationModel
{
    public const SUBJECT = '[Quản lý nhân sự (HRM)] Kích hoạt tài khoản';
    public const MAIL_FAILED = 'Không gửi được email kích hoạt, vui lòng thử lại sau.';
    private ?Closure $transport;
    private ?Closure $tokenFactory;

    public function __construct(private PDO $db, ?callable $transport = null, ?callable $tokenFactory = null)
    {
        // Trusted PHP injection boundaries, never selectable through HTTP fields or application config.
        $this->transport = $transport === null ? null : Closure::fromCallable($transport);
        $this->tokenFactory = $tokenFactory === null ? null : Closure::fromCallable($tokenFactory);
    }

    /** Advisory confirmation only; final writes repeat eligibility checks under locks and unique constraints. */
    public function validateAvailability(#[SensitiveParameter] array $values): void
    {
        $existing = $this->findRegistration($values['email']);
        if ($existing !== null) {
            $this->requireReplaceable($existing);
            $this->requireEmptyCompany((int) $existing['company_id'], false);
        }
        $this->checkCode($values['company_code'], $existing === null ? null : (int) $existing['company_id']);
    }

    public function register(#[SensitiveParameter] array $values, #[SensitiveParameter] array $files = [],
        ?string $contentLength = null, #[SensitiveParameter] array $fields = []): array
    {
        $newAvatar = $oldAvatar = null;
        $hash = $token = $text = '';
        $accepted = $committing = $writeStarted = false;
        $oldWait = null;
        try {
            if (!in_array('argon2id', password_algos(), true)) { throw new RuntimeException('Password hashing unavailable.'); }
            $hash = password_hash($values['password'], PASSWORD_ARGON2ID);
            $oldWait = (int) $this->db->query('SELECT @@SESSION.innodb_lock_wait_timeout')->fetchColumn();
            $this->db->exec('SET SESSION innodb_lock_wait_timeout=5');
            $this->db->beginTransaction();
            $existing = $this->findRegistration($values['email']);
            if ($existing !== null) {
                // Same company-before-user order as No2. No4 locks only the user, then its token range.
                $company = $this->db->prepare('SELECT id FROM companies WHERE id=:id FOR UPDATE');
                $company->execute(['id' => (int) $existing['company_id']]);
                if ($company->fetchColumn() === false) { $this->duplicate('email'); }
                $user = $this->db->prepare('SELECT id,company_id,email,status,created,avatar FROM users WHERE id=:id AND company_id=:company_id AND email=:email FOR UPDATE');
                $user->execute(['id' => (int) $existing['id'], 'company_id' => (int) $existing['company_id'], 'email' => $values['email']]);
                $current = $user->fetch();
                if ($current === false) { $this->duplicate('email'); }
                // NOW() must be evaluated in a new statement AFTER any blocking row lock completes.
                $age = $this->db->prepare('SELECT created < NOW() - INTERVAL 1 DAY FROM users WHERE id=:id FOR UPDATE');
                $age->execute(['id' => (int) $current['id']]);
                $current['expired'] = (int) $age->fetchColumn();
                $current['existing_company_id'] = (int) $current['company_id'];
                $this->requireReplaceable($current);
                $this->requireEmptyCompany((int) $current['company_id'], true);
                $existing = $current;
            }
            $this->checkCode($values['company_code'], $existing === null ? null : (int) $existing['company_id']);
            $token = $this->newToken();
            $newAvatar = avatar_upload_persist(AVATAR_UPLOAD_HR, $files, $contentLength, $fields);
            $writeStarted = true;
            if ($existing !== null) {
                $delete = $this->db->prepare('DELETE FROM users WHERE id=:id AND company_id=:company_id AND email=:email AND status=0 AND created<NOW()-INTERVAL 1 DAY');
                $delete->execute(['id' => (int) $existing['id'], 'company_id' => (int) $existing['company_id'], 'email' => $values['email']]);
                if ($delete->rowCount() !== 1) { $this->duplicate('email'); }
                $delete = $this->db->prepare('DELETE FROM companies WHERE id=:id');
                $delete->execute(['id' => (int) $existing['company_id']]);
                if ($delete->rowCount() !== 1) { throw new RuntimeException('Old company removal not confirmed.'); }
                $oldAvatar = $existing['avatar'];
            }
            // Only these two columns are supplied: all schedule/leave settings come from the schema.
            $company = $this->db->prepare('INSERT INTO companies(code,name) VALUES(:code,:name)');
            $company->execute(['code' => $values['company_code'], 'name' => $values['company_name']]);
            $companyId = (int) $this->db->lastInsertId();
            $user = $this->db->prepare('INSERT INTO users(company_id,email,password,name,avatar,status,activation_token,token_expired,created)
                VALUES(:company_id,:email,:password,:name,:avatar,0,:token,NOW()+INTERVAL 24 HOUR,NOW())');
            $user->execute(['company_id' => $companyId, 'email' => $values['email'], 'password' => $hash,
                'name' => $values['name'], 'avatar' => $newAvatar, 'token' => $token]);
            $userId = (int) $this->db->lastInsertId();
            // No4's token index is intentionally non-unique. Claim/recheck this range before sending.
            $claim = $this->db->prepare('SELECT id FROM users WHERE activation_token=:token ORDER BY id LIMIT 2 FOR UPDATE');
            $claim->execute(['token' => $token]);
            $owners = $claim->fetchAll(PDO::FETCH_COLUMN);
            if (count($owners) !== 1 || (int) $owners[0] !== $userId) { throw new RuntimeException('Token issuance conflict.'); }
            try {
                $url = mail_token_url('hr_activation', $token);
            } catch (Throwable) {
                throw new ApiException(502, self::MAIL_FAILED, ['reason' => 'registration_mail_failed', 'mail_outcome' => 'not_submitted']);
            }
            $text = "Xin chào {$values['name']},\n\nBạn vừa đăng ký tài khoản bằng email này. Bấm vào liên kết sau để kích hoạt tài khoản:\n$url\n\n"
                . "Liên kết có hiệu lực 24 giờ. Tài khoản chưa kích hoạt quá một ngày thuộc diện xóa theo chính sách. Bạn có thể đăng ký lại.\n\n"
                . "Nếu bạn không đăng ký, hãy bỏ qua email này.\n\nHệ thống Quản lý nhân sự (HRM)";
            $delivery = mail_send($values['email'], self::SUBJECT, $text, null, $this->transport);
            if ($delivery['success'] !== true) {
                $outcome = in_array($delivery['error'], ['configuration', 'invalid_message'], true) ? 'not_submitted' : 'unknown';
                throw new ApiException(502, self::MAIL_FAILED, ['reason' => 'registration_mail_failed', 'mail_outcome' => $outcome]);
            }
            $accepted = $committing = true;
            if ($this->db->commit() !== true) { throw new RuntimeException('Registration commit not confirmed.'); }
        } catch (Throwable $failure) {
            $rolledBack = false;
            if ($this->db->inTransaction()) {
                try { $rolledBack = $this->db->rollBack(); } catch (Throwable) { /* Preserve files when rollback is uncertain. */ }
            } elseif (!$writeStarted) { $rolledBack = true; }
            $cleanup = 'none';
            if ($rolledBack && $newAvatar !== null) {
                try { $cleanup = avatar_upload_cleanup_new(AVATAR_UPLOAD_HR, $newAvatar); }
                catch (Throwable) { $cleanup = 'pending'; error_log('Registration avatar cleanup pending.'); }
            }
            if ($accepted || $committing || ($writeStarted && !$rolledBack)) {
                error_log('HR registration outcome requires reconciliation.');
                throw new ApiException(503, 'Chưa xác định được kết quả đăng ký. Hãy kiểm tra email và liên hệ quản trị viên trước khi đăng ký lại.', ['reason' => 'registration_outcome_unknown']);
            }
            if ($failure instanceof ApiException) {
                if ($cleanup === 'pending') { $failure->errors['avatar_cleanup'] = 'pending'; }
                throw $failure;
            }
            if ($failure instanceof AvatarUploadException) { throw $failure; }
            if ($failure instanceof PDOException && (int) ($failure->errorInfo[1] ?? 0) === 1062) {
                $index = $failure->errorInfo[2] ?? '';
                if (str_contains($index, 'uq_user_email')) { $this->duplicate('email'); }
                if (str_contains($index, 'uq_company_code')) { $this->duplicate('company_code'); }
            }
            error_log('HR registration service unavailable.');
            throw new ApiException(503, 'Không thể đăng ký lúc này. Vui lòng thử lại sau.', ['reason' => 'registration_unavailable']);
        } finally {
            $hash = $token = $text = '';
            $values['password'] = '';
            if ($oldWait !== null) {
                try { $this->db->exec('SET SESSION innodb_lock_wait_timeout=' . $oldWait); } catch (Throwable) { /* Preserve the confirmed business outcome. */ }
            }
        }
        // File reclamation is post-commit. It can never turn a committed registration into a rollback.
        try { $cleanup = avatar_upload_cleanup_replaced($this->db, AVATAR_UPLOAD_HR, $oldAvatar); }
        catch (Throwable) { $cleanup = 'pending'; error_log('Old registration avatar cleanup pending.'); }
        return ['registered' => true, 'email' => $values['email'], 'avatar_cleanup' => $cleanup];
    }

    private function findRegistration(string $email): ?array
    {
        $query = $this->db->prepare('SELECT u.id,u.company_id,u.email,u.status,u.created,c.id AS existing_company_id,
            u.created<NOW()-INTERVAL 1 DAY AS expired FROM users u LEFT JOIN companies c ON c.id=u.company_id WHERE u.email=:email LIMIT 2');
        $query->execute(['email' => $email]);
        $rows = $query->fetchAll();
        if (count($rows) > 1) { $this->duplicate('email'); }
        return $rows[0] ?? null;
    }

    private function requireReplaceable(array $existing): void
    {
        if ((int) $existing['status'] !== 0 || (int) $existing['expired'] !== 1
            || $existing['existing_company_id'] === null || (int) $existing['existing_company_id'] !== (int) $existing['company_id']) {
            $this->duplicate('email');
        }
    }

    private function requireEmptyCompany(int $id, bool $lock): void
    {
        foreach (['departments', 'employees', 'attendances', 'leave_requests'] as $table) {
            $query = $this->db->prepare("SELECT id FROM $table WHERE company_id=:id LIMIT 1" . ($lock ? ' FOR UPDATE' : ''));
            $query->execute(['id' => $id]);
            if ($query->fetchColumn() !== false) { $this->duplicate('email'); }
        }
    }

    private function checkCode(string $code, ?int $ownedCompany): void
    {
        $query = $this->db->prepare('SELECT id FROM companies WHERE code=:code');
        $query->execute(['code' => $code]);
        $owner = $query->fetchColumn();
        if ($owner !== false && ($ownedCompany === null || (int) $owner !== $ownedCompany)) { $this->duplicate('company_code'); }
    }

    private function newToken(): string
    {
        for ($attempt = 0; $attempt < 3; $attempt++) {
            $token = $this->tokenFactory === null ? bin2hex(random_bytes(32)) : ($this->tokenFactory)();
            if (!is_string($token) || !preg_match('/\A[a-f0-9]{64}\z/D', $token)) { throw new RuntimeException('Invalid token source.'); }
            $query = $this->db->prepare('SELECT id FROM users WHERE activation_token=:token LIMIT 1');
            $query->execute(['token' => $token]);
            if ($query->fetchColumn() === false) { return $token; }
        }
        throw new RuntimeException('Token issuance unavailable.');
    }

    private function duplicate(string $field): never
    {
        throw new ApiException(422, 'Vui lòng kiểm tra thông tin đăng ký.', [
            $field => $field === 'email' ? 'Email đã được đăng ký.' : 'Mã công ty đã được sử dụng.',
        ]);
    }
}
