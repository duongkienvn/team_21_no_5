<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/\Ahrm_login_test_[a-f0-9]{12}\z/', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('A private password-change fixture is required.');
}
require __DIR__ . '/../final-api/app/common/db.php';
$db = db();
$mode = $argv[1] ?? '';
$input = json_decode(fgets(STDIN) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
if ($mode === 'seed') {
    $algorithm = ($input['algorithm'] ?? '') === 'argon2id' ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
    $db->prepare("UPDATE users SET password=?,status=1,reset_requested=1,reset_requested_at='2026-12-01 10:00:00' WHERE id=1")
        ->execute([password_hash($input['password'] ?? 'Demo@123', $algorithm)]);
} elseif ($mode === 'inspect') {
    $rows = $db->query('SELECT * FROM users ORDER BY id')->fetchAll();
    $out = [];
    foreach ($rows as $row) {
        $protected = array_diff_key($row, array_flip(['password', 'updated']));
        $out[] = ['id' => (int) $row['id'], 'matches' => password_verify($input['password'] ?? 'Demo@123', $row['password']),
            'credential_digest' => hash('sha256', $row['password']),
            'algorithm' => password_get_info($row['password'])['algoName'],
            'protected_digest' => hash('sha256', json_encode($protected, JSON_THROW_ON_ERROR))];
    }
    echo json_encode($out, JSON_THROW_ON_ERROR);
} elseif ($mode === 'clear-rate') {
    $directory = realpath($input['directory']); $root = realpath(__DIR__ . '/../.local');
    if (!$directory || !$root || !str_starts_with($directory, $root . DIRECTORY_SEPARATOR)
        || !preg_match('/\A[a-zA-Z0-9,-]+\z/', $input['id'])) { throw new RuntimeException('Unsafe fixture session.'); }
    ini_set('session.use_cookies', '0'); session_save_path($directory); session_name('hrm_session');
    session_id($input['id']); session_start(); unset($_SESSION['hr_password_change_attempts']); session_write_close();
} elseif ($mode === 'admin-reset') {
    foreach (['SMTP_HOST' => '127.0.0.1', 'SMTP_PORT' => '9', 'SMTP_USERNAME' => 'fixture',
        'SMTP_PASSWORD' => 'fixture-only', 'SMTP_ENCRYPTION' => 'tls', 'MAIL_FROM_ADDRESS' => 'fixture@example.test'] as $key => $value) {
        putenv($key . '=' . $value);
    }
    require __DIR__ . '/../final-api/app/common/api.php';
    require __DIR__ . '/../final-api/app/model/admin_hr_password_reset.php';
    $transport = static function (#[SensitiveParameter] $mailer) use ($db): bool {
        echo json_encode(['owner' => (int) $db->query('SELECT CONNECTION_ID()')->fetchColumn()]) . "\n"; flush();
        stream_set_timeout(STDIN, 12);
        return trim(fgets(STDIN) ?: '') === 'commit';
    };
    (new AdminHrPasswordResetModel($db, $transport))->reset(1);
    echo "done\n";
} else { throw new RuntimeException('Unknown private password-change fixture operation.'); }
