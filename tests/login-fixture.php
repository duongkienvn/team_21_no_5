<?php
declare(strict_types=1);

// CLI-only fixtures. This directory is outside the API document root.
if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/config.php';
$name = getenv('DB_NAME') ?: '';
if (!preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', $name)) { throw new RuntimeException('A dedicated login test database is required.'); }
$pdo = new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4', config('DB_HOST', '127.0.0.1'), config('DB_PORT', 3306)), config('DB_USER', 'root'), config('DB_PASSWORD', ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$mode = $argv[1] ?? '';
if ($mode === 'create') {
    $pdo->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `$name`");
    $pdo->exec(file_get_contents(__DIR__ . '/../database/schema.sql'));
    $pdo->exec(file_get_contents(__DIR__ . '/../database/seed.sql'));
    $pdo->exec("INSERT INTO companies(id,code,name) VALUES(3,'test-collision','Collision fixture')");
    $insert = $pdo->prepare('INSERT INTO users(id,company_id,email,password,name,status) VALUES(3,3,?,?,?,1)');
    $insert->execute(['collision@test.test', password_hash('Other@123', PASSWORD_BCRYPT), 'Collision fixture']);
    $insert = $pdo->prepare('INSERT INTO admins(id,login_id,password) VALUES(2,?,?)');
    $insert->execute(['collision@test.test', password_hash('Demo@123', PASSWORD_BCRYPT)]);
    echo json_encode(['database' => $name]);
    exit;
}
$pdo->exec("USE `$name`");
$mutations = [
    'reset' => "UPDATE users SET status=1,last_login=NULL; UPDATE admins SET actived_flag=1,last_login=NULL; UPDATE employees SET status=CASE WHEN id IN(19,39) THEN 2 ELSE 1 END,last_login=NULL",
    'hr-inactive' => 'UPDATE users SET status=0 WHERE id=1',
    'hr-locked' => 'UPDATE users SET status=2 WHERE id=1',
    'collision-inactive' => 'UPDATE users u JOIN admins a ON a.login_id=u.email SET u.password=a.password,u.status=0 WHERE u.id=3',
    'collision-locked' => 'UPDATE users u JOIN admins a ON a.login_id=u.email SET u.password=a.password,u.status=2 WHERE u.id=3',
    'admin-inactive' => 'UPDATE admins SET actived_flag=0 WHERE id=1',
];
if (isset($mutations[$mode])) { $pdo->exec($mutations[$mode]); echo '{}'; exit; }
if ($mode === 'last-login') {
    $table = ['admin' => 'admins', 'hr' => 'users', 'employee' => 'employees'][$argv[2] ?? ''] ?? null;
    if (!$table) { throw new RuntimeException('Invalid role.'); }
    $query = $pdo->prepare("SELECT last_login FROM $table WHERE id=?");
    $query->execute([(int) ($argv[3] ?? 0)]);
    echo json_encode(['last_login' => $query->fetchColumn()]); exit;
}
if (in_array($mode, ['seed-session', 'inspect-session'], true)) {
    $directory = realpath($argv[2] ?? '');
    $root = realpath(__DIR__ . '/../.local');
    if (!$directory || !$root || !str_starts_with($directory, $root . DIRECTORY_SEPARATOR)) { throw new RuntimeException('Sessions must stay in the private test directory.'); }
    ini_set('session.use_cookies', '0');
    session_save_path($directory);
    session_name('hrm_session');
    if ($mode === 'seed-session') {
        session_start();
        $csrf = bin2hex(random_bytes(32));
        $_SESSION = ['admin' => ['id' => 999], 'user' => ['id' => 999], 'employee' => ['id' => 999], 'csrf_token' => $csrf];
        $id = session_id(); session_write_close();
        echo json_encode(['id' => $id, 'csrf_token' => $csrf]); exit;
    }
    $id = $argv[3] ?? '';
    if (!preg_match('/^[a-zA-Z0-9,-]+$/D', $id)) { throw new RuntimeException('Invalid test session id.'); }
    session_start();
    session_decode(file_get_contents($directory . '/sess_' . $id));
    $data = $_SESSION; session_abort();
    echo json_encode($data); exit;
}
throw new RuntimeException('Unknown fixture operation.');
