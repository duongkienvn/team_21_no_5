<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    exit(1);
}
require_once __DIR__ . '/../final-api/app/common/db.php';

$name = getenv('DB_NAME');
if (!is_string($name) || !preg_match('/^hrm_employee_attendance_test_[a-f0-9]{12}$/D', $name)) {
    throw new RuntimeException('A dedicated employee attendance test database is required.');
}

date_default_timezone_set('Asia/Ho_Chi_Minh');
$operation = $argv[1] ?? '';
if (in_array($operation, ['create', 'drop'], true)) {
    $server = new PDO(
        sprintf('mysql:host=%s;port=%d;charset=utf8mb4', config('DB_HOST', '127.0.0.1'), config('DB_PORT', 3306)),
        config('DB_USER', 'root'),
        config('DB_PASSWORD', ''),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
    if ($operation === 'drop') {
        $server->exec("DROP DATABASE IF EXISTS `$name`");
        exit;
    }
    $server->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $server->exec("USE `$name`");
    $server->exec(file_get_contents(__DIR__ . '/../database/schema.sql'));
    $server->exec(file_get_contents(__DIR__ . '/../database/seed.sql'));
    $server->exec('DELETE FROM attendances WHERE employee_id IN (1, 2, 21)');
    $server->exec('DELETE FROM leave_requests WHERE employee_id IN (1, 2, 21)');
    $server->exec("UPDATE employees SET join_date = '2024-02-02', leave_days_per_year = 12.5 WHERE id IN (1, 2, 21)");
    $server->exec("UPDATE employees SET resign_date = '2024-03-14' WHERE id = 2");

    $attendance = $server->prepare(
        'INSERT INTO attendances (company_id, employee_id, work_date, check_in, check_out, check_in_ip,
                                  late_minutes, early_minutes, work_minutes, edited_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ([
        [1, 1, '2024-02-02', '08:46', '17:45', 17, 0, 439, 'Bổ sung theo HR'],
        [1, 1, '2024-02-03', '08:30', '17:30', 0, 0, 487, null],
        [1, 1, '2024-02-05', '08:30', '17:30', 0, 0, 481, null],
        [1, 1, '2024-02-07', '13:00', '16:45', 0, 42, 220, null],
        [1, 1, '2024-02-09', '08:30', '12:00', 0, 300, 210, null],
        [1, 1, '2024-02-12', '08:39', null, 9, 0, 0, null],
        [1, 1, '2024-02-13', '08:40', '17:20', 2, 3, 457, null],
        [1, 2, '2024-02-02', '08:30', '17:30', 0, 0, 777, 'Cùng công ty'],
        [2, 21, '2024-02-02', '09:00', '18:00', 0, 0, 888, 'Khác công ty'],
    ] as [$cid, $eid, $date, $in, $out, $late, $early, $work, $reason]) {
        $attendance->execute([$cid, $eid, $date, "$date $in:00", $out === null ? null : "$date $out:00",
            '192.0.2.5', $late, $early, $work, $reason]);
    }

    $year = date('Y');
    $previous = (int) $year - 1;
    $leave = $server->prepare(
        "INSERT INTO leave_requests (company_id, employee_id, leave_type, start_date, end_date, half_day, days, status, reason)
         VALUES (1, 1, ?, ?, ?, ?, ?, ?, 'Phiếu thử nghiệm')"
    );
    foreach ([
        [2, '2024-02-05', '2024-02-06', 0, 2, 2],
        [4, '2024-02-07', '2024-02-07', 1, 0.5, 2],
        [3, '2024-02-08', '2024-02-08', 1, 0.5, 2],
        [2, '2024-02-08', '2024-02-08', 2, 0.5, 2],
        [2, '2024-02-09', '2024-02-09', 1, 0.5, 2],
        [4, '2024-02-09', '2024-02-09', 1, 0.5, 2],
        [1, '2024-02-29', '2024-03-04', 0, 3, 2],
        [1, '2024-02-14', '2024-02-14', 0, 1, 3],
        [3, '2024-02-15', '2024-02-15', 0, 1, 4],
        [1, "$year-01-01", "$year-01-02", 0, 1.5, 2],
        [1, "$year-01-03", "$year-01-21", 0, 12.5, 1],
        [2, "$year-02-02", "$year-02-03", 0, 2, 1],
        [3, "$year-04-02", "$year-04-03", 0, 2, 2],
        [4, "$year-04-05", "$year-04-06", 0, 2, 2],
        [1, "$year-02-04", "$year-02-05", 0, 2, 3],
        [1, "$year-02-06", "$year-02-07", 0, 2, 4],
        [1, "$previous-12-31", "$previous-12-31", 0, 1, 1],
    ] as $request) {
        $leave->execute($request);
    }
    exit;
}

switch ($operation) {
    case 'lock-hr':
        db()->exec('UPDATE users SET status = 2 WHERE company_id = 1');
        break;
    case 'unlock-hr':
        db()->exec('UPDATE users SET status = 1 WHERE company_id = 1');
        break;
    case 'resign':
        db()->exec('UPDATE employees SET status = 2 WHERE company_id = 2 AND id = 21');
        break;
    case 'change-config':
        db()->exec("UPDATE companies SET work_start = '07:00', work_end = '19:00' WHERE id = 1");
        break;
    default:
        throw new InvalidArgumentException('Unknown fixture operation.');
}
