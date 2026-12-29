<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('A dedicated localhost fixture is required.');
}
require __DIR__ . '/../final-api/app/common/db.php';
$db = db();
switch ($argv[1] ?? '') {
    case 'seed':
        $db->exec("UPDATE employees SET password = NULL, last_login = NULL WHERE id = 2");
        $db->exec("UPDATE employees SET password_token = LPAD(LOWER(HEX(id)), 64, '0'), token_expired = NOW() + INTERVAL 1 HOUR
            WHERE id IN (2, 3, 4, 5, 6, 22)");
        break;
    case 'expire':
        $db->exec('UPDATE employees SET token_expired = NOW() - INTERVAL 1 SECOND WHERE id = 5');
        break;
    case 'resign':
        $db->exec('UPDATE employees SET status = 2, resign_date = CURDATE(), password_token = NULL, token_expired = NULL WHERE id = 4');
        break;
    case 'break-write':
        $db->exec("CREATE TRIGGER fixture_resend55 BEFORE UPDATE ON employees FOR EACH ROW
            BEGIN
                IF NEW.password_token IS NOT NULL THEN
                    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'fixture rollback';
                END IF;
            END");
        break;
    case 'restore-write':
        $db->exec('DROP TRIGGER fixture_resend55');
        break;
    case 'inspect':
        $rows = $db->query('SELECT id, email, status, password_token AS token, token_expired, last_login,
                 SHA2(password, 256) AS password_digest, TIMESTAMPDIFF(SECOND, NOW(), token_expired) AS ttl
                 FROM employees WHERE id IN (2, 3, 4, 5, 6, 22, 41) ORDER BY id')->fetchAll();
        echo json_encode(array_column($rows, null, 'id'), JSON_THROW_ON_ERROR);
        break;
    default:
        throw new RuntimeException('Unknown resend fixture operation.');
}
