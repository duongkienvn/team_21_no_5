<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/config.php';
require __DIR__ . '/../final-api/app/model/employee_password.php';
$name = getenv('DB_NAME') ?: '';
if (!preg_match('/\Ahrm_password_test_[a-f0-9]{12}\z/D', $name)) {
    throw new RuntimeException('A dedicated password test database is required.');
}
$pdo = new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4', config('DB_HOST', '127.0.0.1'), config('DB_PORT', 3306)), config('DB_USER', 'root'), config('DB_PASSWORD', ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);
$pdo->exec("SET time_zone = '+07:00'");
$mode = $argv[1] ?? '';
$input = json_decode(fgets(STDIN) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
$ids = ['invite' => 101, 'reset' => 102, 'expired' => 103, 'replaced' => 104, 'consumed' => 105, 'resigned' => 106, 'beta' => 201];
if ($mode === 'create') {
    $pdo->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `$name`");
    $pdo->exec(file_get_contents(__DIR__ . '/../database/schema.sql'));
    $pdo->exec(file_get_contents(__DIR__ . '/../database/seed.sql'));
    $pdo->exec("INSERT INTO companies(id,code,name) VALUES (3,'pw-alpha','Công ty Alpha'),(4,'pw-beta','Công ty Beta')");
    $q = $pdo->prepare('INSERT INTO users(id,company_id,email,password,name,status) VALUES (?,?,?, ?,?,1)');
    foreach ([3, 4] as $company) { $q->execute([$company, $company, "hr$company@password.example.test", password_hash('FixtureOld@123', PASSWORD_BCRYPT), "HR $company"]); }
    $pdo->exec("INSERT INTO departments(id,company_id,code,name) VALUES(101,3,'PW','Phòng Alpha'),(201,4,'PW','Phòng Beta')");
} else { $pdo->exec("USE `$name`"); }
if (in_array($mode, ['create', 'reset'], true)) {
    $q = $pdo->prepare(
        'INSERT INTO employees(id,company_id,department_id,code,name,email,password,password_token,token_expired,
         gender,job_title,level,contract_type,join_date,leave_days_per_year,status)
         VALUES (:id,:company,:department,:code,:name,:email,:password,:token,DATE_ADD(NOW(), INTERVAL 72 HOUR),1,1,1,1,CURDATE(),12,:status)
         ON DUPLICATE KEY UPDATE password=VALUES(password),password_token=VALUES(password_token),token_expired=VALUES(token_expired),status=VALUES(status),last_login=NULL'
    );
    $tokens = [];
    foreach ($ids as $kind => $id) {
        $tokens[$kind] = bin2hex(random_bytes(32));
        $company = $kind === 'beta' ? 4 : 3;
        $q->execute([
            'id' => $id, 'company' => $company, 'department' => $company === 3 ? 101 : 201,
            'code' => 'PW' . $id, 'name' => $kind === 'beta' ? 'Trần Bình' : 'Nguyễn Minh An',
            'email' => in_array($kind, ['invite', 'beta'], true) ? 'shared@password.example.test' : "$kind@password.example.test",
            'password' => $kind === 'invite' ? null : password_hash('FixtureOld@123', PASSWORD_BCRYPT),
            'token' => $kind === 'consumed' ? null : $tokens[$kind], 'status' => $kind === 'resigned' ? 2 : 1,
        ]);
    }
    $pdo->exec('UPDATE employees SET token_expired=DATE_SUB(NOW(), INTERVAL 1 SECOND) WHERE id=103');
    $pdo->exec('UPDATE employees SET token_expired=NULL WHERE id=105');
    $pdo->exec('UPDATE users SET status=1 WHERE id IN(3,4)');
    $tokens['replaced_old'] = bin2hex(random_bytes(32));
    echo json_encode(['tokens' => $tokens, 'database' => $name], JSON_THROW_ON_ERROR); exit;
}
$id = $ids[$input['kind'] ?? 'invite'] ?? null;
if (!$id) { throw new RuntimeException('Unknown password fixture account.'); }
if ($mode === 'hold-mutation') {
    $pdo->exec('SET SESSION innodb_lock_wait_timeout=3');
    $pdo->beginTransaction();
    try {
        $sql = match ($input['mutation'] ?? '') {
            'replace' => 'UPDATE employees SET password_token=? WHERE id=?',
            'expire' => 'UPDATE employees SET token_expired=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE id=?',
            'resign' => 'UPDATE employees SET status=2 WHERE id=?',
            default => throw new RuntimeException('Unknown row-lock mutation.'),
        };
        $pdo->prepare($sql)->execute($input['mutation'] === 'replace' ? [bin2hex(random_bytes(32)), $id] : [$id]);
        echo json_encode(['locked' => true, 'connection_id' => (int) $pdo->query('SELECT CONNECTION_ID()')->fetchColumn(), 'employee_id' => $id]) . "\n";
        flush();
        if (trim(fgets(STDIN) ?: '') === 'release') { $pdo->commit(); }
    } finally {
        if ($pdo->inTransaction()) { $pdo->rollBack(); }
    }
} elseif ($mode === 'waiting') {
    $connectionId = $input['connection_id'] ?? null;
    if (!is_int($connectionId) || $connectionId < 1) { throw new RuntimeException('A specific blocker connection is required.'); }
    // INNODB_TRX is cached; rapid polling can indefinitely postpone its refresh. Read live lock edges.
    $q = $pdo->prepare("SELECT waiter.PROCESSLIST_ID AS waiter_connection_id
        FROM performance_schema.data_lock_waits w
        JOIN performance_schema.data_locks requested
          ON requested.ENGINE=w.ENGINE AND requested.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID
        JOIN performance_schema.data_locks held
          ON held.ENGINE=w.ENGINE AND held.ENGINE_LOCK_ID=w.BLOCKING_ENGINE_LOCK_ID
        JOIN performance_schema.threads blocker ON blocker.THREAD_ID=w.BLOCKING_THREAD_ID
        JOIN performance_schema.threads waiter ON waiter.THREAD_ID=w.REQUESTING_THREAD_ID
        WHERE blocker.PROCESSLIST_ID=? AND held.OBJECT_SCHEMA=? AND held.OBJECT_NAME='employees'
          AND held.INDEX_NAME='PRIMARY' AND held.LOCK_DATA=? AND held.LOCK_STATUS='GRANTED'
          AND requested.OBJECT_SCHEMA=? AND requested.OBJECT_NAME='employees'
          AND requested.INDEX_NAME='PRIMARY' AND requested.LOCK_DATA=? AND requested.LOCK_STATUS='WAITING'
          AND waiter.PROCESSLIST_INFO LIKE 'UPDATE employees SET password =%' LIMIT 1");
    $q->execute([$connectionId, $name, (string) $id, $name, (string) $id]);
    $waiter = $q->fetchColumn();
    echo json_encode(['waiting' => $waiter !== false, 'waiter_connection_id' => $waiter === false ? null : (int) $waiter,
        'blocker_connection_id' => $connectionId, 'employee_id' => $id]);
} elseif ($mode === 'inspect') {
    $q = $pdo->prepare('SELECT password,password_token,token_expired,status,last_login FROM employees WHERE id=?');
    $q->execute([$id]); $row = $q->fetch();
    echo json_encode([
        'has_password' => $row['password'] !== null,
        'old_valid' => $row['password'] !== null && password_verify('FixtureOld@123', $row['password']),
        'candidate_valid' => $row['password'] !== null && password_verify($input['candidate'] ?? 'unused', $row['password']),
        'token_cleared' => $row['password_token'] === null, 'expiry_cleared' => $row['token_expired'] === null,
        'last_login' => $row['last_login'], 'status' => (int) $row['status'],
    ], JSON_THROW_ON_ERROR);
} elseif ($mode === 'expire') {
    $pdo->prepare('UPDATE employees SET token_expired=DATE_SUB(NOW(), INTERVAL 1 SECOND) WHERE id=?')->execute([$id]); echo '{}';
} elseif ($mode === 'resign') {
    $pdo->prepare('UPDATE employees SET status=2 WHERE id=?')->execute([$id]); echo '{}';
} elseif ($mode === 'replace') {
    $token = bin2hex(random_bytes(32));
    $pdo->prepare('UPDATE employees SET password_token=?,token_expired=DATE_ADD(NOW(),INTERVAL 72 HOUR) WHERE id=?')->execute([$token, $id]);
    echo json_encode(['token' => $token]);
} elseif ($mode === 'hr-lock') {
    $pdo->exec('UPDATE users SET status=2 WHERE id=3'); echo '{}';
} elseif ($mode === 'boundary') {
    $pdo->exec('SET timestamp=1800000000');
    $pdo->prepare('UPDATE employees SET token_expired=NOW() WHERE id=?')->execute([$id]);
    $model = new EmployeePasswordModel($pdo);
    $atBoundary = $model->identity($input['token']) !== null;
    $pdo->exec('SET timestamp=1800000001');
    $afterBoundary = $model->identity($input['token']) !== null;
    $pdo->exec('SET timestamp=1800000000');
    $savedAtBoundary = $model->consume($input['token'], 'Boundary@123') !== null;
    echo json_encode(['at_boundary' => $atBoundary, 'after_boundary' => $afterBoundary, 'saved_at_boundary' => $savedAtBoundary]);
} elseif ($mode === 'duplicate') {
    $pdo->prepare('UPDATE employees SET password_token=? WHERE id=201')->execute([$input['token']]); echo '{}';
} else { throw new RuntimeException('Unknown password fixture mode.'); }
