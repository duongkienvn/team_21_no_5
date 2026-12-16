<?php
declare(strict_types=1);

require __DIR__ . '/../final-api/app/common/hr_registration.php';
$checks = 0;
function check(bool $condition, string $message): void {
    global $checks;
    if (!$condition) { throw new RuntimeException($message); }
    $checks++;
}
function invalid(array $input, string $field, string $message): void {
    try { hr_registration_validate($input); }
    catch (ApiException $error) {
        check($error->status === 422 && ($error->errors[$field] ?? null) === $message, 'Incorrect field error: ' . $field);
        return;
    }
    throw new RuntimeException('Invalid registration accepted: ' . $field);
}
$input = ['company_name' => 'Công ty mẫu', 'company_code' => 'sample-company', 'email' => 'HR@Registration.test',
    'password' => 'RegistrationFixture9', 'password_confirmation' => 'RegistrationFixture9', 'name' => 'Người quản lý'];
$valid = hr_registration_validate($input);
check($valid['email'] === $input['email'] && !isset($valid['password_confirmation']), 'Preserve email case; discard confirmation');
$trimmed = hr_registration_validate(array_replace($input, ['company_name' => " \u{00A0}Công ty mẫu\u{FEFF} ",
    'company_code' => ' sample-company ', 'email' => " \tHR@Registration.test\r\n", 'name' => ' Người quản lý ']));
check($trimmed === $valid, 'Canonical text normalization');
foreach (['company_name', 'company_code', 'email', 'password', 'password_confirmation', 'name'] as $field) {
    foreach ([null, [], new stdClass(), 7, true, "bad\0value", "\xff"] as $bad) {
        invalid(array_replace($input, [$field => $bad]), $field, 'Giá trị phải là chuỗi văn bản hợp lệ.');
    }
}
foreach (['company_name' => 'Hãy nhập tên công ty.', 'company_code' => 'Hãy nhập mã công ty.', 'email' => 'Hãy nhập email.',
    'password' => 'Hãy nhập mật khẩu.', 'password_confirmation' => 'Hãy nhập lại mật khẩu.', 'name' => 'Hãy nhập tên hiển thị.'] as $field => $message) {
    $missing = $input; unset($missing[$field]); invalid($missing, $field, $message);
    invalid(array_replace($input, [$field => '']), $field, $message);
}
foreach (['company_name' => 100, 'name' => 50] as $field => $max) {
    check(hr_registration_validate(array_replace($input, [$field => str_repeat('ấ', $max)]))[$field] === str_repeat('ấ', $max), 'Unicode name boundary');
    invalid(array_replace($input, [$field => str_repeat('ấ', $max + 1)]), $field, "Không nhập quá $max ký tự.");
}
foreach (['ab', str_repeat('a', 21)] as $bad) invalid(array_replace($input, ['company_code' => $bad]), 'company_code', 'Mã công ty từ 3 đến 20 ký tự.');
foreach (['ABC', 'ab_c', 'công-ty', 'ab.c'] as $bad) invalid(array_replace($input, ['company_code' => $bad]), 'company_code', 'Mã công ty chỉ gồm chữ thường, số và dấu gạch ngang.');
foreach (['abc', str_repeat('a', 20), '---'] as $code) check(hr_registration_validate(array_replace($input, ['company_code' => $code]))['company_code'] === $code, 'Company code boundary');
$longEmail = str_repeat('a', 64) . '@' . str_repeat('b', 30) . '.test';
check(strlen($longEmail) === 100 && hr_registration_validate(array_replace($input, ['email' => $longEmail]))['email'] === $longEmail, '100-character email');
invalid(array_replace($input, ['email' => str_repeat('a', 64) . '@' . str_repeat('b', 31) . '.test']), 'email', 'Không nhập quá 100 ký tự.');
foreach (['not-email', 'a@', 'a b@example.test', "a@b.test\r\nBcc: bad@example.test"] as $bad) invalid(array_replace($input, ['email' => $bad]), 'email', 'Email không đúng định dạng.');
foreach (['Abc1234', str_repeat('a', 32) . '9'] as $bad) invalid(array_replace($input, ['password' => $bad, 'password_confirmation' => $bad]), 'password', 'Mật khẩu từ 8 đến 32 ký tự.');
foreach (['abcdefgh', '12345678'] as $bad) invalid(array_replace($input, ['password' => $bad, 'password_confirmation' => $bad]), 'password', 'Mật khẩu phải có cả chữ và số.');
foreach (['Abcdefg9', str_repeat('ấ', 31) . '9', str_repeat('𐐀', 31) . '9'] as $password) {
    $values = hr_registration_validate(array_replace($input, ['password' => $password, 'password_confirmation' => $password]));
    check($values['password'] === $password, 'Preserve all Unicode password bytes');
}
invalid(array_replace($input, ['password_confirmation' => 'Different9']), 'password_confirmation', 'Mật khẩu nhập lại không khớp.');
foreach (['id', 'company_id', 'role', 'status', 'activation_token', 'token_expired', 'created', 'work_start', 'annual_leave_days'] as $field) {
    invalid($input + [$field => 'forged'], $field, 'Trường thông tin không được phép.');
}
echo "Registration validation: $checks passed, 0 failed.\n";
