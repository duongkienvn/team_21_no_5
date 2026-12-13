<?php
declare(strict_types=1);

// Private CLI fixture: never install a handler in the public API.
if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/db.php';
$name = getenv('DB_NAME') ?: '';
if (!preg_match('/^hrm_login_test_[a-f0-9]{12}$/D', $name)) {
    throw new RuntimeException('Dedicated auth test DB required.');
}
$mode = $argv[1] ?? '';
if (!in_array($mode, ['create', 'reset'], true)) { throw new RuntimeException('Unknown fixture mode.'); }
$pdo = db();
$pdo->beginTransaction();
try {
    if ($mode === 'reset') {
        $pdo->exec('UPDATE employees SET department_id=4 WHERE id=19 AND company_id=1');
        $pdo->exec("DELETE FROM departments WHERE company_id IN (1,2) AND code LIKE 'PAG%'");
        $expected = [];
    } else {
        $insert = $pdo->prepare('INSERT INTO departments (company_id, code, name, manager_id) VALUES (?, ?, ?, ?)');
        foreach ([1 => 21, 2 => 7] as $companyId => $size) {
            for ($index = 1; $index <= $size; $index++) {
                // Deliberately identical codes/names in both tenants; a manager from another department.
                $insert->execute([$companyId, sprintf('PAG%02d', $index), 'Pagination fixture ' . $index, $index === 2 ? ($companyId === 1 ? 1 : 21) : null]);
                if ($companyId === 1 && $index === 1) {
                    $move = $pdo->prepare('UPDATE employees SET department_id=? WHERE id=19 AND company_id=1');
                    $move->execute([(int) $pdo->lastInsertId()]);
                }
            }
        }
        // Independent SQL oracle (correlated count rather than the model's grouped LEFT JOIN).
        $expected = [];
        foreach ([1, 2] as $companyId) {
            $query = $pdo->prepare(
                'SELECT d.id, d.code, d.name,
                        (SELECT m.name FROM employees m WHERE m.company_id=d.company_id AND m.id=d.manager_id) AS manager_name,
                        (SELECT COUNT(*) FROM employees e WHERE e.company_id=d.company_id AND e.department_id=d.id AND e.status=1) AS employee_count
                 FROM departments d WHERE d.company_id=? ORDER BY d.id DESC'
            );
            $query->execute([$companyId]);
            $expected[$companyId] = $query->fetchAll();
            foreach ($expected[$companyId] as &$row) {
                $row['id'] = (int) $row['id'];
                $row['employee_count'] = (int) $row['employee_count'];
            }
            unset($row);
        }
    }
    $pdo->commit();
    echo json_encode($expected, JSON_THROW_ON_ERROR);
} catch (Throwable $error) {
    $pdo->rollBack();
    throw $error;
}
