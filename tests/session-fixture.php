<?php
declare(strict_types=1);

// CLI only: no test routes, handlers or bypasses are installed in the public API.
if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/db.php';
$name = getenv('DB_NAME') ?: '';
if (!preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', $name)) { throw new RuntimeException('Dedicated auth test DB required.'); }
$mode = $argv[1] ?? '';
if ($mode === 'attendance-expected') {
    $query = db()->prepare(
        'SELECT e.code AS employee_code, e.name AS employee_name, d.name AS department_name,
                a.work_date, a.check_in, a.check_out, a.late_minutes, a.early_minutes, a.work_minutes
         FROM attendances a JOIN employees e ON e.id = a.employee_id
         JOIN departments d ON d.id = e.department_id
         WHERE a.company_id = ? AND DATE_FORMAT(a.work_date, "%Y-%m") = ?
         ORDER BY a.work_date, e.code'
    );
    $query->execute([(int) $argv[2], $argv[3]]);
    echo json_encode($query->fetchAll(), JSON_THROW_ON_ERROR);
    exit;
}
if ($mode === 'attendance-snapshot') {
    $rows = db()->query('SELECT * FROM attendances ORDER BY id')->fetchAll();
    echo json_encode(hash('sha256', json_encode($rows, JSON_THROW_ON_ERROR)));
    exit;
}
$mutations = [
    'attendance-boundaries' => "INSERT INTO attendances (company_id, employee_id, work_date, work_minutes)
        VALUES (1, 19, '2023-02-28', 12), (1, 19, '2023-03-01', 34),
               (1, 19, '2024-02-29', 56), (1, 19, '2024-03-01', 78),
               (1, 19, '2024-04-30', 90), (1, 19, '2024-05-01', 12),
               (1, 19, '2024-12-31', 34), (1, 19, '2025-01-01', 56)",
    'employee-resigned' => 'UPDATE employees SET status=2 WHERE id=1',
    'employee-password-cleared' => 'UPDATE employees SET password=NULL WHERE id=1',
    'employee20-enable' => 'UPDATE employees e JOIN employees source ON source.id=1 SET e.password=source.password WHERE e.id=20',
    'delete-employee20' => 'DELETE FROM employees WHERE id=20',
    'delete-hr3' => 'DELETE FROM users WHERE id=3',
    'delete-admin' => 'DELETE FROM admins WHERE id=1',
    'rename-hr' => "UPDATE users SET name='Updated HR',avatar='safe-avatar.png' WHERE id=1",
    'employee-avatar' => "UPDATE employees SET avatar='employee-avatar.png' WHERE id=1",
];
if (isset($mutations[$mode])) { db()->exec($mutations[$mode]); echo '{}'; exit; }

$directory = realpath($argv[2] ?? '');
$root = realpath(__DIR__ . '/../.local');
if (!$directory || !$root || !str_starts_with($directory, $root . DIRECTORY_SEPARATOR)) { throw new RuntimeException('Private session directory required.'); }
$id = $argv[3] ?? '';
if (!preg_match('/^[a-zA-Z0-9,-]+$/D', $id)) { throw new RuntimeException('Invalid fixture session id.'); }
session_save_path($directory);
session_name('hrm_session');
if ($mode === 'replace-session') {
    ini_set('session.use_cookies', '0');
    session_id($id);
    session_start();
    $_SESSION = json_decode($argv[4], true, 512, JSON_THROW_ON_ERROR);
    session_write_close(); echo '{}'; exit;
}

require __DIR__ . '/../final-api/app/common/auth.php';
auth_configure_session();
$_COOKIE[session_name()] = $id;
$_SERVER['REQUEST_METHOD'] = $argv[4] ?? 'GET';
$_SERVER['HTTP_X_CSRF_TOKEN'] = $argv[5] ?? '';
// Deliberately forged client authority. Helpers must never use these values.
$_GET = $_POST = ['company_id' => 999, 'employee_id' => 999, 'role' => 'admin'];
try {
    $value = match ($mode) {
        'role-admin' => require_role('admin'),
        'role-hr' => require_role('hr'),
        'role-employee' => require_role('employee'),
        'company' => auth_company_id(),
        'employee' => auth_employee_id(),
        'authenticated' => auth_is_authenticated(),
        'hr-own-resource', 'hr-foreign-resource' => (function () use ($mode) {
            require_role('hr');
            $query = db()->prepare('SELECT id FROM employees WHERE company_id=:cid AND id=:id');
            $query->execute(['cid' => auth_company_id(), 'id' => $mode === 'hr-own-resource' ? 1 : 21]);
            $id = $query->fetchColumn();
            if (!$id) { throw new ApiException(404, 'Not found.'); }
            return (int) $id;
        })(),
        'employee-scope' => (function () {
            require_role('employee');
            $query = db()->prepare('SELECT id,company_id FROM employees WHERE company_id=:cid AND id=:eid');
            $query->execute(['cid' => auth_company_id(), 'eid' => auth_employee_id()]);
            return $query->fetch();
        })(),
        default => throw new RuntimeException('Unknown fixture mode.'),
    };
    echo json_encode(['status' => 200, 'value' => $value]);
} catch (ApiException $error) {
    echo json_encode(['status' => $error->status, 'errors' => $error->errors]);
}
