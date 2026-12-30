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
            $values = hr_password_change_validate($input);
            (new HrPasswordChangeModel(db()))->change($account['identity'], $values);
            $committed = true;
            $data = $this->renewSession();
            json_response(true, 'Đã đổi mật khẩu.', $data);
        } catch (ApiException $error) {
            if (($error->errors['auth'] ?? null) === 'invalid_session') { auth_invalid_session(); }
            throw $error;
        } catch (Throwable) {
            if ($committed) {
                // A committed hash cannot be undone. Clear and expire this browser's session best-effort.
                $this->expireSession();
                error_log('HR password changed; session renewal unavailable.');
                throw new ApiException(403, 'Mật khẩu đã đổi nhưng không thể duy trì phiên. Vui lòng đăng nhập lại bằng mật khẩu mới.',
                    ['auth' => 'invalid_session', 'reason' => 'password_session_failed']);
            }
            error_log('HR password change request unavailable.');
            throw new ApiException(503, 'Chưa thể đổi mật khẩu. Vui lòng thử lại.', ['reason' => 'password_change_unavailable']);
        } finally { $input = $values = []; }
    }

    private function renewSession(): array
    {
        // Native write failures can warn while returning true; never log warning text containing session IDs.
        set_error_handler(static function (): never { throw new RuntimeException('Session renewal unavailable.'); });
        try {
            if (!session_regenerate_id(true)) { throw new RuntimeException('Session regeneration failed.'); }
            $current = auth_current();
            if ($current === null) { auth_invalid_session(); }
            $data = auth_payload($current);
            if (!session_write_close()) { throw new RuntimeException('Session persistence failed.'); }
            return $data;
        } finally { restore_error_handler(); }
    }

    private function expireSession(): void
    {
        set_error_handler(static fn (): bool => true);
        try { if (session_status() !== PHP_SESSION_ACTIVE) { auth_start(); } auth_destroy(); }
        catch (Throwable) {
            $_SESSION = [];
            $cookie = session_get_cookie_params();
            unset($cookie['lifetime']);
            setcookie(session_name(), '', ['expires' => time() - 3600] + $cookie);
            error_log('HR password change session cleanup unavailable.');
        } finally { restore_error_handler(); }
    }
}
