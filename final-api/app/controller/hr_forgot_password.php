<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../common/hr_forgot_password.php';
require_once __DIR__ . '/../model/hr_forgot_password.php';

final class HrForgotPasswordController
{
    public const SUCCESS = 'Đã ghi nhận yêu cầu. Nếu email đã đăng ký, mật khẩu mới sẽ được gửi tới email sau khi quản trị viên xác nhận.';

    public function handle(): never
    {
        $method = require_method(['GET', 'POST']);
        if ($method === 'GET') {
            json_response(true, 'Phiên bảo mật đã sẵn sàng.', ['csrf_token' => auth_csrf_token()]);
        }
        auth_require_csrf();
        // Reserve before parsing/validation/DB work; the session lock serializes concurrent reservations.
        $retryAfter = hr_forgot_password_attempt($_SESSION);
        if (!session_write_close()) { throw new ApiException(503, 'Không thể xử lý lúc này. Vui lòng thử lại sau.'); }
        if ($retryAfter > 0) {
            header('Retry-After: ' . $retryAfter);
            throw new ApiException(429, 'Vui lòng thử lại sau.', ['rate_limit' => 'hr_forgot_password', 'retry_after' => $retryAfter]);
        }
        $input = read_json_body();
        $raw = $input['email'] ?? '';
        if (!is_string($raw) || !mb_check_encoding($raw, 'UTF-8') || str_contains($raw, "\0")) {
            $this->invalidEmail('Email không đúng định dạng.');
        }
        $email = trim($raw); // Same ASCII surrounding-whitespace policy as login; preserve case.
        if ($email === '') { $this->invalidEmail('Hãy nhập email.'); }
        if (mb_strlen($email, 'UTF-8') > 100 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            $this->invalidEmail('Email không đúng định dạng.');
        }
        try {
            (new HrForgotPasswordModel(db()))->request($email);
        } catch (Throwable) {
            error_log('HR forgot-password service unavailable.');
            throw new ApiException(503, 'Không thể xử lý lúc này. Vui lòng thử lại sau.');
        }
        json_response(true, self::SUCCESS);
    }

    private function invalidEmail(string $message): never
    {
        throw new ApiException(422, 'Vui lòng kiểm tra email.', ['email' => $message]);
    }
}
