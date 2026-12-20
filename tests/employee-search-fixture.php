<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/db.php';

$name = getenv('DB_NAME') ?: '';
if (!preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', $name) || getenv('DB_HOST') !== '127.0.0.1') {
    throw new RuntimeException('A dedicated localhost employee fixture is required.');
}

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
if ($mode !== 'seed') {
    throw new RuntimeException('Unknown employee fixture operation.');
}

$db = db();
$db->exec("INSERT INTO skills (code, name, sort_order) VALUES ('FIX44', 'Kỹ năng thử 44', 0)");
$insert = $db->prepare(
    'INSERT INTO employees (id, company_id, department_id, code, name, email, phone,
                            gender, job_title, level, contract_type, join_date, leave_days_per_year, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 2, 2, \'2026-01-01\', 12, ?)'
);
foreach ([
    [41, 1, 1, 'TEST44A', 'Trần Ánh %_! Hà Nội', 'alias44@example.test', '0912345678', 1, 1],
    [42, 1, 1, 'TEST44B', 'Trần Ánh Bình', 'b44@example.test', '0912345679', 1, 1],
    [43, 1, 2, 'TEST44C', 'Trần Ánh Chi', 'c44@example.test', null, 2, 2],
    [44, 1, 2, 'TEST44D', 'Trần Ánh Dung', 'd44@example.test', null, 1, 1],
    [45, 2, 5, 'TEST44A', 'Trần Ánh tại tenant B', 'alias44@example.test', '0912345678', 1, 1],
] as $employee) {
    $insert->execute($employee);
}
$db->exec("INSERT INTO employee_skills (employee_id, skill_code) VALUES
    (41, 'FIX44'), (41, 'PHP'), (42, 'PHP'), (43, 'FIX44'), (45, 'FIX44')");
