<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

/** Same Unicode letter/ASCII digit policy as No13/No3; never normalize secrets. */
function password_change_validate(#[SensitiveParameter] array $input): array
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

function password_change_hash(#[SensitiveParameter] array $values, #[SensitiveParameter] string $currentHash): string
{
    if (!password_verify($values['current_password'], $currentHash)) {
        throw new ApiException(422, 'Vui lòng kiểm tra mật khẩu.', ['current_password' => 'Mật khẩu hiện tại không đúng.']);
    }
    if (password_verify($values['new_password'], $currentHash)) {
        throw new ApiException(422, 'Vui lòng kiểm tra mật khẩu.', ['new_password' => 'Mật khẩu mới phải khác mật khẩu hiện tại.']);
    }
    if (!in_array('argon2id', password_algos(), true)) {
        throw new RuntimeException('Password hashing unavailable.');
    }
    return password_hash($values['new_password'], PASSWORD_ARGON2ID);
}

function password_change_renew_session(): array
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

function password_change_expire_session(): void
{
    set_error_handler(static fn (): bool => true);
    try { if (session_status() !== PHP_SESSION_ACTIVE) { auth_start(); } auth_destroy(); }
    catch (Throwable) {
        $_SESSION = [];
        $cookie = session_get_cookie_params();
        unset($cookie['lifetime']);
        setcookie(session_name(), '', ['expires' => time() - 3600] + $cookie);
        error_log('Password change session cleanup unavailable.');
    } finally { restore_error_handler(); }
}
