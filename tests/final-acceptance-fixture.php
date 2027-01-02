<?php
declare(strict_types=1);

// Read only the tenant created by the HTTP journey. Never print credentials or token values.
if (PHP_SAPI !== 'cli' || getenv('DB_HOST') !== '127.0.0.1'
    || !preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('Dedicated localhost fixture required.');
}
require __DIR__ . '/../final-api/app/common/db.php';
$db = db();
$company = $db->query("SELECT c.id, c.work_days, c.annual_leave_days, u.id AS uid, u.status, u.reset_requested,
    u.activation_token IS NULL AS activated, u.avatar IS NOT NULL AS photo, u.name
    FROM companies c JOIN users u ON u.company_id=c.id WHERE c.code='team80'")->fetch();
if (!$company) { throw new RuntimeException('Missing acceptance company.'); }

$rows = static function (string $sql) use ($db, $company): array {
    $query = $db->prepare($sql);
    $query->execute([$company['id']]);
    return $query->fetchAll();
};
echo json_encode([
    'company' => $company,
    'departments' => $rows('SELECT id, name FROM departments WHERE company_id=?'),
    'people' => $rows('SELECT id, department_id, phone, avatar IS NOT NULL AS photo, password_token IS NULL AS consumed
        FROM employees WHERE company_id=?'),
    'attendance' => $rows('SELECT employee_id, work_date, work_minutes, late_minutes, early_minutes, edited_by, edited_reason
        FROM attendances WHERE company_id=?'),
    'leave' => $rows('SELECT id, employee_id, status, approved_by FROM leave_requests WHERE company_id=? ORDER BY id'),
], JSON_THROW_ON_ERROR);
