<?php
declare(strict_types=1);

// This must precede loading configuration, connecting to MySQL, and creating logs.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit(1); }

require_once __DIR__ . '/../app/common/db.php';
require_once __DIR__ . '/../app/common/batch_log.php';
require_once __DIR__ . '/../app/model/inactive_users.php';
date_default_timezone_set('Asia/Ho_Chi_Minh');

$log = null;
$result = null;
$stage = 'log';
$exitCode = 1;
try {
    $log = inactive_users_log_open(); // Fail closed before any destructive database work.
    $stage = 'arguments';
    if ($argc !== 1) { throw new RuntimeException('Unsupported CLI arguments.'); }
    $stage = 'database';
    $result = (new InactiveUsersModel(db()))->deleteExpired();
    $summary = 'deleted ' . $result['deleted'] . ' users';
    if ($result['cleanup_pending'] > 0) {
        $summary = 'ERROR committed ' . $summary . '; avatar_cleanup_pending ' . $result['cleanup_pending'] . '; do not replay deletion';
    } else { $exitCode = 0; }
} catch (InactiveUsersBatchException $error) {
    $summary = 'ERROR ' . $error->outcome . '; no avatar cleanup; do not automatically retry';
} catch (Throwable) {
    $summary = match ($stage) {
        'log' => 'ERROR log_unavailable; no deletion attempted',
        'arguments' => 'ERROR unsupported_arguments; no deletion attempted',
        default => 'ERROR database_unavailable; no confirmed deletion',
    };
}
try {
    if ($log === null) { throw new RuntimeException('Log unavailable.'); }
    inactive_users_log_write($log, $summary);
} catch (Throwable) {
    $exitCode = 1;
    $summary = $result === null ? $summary . '; log_write_failed'
        : 'ERROR committed deleted ' . $result['deleted'] . ' users; avatar_cleanup_pending ' . $result['cleanup_pending'] . '; log_write_failed; do not replay deletion';
}
if ($log !== null) { fclose($log['handle']); }
if ($exitCode !== 0) {
    $diagnostic = date('Y-m-d H:i:s') . '  ' . $summary;
    fwrite(STDERR, $diagnostic . PHP_EOL);
    // CLI's default PHP logger already targets stderr. Preserve a configured separate destination.
    $errorLog = ini_get('error_log');
    if ($errorLog !== false && $errorLog !== '' && $errorLog !== 'php://stderr') {
        // PHP falls back to stderr when its configured file is unavailable; avoid a second copy.
        $available = $errorLog === 'syslog' || str_contains($errorLog, '://')
            || is_writable($errorLog) || (!file_exists($errorLog) && is_writable(dirname($errorLog)));
        if ($available) { error_log($diagnostic); }
    }
}
else { fwrite(STDOUT, $summary . PHP_EOL); }
exit($exitCode);
