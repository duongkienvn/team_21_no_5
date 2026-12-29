<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/employee_registration.php';
require_once __DIR__ . '/../common/upload.php';
require_once __DIR__ . '/employee.php';
require_once __DIR__ . '/company_settings.php';

final class EmployeeRegistrationModel
{
    private const DUPLICATE_CODE = 'Mã nhân viên đã tồn tại.';
    private const DUPLICATE_EMAIL = 'Email đã được dùng cho nhân viên khác.';

    public function __construct(private PDO $db) {}

    public function options(int $companyId): array
    {
        $employee = new EmployeeModel($this->db);
        $settings = (new CompanySettingsModel($this->db))->show($companyId);
        return [
            'departments' => $employee->departmentOptions($companyId),
            'skills' => $employee->skillOptions(),
            'genders' => enum_options(EMPLOYEE_GENDERS),
            'job_titles' => enum_options(EMPLOYEE_JOB_TITLES),
            'levels' => enum_options(EMPLOYEE_LEVELS),
            'contract_types' => enum_options(EMPLOYEE_CONTRACT_TYPES),
            'defaults' => ['leave_days_per_year' => $settings['annual_leave_days']],
        ];
    }

    /** The save transaction repeats these checks and locks referenced catalogue rows until commit. */
    public function validate(int $companyId, array $values, bool $lock = false, ?int $employeeId = null): array
    {
        $errors = [];
        $department = $this->db->prepare('SELECT id FROM departments WHERE company_id = ? AND id = ?'
            . ($lock ? ' LOCK IN SHARE MODE' : ''));
        $department->execute([$companyId, $values['department_id']]);
        if ($department->fetchColumn() === false) {
            $errors['department_id'] = 'Phòng ban không hợp lệ.';
        }

        if ($values['skills'] !== []) {
            $params = implode(', ', array_fill(0, count($values['skills']), '?'));
            $skills = $this->db->prepare("SELECT code FROM skills WHERE code IN ($params) ORDER BY sort_order, id"
                . ($lock ? ' LOCK IN SHARE MODE' : ''));
            $skills->execute($values['skills']);
            $codes = $skills->fetchAll(PDO::FETCH_COLUMN);
            if (array_diff($values['skills'], $codes) !== []) {
                $errors['skills'] = 'Kỹ năng không hợp lệ.';
            }
            $values['skills'] = $codes;
        }

        foreach (['code' => self::DUPLICATE_CODE, 'email' => self::DUPLICATE_EMAIL] as $field => $message) {
            if ($values[$field] !== null) {
                $duplicate = $this->db->prepare("SELECT id FROM employees WHERE company_id = ? AND $field = ?"
                    . ($employeeId === null ? '' : ' AND id <> ?'));
                $duplicate->execute($employeeId === null
                    ? [$companyId, $values[$field]] : [$companyId, $values[$field], $employeeId]);
                if ($duplicate->fetchColumn() !== false) {
                    $errors[$field] = $message;
                }
            }
        }
        if ($errors !== []) {
            throw new ApiException(422, 'Vui lòng kiểm tra thông tin nhân viên.', $errors);
        }
        return $values;
    }

    public function create(int $companyId, int $hrId, array $values, array $files, ?string $length, array $fields): array
    {
        $avatar = null;
        $commitStarted = false;
        $this->db->exec('SET SESSION innodb_lock_wait_timeout = 5');
        $this->db->beginTransaction();
        try {
            // Lock the same company row for both automatic and manual codes.
            // Read employee availability only after acquiring it.
            $companyQuery = $this->db->prepare('SELECT code, name FROM companies WHERE id = ? FOR UPDATE');
            $companyQuery->execute([$companyId]);
            $company = $companyQuery->fetch();
            $hr = $this->db->prepare('SELECT id FROM users WHERE company_id = ? AND id = ? AND status = 1 LOCK IN SHARE MODE');
            $hr->execute([$companyId, $hrId]);
            if (!$company || $hr->fetchColumn() === false) {
                throw new ApiException(403, 'Phiên đăng nhập không còn hợp lệ.', ['auth' => 'invalid_session']);
            }
            $values = $this->validate($companyId, $values, lock: true);
            $values['code'] ??= $this->nextCode($companyId);
            $skillCodes = $values['skills'];
            unset($values['skills']);

            $avatar = avatar_upload_persist(AVATAR_UPLOAD_EMPLOYEE, $files, $length, $fields);
            $token = bin2hex(random_bytes(32));
            $insert = $this->db->prepare(
                'INSERT INTO employees (company_id, code, name, email, phone, birthday, gender, department_id,
                    job_title, level, contract_type, join_date, leave_days_per_year, avatar, status, password,
                    password_token, token_expired)
                 VALUES (:company_id, :code, :name, :email, :phone, :birthday, :gender, :department_id,
                    :job_title, :level, :contract_type, :join_date, :leave_days_per_year, :avatar, 1, NULL,
                    :token, DATE_ADD(NOW(), INTERVAL 72 HOUR))'
            );
            $insert->execute($values + ['company_id' => $companyId, 'avatar' => $avatar, 'token' => $token]);
            $id = (int) $this->db->lastInsertId();
            $addSkill = $this->db->prepare('INSERT INTO employee_skills (employee_id, skill_code) VALUES (?, ?)');
            foreach ($skillCodes as $code) {
                $addSkill->execute([$id, $code]);
            }

            $commitStarted = true;
            if (!$this->db->commit()) {
                throw new RuntimeException('Commit unconfirmed.');
            }
        } catch (Throwable $error) {
            try {
                if ($this->db->inTransaction()) {
                    $this->db->rollBack();
                }
            } catch (Throwable) {
                error_log('Employee registration rollback could not be confirmed.');
            }
            if ($commitStarted) {
                // A rollback command alone cannot settle the outcome of a lost commit response.
                error_log('Employee registration commit could not be confirmed.');
                throw new ApiException(503, 'Chưa xác định được kết quả đăng ký. Hãy kiểm tra danh sách nhân viên.',
                    ['reason' => 'outcome_unknown']);
            }
            avatar_upload_cleanup_new(AVATAR_UPLOAD_EMPLOYEE, $avatar);
            if ($error instanceof PDOException) {
                $driverCode = (int) ($error->errorInfo[1] ?? 0);
                self::throwDuplicateField($error);
                if (in_array($driverCode, [1062, 1205, 1213, 1452], true)) {
                    throw new ApiException(409, 'Dữ liệu vừa thay đổi. Vui lòng kiểm tra lại thông tin.',
                        ['reason' => 'registration_conflict']);
                }
            }
            throw $error;
        }

        $sent = $this->sendInvitation($values, $company, $token);
        return [
            'id' => $id,
            'code' => $values['code'],
            'email' => $values['email'],
            'email_delivery' => $sent ? 'sent' : 'failed',
        ];
    }

    public static function throwDuplicateField(PDOException $error): void
    {
        if ((int) ($error->errorInfo[1] ?? 0) !== 1062) {
            return;
        }
        $detail = $error->errorInfo[2] ?? '';
        foreach (['code' => self::DUPLICATE_CODE, 'email' => self::DUPLICATE_EMAIL] as $field => $message) {
            if (preg_match("/\\b(?:employees\\.)?uq_employee_{$field}['`]$/", $detail)) {
                throw new ApiException(422, 'Vui lòng kiểm tra thông tin nhân viên.', [$field => $message]);
            }
        }
    }

    private function nextCode(int $companyId): string
    {
        $query = $this->db->prepare(
            "SELECT MAX(CAST(SUBSTRING(code, 3) AS UNSIGNED)) FROM employees
             WHERE company_id = ? AND OCTET_LENGTH(code) = 6 AND UPPER(code) REGEXP '^NV[0-9]{4}$'"
        );
        $query->execute([$companyId]);
        $next = (int) $query->fetchColumn() + 1;
        if ($next > 9999) {
            throw new ApiException(422, 'Vui lòng nhập mã nhân viên.', [
                'code' => 'Đã hết mã nhân viên tự sinh. Hãy nhập mã nhân viên.',
            ]);
        }
        return sprintf('NV%04d', $next);
    }

    private function sendInvitation(array $values, array $company, #[SensitiveParameter] string $token): bool
    {
        try {
            $url = mail_token_url('employee_password', $token);
            $content = [
                'Xin chào ' . $values['name'] . ',',
                'Công ty: ' . $company['name'],
                'Mã công ty: ' . $company['code'],
                'Email đăng nhập: ' . $values['email'],
                'Liên kết đặt mật khẩu có hiệu lực 72 giờ và dùng được một lần.',
            ];
            $text = implode("\n", [...$content, $url]);
            $html = '<p>' . implode('</p><p>', array_map('mail_escape_html', $content))
                . '</p><p><a href="' . mail_escape_html($url) . '">Đặt mật khẩu</a></p>';
            return mail_send($values['email'], '[Quản lý nhân sự (HRM)] Mời bạn đặt mật khẩu tài khoản nhân viên',
                $text, $html)['success'];
        } catch (Throwable) {
            error_log('Employee invitation unavailable.');
            return false;
        }
    }
}
