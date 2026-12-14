<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../model/employee_password.php';

final class EmployeePasswordController
{
    public const INVALID_LINK = 'Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng liên hệ HR để được cấp lại liên kết.';

    public function handle(bool $info = false): never
    {
        header('Referrer-Policy: no-referrer');
        header('Cache-Control: no-store');
        $method = require_method($info ? ['POST'] : ['GET', 'POST']);
        if ($method === 'GET') {
            // Use the existing public-session synchronizer, without revalidating/changing any role.
            json_response(true, 'Phiên bảo mật đã sẵn sàng.', ['csrf_token' => auth_csrf_token()]);
        }
        $input = read_json_body();
        auth_require_csrf();
        session_write_close(); // Release session lock; the DB predicate protects concurrent consumption.
        $token = $input['token'] ?? null;
        if (!is_string($token) || !preg_match('/\A[a-f0-9]{64}\z/D', $token)) { $this->invalidLink(); }
        if (!$info) { $this->validatePassword($input); }
        try {
            $model = new EmployeePasswordModel(db());
            $identity = $info ? $model->identity($token) : $model->consume($token, $input['password']);
        } catch (Throwable) {
            // SQL diagnostics/traces can contain bound tokens/passwords: log only a fixed message.
            error_log('Employee password service unavailable.');
            throw new ApiException(503, 'Không thể xử lý lúc này. Vui lòng thử lại sau.');
        }
        if ($identity === null) { $this->invalidLink(); }
        unset($identity['id']);
        json_response(true, $info ? 'Liên kết hợp lệ.' : 'Đặt mật khẩu thành công.', $identity);
    }

    private function invalidLink(): never
    {
        throw new ApiException(404, self::INVALID_LINK, ['link' => 'invalid']);
    }

    private function validatePassword(#[SensitiveParameter] array $input): void
    {
        $errors = [];
        foreach (['password', 'password_confirmation'] as $field) {
            $value = $input[$field] ?? '';
            if (!is_string($value) || !mb_check_encoding($value, 'UTF-8') || str_contains($value, "\0")) {
                $errors[$field] = 'Giá trị phải là chuỗi văn bản hợp lệ.';
            } elseif ($value === '') {
                $errors[$field] = $field === 'password' ? 'Hãy nhập mật khẩu.' : 'Hãy nhập lại mật khẩu.';
            }
        }
        if (!isset($errors['password'])) {
            $password = $input['password'];
            $length = mb_strlen($password, 'UTF-8');
            if ($length < 8 || $length > 32) { $errors['password'] = 'Mật khẩu từ 8 đến 32 ký tự.'; }
            elseif (!preg_match('/\p{L}/u', $password) || !preg_match('/[0-9]/', $password)) {
                $errors['password'] = 'Mật khẩu phải có cả chữ và số.';
            }
        }
        if (!isset($errors['password_confirmation']) && ($input['password_confirmation'] ?? '') !== ($input['password'] ?? null)) {
            $errors['password_confirmation'] = 'Mật khẩu nhập lại không khớp.';
        }
        if ($errors) { throw new ApiException(422, 'Vui lòng kiểm tra mật khẩu.', $errors); }
    }
}
