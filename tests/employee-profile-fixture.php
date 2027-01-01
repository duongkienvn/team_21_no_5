<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('A private localhost fixture is required.');
}
require __DIR__ . '/../final-api/app/common/db.php';
$db = db();
$mode = $argv[1] ?? '';
if ($mode === 'inspect') {
    $rows = $db->query('SELECT * FROM employees WHERE id IN (1, 21) ORDER BY id')->fetchAll();
    foreach ($rows as &$row) {
        $protected = array_diff_key($row, array_flip(['phone', 'avatar', 'updated']));
        $row = ['phone' => $row['phone'], 'avatar' => $row['avatar'],
            'protected_digest' => hash('sha256', json_encode($protected, JSON_THROW_ON_ERROR))];
    }
    echo json_encode($rows, JSON_THROW_ON_ERROR);
    exit;
}
$sql = match ($mode) {
    'tenant' => "UPDATE departments SET name='CodeWave Engineering' WHERE id=5",
    'refresh' => "UPDATE employees SET name='Canonical employee', code='CANON1' WHERE id=1",
    'trigger' => "CREATE TRIGGER employee_profile_failure BEFORE UPDATE ON employees FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Private fixture failure'",
    'untrigger' => 'DROP TRIGGER employee_profile_failure',
    'share' => 'UPDATE employees twin JOIN employees source ON source.id=1 SET twin.avatar=source.avatar WHERE twin.id=21',
    'resign' => 'UPDATE employees SET status=2 WHERE id=1',
    'restore' => 'UPDATE employees SET status=1 WHERE id=1',
    'hr-inactive' => 'UPDATE users SET status=0 WHERE id=1',
    'hr-restore' => 'UPDATE users SET status=1 WHERE id=1',
    default => throw new RuntimeException('Unknown employee profile fixture operation.'),
};
$db->exec($sql);
