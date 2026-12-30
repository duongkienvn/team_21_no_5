<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('A private localhost fixture is required.');
}
require __DIR__ . '/../final-api/app/common/db.php';
$db = db();
$mode = $argv[1] ?? '';
$input = json_decode(fgets(STDIN) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
if ($mode === 'drop') {
    $db->exec('DROP DATABASE `' . getenv('DB_NAME') . '`');
} elseif ($mode === 'inspect') {
    $rows = $db->query('SELECT * FROM users ORDER BY id')->fetchAll();
    foreach ($rows as &$row) {
        $protected = array_diff_key($row, array_flip(['name', 'avatar', 'updated']));
        $row = ['id' => $row['id'], 'name' => $row['name'], 'avatar' => $row['avatar'],
            'protected_digest' => hash('sha256', json_encode($protected, JSON_THROW_ON_ERROR))];
    }
    echo json_encode($rows, JSON_THROW_ON_ERROR);
} elseif ($mode === 'avatar') {
    $db->prepare('UPDATE users SET avatar = ? WHERE id = 1')->execute([$input['avatar']]);
} elseif ($mode === 'share') {
    $db->prepare('UPDATE employees SET avatar = ? WHERE id = 21')->execute([$input['avatar']]);
} elseif ($mode === 'status') {
    $db->prepare('UPDATE users SET status = ? WHERE id = 1')->execute([$input['status']]);
} elseif ($mode === 'trigger') {
    $db->exec("CREATE TRIGGER profile_failure BEFORE UPDATE ON users FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Private profile fixture failure'");
} elseif ($mode === 'untrigger') {
    $db->exec('DROP TRIGGER IF EXISTS profile_failure');
} elseif ($mode === 'corrupt-session') {
    $directory = realpath($input['directory']);
    $root = realpath(__DIR__ . '/../.local');
    if (!$directory || !$root || !str_starts_with($directory, $root . DIRECTORY_SEPARATOR)
        || !preg_match('/\A[a-zA-Z0-9,-]+\z/', $input['id'])) { throw new RuntimeException('Unsafe fixture session.'); }
    ini_set('session.use_cookies', '0');
    session_save_path($directory); session_name('hrm_session'); session_id($input['id']); session_start();
    $_SESSION['user']['company_id'] = 2;
    session_write_close();
} elseif ($mode === 'waiting') {
    $query = $db->prepare("SELECT COUNT(DISTINCT w.REQUESTING_ENGINE_TRANSACTION_ID)
        FROM performance_schema.data_lock_waits w
        JOIN performance_schema.data_locks requested ON requested.ENGINE_LOCK_ID = w.REQUESTING_ENGINE_LOCK_ID
        JOIN performance_schema.threads blocker ON blocker.THREAD_ID = w.BLOCKING_THREAD_ID
        WHERE blocker.PROCESSLIST_ID = :owner AND requested.OBJECT_SCHEMA = :schema
            AND requested.OBJECT_NAME = 'users' AND requested.INDEX_NAME = 'PRIMARY' AND requested.LOCK_DATA = '1'");
    $query->execute(['owner' => $input['owner'], 'schema' => getenv('DB_NAME')]);
    echo json_encode(['count' => (int) $query->fetchColumn()], JSON_THROW_ON_ERROR);
} elseif ($mode === 'hold') {
    $db->beginTransaction();
    $db->query('SELECT id FROM users WHERE id = 1 FOR UPDATE')->fetch();
    echo $db->query('SELECT CONNECTION_ID()')->fetchColumn() . "\n"; flush();
    stream_set_timeout(STDIN, 12);
    $action = trim(fgets(STDIN) ?: '');
    if ($action === 'lock') { $db->exec('UPDATE users SET status = 2 WHERE id = 1'); }
    if ($action === 'delete') {
        // Seed history has HR audit references; emulate external removal only in this owned schema.
        $db->exec('UPDATE attendances SET edited_by = NULL WHERE edited_by = 1');
        $db->exec('UPDATE leave_requests SET approved_by = NULL WHERE approved_by = 1');
        $db->exec('DELETE FROM users WHERE id = 1');
    }
    if (!in_array($action, ['commit', 'lock', 'delete'], true)) { $db->rollBack(); }
    else { $db->commit(); }
} else { throw new RuntimeException('Unknown fixture operation.'); }
