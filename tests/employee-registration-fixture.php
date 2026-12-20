<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('A dedicated localhost fixture is required.');
}
require __DIR__ . '/../final-api/app/common/db.php';

$mode = $argv[1] ?? '';
if ($mode === 'drop') {
    $name = getenv('DB_NAME');
    $pdo = new PDO('mysql:host=127.0.0.1;port=' . config('DB_PORT', 3306), config('DB_USER', 'root'),
        config('DB_PASSWORD', ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $pdo->exec("DROP DATABASE IF EXISTS `$name`");
    exit;
}

$db = db();
switch ($mode) {
    case 'seed':
        $db->exec("UPDATE companies SET name = 'Tech <Nova> & Co', annual_leave_days = 14.5 WHERE id = 1");
        $db->exec("UPDATE companies SET annual_leave_days = 8 WHERE id = 2");
        $db->exec("UPDATE employees SET code = 'LEGACY9999' WHERE id = 1");
        $db->exec("CREATE TRIGGER fixture_rollback46 BEFORE INSERT ON employee_skills FOR EACH ROW
            BEGIN
                IF (SELECT email FROM employees WHERE id = NEW.employee_id) = 'rollback46@example.test' THEN
                    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'fixture rollback';
                END IF;
            END");
        break;
    case 'inspect':
        $rows = $db->query("SELECT *, TIMESTAMPDIFF(SECOND, NOW(), token_expired) AS ttl
                           FROM employees WHERE id > 40 ORDER BY id")->fetchAll();
        echo json_encode([
            'employees' => $rows,
            'skills' => $db->query('SELECT employee_id, skill_code FROM employee_skills WHERE employee_id > 40 ORDER BY id')
                ->fetchAll(),
            'today' => $db->query('SELECT CURDATE()')->fetchColumn(),
        ], JSON_THROW_ON_ERROR);
        break;
    case 'exhaust':
        $db->exec("UPDATE employees SET code = 'NV9999' WHERE id = 1");
        break;
    case 'lock':
    case 'unlock':
        $status = $mode === 'lock' ? 2 : 1;
        $db->exec("UPDATE users SET status = $status WHERE id = 1");
        break;
    case 'hold-company':
        $query = $db->prepare('SELECT id FROM companies WHERE id = ? FOR UPDATE');
        $db->beginTransaction();
        $query->execute([(int) ($argv[2] ?? 0)]);
        if ($query->fetchColumn() === false) {
            throw new RuntimeException('Fixture company missing.');
        }
        echo "ready\n";
        if (trim((string) fgets(STDIN)) !== 'commit') {
            throw new RuntimeException('Fixture company lock abandoned.');
        }
        $db->commit();
        break;
    default:
        throw new RuntimeException('Unknown registration fixture operation.');
}
