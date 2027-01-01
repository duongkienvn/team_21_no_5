<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/hr_forgot_password.php';
require_once __DIR__ . '/../model/employee_password_change.php';

final class EmployeePasswordChangeController
{
    public function handle(): never
    {
        require_method(['POST']);
        try {
            $identity = require_role('employee')['identity'];
            $retry = hr_forgot_password_attempt($_SESSION, null, 'employee_password_change_attempts');
            if ($retry > 0) {
                header('Retry-After: ' . $retry);
                throw new ApiException(429, 'Vui lòng thử lại sau.',
                    ['rate_limit' => 'employee_password_change', 'retry_after' => $retry]);
            }
            if (array_diff(array_keys($_GET), ['route']) !== []) {
                throw new ApiException(422, 'Tham số không được hỗ trợ.', ['fields' => 'Tham số không được hỗ trợ.']);
            }
            (new EmployeePasswordChangeModel(db()))->change(
                $identity['company_id'], $identity['id'], password_change_validate(read_json_body())
            );
        } catch (ApiException $error) {
            if (($error->errors['auth'] ?? null) === 'invalid_session' && session_status() === PHP_SESSION_ACTIVE) {
                auth_invalid_session();
            }
            throw $error;
        } catch (Throwable) {
            error_log('Employee password change request unavailable.');
            throw new ApiException(503, 'Chưa thể đổi mật khẩu. Vui lòng thử lại.',
                ['reason' => 'password_change_unavailable']);
        }

        try {
            $data = password_change_renew_session();
        } catch (ApiException $error) {
            // A fresh account check already invalidated the session after commit.
            throw $error;
        } catch (Throwable) {
            password_change_expire_session();
            error_log('Employee password changed; session renewal unavailable.');
            throw new ApiException(403, 'Mật khẩu đã đổi. Vui lòng đăng nhập lại bằng mật khẩu mới.',
                ['auth' => 'invalid_session', 'reason' => 'password_session_failed']);
        }
        json_response(true, 'Đã đổi mật khẩu.', $data);
    }
}
