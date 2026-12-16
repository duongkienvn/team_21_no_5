<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    exit(1);
}
require_once __DIR__ . '/../final-api/app/common/db.php';

$name = getenv('DB_NAME');
if (!is_string($name) || !preg_match('/^hrm_company_settings_test_[a-f0-9]{12}$/D', $name)) {
    throw new RuntimeException('A dedicated company settings test database is required.');
}

$operation = $argv[1] ?? '';
if (in_array($operation, ['create', 'drop'], true)) {
    $server = new PDO(
        sprintf('mysql:host=%s;port=%d;charset=utf8mb4', config('DB_HOST', '127.0.0.1'), config('DB_PORT', 3306)),
        config('DB_USER', 'root'),
        config('DB_PASSWORD', ''),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
    if ($operation === 'drop') {
        $server->exec("DROP DATABASE IF EXISTS `$name`");
        exit;
    }
    $server->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $server->exec("USE `$name`");
    $server->exec(file_get_contents(__DIR__ . '/../database/schema.sql'));
    $server->exec(file_get_contents(__DIR__ . '/../database/seed.sql'));
    $server->exec("UPDATE companies SET updated = '2026-09-01 00:00:00' WHERE id = 1");
    exit;
}

if ($operation === 'fail-save') {
    db()->exec("CREATE TRIGGER test_company_settings_failure BEFORE UPDATE ON companies FOR EACH ROW
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'company settings controlled failure'");
    exit;
}
if ($operation === 'restore-save') {
    db()->exec('DROP TRIGGER IF EXISTS test_company_settings_failure');
    exit;
}
if ($operation === 'age-updated') {
    db()->exec("UPDATE companies SET updated = '2000-01-01 00:00:00' WHERE id = 1");
    exit;
}
if ($operation === 'work-start-seconds') {
    db()->exec("UPDATE companies SET work_start = '07:15:30', updated = '2000-01-01 00:00:00' WHERE id = 1");
    exit;
}
if ($operation === 'hold-name') {
    $connection = db();
    $connection->beginTransaction();
    try {
        $connection->exec("UPDATE companies SET name = 'Concurrent company settings' WHERE id = 1");
        echo json_encode(['owner' => (int) $connection->query('SELECT CONNECTION_ID()')->fetchColumn()]), "\n";
        fflush(STDOUT);
        if (trim((string) fgets(STDIN)) === 'commit') {
            $connection->commit();
        }
    } finally {
        if ($connection->inTransaction()) { $connection->rollBack(); }
    }
    exit;
}
if ($operation === 'waiting-for-save') {
    $query = db()->prepare(
        "SELECT COUNT(*) FROM performance_schema.data_lock_waits w
         JOIN performance_schema.data_locks held
           ON held.ENGINE = w.ENGINE AND held.ENGINE_LOCK_ID = w.BLOCKING_ENGINE_LOCK_ID
         JOIN performance_schema.data_locks requested
           ON requested.ENGINE = w.ENGINE AND requested.ENGINE_LOCK_ID = w.REQUESTING_ENGINE_LOCK_ID
         JOIN performance_schema.threads blocker ON blocker.THREAD_ID = w.BLOCKING_THREAD_ID
         WHERE blocker.PROCESSLIST_ID = :owner AND held.OBJECT_SCHEMA = :held_schema
           AND requested.OBJECT_SCHEMA = :requested_schema
           AND held.OBJECT_NAME = 'companies' AND requested.OBJECT_NAME = 'companies'
           AND held.LOCK_STATUS = 'GRANTED' AND requested.LOCK_STATUS = 'WAITING'
           AND requested.INDEX_NAME = 'PRIMARY' AND requested.LOCK_DATA = '1'"
    );
    $query->execute(['owner' => (int) ($argv[2] ?? 0), 'held_schema' => $name, 'requested_schema' => $name]);
    echo json_encode((int) $query->fetchColumn() > 0, JSON_THROW_ON_ERROR);
    exit;
}
if ($operation === 'lock') {
    db()->exec('UPDATE users SET status = 2 WHERE company_id = 2');
    exit;
}
if ($operation === 'new-punch') {
    require_once __DIR__ . '/../final-api/app/model/employee_attendance_punch.php';
    $zone = new DateTimeZone('Asia/Ho_Chi_Minh');
    $date = '2027-01-05';
    $in = '07:35:00';
    $point = new DateTimeImmutable("$date $in", $zone);
    $attendance = new EmployeeAttendancePunchModel(db(), static function () use (&$point) { return $point; });
    $attendance->record(1, 1, null, $date, null);
    $point = new DateTimeImmutable("$date 19:20:00", $zone);
    $attendance->record(1, 1, null, $date, ['check_in' => $in, 'check_out' => null]);
    $query = db()->prepare('SELECT late_minutes, early_minutes, work_minutes FROM attendances
                            WHERE company_id = 1 AND employee_id = 1 AND work_date = ?');
    $query->execute([$date]);
    echo json_encode($query->fetch(), JSON_THROW_ON_ERROR);
    exit;
}
if ($operation !== 'state') {
    throw new InvalidArgumentException('Unknown fixture operation.');
}

$companies = db()->query('SELECT * FROM companies ORDER BY id')->fetchAll();
$quota = db()->query('SELECT id, leave_days_per_year FROM employees ORDER BY id')->fetchAll();
$attendance = db()->query('SELECT * FROM attendances ORDER BY id')->fetchAll();
echo json_encode([
    'companies' => $companies,
    'quota' => $quota,
    'attendance' => hash('sha256', json_encode($attendance, JSON_THROW_ON_ERROR)),
], JSON_THROW_ON_ERROR);
