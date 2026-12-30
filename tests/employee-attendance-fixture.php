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
        [1, "$previous-12-31", "$year-01-01", 0, 1, 1],
    ] as $request) {
        $leave->execute($request);
    }
    exit;
}

switch ($operation) {
    case 'review-reduce':
    case 'review-resign':
        db()->beginTransaction();
        db()->exec($operation === 'review-reduce'
            ? 'UPDATE employees SET leave_days_per_year=0 WHERE id=1'
            : "UPDATE employees SET status=2,resign_date='2025-01-01' WHERE id=1");
        echo "ready\n";
        fflush(STDOUT);
        fgets(STDIN);
        db()->commit();
        break;
    case 'review-restore':
        db()->exec('UPDATE employees SET status=1,resign_date=NULL WHERE id=1');
        break;
    case 'review-block':
        db()->exec("CREATE TRIGGER fail_review AFTER UPDATE ON leave_requests FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='rollback'");
        break;
    case 'review-unblock':
        db()->exec('DROP TRIGGER fail_review');
        break;
    case 'review-legacy':
        db()->exec("INSERT INTO leave_requests(company_id,employee_id,leave_type,start_date,end_date,half_day,days,reason)
            VALUES (1,1,1,'2024-02-02','2024-02-02',1,0.5,'Sáng'),
                   (1,1,2,'2024-02-02','2024-02-02',2,0.5,'Chiều'),
                   (1,1,3,'2024-02-05','2024-02-05',0,1,'Trùng'),
                   (1,1,4,'2024-02-05','2024-02-05',1,0.5,'Trùng')");
        break;
    case 'review-attendance':
        echo json_encode(db()->query('SELECT * FROM attendances ORDER BY id')->fetchAll());
        break;
    case 'review-mail':
        require_once __DIR__ . '/../final-api/app/common/api.php';
        require_once __DIR__ . '/../final-api/app/controller/hr_leave.php';
        foreach (['SMTP_HOST=localhost','SMTP_USERNAME=test','SMTP_PASSWORD=fixture','MAIL_FROM_ADDRESS=test@example.test'] as $setting) {
            putenv($setting);
        }
        $model = new HrLeaveModel(db(), 1);
        $controller = new HrLeaveController();
        $ids = db()->query('SELECT id FROM leave_requests WHERE employee_id=1 ORDER BY id')->fetchAll(PDO::FETCH_COLUMN);
        $messages = $results = [];
        foreach (['approve','reject','reject','reject'] as $index => $action) {
            $id = $ids[$index];
            $transport = static function ($mail) use (&$messages, $id, $index): bool {
                $messages[] = [$mail->getToAddresses()[0][0], $mail->Subject, $mail->Body, $mail->AltBody, db()->inTransaction(),
                    db()->query("SELECT status FROM leave_requests WHERE id=$id")->fetchColumn()];
                if ($index === 3) {
                    throw new RuntimeException('Unknown delivery');
                }
                return $index !== 2;
            };
            $input = ['action'=>$action,'id'=>$id,'recipient'=>'forged@example.test','reject_reason'=>'<b>Không & đủ'];
            $results[] = $controller->submit($model, 1, $input, $transport);
            try {
                $controller->submit($model, 1, $input, $transport);
                throw new RuntimeException('Repeated decision accepted');
            } catch (ApiException $error) {
                if ($error->getMessage() !== 'Đơn đã được xử lý hoặc đã hủy.') {
                    throw $error;
                }
            }
        }
        echo json_encode([$results,$messages]);
        break;
    case 'review':
        db()->exec('UPDATE employees SET department_id=2 WHERE id=2');
        db()->exec("DELETE FROM leave_requests");
        db()->exec("UPDATE employees SET leave_days_per_year=1 WHERE id=1");
        $add = db()->prepare("INSERT INTO leave_requests
            (company_id,employee_id,leave_type,start_date,end_date,half_day,days,status,reason,created)
            VALUES (?,?,?,?,?,?,?,?,?,'2025-01-01')");
        foreach ([
            [1,1,1,'2060-01-01','2060-01-01',1,0.5,1,str_repeat('🌿',51).'<b>'],
            [1,1,1,'2060-01-02','2060-01-03',0,2,2,'Đã duyệt'],
            [1,1,1,'2060-01-04','2060-01-04',0,1,3,'Từ chối'],
            [1,1,1,'2060-01-05','2060-01-05',0,1,4,'Hủy'],
            [1,1,1,'2061-01-05','2061-01-05',0,1,1,'Năm khác'],
            [2,21,1,'2060-01-01','2060-01-01',0,1,1,'Tenant B'],
        ] as $row) {
            $add->execute($row);
        }
        for ($i=1; $i<=21; $i++) {
            $date = sprintf('2060-02-%02d', $i);
            $add->execute([1,2,2+$i%3,$date,$date,0,1,1,"Đơn $i"]);
        }
        break;
    case 'review-clear':
        db()->exec('DELETE FROM leave_requests');
        break;
    case 'cancel-setup':
        db()->exec("DELETE FROM leave_requests WHERE employee_id=1");
        db()->exec("UPDATE employees SET leave_days_per_year=5 WHERE id=1");
        db()->exec("INSERT INTO leave_requests(company_id,employee_id,leave_type,start_date,end_date,half_day,days,reason,status,approved_by,approved_at)
            VALUES (1,1,1,'2024-12-31','2025-01-01',0,2,'Giao năm',1,NULL,NULL),
                   (1,1,1,'2096-01-02','2096-01-02',1,0.5,'Nửa ngày',2,1,NOW()),
                   (1,1,2,CURDATE(),CURDATE(),0,1,'Hôm nay',2,1,NOW()),
                   (1,1,1,'2024-02-02','2024-02-02',0,1,'Cũ',2,1,NOW()),
                   (1,1,1,CURDATE(),CURDATE(),0,1,'Từ chối',3,1,NOW()),
                   (1,1,3,'2024-02-05','2024-02-05',0,1,'KL',1,NULL,NULL),
                   (1,1,1,'2024-02-06','2024-02-06',1,0.5,'Đua',1,NULL,NULL)");
        break;
    case 'cancel-mail':
    case 'cancel-unknown':
        require_once __DIR__ . '/../final-api/app/common/api.php';
        require_once __DIR__ . '/../final-api/app/controller/employee_leave.php';
        foreach (['SMTP_HOST=localhost','SMTP_USERNAME=test','SMTP_PASSWORD=fixture','MAIL_FROM_ADDRESS=test@example.test'] as $setting) {
            putenv($setting);
        }
        $pdo = db();
        if ($operation === 'cancel-unknown') {
            $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', config('DB_HOST'), config('DB_PORT',3306), $name);
            $pdo = new class($dsn, config('DB_USER','root'), config('DB_PASSWORD',''),
                [PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES=>false]) extends PDO {
                public function commit(): bool
                {
                    parent::commit();
                    throw new RuntimeException('Lost commit acknowledgement');
                }
            };
        }
        $id = db()->query("SELECT id FROM leave_requests WHERE employee_id=1 AND start_date='2096-01-02'")->fetchColumn();
        $messages = [];
        try {
            $result = (new EmployeeLeaveController())->cancel(new EmployeeLeaveModel($pdo, 1, 1), $id,
                static function ($mail) use (&$messages, $pdo, $id): bool {
                    $messages[] = [$mail->getToAddresses()[0][0], $pdo->inTransaction(),
                        db()->query("SELECT status FROM leave_requests WHERE id=$id")->fetchColumn()];
                    return true;
                });
        } catch (RuntimeException $error) {
            $result = $error->getMessage();
        }
        echo json_encode([$result,$messages]);
        break;
    case 'leave-setup':
        db()->exec('DELETE FROM leave_requests WHERE employee_id IN (1,21)');
        db()->exec("UPDATE companies SET work_days=IF(id=1,'1,2,3,4,5','6,7')");
        db()->exec("UPDATE employees SET leave_days_per_year=1 WHERE id=1");
        break;
    case 'temporary-employee':
        db()->exec("UPDATE employees SET password=(SELECT password FROM users WHERE company_id=1)
                    WHERE company_id=1 AND code='ZNV0002'");
        break;
    case 'delete-leave-employee':
    case 'hold-calendar':
        db()->beginTransaction();
        if ($operation === 'hold-calendar') {
            db()->exec("UPDATE companies SET work_days='6,7' WHERE id=1");
        } else {
            db()->exec("DELETE FROM employees WHERE company_id=1 AND code='ZNV0002'");
        }
        echo "ready\n";
        fflush(STDOUT);
        fgets(STDIN);
        db()->commit();
        break;
    case 'leave-empty':
        db()->exec("UPDATE employees SET leave_days_per_year=0 WHERE id=1");
        break;
    case 'leave-weekend':
        db()->exec("UPDATE companies SET work_days='6,7' WHERE id=1");
        break;
    case 'leave-statuses':
        db()->exec("UPDATE leave_requests SET status=2 WHERE employee_id=1 AND start_date='2096-01-02' AND half_day=1");
        db()->exec("UPDATE leave_requests SET status=3 WHERE employee_id=1 AND start_date='2096-01-02' AND half_day=2");
        db()->exec("UPDATE leave_requests SET status=4 WHERE employee_id=1 AND start_date>'2096-01-02'");
        break;
    case 'leave-state':
        echo json_encode(db()->query('SELECT * FROM leave_requests WHERE employee_id=1 ORDER BY id')->fetchAll());
        break;
    case 'block-leave':
        db()->exec("CREATE TRIGGER fail_leave AFTER INSERT ON leave_requests FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test rollback'");
        break;
    case 'unblock-leave':
        db()->exec('DROP TRIGGER fail_leave');
        break;
    case 'leave-mail':
        require_once __DIR__ . '/../final-api/app/common/api.php';
        require_once __DIR__ . '/../final-api/app/controller/employee_leave.php';
        foreach (['SMTP_HOST=localhost','SMTP_USERNAME=test','SMTP_PASSWORD=fixture','MAIL_FROM_ADDRESS=test@example.test',
                  'FRONTEND_PUBLIC_URL=https://hrm.example.test/app/'] as $setting) {
            putenv($setting);
        }
        $model = new EmployeeLeaveModel(db(), 1, 1, static fn () => work_time_date('2024-03-07'));
        $request = ['start_date'=>'2024-02-29','end_date'=>'2024-02-29','half_day'=>1,'leave_type'=>4,'reason'=>'Lý do <b>&'];
        $controller = new EmployeeLeaveController();
        $before = $model->preview($request);
        $messages = [];
        $transport = static function ($mail) use (&$messages): bool {
            $messages[] = [$mail->getToAddresses()[0][0], $mail->Body, $mail->AltBody, db()->inTransaction(),
                (int) db()->query("SELECT COUNT(*) FROM leave_requests WHERE employee_id=1 AND start_date='2024-02-29'")->fetchColumn()];
            return true;
        };
        $created = $controller->submit($model, $request, $transport);
        try {
            $model->preview(['start_date'=>'2024-02-28'] + $request);
            throw new RuntimeException('Backdate accepted');
        } catch (ApiException $e) {
            echo json_encode([$before,$created,$messages,$e->errors]);
        }
        break;
    case 'csv-snapshot':
        require_once __DIR__ . '/../final-api/app/model/attendance_grid.php';
        $other = new PDO(sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            config('DB_HOST','127.0.0.1'), config('DB_PORT',3306), $name), config('DB_USER','root'), config('DB_PASSWORD',''));
        $names = [];
        $saved = $other->query('SELECT id,name FROM employees WHERE company_id=1')->fetchAll(PDO::FETCH_KEY_PAIR);
        try {
            (new AttendanceGridModel(db()))->read(1, work_time_date('2024-02-01'), work_time_date('2024-02-12'),
                null, '', ['offset'=>0, 'page'=>1], static function ($row) use ($other, &$names): void {
                    $names[] = $row['name'];
                    if (count($names) === 20) {
                        $other->exec("UPDATE employees SET name='Changed between batches' WHERE company_id=1");
                    }
                });
            echo json_encode($names);
        } finally {
            $restore = $other->prepare('UPDATE employees SET name=? WHERE company_id=1 AND id=?');
            foreach ($saved as $id => $original) {
                $restore->execute([$original, $id]);
            }
        }
        break;
    case 'csv-special':
        db()->prepare("UPDATE employees SET code=?,name=?,join_date='2024-02-29',resign_date='2024-03-01'
            WHERE company_id=1 AND code='ZNV0020'")->execute(['+csv', " \t=1,\"Hà\"\nAn"]);
        db()->prepare("UPDATE departments SET name=? WHERE company_id=1 AND id=(SELECT department_id FROM employees
            WHERE company_id=1 AND code='+csv')")->execute(["\r@Phòng"]);
        require_once __DIR__ . '/../final-api/app/controller/attendance_csv.php';
        echo json_encode(array_map('attendance_csv_text', ['=x', '+x', '-x', '@x', " \x01=x", "\ttext", "\ntext", 'Tên']));
        break;
    case 'grid':
        require_once __DIR__ . '/../final-api/app/model/attendance_grid.php';
        db()->exec("INSERT INTO employees(company_id,department_id,code,name,email,gender,job_title,level,contract_type,join_date,leave_days_per_year)
                    SELECT 1,department_id,CONCAT('Z',code),CONCAT('Lưới %_',name),CONCAT('z',email),gender,job_title,level,contract_type,'2024-01-01',1
                    FROM employees WHERE company_id=1");
        $count = static fn () => (int) db()->query("SHOW SESSION STATUS LIKE 'Com_select'")->fetchColumn(1);
        $before = $count();
        $grid = (new AttendanceGridModel(db()))->read(1, work_time_date('2024-02-01'),
            work_time_date('2024-02-12')->setTime(10, 0), null, '', ['offset' => 0, 'page' => 1]);
        echo json_encode([$count() - $before, array_column($grid['items'], null, 'id')[1]['days']]);
        break;
    case 'delete-grid-employee':
        db()->beginTransaction();
        db()->exec('DELETE FROM employees WHERE id=41 AND company_id=1');
        echo "ready\n";
        fflush(STDOUT);
        fgets(STDIN);
        db()->commit();
        break;
    case 'block-attendance':
        db()->exec("CREATE TRIGGER fail_edit AFTER INSERT ON attendances FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test rollback'");
        break;
    case 'unblock-attendance':
        db()->exec('DROP TRIGGER fail_edit');
        break;
    case 'hold-punch':
        db()->beginTransaction();
        try {
            db()->query('SELECT id FROM employees WHERE company_id = 1 AND id = 1 FOR UPDATE')->fetch();
            echo "ready\n";
            fflush(STDOUT);
            fgets(STDIN);
        } finally {
            db()->rollBack();
        }
        break;
    case 'prepare-punch':
        $today = new DateTimeImmutable('now');
        $offDay = ((int) $today->format('N') % 7) + 1;
        $statement = db()->prepare("UPDATE companies SET work_start = '08:30', work_end = '17:30',
                                    break_start = '12:00', break_end = '13:00', work_days = ? WHERE id = 1");
        $statement->execute([(string) $offDay]);
        $statement = db()->prepare(
            "INSERT INTO leave_requests (company_id, employee_id, leave_type, start_date, end_date, half_day, days, status, reason)
             VALUES (1,1,2,?,?,0,1,2,'Nghỉ hôm nay')"
        );
        $statement->execute([$today->format('Y-m-d'), $today->format('Y-m-d')]);
        db()->exec("INSERT INTO attendances (company_id, employee_id, work_date, edited_by, edited_reason)
                    VALUES (2,21,CURRENT_DATE,2,'Chờ kiểm tra của HR')");
        break;
    case 'punch-state':
        $statement = db()->query(
            'SELECT company_id, employee_id, work_date, check_in, check_out, check_in_ip, check_out_ip,
                    late_minutes, early_minutes, work_minutes, edited_by, edited_reason
             FROM attendances WHERE work_date = CURRENT_DATE AND employee_id IN (1, 2, 21)
             ORDER BY employee_id'
        );
        echo json_encode($statement->fetchAll(), JSON_THROW_ON_ERROR);
        break;
    case 'reset-today':
        db()->exec('DELETE FROM attendances WHERE company_id = 1 AND employee_id = 1 AND work_date = CURRENT_DATE');
        break;
    case 'punch-audit-and-config':
        db()->exec("UPDATE attendances SET edited_by = 1, edited_reason = 'HR kiểm tra'
                    WHERE company_id = 1 AND employee_id = 1 AND work_date = CURRENT_DATE");
        db()->exec("UPDATE companies SET work_start = '00:00', work_end = '23:59:59',
                    break_start = NULL, break_end = NULL WHERE id = 1");
        break;
    case 'fixed-punch':
        require_once __DIR__ . '/../final-api/app/model/employee_attendance_punch.php';
        db()->exec("UPDATE companies SET work_start = '08:30', work_end = '17:30',
                     break_start = '12:00', break_end = '13:00', late_grace_minutes = 5, work_days = '1,2,3,4,5' WHERE id = 1");
        $point = new DateTimeImmutable('2025-03-01 08:35:01');
        $model = new EmployeeAttendancePunchModel(db(), static function () use (&$point) { return $point; });
        $model->record(1, 1, '192.0.2.1', '2025-03-01', null);
        $expected = ['check_in' => '08:35:01', 'check_out' => null];
        $errors = [];
        foreach (['2025-03-01 08:35:00', '2025-03-01 08:35:01', '2025-03-02 00:00:00'] as $time) {
            $point = new DateTimeImmutable($time);
            try {
                $model->record(1, 1, '192.0.2.1', '2025-03-01', $expected);
            } catch (ApiException $error) {
                $errors[] = $error->errors['attendance'];
            }
        }
        $timestamps = ['2025-03-01 23:59:59', '2025-03-02 00:00:00'];
        $midnight = new EmployeeAttendancePunchModel(db(), static function () use (&$timestamps) {
            return new DateTimeImmutable(array_shift($timestamps));
        });
        try {
            $midnight->record(1, 1, '192.0.2.1', '2025-03-01', $expected);
        } catch (ApiException $error) {
            $errors[] = $error->errors['attendance'];
        }
        $point = new DateTimeImmutable('2025-03-01 12:30:01');
        $model->record(1, 1, '192.0.2.1', '2025-03-01', $expected);
        $point = new DateTimeImmutable('2025-03-02 08:35:00');
        $model->record(1, 1, '192.0.2.1', '2025-03-02', null);
        $statement = db()->query("SELECT check_in, check_out, late_minutes, early_minutes, work_minutes
                         FROM attendances WHERE company_id=1 AND employee_id=1
                         AND work_date BETWEEN '2025-03-01' AND '2025-03-02' ORDER BY work_date");
        echo json_encode(['errors' => $errors, 'rows' => $statement->fetchAll()], JSON_THROW_ON_ERROR);
        break;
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
