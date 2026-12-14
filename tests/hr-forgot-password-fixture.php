<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/config.php';
$name = getenv('DB_NAME') ?: '';
if (!preg_match('/\Ahrm_forgot_test_[a-f0-9]{12}\z/D', $name)) { throw new RuntimeException('A dedicated forgot-password test DB is required.'); }
$input = json_decode(fgets(STDIN) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
$mode = $argv[1] ?? '';
$pdo = new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4', config('DB_HOST', '127.0.0.1'), config('DB_PORT', 3306)), config('DB_USER', 'root'), config('DB_PASSWORD', ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);
$pdo->exec("SET time_zone='+07:00'");
if ($mode === 'create') {
    $pdo->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `$name`");
    $pdo->exec(file_get_contents(__DIR__ . '/../database/schema.sql'));
    $company = $pdo->prepare('INSERT INTO companies(id,code,name) VALUES(?,?,?)');
    $user = $pdo->prepare('INSERT INTO users(id,company_id,email,password,name,status) VALUES(?,?,?,?,?,?)');
    foreach (['shared@hr.test', 'pending@hr.test', 'inactive@hr.test', 'locked@hr.test'] as $index => $email) {
        $id = $index + 1;
        $company->execute([$id, 'forgot-' . $id, 'Công ty thử nghiệm ' . $id]);
        $user->execute([$id, $id, $email, password_hash('ForgotFixture@123', PASSWORD_BCRYPT), 'HR thử nghiệm ' . $id, [1,1,0,2][$index]]);
    }
    $admin = $pdo->prepare('INSERT INTO admins(id,login_id,password) VALUES(?,?,?)');
    foreach (['shared@hr.test', 'admin@hr.test'] as $index => $email) { $admin->execute([$index + 1, $email, password_hash('ForgotFixture@123', PASSWORD_BCRYPT)]); }
    $pdo->exec("INSERT INTO departments(id,company_id,code,name) VALUES(1,1,'FIX','Phòng thử nghiệm')");
    $employee = $pdo->prepare('INSERT INTO employees(id,company_id,department_id,code,name,email,password,gender,job_title,level,contract_type,join_date,leave_days_per_year,status) VALUES(?,1,1,?,?,?, ?,1,1,1,1,CURDATE(),12,1)');
    foreach (['shared@hr.test', 'employee@hr.test'] as $index => $email) { $employee->execute([$index + 1, 'FIX' . ($index + 1), 'Nhân viên thử nghiệm ' . ($index + 1), $email, password_hash('ForgotFixture@123', PASSWORD_BCRYPT)]); }
} else { $pdo->exec("USE `$name`"); }
if (in_array($mode, ['create', 'reset'], true)) {
    $reset = $pdo->prepare('UPDATE users SET status=?,reset_requested=?,reset_requested_at=?,password=?,activation_token=?,token_expired=?,last_login=NULL WHERE id=?');
    for ($id = 1; $id <= 4; $id++) {
        $reset->execute([[1,1,0,2][$id - 1], $id === 2 ? 1 : 0, $id === 2 ? '2020-01-01 00:00:00' : null,
            password_hash('ForgotFixture@123', PASSWORD_BCRYPT), hash('sha256', 'forgot-fixture-' . $id), '2020-01-01 00:00:00', $id]);
    }
    echo '{}'; exit;
}
if ($mode === 'inspect') {
    $rows = $pdo->query('SELECT * FROM users ORDER BY id')->fetchAll();
    $users = [];
    foreach ($rows as $row) {
        $safe = ['id' => (int) $row['id'], 'status' => (int) $row['status'], 'reset_requested' => (int) $row['reset_requested'], 'reset_requested_at' => $row['reset_requested_at']];
        unset($row['reset_requested'], $row['reset_requested_at'], $row['updated']);
        $safe['protected'] = hash('sha256', json_encode($row, JSON_THROW_ON_ERROR));
        $users[] = $safe;
    }
    echo json_encode(['users' => $users, 'admins' => hash('sha256', json_encode($pdo->query('SELECT * FROM admins ORDER BY id')->fetchAll())),
        'employees' => hash('sha256', json_encode($pdo->query('SELECT * FROM employees ORDER BY id')->fetchAll())),
        'database_time' => $pdo->query('SELECT NOW()')->fetchColumn()], JSON_THROW_ON_ERROR);
} elseif (in_array($mode, ['session', 'set-rate'], true)) {
    $directory = realpath($input['directory'] ?? ''); $root = realpath(__DIR__ . '/../.local');
    $id = $input['id'] ?? '';
    if (!$directory || !$root || !str_starts_with($directory, $root . DIRECTORY_SEPARATOR) || !is_string($id) || !preg_match('/\A[a-zA-Z0-9,-]{1,128}\z/D', $id)) { throw new RuntimeException('Private test session required.'); }
    ini_set('session.use_cookies', '0'); session_save_path($directory); session_id($id); session_start();
    if ($mode === 'set-rate') { $_SESSION['hr_forgot_password_attempts'] = $input['attempts'] ?? []; }
    echo json_encode(['attempts' => $_SESSION['hr_forgot_password_attempts'] ?? [], 'roles' => array_values(array_intersect(['admin','user','employee'], array_keys($_SESSION)))]);
    session_write_close();
} elseif ($mode === 'lock-status') {
    $pdo->exec('SET SESSION innodb_lock_wait_timeout=3'); $pdo->beginTransaction();
    try {
        $pdo->exec('UPDATE users SET status=2 WHERE id=1');
        echo json_encode(['locked' => true, 'connection_id' => (int) $pdo->query('SELECT CONNECTION_ID()')->fetchColumn()]) . "\n"; flush();
        if (trim(fgets(STDIN) ?: '') === 'release') { $pdo->commit(); }
    } finally { if ($pdo->inTransaction()) { $pdo->rollBack(); } }
} elseif ($mode === 'waiting') {
    $id = $input['connection_id'] ?? null;
    if (!is_int($id) || $id < 1) { throw new RuntimeException('Blocker connection required.'); }
    $q = $pdo->prepare("SELECT COUNT(*) FROM performance_schema.data_lock_waits w
        JOIN performance_schema.data_locks l ON l.ENGINE=w.ENGINE AND l.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID
        JOIN performance_schema.threads b ON b.THREAD_ID=w.BLOCKING_THREAD_ID
        JOIN performance_schema.threads r ON r.THREAD_ID=w.REQUESTING_THREAD_ID
        WHERE b.PROCESSLIST_ID=? AND l.OBJECT_SCHEMA=? AND l.OBJECT_NAME='users' AND l.INDEX_NAME='PRIMARY'
        AND l.LOCK_DATA='1' AND l.LOCK_STATUS='WAITING' AND r.PROCESSLIST_INFO LIKE 'UPDATE users SET reset_requested%'");
    $q->execute([$id, $name]); echo json_encode(['waiting' => (int) $q->fetchColumn() > 0]);
} else { throw new RuntimeException('Unknown forgot-password fixture mode.'); }
