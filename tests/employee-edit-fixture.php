<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('A dedicated localhost fixture is required.');
}
require __DIR__ . '/../final-api/app/common/db.php';
$db = db();
$mode = $argv[1] ?? '';
if ($mode === 'seed' || $mode === 'reissue') {
    $token = str_repeat($mode === 'seed' ? 'e' : 'f', 64);
    $query = $db->prepare('UPDATE employees SET password_token = ?, token_expired = DATE_ADD(NOW(), INTERVAL 72 HOUR) WHERE id = 2');
    $query->execute([$token]);
    if ($mode === 'seed') {
        $db->exec("UPDATE employees SET email = 'cross54@example.test', code = 'CROSS54' WHERE id = 22");
    }
    exit;
}
if ($mode === 'share-avatar') {
    $db->exec('UPDATE employees twin JOIN employees source ON source.id = 2 SET twin.avatar = source.avatar WHERE twin.id = 3');
    exit;
}
if ($mode === 'legacy-avatar') {
    $db->exec("UPDATE employees SET avatar = 'legacy54.png' WHERE id = 2");
    exit;
}
if ($mode === 'race-employee') {
    $db->exec(
        "INSERT INTO employees (id, company_id, department_id, code, name, email, password, gender,
            job_title, level, contract_type, join_date, leave_days_per_year)
         SELECT 41, company_id, department_id, 'RACE54', 'Concurrent fixture', 'race54@example.test',
            password, gender, job_title, level, contract_type, LEAST(join_date, CURDATE()), 12.0
         FROM employees WHERE id = 2"
    );
    exit;
}
if ($mode === 'race-history') {
    echo json_encode([
        'punches' => (int) $db->query('SELECT COUNT(*) FROM attendances WHERE employee_id = 41')->fetchColumn(),
        'leaves' => (int) $db->query('SELECT COUNT(*) FROM leave_requests WHERE employee_id = 41')->fetchColumn(),
    ], JSON_THROW_ON_ERROR);
    exit;
}
if ($mode !== 'inspect') {
    throw new RuntimeException('Unknown edit fixture operation.');
}
$history = [];
foreach (['attendances', 'leave_requests'] as $table) {
    $rows = $db->query("SELECT * FROM $table WHERE company_id = 1 AND employee_id = 2 ORDER BY id")->fetchAll();
    $history[$table] = ['count' => count($rows), 'digest' => hash('sha256', json_encode($rows, JSON_THROW_ON_ERROR))];
}
$row = $db->query('SELECT password, password_token IS NOT NULL AS pending, last_login FROM employees WHERE id = 2')->fetch();
echo json_encode([
    'history' => $history,
    'same_fixture_password' => password_verify('Demo@123', $row['password']),
    'password_digest' => hash('sha256', $row['password']),
    'pending' => (bool) $row['pending'],
    'last_login' => $row['last_login'],
], JSON_THROW_ON_ERROR);
