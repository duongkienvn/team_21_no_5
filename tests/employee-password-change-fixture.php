<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/\Ahrm_login_test_[a-f0-9]{12}\z/', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('A private localhost fixture is required.');
}
require __DIR__ . '/../final-api/app/common/db.php';
$db = db();
$mode = $argv[1] ?? '';
$input = json_decode(fgets(STDIN) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
if ($mode === 'seed') {
    $db->prepare('UPDATE employees SET password = ?, password_token = ?, token_expired = NOW() + INTERVAL 1 DAY WHERE id = 1')
        ->execute([password_hash('Demo@123', PASSWORD_BCRYPT), str_repeat('f', 64)]);
} elseif ($mode === 'inspect') {
    $out = [];
    foreach ($db->query('SELECT * FROM employees WHERE id IN (1, 21) ORDER BY id') as $row) {
        $protected = array_diff_key($row, array_flip(['password', 'updated', 'last_login']));
        $out[] = [
            'matches' => password_verify($input['password'] ?? 'Demo@123', $row['password']),
            'algorithm' => password_get_info($row['password'])['algoName'],
            'digest' => hash('sha256', $row['password']),
            'protected' => hash('sha256', json_encode($protected, JSON_THROW_ON_ERROR)),
        ];
    }
    echo json_encode($out, JSON_THROW_ON_ERROR);
} elseif ($mode === 'hold') {
    $db->beginTransaction();
    $db->query('SELECT id FROM employees WHERE id = 1 FOR UPDATE')->fetch();
    echo $db->query('SELECT CONNECTION_ID()')->fetchColumn() . "\n";
    flush();
    stream_set_timeout(STDIN, 12);
    $command = trim(fgets(STDIN) ?: '');
    if ($command === 'resign') { $db->exec('UPDATE employees SET status = 2 WHERE id = 1'); }
    if ($command === 'hr-inactive') { $db->exec('UPDATE users SET status = 0 WHERE id = 1'); }
    $db->commit();
} elseif ($mode === 'waiting') {
    $query = $db->prepare("SELECT COUNT(DISTINCT w.REQUESTING_ENGINE_TRANSACTION_ID)
        FROM performance_schema.data_lock_waits w
        JOIN performance_schema.data_locks requested ON requested.ENGINE_LOCK_ID = w.REQUESTING_ENGINE_LOCK_ID
        JOIN performance_schema.threads blocker ON blocker.THREAD_ID = w.BLOCKING_THREAD_ID
        WHERE blocker.PROCESSLIST_ID = :owner AND requested.OBJECT_SCHEMA = :schema
            AND requested.OBJECT_NAME = 'employees'");
    $query->execute(['owner' => $input['owner'], 'schema' => getenv('DB_NAME')]);
    echo $query->fetchColumn();
} else {
    throw new RuntimeException('Unknown employee password change fixture operation.');
}
