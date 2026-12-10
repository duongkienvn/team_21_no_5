<?php
declare(strict_types=1);

require __DIR__ . '/../final-api/app/common/config.php';
$connection = new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4', config('DB_HOST', '127.0.0.1'), config('DB_PORT', 3306)), config('DB_USER', 'root'), config('DB_PASSWORD', ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
// Always create a fresh, uniquely named test DB. Never import into an existing DB.
$name = 'hrm_phase0_test_' . bin2hex(random_bytes(6));
$connection->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
$connection->exec("USE `$name`");
echo "Test database: $name (retained for inspection)\n";
$connection->exec(file_get_contents(__DIR__ . '/../database/schema.sql'));
$connection->exec(file_get_contents(__DIR__ . '/../database/seed.sql'));
function check(bool $condition, string $message): void {
    if (!$condition) { throw new RuntimeException($message); }
    echo "PASS $message\n";
}
check(count($connection->query('SHOW TABLES')->fetchAll()) === 9, 'exactly nine tables');
foreach (['admins' => 1, 'companies' => 2, 'users' => 2, 'departments' => 8, 'employees' => 40, 'skills' => 11, 'leave_requests' => 16] as $table => $count) {
    check((int) $connection->query("SELECT COUNT(*) FROM `$table`")->fetchColumn() === $count, "$table: $count records");
}
check((int) $connection->query('SELECT COUNT(*) FROM attendances')->fetchColumn() === 1608, '1608 attendance records across two months');
check((int) $connection->query('SELECT COUNT(*) FROM employee_skills')->fetchColumn() === 80, '80 employee skill links');
foreach ([1, 2] as $tenant) {
    foreach (['users' => 1, 'departments' => 4, 'employees' => 20] as $table => $count) {
        check((int) $connection->query("SELECT COUNT(*) FROM $table WHERE company_id=$tenant")->fetchColumn() === $count, "tenant $tenant has $count $table");
    }
}
check($connection->query('SELECT code FROM skills ORDER BY id')->fetchAll(PDO::FETCH_COLUMN) === ['PHP', 'JAVA', 'JS', 'PY', 'NET', 'FE', 'MOBILE', 'SQL', 'AWS', 'JP', 'EN'], 'all eleven official skill codes');
check((int) $connection->query('SELECT COUNT(DISTINCT status) FROM leave_requests')->fetchColumn() === 4, 'all four leave states');
check((int) $connection->query('SELECT COUNT(DISTINCT leave_type) FROM leave_requests')->fetchColumn() === 4, 'all four leave types');
check((int) $connection->query('SELECT COUNT(*) FROM attendances WHERE check_out IS NULL')->fetchColumn() === 2, 'missing checkout in each company');
check((int) $connection->query('SELECT COUNT(*) FROM users u JOIN companies c ON c.id=u.company_id WHERE u.created<c.created')->fetchColumn() === 0, 'companies exist before HR accounts');
check((int) $connection->query('SELECT COUNT(*) FROM attendances a JOIN employees e ON e.id=a.employee_id WHERE a.created<e.created')->fetchColumn() === 0, 'employees exist before attendance');
foreach (['admins', 'users', 'employees'] as $table) {
    foreach ($connection->query("SELECT password FROM `$table` WHERE password IS NOT NULL") as $row) {
        if (!password_verify('Demo@123', $row['password']) || password_get_info($row['password'])['algoName'] !== 'bcrypt') {
            throw new RuntimeException("Invalid $table demo bcrypt");
        }
    }
    echo "PASS all $table demo bcrypt hashes verify\n";
}
// Each failing mutation must be rejected by the actual database, not an application guard.
$invalid = [
    "UPDATE users SET company_id = 1 WHERE id = 2",
    "UPDATE users SET email = 'hr@technova.test' WHERE id = 2",
    "UPDATE admins SET login_id = 'admin' WHERE id = 1; INSERT INTO admins(login_id,password) VALUES ('admin','x')",
    "UPDATE companies SET code = 'technova' WHERE id = 2",
    "UPDATE employees SET code = 'NV0001' WHERE id = 2",
    "UPDATE employees SET email = 'employee01@example.test' WHERE id = 2",
    "UPDATE departments SET code = 'DEV' WHERE id = 2",
    "UPDATE skills SET code = 'PHP' WHERE id = 2",
    "INSERT INTO employee_skills(employee_id,skill_code) SELECT employee_id,skill_code FROM employee_skills LIMIT 1",
    "INSERT INTO attendances(company_id,employee_id,work_date) SELECT company_id,employee_id,work_date FROM attendances LIMIT 1",
    "UPDATE employees SET department_id = 5 WHERE id = 1",
    "UPDATE departments SET manager_id = 21 WHERE id = 1",
    "UPDATE attendances SET company_id = 2 WHERE employee_id = 1 LIMIT 1",
    "UPDATE leave_requests SET company_id = 2 WHERE employee_id = 1 LIMIT 1",
    "UPDATE attendances SET edited_by = 2 WHERE company_id = 1 LIMIT 1",
    "UPDATE leave_requests SET approved_by = 2 WHERE company_id = 1 LIMIT 1",
    "UPDATE employee_skills SET skill_code = 'UNKNOWN' WHERE employee_id = 1 LIMIT 1",
    "DELETE FROM employees WHERE id = 1",
    "DELETE FROM departments WHERE id = 1",
];
foreach ($invalid as $sql) {
    $connection->beginTransaction();
    $rejected = false;
    try { $connection->exec($sql); } catch (PDOException $e) {
        if ($e->getCode() !== '23000') { throw $e; }
        $rejected = true;
    } finally { $connection->rollBack(); }
    check($rejected, 'constraint rejects: ' . $sql);
}
check((int) $connection->query("SELECT COUNT(*) FROM employees WHERE code = 'NV0001' AND email = 'employee01@example.test'")->fetchColumn() === 2, 'same employee code/email allowed across tenants');
$connection->beginTransaction();
$connection->exec('DELETE FROM employees WHERE id=20');
check((int) $connection->query('SELECT COUNT(*) FROM employee_skills WHERE employee_id=20')->fetchColumn() === 0, 'dependent skills cascade on permitted employee deletion');
$connection->rollBack();
$sql = 'SELECT a.*, c.work_start, c.work_end, c.break_start, c.break_end, c.work_days, c.late_grace_minutes, e.join_date, e.resign_date FROM attendances a JOIN companies c ON c.id=a.company_id JOIN employees e ON e.id=a.employee_id';
foreach ($connection->query($sql) as $row) {
    $date = $row['work_date'];
    if (!in_array(date('N', strtotime($date)), explode(',', $row['work_days']), true)) { throw new RuntimeException('Seed attendance outside configured workdays'); }
    if ($date < $row['join_date'] || ($row['resign_date'] !== null && $date > $row['resign_date'])) { throw new RuntimeException('Attendance outside employment'); }
    $in = strtotime($row['check_in']);
    $out = $row['check_out'] === null ? null : strtotime($row['check_out']);
    $start = strtotime("$date {$row['work_start']}");
    $late = $in > $start + 60 * $row['late_grace_minutes'] ? (int) (($in - $start) / 60) : 0;
    if ($late !== (int) $row['late_minutes']) { throw new RuntimeException('Incorrect late minutes'); }
    if ($out === null) { continue; }
    $overlap = max(0, min($out, strtotime("$date {$row['break_end']}")) - max($in, strtotime("$date {$row['break_start']}")));
    $work = (int) (($out - $in - $overlap) / 60);
    $early = max(0, (int) ((strtotime("$date {$row['work_end']}") - $out) / 60));
    if ($work !== (int) $row['work_minutes'] || $early !== (int) $row['early_minutes']) { throw new RuntimeException('Incorrect work/early minutes'); }
}
echo "PASS seeded attendance calculations and employment dates\n";
foreach ($connection->query('SELECT l.*,c.work_days FROM leave_requests l JOIN companies c ON c.id=l.company_id') as $row) {
    $days = 0;
    for ($day = new DateTimeImmutable($row['start_date']); $day <= new DateTimeImmutable($row['end_date']); $day = $day->modify('+1 day')) {
        if (in_array($day->format('N'), explode(',', $row['work_days']), true)) { $days += $row['half_day'] ? 0.5 : 1; }
    }
    if ((float) $row['days'] !== (float) $days) { throw new RuntimeException('Incorrect seeded leave duration'); }
}
check((int) $connection->query('SELECT COUNT(*) FROM attendances a JOIN leave_requests l ON l.employee_id=a.employee_id AND a.work_date BETWEEN l.start_date AND l.end_date WHERE l.status=2 AND l.half_day=0')->fetchColumn() === 0, 'no attendance during approved full-day leave');
echo "PASS leave durations follow each company calendar\n";
