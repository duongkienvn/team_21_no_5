<?php
declare(strict_types=1);

require_once __DIR__ . '/api.php';

/** Canonical No3 fields; passwords remain byte-for-byte intact and confirmation is discarded. */
function hr_registration_validate(#[SensitiveParameter] array $input): array
{
    $required = ['company_name' => 'Hãy nhập tên công ty.', 'company_code' => 'Hãy nhập mã công ty.',
        'email' => 'Hãy nhập email.', 'password' => 'Hãy nhập mật khẩu.',
        'password_confirmation' => 'Hãy nhập lại mật khẩu.', 'name' => 'Hãy nhập tên hiển thị.'];
    $values = $errors = [];
    foreach ($required as $field => $message) {
        $value = array_key_exists($field, $input) ? $input[$field] : '';
        if (!is_string($value) || !mb_check_encoding($value, 'UTF-8') || str_contains($value, "\0")) {
            $errors[$field] = 'Giá trị phải là chuỗi văn bản hợp lệ.';
            continue;
        }
        if (in_array($field, ['company_name', 'name'], true)) {
            $value = preg_replace('/^[\p{Z}\s\x{FEFF}]+|[\p{Z}\s\x{FEFF}]+$/u', '', $value);
            if (preg_match('/[\x00-\x1f\x7f]/', $value)) {
                $errors[$field] = 'Giá trị phải là chuỗi văn bản hợp lệ.';
                continue;
            }
        } elseif (!str_starts_with($field, 'password')) {
            $value = trim($value); // Same ASCII whitespace and preserved email case as No1/No20.
        }
        $values[$field] = $value;
        if ($value === '') { $errors[$field] = $message; }
    }
    foreach (['company_name' => 100, 'name' => 50, 'email' => 100] as $field => $max) {
        if (!isset($errors[$field]) && mb_strlen($values[$field], 'UTF-8') > $max) {
            $errors[$field] = "Không nhập quá $max ký tự.";
        }
    }
    if (!isset($errors['company_code'])) {
        $length = mb_strlen($values['company_code'], 'UTF-8');
        if ($length < 3 || $length > 20) { $errors['company_code'] = 'Mã công ty từ 3 đến 20 ký tự.'; }
        elseif (!preg_match('/\A[a-z0-9-]+\z/D', $values['company_code'])) {
            $errors['company_code'] = 'Mã công ty chỉ gồm chữ thường, số và dấu gạch ngang.';
        }
    }
    if (!isset($errors['email']) && filter_var($values['email'], FILTER_VALIDATE_EMAIL) === false) {
        $errors['email'] = 'Email không đúng định dạng.';
    }
    if (!isset($errors['password'])) {
        $length = mb_strlen($values['password'], 'UTF-8');
        if ($length < 8 || $length > 32) { $errors['password'] = 'Mật khẩu từ 8 đến 32 ký tự.'; }
        elseif (!preg_match('/\p{L}/u', $values['password']) || !preg_match('/[0-9]/', $values['password'])) {
            $errors['password'] = 'Mật khẩu phải có cả chữ và số.';
        }
    }
    if (!isset($errors['password_confirmation']) && $values['password_confirmation'] !== ($values['password'] ?? null)) {
        $errors['password_confirmation'] = 'Mật khẩu nhập lại không khớp.';
    }
    foreach (array_diff(array_keys($input), array_keys($required)) as $field) {
        $errors[$field] = 'Trường thông tin không được phép.';
    }
    if ($errors) { throw new ApiException(422, 'Vui lòng kiểm tra thông tin đăng ký.', $errors); }
    unset($values['password_confirmation']);
    return $values;
}
