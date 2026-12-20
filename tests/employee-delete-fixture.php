<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('A dedicated localhost fixture is required.');
}
require __DIR__ . '/../final-api/app/common/db.php';

$name = getenv('DB_NAME');
$mode = $argv[1] ?? '';
if ($mode === 'drop') {
    $connection = new PDO(
        'mysql:host=127.0.0.1;port=' . config('DB_PORT', 3306),
        config('DB_USER', 'root'),
        config('DB_PASSWORD', ''),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
    $connection->exec("DROP DATABASE IF EXISTS `$name`");
    exit;
}

$db = db();
$attendance = "INSERT INTO attendances (company_id, employee_id, work_date, check_in)
               VALUES (1, ?, '2026-05-07', '2026-05-07 08:00:00')";
$leave = "INSERT INTO leave_requests
          (company_id, employee_id, leave_type, start_date, end_date, days, reason, status)
          VALUES (1, ?, 1, '2026-05-08', '2026-05-08', 1, 'Test', ?)";

if ($mode === 'seed') {
    $insert = $db->prepare(
        "INSERT INTO employees (id, company_id, department_id, code, name, email, password, gender,
                                job_title, level, contract_type, join_date, leave_days_per_year, status, avatar)
         VALUES (?, 1, 1, ?, 'No8 fixture', ?, ?, 1, 1, 2, 2, '2026-01-01', 12, ?, ?)"
    );
    $password = $db->query('SELECT password FROM employees WHERE id = 2')->fetchColumn();
    foreach ([
        51 => 'unique45.png', 52 => null, 53 => 'blocked45.png', 54 => null, 55 => null,
        56 => null, 57 => null, 58 => 'rollback45.png', 59 => 'shared45.png', 60 => 'shared45.png',
        61 => '../outside45.png', 62 => 'missing45.png', 63 => 'directory45.png',
        64 => null, 65 => null, 66 => null, 67 => null, 68 => null, 69 => null, 70 => null,
    ] as $id => $avatar) {
        $insert->execute([$id, "NO8-$id", "no8-$id@example.test", $password, $id === 52 ? 2 : 1, $avatar]);
    }
    $db->exec("INSERT INTO employee_skills (employee_id, skill_code) VALUES (51, 'PHP'), (58, 'PHP')");
    $db->exec("UPDATE users SET avatar = 'unique45.png' WHERE id = 1");
    $db->exec('UPDATE departments SET manager_id = 51 WHERE id IN (1, 2)');
    $db->exec('UPDATE departments SET manager_id = 58 WHERE id = 3');
    $db->exec('UPDATE departments SET manager_id = 53 WHERE id = 4');
    $db->exec("INSERT INTO departments (company_id, code, name, manager_id) VALUES (1, 'FK45', 'FK fixture', 70)");
    $db->exec('CREATE TABLE fixture_employee_reference (
        employee_id INT PRIMARY KEY, FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE RESTRICT
    ) ENGINE=InnoDB');
    $db->exec('INSERT INTO fixture_employee_reference VALUES (70)');
    $db->prepare($attendance)->execute([53]);
    $insertLeave = $db->prepare($leave);
    foreach ([54 => 1, 55 => 2, 56 => 3, 57 => 4] as $id => $status) {
        $insertLeave->execute([$id, $status]);
    }
    $db->exec("CREATE TRIGGER fail_employee_delete BEFORE DELETE ON employees FOR EACH ROW
               BEGIN IF OLD.id = 58 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'fixture rollback'; END IF; END");
    exit;
}

if ($mode === 'snapshot') {
    $snapshot = [];
    foreach (['employees', 'departments', 'employee_skills', 'attendances', 'leave_requests', 'users',
        'fixture_employee_reference'] as $table) {
        $order = $table === 'fixture_employee_reference' ? '1' : '1, 2';
        $snapshot[$table] = $db->query("SELECT * FROM $table ORDER BY $order")->fetchAll();
    }
    echo json_encode($snapshot, JSON_THROW_ON_ERROR);
    exit;
}

if ($mode === 'unlock-hr') {
    $db->exec('UPDATE users SET status = 1 WHERE id = 1');
    exit;
}

// Competing transaction staged under the same employee lock as the real history writers.
$raceEmployees = ['attendance' => 64, 'leave' => 65, 'manager' => 66, 'hold' => 68, 'hold-assignment' => 69];
if (isset($raceEmployees[$mode])) {
    $id = $raceEmployees[$mode];
    $db->beginTransaction();
    $lock = $db->prepare('SELECT id FROM employees WHERE company_id = 1 AND id = ? FOR UPDATE');
    $lock->execute([$id]);
    if ((int) $lock->fetchColumn() !== $id) {
        throw new RuntimeException('Race fixture employee is missing.');
    }
    if ($mode === 'attendance') {
        $db->prepare($attendance)->execute([$id]);
    } elseif ($mode === 'leave') {
        $db->prepare($leave)->execute([$id, 4]);
    } elseif ($mode === 'manager') {
        $db->prepare('UPDATE departments SET manager_id = ? WHERE company_id = 1 AND id = 1')->execute([$id]);
    }
    echo "ready\n";
    fflush(STDOUT);
    if (trim(fgets(STDIN) ?: '') !== 'commit') {
        $db->rollBack();
        exit(1);
    }
    $db->commit();
    exit;
}

throw new RuntimeException('Unknown fixture operation.');
