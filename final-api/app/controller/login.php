<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/api.php';
require_once __DIR__ . '/../model/login.php';

class LoginController
{
    public function __construct(private LoginModel $model) {}

    public function store(array $input): never
    {
        $values = $this->validate($input);
        $company = null;
        if ($values['company_code'] !== '') {
            // A company code selects only the employee path. No HR/Admin fallback.
            $company = $this->model->company($values['company_code']);
            $employee = $company ? $this->model->employee((int) $company['id'], $values['username']) : null;
            if (!$employee || !$employee['password'] || (int) $employee['status'] !== 1
                || (int) $employee['hr_status'] !== 1 || !password_verify($values['password'], $employee['password'])) {
                throw new ApiException(401, 'Mã công ty, email hoặc mật khẩu không đúng.');
            }
            $key = 'employee';
            $identity = ['id' => (int) $employee['id'], 'company_id' => (int) $employee['company_id'],
                'code' => $employee['code'], 'name' => $employee['name'], 'role' => 'employee'];
        } else {
            $hr = $this->model->hr($values['username']);
            if ($hr !== null) {
                // Finding an HR account terminates the lookup, even if it cannot log in.
                if (!password_verify($values['password'], $hr['password'])) { $this->invalidCredentials(); }
                if ((int) $hr['status'] === 0) { throw new ApiException(403, 'Tài khoản chưa được kích hoạt.'); }
                if ((int) $hr['status'] === 2) { throw new ApiException(403, 'Tài khoản đã bị khóa.'); }
                if ((int) $hr['status'] !== 1) { $this->invalidCredentials(); }
                $key = 'user';
                $identity = ['id' => (int) $hr['id'], 'company_id' => (int) $hr['company_id'],
                    'email' => $hr['email'], 'name' => $hr['name'], 'avatar' => $hr['avatar'], 'role' => 'hr'];
                $company = ['id' => (int) $hr['company_id'], 'code' => $hr['company_code'], 'name' => $hr['company_name']];
            } else {
                $admin = $this->model->admin($values['username']);
                // The unspecified legacy algorithm is not guessed: use the seeded bcrypt hash.
                if (!$admin || (int) $admin['actived_flag'] !== 1 || !password_verify($values['password'], $admin['password'])) {
                    $this->invalidCredentials();
                }
                $key = 'admin';
                $identity = ['id' => (int) $admin['id'], 'login_id' => $admin['login_id'], 'role' => 'admin'];
            }
        }
        $identity['logged_in_at'] = date('Y-m-d H:i:s');
        // Cookie policy is configured by the public entry point. Health/preflight never start a session.
        if (session_status() !== PHP_SESSION_ACTIVE && !session_start()) { throw new RuntimeException('Unable to start session.'); }
        if (!session_regenerate_id(true)) { throw new RuntimeException('Unable to regenerate session.'); }
        $this->model->recordLogin($identity['role'], $identity['id'], $identity['logged_in_at']);
        unset($_SESSION['admin'], $_SESSION['user'], $_SESSION['employee']);
        $_SESSION[$key] = $identity;
        if (!session_write_close()) { throw new RuntimeException('Unable to persist session.'); }
        json_response(true, 'Đăng nhập thành công.', ['identity' => $identity, 'company' => $company]);
    }

    private function invalidCredentials(): never
    {
        throw new ApiException(401, 'Tài khoản hoặc mật khẩu không đúng.');
    }

    private function validate(array $input): array
    {
        $errors = [];
        $values = [];
        foreach (['company_code', 'username', 'password'] as $field) {
            $value = $input[$field] ?? '';
            if (!is_string($value) || !mb_check_encoding($value, 'UTF-8')) {
                $errors[$field] = 'Giá trị phải là chuỗi văn bản hợp lệ.';
                continue;
            }
            $values[$field] = $field === 'password' ? $value : trim($value);
        }
        if (isset($values['company_code']) && mb_strlen($values['company_code'], 'UTF-8') > 20) {
            $errors['company_code'] = 'Mã công ty, email hoặc mật khẩu không đúng.';
        }
        if (isset($values['username'])) {
            if ($values['username'] === '') { $errors['username'] = 'Hãy nhập login id'; }
            elseif (mb_strlen($values['username'], 'UTF-8') < 4) { $errors['username'] = 'Hãy nhập login id tối thiểu 4 ký tự'; }
        }
        if (isset($values['password'])) {
            if ($values['password'] === '') { $errors['password'] = 'Hãy nhập password'; }
            elseif (mb_strlen($values['password'], 'UTF-8') < 6) { $errors['password'] = 'Hãy nhập mật khẩu tối thiểu 6 ký tự'; }
        }
        if ($errors) { throw new ApiException(422, 'Vui lòng kiểm tra thông tin đăng nhập.', $errors); }
        return $values;
    }
}
