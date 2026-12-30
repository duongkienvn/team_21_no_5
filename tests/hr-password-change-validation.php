<?php
declare(strict_types=1);
require __DIR__ . '/../final-api/app/model/hr_password_change.php';
require __DIR__ . '/../final-api/app/common/hr_forgot_password.php';
$passed = 0;
$check = static function (bool $ok) use (&$passed): void {
    if (!$ok) { throw new RuntimeException('Password-change policy assertion failed.'); }
    $passed++;
};
$values = ['current_password' => 'Demo@123', 'new_password' => 'ChangedPass9', 'confirm_password' => 'ChangedPass9'];
foreach (['Abcdef12', str_repeat('ắ', 31) . '9', str_repeat('😀', 30) . 'A9', ' Abcde12 '] as $password) {
    $input = array_replace($values, ['new_password' => $password, 'confirm_password' => $password]);
    $check(hr_password_change_validate($input) === $input);
}
foreach (['current_password', 'new_password', 'confirm_password'] as $field) {
    foreach (['', [], null, new stdClass(), "bad\0text", "\xff", str_repeat('a', 4097)] as $invalid) {
        try { hr_password_change_validate(array_replace($values, [$field => $invalid])); $check(false); }
        catch (ApiException $error) { $check($error->status === 422 && isset($error->errors[$field])); }
    }
}
foreach (['Abcdef1', str_repeat('A', 32) . '1', '12345678', 'abcdefgh'] as $password) {
    try { hr_password_change_validate(array_replace($values, ['new_password' => $password, 'confirm_password' => $password])); $check(false); }
    catch (ApiException $error) { $check(isset($error->errors['new_password'])); }
}
try { hr_password_change_validate($values + ['company_id' => 2]); $check(false); }
catch (ApiException $error) { $check(isset($error->errors['fields'])); }
$session = [];
for ($i = 0; $i < 5; $i++) { $check(hr_forgot_password_attempt($session, 1000, 'hr_password_change_attempts') === 0); }
$check(hr_forgot_password_attempt($session, 1000, 'hr_password_change_attempts') === 600);
$check(hr_forgot_password_attempt($session, 1000) === 0);
$check(hr_forgot_password_attempt($session, 1600, 'hr_password_change_attempts') === 0);
$check(count($session['hr_password_change_attempts']) === 1 && count($session['hr_forgot_password_attempts']) === 1);
echo "HR password change validation: $passed passed, 0 failed.\n";
