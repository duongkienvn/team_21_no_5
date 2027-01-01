<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../common/hr_forgot_password.php';
require_once __DIR__ . '/../model/hr_password_change.php';

final class HrPasswordChangeController
{
    public function handle(): never
    {
        require_method(['POST']);
        $committed = false;
        $input = $values = [];
        try {
            $account = require_role('hr');
            $retry = hr_forgot_password_attempt($_SESSION, null, 'hr_password_change_attempts');
            if ($retry > 0) {
                header('Retry-After: ' . $retry);
                throw new ApiException(429, 'Vui lòng thử lại sau.', ['rate_limit' => 'hr_password_change', 'retry_after' => $retry]);
            }
            if (array_diff(array_keys($_GET), ['route']) !== []) {
                throw new ApiException(422, 'Tham số không được hỗ trợ.', ['fields' => 'Tham số không được hỗ trợ.']);
            }
            $input = read_json_body();
            $values = password_change_validate($input);
            (new HrPasswordChangeModel(db()))->change($account['identity'], $values);
            $committed = true;
            $data = password_change_renew_session();
            json_response(true, 'Đã đổi mật khẩu.', $data);
        } catch (ApiException $error) {
            if (($error->errors['auth'] ?? null) === 'invalid_session') { auth_invalid_session(); }
            throw $error;
        } catch (Throwable) {
            if ($committed) {
                // A committed hash cannot be undone. Clear and expire this browser's session best-effort.
                password_change_expire_session();
                error_log('HR password changed; session renewal unavailable.');
                throw new ApiException(403, 'Mật khẩu đã đổi nhưng không thể duy trì phiên. Vui lòng đăng nhập lại bằng mật khẩu mới.',
                    ['auth' => 'invalid_session', 'reason' => 'password_session_failed']);
            }
            error_log('HR password change request unavailable.');
            throw new ApiException(503, 'Chưa thể đổi mật khẩu. Vui lòng thử lại.', ['reason' => 'password_change_unavailable']);
        } finally { $input = $values = []; }
    }
}
