<?php
declare(strict_types=1);

/** Called while holding PHP's session lock. Optional clock is for internal tests, never HTTP input.
 * Returns zero for a reserved attempt, otherwise seconds until an attempt becomes available.
 */
function hr_forgot_password_attempt(array &$session, ?int $now = null): int
{
    $now ??= time();
    $stored = $session['hr_forgot_password_attempts'] ?? [];
    $attempts = [];
    foreach (is_array($stored) ? array_slice($stored, -5) : [] as $timestamp) {
        if (!is_int($timestamp) || $timestamp < 0) { continue; }
        // A backward clock jump must not cause an unbounded lockout or replenish the quota.
        $timestamp = min($timestamp, $now);
        if ($timestamp > $now - 600) { $attempts[] = $timestamp; }
    }
    sort($attempts, SORT_NUMERIC);
    if (count($attempts) === 5) {
        $session['hr_forgot_password_attempts'] = $attempts;
        return max(1, $attempts[0] + 600 - $now);
    }
    $attempts[] = $now;
    $session['hr_forgot_password_attempts'] = $attempts;
    return 0;
}
