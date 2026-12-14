<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/config.php';
$name = getenv('DB_NAME') ?: '';
if (!preg_match('/\Ahrm_accounts_test_[a-f0-9]{12}\z/D', $name)) { throw new RuntimeException('Dedicated account-list test DB required.'); }
$input = json_decode(stream_get_contents(STDIN) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
$mode = $argv[1] ?? '';
$pdo = new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4', config('DB_HOST', '127.0.0.1'), config('DB_PORT', 3306)), config('DB_USER', 'root'), config('DB_PASSWORD', ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);
$pdo->exec("SET time_zone='+07:00'");
if ($mode === 'create') {
    $pdo->exec("CREATE DATABASE `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `$name`");
    $pdo->exec(file_get_contents(__DIR__ . '/../database/schema.sql'));
    $hash = password_hash('AccountsFixture@123', PASSWORD_BCRYPT);
    $company = $pdo->prepare('INSERT INTO companies(id,code,name) VALUES(?,?,?)');
    $user = $pdo->prepare('INSERT INTO users(id,company_id,email,name,status,reset_requested,created,avatar,password,activation_token,token_expired) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
    $records = [];
    for ($id = 1; $id <= 27; $id++) {
        $company->execute([$id, 'account-' . $id, 'Công ty thử nghiệm ' . $id]);
        $email = $id === 2 ? 'hr.active@accounts.test' : sprintf('company%02d@accounts.test', $id);
        if ($id === 8) { $email = str_repeat('a', 64) . '@' . str_repeat('b', 30) . '.test'; }
        $display = [1 => 'Nguyễn Văn An', 2 => 'Trần Thị Minh', 3 => 'Nguyễn Văn An', 4 => '100% Chuẩn',
            5 => 'Nhóm_A', 6 => 'Đường\\dẫn', 7 => "O'Neil ! quản trị", 8 => str_repeat('Nguyễn ', 7) . 'A', 9 => 'Điều phối _ %'][$id] ?? 'Tài khoản thử ' . $id;
        $created = [1 => '2026-11-30 09:00:59', 26 => '2026-12-01 08:00:01', 27 => '2026-12-02 08:00:00'][$id] ?? '2026-12-01 08:00:05';
        $avatar = [2 => 'missing-avatar.png', 3 => '../private.png', 4 => 'https://untrusted.invalid/a.png', 5 => 'unsafe.svg', 6 => 'accounts-fixture.png', 7 => 'bad\\path.jpg'][$id] ?? null;
        $row = ['id' => $id, 'email' => $email, 'name' => $display, 'status' => ($id - 1) % 3, 'reset_requested' => $id % 4 === 0 ? 1 : 0, 'created' => $created, 'avatar' => $avatar];
        $user->execute([$id, $id, $email, $display, $row['status'], $row['reset_requested'], $created, $avatar, $hash, hash('sha256', 'accounts-fixture-' . $id), '2020-01-01 00:00:00']);
        $records[] = $row;
    }
    $q = $pdo->prepare('INSERT INTO admins(id,login_id,password) VALUES(1,?,?)'); $q->execute(['accounts-admin', $hash]);
    $pdo->exec("INSERT INTO departments(id,company_id,code,name) VALUES(1,2,'FIX','Phòng thử nghiệm')");
    $q = $pdo->prepare("INSERT INTO employees(id,company_id,department_id,code,name,email,password,gender,job_title,level,contract_type,join_date,leave_days_per_year,status) VALUES(1,2,1,'FIX1','Nhân viên riêng tư','employee@accounts.test',?,1,1,1,1,CURDATE(),12,1)"); $q->execute([$hash]);
    echo json_encode(['records' => $records], JSON_THROW_ON_ERROR); exit;
}
$pdo->exec("USE `$name`");
if ($mode === 'reset') {
    $pdo->exec('UPDATE admins SET actived_flag=1 WHERE id=1');
    $pdo->exec('UPDATE users SET reset_requested=IF(MOD(id,4)=0,1,0),reset_requested_at=NULL');
    echo '{}';
} elseif ($mode === 'inspect') {
    $snapshot = [];
    foreach (['users','companies','admins','departments','employees','employee_skills','attendances','leave_requests'] as $table) {
        $snapshot[$table] = hash('sha256', json_encode($pdo->query("SELECT * FROM $table ORDER BY id")->fetchAll(), JSON_THROW_ON_ERROR));
    }
    $row = $pdo->query('SELECT reset_requested,reset_requested_at,password,activation_token,token_expired FROM users WHERE id=2')->fetch();
    $snapshot['target'] = ['reset_requested' => (int) $row['reset_requested'], 'reset_requested_at' => $row['reset_requested_at'], 'protected' => hash('sha256', $row['password'] . $row['activation_token'] . $row['token_expired'])];
    echo json_encode($snapshot, JSON_THROW_ON_ERROR);
} elseif ($mode === 'admin-off') {
    $pdo->exec('UPDATE admins SET actived_flag=0 WHERE id=1'); echo '{}';
} elseif ($mode === 'invalid-session') {
    $directory = realpath($input['directory'] ?? ''); $root = realpath(__DIR__ . '/../.local'); $id = $input['id'] ?? '';
    if (!$directory || !$root || !str_starts_with($directory, $root . DIRECTORY_SEPARATOR) || !is_string($id) || !preg_match('/\A[a-zA-Z0-9,-]{1,128}\z/D', $id)) { throw new RuntimeException('Private test session required.'); }
    ini_set('session.use_cookies', '0'); session_save_path($directory); session_id($id); session_start();
    $_SESSION['admin']['logged_in_at'] = 'expired-invalid'; session_write_close(); echo '{}';
} else { throw new RuntimeException('Unknown account-list fixture mode.'); }
