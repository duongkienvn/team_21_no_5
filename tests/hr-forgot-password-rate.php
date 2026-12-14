<?php
declare(strict_types=1);
require __DIR__ . '/../final-api/app/common/hr_forgot_password.php';
$checks = 0;
function rate_check(bool $condition, string $message): void {
    global $checks;
    if (!$condition) { throw new RuntimeException('FAIL ' . $message); }
    ++$checks; echo 'PASS ' . $message . PHP_EOL;
}
$session = ['admin' => ['id' => 1], 'csrf_token' => 'fixture-csrf'];
for ($n = 1; $n <= 5; $n++) { rate_check(hr_forgot_password_attempt($session, 1000) === 0, 'allowed attempt ' . $n); }
rate_check(hr_forgot_password_attempt($session, 1000) === 600, 'sixth attempt returns 600 seconds');
$blocked = $session;
rate_check(hr_forgot_password_attempt($session, 1599) === 1, 'last second of window is blocked');
rate_check($session === $blocked, 'blocked attempts never extend the window or add entries');
rate_check(hr_forgot_password_attempt($session, 1600) === 0, 'exact 600-second boundary is eligible');
rate_check($session['hr_forgot_password_attempts'] === [1600], 'expired history is removed');
rate_check($session['admin'] === ['id' => 1] && $session['csrf_token'] === 'fixture-csrf', 'role and CSRF unchanged');
$rolling = [];
hr_forgot_password_attempt($rolling, 1000);
for ($n = 0; $n < 4; $n++) { hr_forgot_password_attempt($rolling, 1599); }
rate_check(hr_forgot_password_attempt($rolling, 1600) === 0, 'rolling window expires only the oldest attempt');
rate_check(hr_forgot_password_attempt($rolling, 1600) === 599, 'remaining recent attempts stay in rolling window');
rate_check(count($rolling['hr_forgot_password_attempts']) === 5, 'history stays bounded');
$independent = [];
rate_check(hr_forgot_password_attempt($independent, 1600) === 0, 'independent session gets independent quota');
foreach ([null, 'stale', 7, (object) [], [false, null, '1000', -1, 0]] as $state) {
    $stale = ['hr_forgot_password_attempts' => $state];
    rate_check(hr_forgot_password_attempt($stale, 1000) === 0 && $stale['hr_forgot_password_attempts'] === [1000], 'invalid/expired state is normalized');
}
$future = ['hr_forgot_password_attempts' => array_fill(0, 5, 2000)];
rate_check(hr_forgot_password_attempt($future, 1000) === 600, 'clock rollback clamps future values without replenishing quota');
$large = ['hr_forgot_password_attempts' => array_fill(0, 1000, 1000)];
rate_check(hr_forgot_password_attempt($large, 1000) === 600 && count($large['hr_forgot_password_attempts']) === 5, 'oversized stale history is bounded');
echo "Rate limiter: $checks passed, 0 failed.\n";
