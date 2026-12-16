<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { exit(1); }
set_exception_handler(static function (Throwable $error): void {
    fwrite(STDERR, 'Private registration fixture failed (' . get_class($error) . ', code ' . ($error instanceof PDOException ? (int) ($error->errorInfo[1] ?? 0) : 0) . ").\n");
    exit(1);
});
require __DIR__ . '/../final-api/app/common/config.php';
$database = getenv('DB_NAME') ?: '';
if (!preg_match('/\Ahrm_registration_test_[a-f0-9]{12}\z/D', $database)) { throw new RuntimeException('Dedicated database required.'); }
$input = json_decode(fgets(STDIN) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
$mode = $argv[1] ?? '';
$db = new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4', config('DB_HOST', '127.0.0.1'), config('DB_PORT', 3306)),
    config('DB_USER', 'root'), config('DB_PASSWORD', ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);
$db->exec("SET time_zone='+07:00'");
$clock = (int) (getenv('REGISTRATION_TEST_CLOCK') ?: 1800000000);
$db->exec('SET timestamp=' . $clock);
if ($mode === 'create') {
    $db->exec("CREATE DATABASE `$database` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $db->exec("USE `$database`");
    $db->exec(file_get_contents(__DIR__ . '/../database/schema.sql'));
    $db->exec(file_get_contents(__DIR__ . '/../database/seed.sql'));
    echo '{}'; exit;
}
if ($mode === 'drop') { $db->exec("DROP DATABASE IF EXISTS `$database`"); echo '{}'; exit; }
$db->exec("USE `$database`");
$root = realpath(getenv('REGISTRATION_API_ROOT') ?: '');
$local = realpath(__DIR__ . '/../.local');
if ($root === false || $local === false || !str_starts_with($root, $local . DIRECTORY_SEPARATOR)
    || !preg_match('/\Ahr-registration-[a-zA-Z0-9]+\z/D', basename(dirname($root)))) {
    throw new RuntimeException('Owned scratch API required.');
}
function respond(mixed $data): never { echo json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE); exit; }
if ($mode === 'snapshot') {
    $tables = [];
    foreach (['companies', 'users', 'admins', 'departments', 'employees', 'attendances', 'leave_requests', 'skills', 'employee_skills'] as $table) {
        $rows = $db->query("SELECT * FROM $table ORDER BY id")->fetchAll();
        $tables[$table] = ['count' => count($rows), 'hash' => hash('sha256', json_encode($rows, JSON_THROW_ON_ERROR))];
    }
    $files = array_values(array_filter(scandir($root . '/web/avatar'), static fn ($name) => !in_array($name, ['.', '..', 'employee'], true)));
    respond(['tables' => $tables, 'files' => $files]);
}
if ($mode === 'account') {
    $q = $db->prepare('SELECT u.*,c.code,c.name AS company_name,c.work_start,c.work_end,c.break_start,c.break_end,c.late_grace_minutes,c.work_days,c.annual_leave_days,
        TIMESTAMPDIFF(SECOND,u.created,u.token_expired) AS expiry_seconds FROM users u JOIN companies c ON c.id=u.company_id WHERE u.email=?');
    $q->execute([$input['email']]); $row = $q->fetch();
    if (!$row) { respond(null); }
    $row['password_valid'] = password_verify($input['password'] ?? '', $row['password']);
    $row['other_password_valid'] = isset($input['other_password']) && password_verify($input['other_password'], $row['password']);
    $row['hash_algorithm'] = password_get_info($row['password'])['algoName'];
    $row['token_valid'] = is_string($row['activation_token']) && (bool) preg_match('/\A[a-f0-9]{64}\z/D', $row['activation_token']);
    $row['token_matches'] = isset($input['token']) && is_string($row['activation_token']) && hash_equals($row['activation_token'], $input['token']);
    $row['token_cleared'] = $row['activation_token'] === null && $row['token_expired'] === null;
    unset($row['password'], $row['activation_token'], $row['token_expired']);
    respond($row);
}
if ($mode === 'seed') {
    $db->beginTransaction();
    $q = $db->prepare('INSERT INTO companies(code,name) VALUES(?,?)'); $q->execute([$input['code'], 'Existing registration']);
    $company = (int) $db->lastInsertId();
    $avatar = empty($input['avatar']) ? null : 'old-' . $company . '.png';
    $q = $db->prepare('INSERT INTO users(company_id,email,name,password,status,created,activation_token,token_expired,avatar)
        VALUES(?,?,?,?,?,FROM_UNIXTIME(?),?,FROM_UNIXTIME(?),?)');
    $token = bin2hex(random_bytes(32));
    $q->execute([$company, $input['email'], 'Existing HR', password_hash('RegistrationFixture9', PASSWORD_ARGON2ID),
        $input['status'] ?? 0, $clock - ($input['age'] ?? 86401), $token, $input['expiry'] ?? ($clock + 86400), $avatar]);
    $user = (int) $db->lastInsertId();
    if (!empty($input['dependency'])) {
        $q = $db->prepare("INSERT INTO departments(company_id,code,name) VALUES(?,'OLD','Protected department')"); $q->execute([$company]);
        $department = (int) $db->lastInsertId();
        if ($input['dependency'] !== 'department') {
            $q = $db->prepare("INSERT INTO employees(company_id,department_id,code,name,email,gender,job_title,level,contract_type,join_date,leave_days_per_year,status)
                VALUES(?,?,'OLD','Protected employee','employee@registration.test',1,1,1,1,CURDATE(),12,2)");
            $q->execute([$company, $department]); $employee = (int) $db->lastInsertId();
            if ($input['dependency'] === 'history') {
                $q = $db->prepare('INSERT INTO attendances(company_id,employee_id,work_date,edited_by) VALUES(?,?,CURDATE(),?)'); $q->execute([$company, $employee, $user]);
                $q = $db->prepare('INSERT INTO leave_requests(company_id,employee_id,start_date,end_date,days,leave_type,reason,status,approved_by) VALUES(?,?,CURDATE(),CURDATE(),1,1,?,2,?)');
                $q->execute([$company, $employee, 'Protected history', $user]);
            }
        }
    }
    $db->commit();
    if ($avatar !== null) { imagepng(imagecreatetruecolor(2, 2), $root . '/web/avatar/' . $avatar); }
    respond(['id' => $user, 'company_id' => $company, 'avatar' => $avatar, 'token' => $token]);
}
if ($mode === 'fail-insert') {
    $db->exec("CREATE TRIGGER registration_user_failure BEFORE INSERT ON users FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Controlled insert failure'"); respond(true);
}
if ($mode === 'restore-insert') { $db->exec('DROP TRIGGER IF EXISTS registration_user_failure'); respond(true); }
if ($mode === 'old-avatar-directory') {
    $q = $db->prepare('SELECT avatar FROM users WHERE email=?'); $q->execute([$input['email']]); $name = $q->fetchColumn();
    if (!is_string($name) || !preg_match('/\Aold-[0-9]+\.png\z/D', $name)) { throw new RuntimeException('Owned old avatar required.'); }
    unlink($root . '/web/avatar/' . $name); mkdir($root . '/web/avatar/' . $name); respond(true);
}
if ($mode === 'hold') {
    $db->beginTransaction();
    $q = $db->prepare('SELECT id FROM users WHERE id=? FOR UPDATE'); $q->execute([$input['id']]);
    if ($input['kind'] === 'activate') { $q = $db->prepare('UPDATE users SET status=1,activation_token=NULL,token_expired=NULL WHERE id=?'); $q->execute([$input['id']]); }
    if ($input['kind'] === 'refresh-created') { $q = $db->prepare('UPDATE users SET created=NOW() WHERE id=?'); $q->execute([$input['id']]); }
    echo json_encode(['owner' => (int) $db->query('SELECT CONNECTION_ID()')->fetchColumn()]), "\n"; fflush(STDOUT);
    try { if (trim((string) fgets(STDIN)) === 'commit') { $db->commit(); } }
    finally { if ($db->inTransaction()) { $db->rollBack(); } }
    exit;
}
if ($mode === 'waiting') {
    $q = $db->prepare("SELECT requested.OBJECT_NAME AS object_name,requested.INDEX_NAME AS index_name,requested.LOCK_DATA AS lock_data
        FROM performance_schema.data_lock_waits w
        JOIN performance_schema.data_locks requested ON requested.ENGINE=w.ENGINE AND requested.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID
        JOIN performance_schema.data_locks held ON held.ENGINE=w.ENGINE AND held.ENGINE_LOCK_ID=w.BLOCKING_ENGINE_LOCK_ID
        JOIN performance_schema.threads blocker ON blocker.THREAD_ID=w.BLOCKING_THREAD_ID
        WHERE blocker.PROCESSLIST_ID=:owner AND requested.OBJECT_SCHEMA=:requested_schema AND held.OBJECT_SCHEMA=:held_schema
          AND held.LOCK_STATUS='GRANTED' AND requested.LOCK_STATUS='WAITING'");
    $q->execute(['owner' => $input['owner'], 'requested_schema' => $database, 'held_schema' => $database]); respond($q->fetchAll());
}
throw new RuntimeException('Unknown private fixture operation.');
