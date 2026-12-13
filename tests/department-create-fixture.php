<?php
declare(strict_types=1);

// CLI-only, private DB only. Never install test endpoints in the web root.
if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/db.php';
if (!preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', getenv('DB_NAME') ?: '')) {
    throw new RuntimeException('Dedicated auth test DB required.');
}
$mode = $argv[1] ?? '';
// Only records reserved by these creation tests, never seeded departments or pagination fixtures.
$where = "company_id IN (1,2,3) AND (code LIKE 'CRT%' OR code='TESTUI10')";
if ($mode === 'reset') {
    db()->exec('DELETE FROM departments WHERE ' . $where);
    echo '{}';
} elseif ($mode === 'records') {
    $records = db()->query('SELECT id, company_id, code, name, description, manager_id FROM departments WHERE ' . $where . ' ORDER BY id')->fetchAll();
    foreach ($records as &$record) {
        $record['id'] = (int) $record['id'];
        $record['company_id'] = (int) $record['company_id'];
        $record['manager_id'] = $record['manager_id'] === null ? null : (int) $record['manager_id'];
    }
    echo json_encode($records, JSON_THROW_ON_ERROR);
} else {
    throw new RuntimeException('Unknown creation fixture mode.');
}
