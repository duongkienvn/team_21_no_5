<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/\Ahrm_registration_test_[a-f0-9]{12}\z/', getenv('DB_NAME') ?: '')) { exit(1); }
set_exception_handler(static function (): never { fwrite(STDERR, "Private batch fixture failed.\n"); exit(1); });
require __DIR__ . '/../final-api/app/common/db.php';
$db = db(); $clock = (int) getenv('REGISTRATION_TEST_CLOCK');
$db->exec('SET timestamp=' . $clock);
$root = realpath(getenv('REGISTRATION_API_ROOT') ?: ''); $local = realpath(__DIR__ . '/../.local');
if (!$root || !$local || !str_starts_with($root, $local . DIRECTORY_SEPARATOR)) { throw new RuntimeException('Private API root required.'); }
$mode = $argv[1] ?? '';
$input = json_decode(fgets(STDIN) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
if ($mode === 'inspect') {
    $query = $db->prepare('SELECT id,status,company_id,avatar,created FROM users WHERE email=?');
    $query->execute([$input['email']]); echo json_encode($query->fetch() ?: null, JSON_THROW_ON_ERROR);
} elseif ($mode === 'user-fingerprints') {
    $rows = $db->query('SELECT * FROM users ORDER BY id')->fetchAll();
    $out = [];
    foreach ($rows as $row) {
        if (!in_array((int) $row['id'], $input['exclude'] ?? [], true)) {
            $out[(string) $row['id']] = hash('sha256', json_encode($row, JSON_THROW_ON_ERROR));
        }
    }
    echo json_encode($out, JSON_THROW_ON_ERROR);
} elseif ($mode === 'avatar') {
    $query = $db->prepare('UPDATE users SET avatar=? WHERE id=?'); $query->execute([$input['avatar'], $input['id']]);
} elseif ($mode === 'status') {
    $query = $db->prepare('UPDATE users SET status=? WHERE id=?'); $query->execute([$input['status'], $input['id']]);
} elseif ($mode === 'share-employee') {
    $db->prepare('UPDATE employees SET avatar=? WHERE id=21')->execute([$input['avatar']]);
} elseif ($mode === 'touch') {
    $db->prepare('UPDATE users SET updated=FROM_UNIXTIME(?),last_login=FROM_UNIXTIME(?) WHERE id=?')
        ->execute([$input['updated'], $input['last_login'], $input['id']]);
} elseif ($mode === 'trigger') {
    $db->exec("CREATE TRIGGER batch_failure BEFORE DELETE ON users FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Private delete failure'");
} elseif ($mode === 'untrigger') { $db->exec('DROP TRIGGER IF EXISTS batch_failure'); }
elseif ($mode === 'log-hold') {
    $handle = fopen($root . '/batch/log/delete_inactive_users.log', 'ab');
    if (!$handle || !flock($handle, LOCK_EX)) { throw new RuntimeException('Private log lock unavailable.'); }
    echo "ready\n"; flush(); stream_set_timeout(STDIN, 10);
    fgets(STDIN); flock($handle, LOCK_UN); fclose($handle);
} else { throw new RuntimeException('Unknown private operation.'); }
