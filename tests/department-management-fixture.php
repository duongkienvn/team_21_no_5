<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/db.php';

$name = getenv('DB_NAME') ?: '';
if (!preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', $name) || config('DB_HOST', '127.0.0.1') !== '127.0.0.1') {
    throw new RuntimeException('A dedicated localhost department fixture is required.');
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
    echo '{}';
    exit;
}

$db = db();
if ($mode === 'seed') {
    $insert = $db->prepare('INSERT INTO departments (company_id, code, name, description, manager_id) VALUES (?, ?, ?, ?, ?)');
    $result = [];
    for ($i = 1; $i <= 23; $i++) {
        $label = match ($i) {
            1 => 'Phòng đã nghỉ',
            2 => 'Phòng đang làm',
            3 => 'Hành chính %_! Hà Nội',
            default => 'Nhóm Hồ Chí Minh ' . $i,
        };
        $insert->execute([1, 'T35' . $i, $label, $i === 3 ? 'Mô tả ban đầu' : null, $i === 1 ? 19 : null]);
        $result[$i] = (int) $db->lastInsertId();
    }
    $insert->execute([2, 'T353', 'Hành chính %_! tenant khác', null, 21]);
    $foreign = (int) $db->lastInsertId();
    $move = $db->prepare('UPDATE employees SET department_id=? WHERE company_id=1 AND id=?');
    $move->execute([$result[1], 19]);
    $move->execute([$result[2], 1]);
    echo json_encode(['ids' => $result, 'foreign' => $foreign], JSON_THROW_ON_ERROR);
} elseif ($mode === 'department') {
    $query = $db->prepare('SELECT id, company_id, code, name, description, manager_id FROM departments WHERE id=?');
    $query->execute([(int) $argv[2]]);
    echo json_encode($query->fetch() ?: null, JSON_THROW_ON_ERROR);
} elseif ($mode === 'employee') {
    $query = $db->prepare('SELECT department_id, status FROM employees WHERE company_id=1 AND id=?');
    $query->execute([(int) $argv[2]]);
    echo json_encode($query->fetch(), JSON_THROW_ON_ERROR);
} elseif ($mode === 'lock-hr') {
    $db->exec('UPDATE users SET status=2 WHERE id=1 AND company_id=1');
    echo '{}';
} elseif ($mode === 'hold') {
    $db->beginTransaction();
    $mutation = match ($argv[2]) {
        'move' => $db->prepare('UPDATE employees SET department_id=? WHERE company_id=1 AND id=2'),
        'resign' => $db->prepare('UPDATE employees SET status=2 WHERE company_id=1 AND id=?'),
        'duplicate' => $db->prepare("UPDATE departments SET code='TAKEN35' WHERE company_id=1 AND id=?"),
        default => throw new RuntimeException('Unknown lock fixture.'),
    };
    $mutation->execute([(int) $argv[3]]);
    if ($mutation->rowCount() !== 1) { throw new RuntimeException('Lock fixture did not change a row.'); }
    fwrite(STDOUT, "ready\n");
    fflush(STDOUT);
    if (trim((string) fgets(STDIN)) === 'commit') {
        $db->commit();
    } else {
        $db->rollBack();
    }
} elseif ($mode === 'waiting') {
    // Observe the known statement only in this private database, without reading INNODB_TRX.
    $query = $db->prepare(
        'SELECT COUNT(*) FROM information_schema.PROCESSLIST
         WHERE DB=:name AND ID <> CONNECTION_ID() AND INFO LIKE :prefix'
    );
    $query->execute(['name' => $name, 'prefix' => $argv[2] . '%']);
    echo json_encode((int) $query->fetchColumn() > 0, JSON_THROW_ON_ERROR);
} else {
    throw new RuntimeException('Unknown department fixture operation.');
}
