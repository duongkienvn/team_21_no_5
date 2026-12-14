<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__ . '/../final-api/app/common/config.php';
$database = getenv('DB_NAME') ?: '';
if (!preg_match('/\Ahrm_account_actions_test_[a-f0-9]{12}\z/D', $database)) { throw new RuntimeException('Dedicated account-action DB required.'); }
$input = json_decode(fgets(STDIN) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
$mode = $argv[1] ?? '';
$pdo = new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4', config('DB_HOST','127.0.0.1'),config('DB_PORT',3306)),config('DB_USER','root'),config('DB_PASSWORD',''),[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_EMULATE_PREPARES=>false]);
$pdo->exec("SET time_zone='+07:00'");
if ($mode === 'create') {
    $pdo->exec("CREATE DATABASE `$database` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `$database`");
    $pdo->exec(file_get_contents(__DIR__ . '/../database/schema.sql'));
} else { $pdo->exec("USE `$database`"); }
function insert_fixture_employee(PDO $pdo, int $id, int $company, int $department, int $status = 1, bool $password = true, ?string $avatar = null, ?string $passwordHash = null): void {
    $query = $pdo->prepare("INSERT INTO employees(id,company_id,department_id,code,name,email,password,avatar,gender,job_title,level,contract_type,join_date,leave_days_per_year,status) VALUES(?,?,?,?,?,?,?,?,1,1,1,1,'2026-01-01',12,?)");
    $query->execute([$id,$company,$department,'NV'.$id,'NV thử '.$id,'employee'.$id.'@actions.test',$password ? ($passwordHash ?? password_hash('ActionFixture@123',PASSWORD_BCRYPT)) : null,$avatar,$status]);
}
if (in_array($mode,['create','reset'],true)) {
    $hash = $mode === 'reset' ? (string) $pdo->query('SELECT password FROM admins WHERE id=1')->fetchColumn() : '';
    if ($hash === '') { $hash = password_hash('ActionFixture@123',PASSWORD_BCRYPT); }
    $pdo->exec('DROP TRIGGER IF EXISTS action_delete_failure');
    $pdo->exec('DROP TABLE IF EXISTS action_delete_guard');
    foreach (['leave_requests','attendances','employee_skills','employees','departments','users','companies','admins'] as $table) { $pdo->exec("DELETE FROM $table"); }
    $company = $pdo->prepare('INSERT INTO companies(id,code,name) VALUES(?,?,?)');
    $user = $pdo->prepare('INSERT INTO users(id,company_id,email,name,password,status,avatar,activation_token,token_expired,reset_requested,reset_requested_at,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
    $avatars = [1=>'blocked.png',3=>'resigned.png',4=>'owned.png',5=>'owned5.png',7=>'',8=>'shared.png',9=>'shared.png',10=>'employee-shared.png',11=>'../outside.png',12=>'linked.png',13=>'failure.png',14=>'missing.png',15=>'https://untrusted.invalid/image.png',16=>'guarded.png',19=>'inside-link.png',21=>'page-last.png'];
    for ($id=1;$id<=21;$id++) {
        $company->execute([$id,'action-'.$id,'Công ty thử '.$id]);
        $user->execute([$id,$id,'hr'.$id.'@actions.test','HR thử '.$id,$hash,$id===6 ? 2 : ($id===7 ? 0 : 1),$avatars[$id]??null,hash('sha256','action-token-'.$id),'2020-01-01 00:00:00',1,'2020-01-01 00:00:00',$id===21?'2026-11-01 08:00:00':'2026-12-01 08:00:00']);
    }
    $department = $pdo->prepare('INSERT INTO departments(id,company_id,code,name) VALUES(?,?,?,?)');
    foreach ([11=>1,21=>2,31=>3,51=>5,52=>5,161=>16,171=>17,181=>18,211=>21,212=>21] as $id=>$companyId) { $department->execute([$id,$companyId,'P'.$id,'Phòng thử '.$id]); }
    insert_fixture_employee($pdo,11,1,11,1,true,null,$hash); insert_fixture_employee($pdo,12,1,11,2,true,null,$hash); insert_fixture_employee($pdo,13,1,11,1,false);
    insert_fixture_employee($pdo,21,2,21,1,true,'employee-shared.png',$hash); insert_fixture_employee($pdo,31,3,31,2,true,null,$hash);
    $pdo->exec("INSERT INTO attendances(id,company_id,employee_id,work_date,edited_by) VALUES(1,1,11,'2026-12-01',1),(3,3,31,'2026-12-01',3)");
    $pdo->exec("INSERT INTO leave_requests(id,company_id,employee_id,leave_type,start_date,end_date,days,reason,approved_by) VALUES(1,1,11,1,'2026-12-02','2026-12-02',1,'Đơn thử',1),(3,3,31,1,'2026-12-02','2026-12-02',1,'Đơn thử',3)");
    $q=$pdo->prepare('INSERT INTO admins(id,login_id,password) VALUES(1,?,?)'); $q->execute(['actions-admin',$hash]);
    echo '{}'; exit;
}
if ($mode === 'inspect') {
    $tables=[];$ids=[];
    foreach (['admins','users','companies','departments','employees','attendances','leave_requests'] as $table) {
        $rows=$pdo->query("SELECT * FROM $table ORDER BY id")->fetchAll();
        $tables[$table]=hash('sha256',json_encode($rows,JSON_THROW_ON_ERROR));$ids[$table]=array_map(fn($r)=>(int)$r['id'],$rows);
    }
    $users=[];
    foreach ($pdo->query('SELECT * FROM users ORDER BY id')->fetchAll() as $row) {
        $safe=['id'=>(int)$row['id'],'company_id'=>(int)$row['company_id'],'status'=>(int)$row['status'],'reset_requested'=>(int)$row['reset_requested'],'reset_requested_at'=>$row['reset_requested_at']];
        unset($row['status'],$row['updated'],$row['last_login']);$safe['protected']=hash('sha256',json_encode($row,JSON_THROW_ON_ERROR));$users[]=$safe;
    }
    echo json_encode(['tables'=>$tables,'ids'=>$ids,'users'=>$users,'employment'=>$pdo->query('SELECT id,status,password IS NOT NULL AS has_password FROM employees ORDER BY id')->fetchAll()],JSON_THROW_ON_ERROR);
} elseif ($mode === 'trigger-failure') {
    $pdo->exec("CREATE TRIGGER action_delete_failure BEFORE DELETE ON companies FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test-only deletion failure'");echo '{}';
} elseif ($mode === 'foreign-key-guard') {
    $pdo->exec('CREATE TABLE action_delete_guard(company_id INT NOT NULL,FOREIGN KEY(company_id) REFERENCES companies(id) ON DELETE RESTRICT) ENGINE=InnoDB');
    $pdo->exec('INSERT INTO action_delete_guard VALUES(16)');echo '{}';
} elseif ($mode === 'admin-off') {
    $pdo->exec('UPDATE admins SET actived_flag=0 WHERE id=1');echo '{}';
} elseif ($mode === 'zero-employee') {
    // The schema permits a legacy zero PK with this session SQL mode; FK checks remain fully enabled.
    $pdo->exec("SET SESSION sql_mode=CONCAT(@@sql_mode,',NO_AUTO_VALUE_ON_ZERO')");
    $pdo->exec("INSERT INTO departments(id,company_id,code,name) VALUES(41,4,'ZERO','Phòng thử zero')");
    insert_fixture_employee($pdo,0,4,41,2,true,'guarded.png');echo '{}';
} elseif ($mode === 'cleanup-failure') {
    require __DIR__.'/../final-api/app/common/api.php';
    require __DIR__.'/../final-api/app/model/admin_company_account_action.php';
    require __DIR__.'/../final-api/app/common/company_avatar_cleanup.php';
    $avatar=(new AdminCompanyAccountActionModel($pdo))->delete(16);
    $cleanup=company_avatar_cleanup($pdo,$avatar,16,static fn(string $path): bool => false);
    echo json_encode(['deleted'=>true,'avatar_cleanup'=>$cleanup]);
} elseif ($mode === 'invalid-session') {
    $directory=realpath($input['directory']??'');$root=realpath(__DIR__.'/../.local');$id=$input['id']??'';
    if (!$directory||!$root||!str_starts_with($directory,$root.DIRECTORY_SEPARATOR)||!is_string($id)||!preg_match('/\A[a-zA-Z0-9,-]{1,128}\z/D',$id)) { throw new RuntimeException('Private session required.'); }
    ini_set('session.use_cookies','0');session_save_path($directory);session_id($id);session_start();$_SESSION['admin']['logged_in_at']='invalid';session_write_close();echo '{}';
} elseif ($mode === 'hold') {
    $pdo->exec('SET SESSION innodb_lock_wait_timeout=5');$pdo->beginTransaction();
    try {
        if (($input['kind']??'') === 'employee') { insert_fixture_employee($pdo,171,17,171); }
        elseif (($input['kind']??'') === 'department') { $pdo->query('SELECT id FROM departments WHERE id=181 FOR UPDATE')->fetch(); }
        else { throw new RuntimeException('Unknown barrier.'); }
        echo json_encode(['ready'=>true,'connection_id'=>(int)$pdo->query('SELECT CONNECTION_ID()')->fetchColumn()])."\n";flush();
        if (trim(fgets(STDIN)?:'')==='commit') { $pdo->commit(); }
    } finally { if($pdo->inTransaction())$pdo->rollBack(); }
} elseif ($mode === 'insert') {
    $pdo->exec('SET SESSION innodb_lock_wait_timeout=5');
    echo json_encode(['ready'=>true,'connection_id'=>(int)$pdo->query('SELECT CONNECTION_ID()')->fetchColumn()])."\n";flush();
    $pdo->beginTransaction();
    try { insert_fixture_employee($pdo,181,18,181);$pdo->commit();echo json_encode(['inserted'=>true])."\n"; }
    catch(PDOException $error) { if($pdo->inTransaction())$pdo->rollBack();echo json_encode(['inserted'=>false,'code'=>(int)($error->errorInfo[1]??0)])."\n"; }
} elseif ($mode === 'waiting') {
    $blocker=$input['blocker']??null;$requester=$input['requester']??null;
    if (!is_int($blocker)||$blocker<1||($requester!==null&&(!is_int($requester)||$requester<1))) { throw new RuntimeException('Fixture connections required.'); }
    $q=$pdo->prepare("SELECT DISTINCT r.PROCESSLIST_ID AS requester,l.OBJECT_NAME AS object_name,l.INDEX_NAME AS index_name,l.LOCK_DATA AS lock_data
        FROM performance_schema.data_lock_waits w JOIN performance_schema.data_locks l ON l.ENGINE=w.ENGINE AND l.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID
        JOIN performance_schema.threads b ON b.THREAD_ID=w.BLOCKING_THREAD_ID JOIN performance_schema.threads r ON r.THREAD_ID=w.REQUESTING_THREAD_ID
        WHERE b.PROCESSLIST_ID=:blocker AND l.OBJECT_SCHEMA=:schema AND l.LOCK_STATUS='WAITING'
        AND (:requester IS NULL OR r.PROCESSLIST_ID=:requester_id)
        AND (r.PROCESSLIST_INFO LIKE 'SELECT id FROM companies%' OR r.PROCESSLIST_INFO LIKE 'DELETE FROM departments%' OR r.PROCESSLIST_INFO LIKE 'INSERT INTO employees%' OR r.PROCESSLIST_INFO LIKE 'UPDATE users SET status%')");
    $q->execute(['blocker'=>$blocker,'schema'=>$database,'requester'=>$requester,'requester_id'=>$requester]);
    echo json_encode(['waits'=>$q->fetchAll()],JSON_THROW_ON_ERROR);
} else { throw new RuntimeException('Unknown action fixture mode.'); }
