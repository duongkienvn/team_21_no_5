<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { exit(1); }
require __DIR__.'/../final-api/app/common/config.php';
require __DIR__.'/../final-api/app/model/hr_activation.php';
$database=getenv('DB_NAME')?:'';
if (!preg_match('/\Ahrm_activation_test_[a-f0-9]{12}\z/D',$database)) { throw new RuntimeException('Isolated activation DB required.'); }
$input=json_decode(fgets(STDIN)?:'{}',true,512,JSON_THROW_ON_ERROR);
$mode=$argv[1]??'';
$pdo=new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4',config('DB_HOST','127.0.0.1'),config('DB_PORT',3306)),config('DB_USER','root'),config('DB_PASSWORD',''),[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_EMULATE_PREPARES=>false]);
$pdo->exec("SET time_zone='+07:00'");
if ($mode==='create') { $pdo->exec("CREATE DATABASE `$database` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");$pdo->exec("USE `$database`");$pdo->exec(file_get_contents(__DIR__.'/../database/schema.sql')); }
else { $pdo->exec("USE `$database`"); }
if (in_array($mode,['create','reset'],true)) {
    $pdo->exec('DROP TRIGGER IF EXISTS activation_update_failure');
    foreach(['leave_requests','attendances','employee_skills','employees','departments','users','companies','admins'] as $table) { $pdo->exec("DELETE FROM $table"); }
    $hash=password_hash('ActivationFixture@123',PASSWORD_BCRYPT);
    $q=$pdo->prepare('INSERT INTO admins(id,login_id,password) VALUES(1,?,?)');$q->execute(['activation-admin',$hash]);
    $company=$pdo->prepare('INSERT INTO companies(id,code,name) VALUES(?,?,?)');
    $user=$pdo->prepare("INSERT INTO users(id,company_id,email,name,password,status,activation_token,token_expired,reset_requested,reset_requested_at) VALUES(?,?,?,?,?,?,?,DATE_ADD(NOW(),INTERVAL 24 HOUR),1,'2020-01-01 00:00:00')");
    $tokens=[];
    foreach(['valid'=>1,'hr'=>2,'expired'=>3,'active'=>4,'locked'=>5,'null_expiry'=>6,'deleted'=>7,'beta'=>8] as $kind=>$id) {
        $tokens[$kind]=bin2hex(random_bytes(32));$company->execute([$id,'activation-'.$id,'Công ty thử '.$id]);
        $user->execute([$id,$id,'hr'.$id.'@activation.test','HR thử '.$id,$hash,in_array($id,[2,4],true)?1:($id===5?2:0),$tokens[$kind]]);
    }
    $pdo->exec('UPDATE users SET token_expired=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE id=3');
    $pdo->exec('UPDATE users SET token_expired=NULL WHERE id=6');$pdo->exec('DELETE FROM users WHERE id=7');
    $pdo->exec("INSERT INTO departments(id,company_id,code,name) VALUES(21,2,'P21','Phòng thử')");
    $q=$pdo->prepare("INSERT INTO employees(id,company_id,department_id,code,name,email,password,gender,job_title,level,contract_type,join_date,leave_days_per_year) VALUES(21,2,21,'NV21','NV thử','employee@activation.test',?,1,1,1,1,'2026-01-01',12)");$q->execute([$hash]);
    // The private parent pipe receives synthetic tokens in RAM, never an application log/artifact.
    echo json_encode(['tokens'=>$tokens],JSON_THROW_ON_ERROR);exit;
}
if ($mode==='inspect') {
    $users=[];
    foreach($pdo->query('SELECT * FROM users ORDER BY id')->fetchAll() as $r) {
        $safe=['id'=>(int)$r['id'],'status'=>(int)$r['status'],'token_cleared'=>$r['activation_token']===null,'expiry_cleared'=>$r['token_expired']===null,'token_fingerprint'=>hash('sha256',$r['activation_token']??''),'expiry'=>$r['token_expired']];
        unset($r['status'],$r['activation_token'],$r['token_expired'],$r['updated'],$r['last_login']);$safe['protected']=hash('sha256',json_encode($r,JSON_THROW_ON_ERROR));$users[]=$safe;
    }
    $tables=[];foreach(['companies','admins','departments','employees','attendances','leave_requests'] as $table) { $tables[$table]=hash('sha256',json_encode($pdo->query("SELECT * FROM $table ORDER BY id")->fetchAll(),JSON_THROW_ON_ERROR)); }
    echo json_encode(['users'=>$users,'tables'=>$tables],JSON_THROW_ON_ERROR);
} elseif ($mode==='duplicate') {
    $pdo->prepare('UPDATE users SET activation_token=?,status=?,token_expired=DATE_ADD(NOW(),INTERVAL 24 HOUR) WHERE id=8')->execute([$input['token'],($input['active']??false)?1:0]);echo '{}';
} elseif ($mode==='trigger-failure') {
    $pdo->exec("CREATE TRIGGER activation_update_failure BEFORE UPDATE ON users FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='private activation SQL detail'");echo '{}';
} elseif ($mode==='zero-update') {
    $pdo->exec('CREATE TRIGGER activation_update_failure BEFORE UPDATE ON users FOR EACH ROW SET NEW.status=OLD.status,NEW.activation_token=OLD.activation_token,NEW.token_expired=OLD.token_expired,NEW.updated=OLD.updated');echo '{}';
} elseif ($mode==='revoke-hr') {
    $pdo->exec('UPDATE users SET status=2 WHERE id=2');echo '{}';
} elseif ($mode==='boundary') {
    $model=new HrActivationModel($pdo);$pdo->exec('SET timestamp=1800000000');
    $pdo->exec('UPDATE users SET token_expired=NOW() WHERE id=1');
    $pdo->exec('SET timestamp=1800000001');$expired=$model->activate($input['token']);
    $pdo->exec('SET timestamp=1800000000');$equal=$model->activate($input['token']);
    $pdo->prepare('UPDATE users SET token_expired=DATE_ADD(NOW(),INTERVAL 1 SECOND) WHERE id=8')->execute();
    $future=$model->activate($input['beta']);
    echo json_encode(['after'=>$expired,'equal'=>$equal,'before'=>$future],JSON_THROW_ON_ERROR);
} elseif ($mode==='hold') {
    $pdo->exec('SET SESSION innodb_lock_wait_timeout=5');$pdo->beginTransaction();
    try {
        // Materialize the old secondary-index lock in the owning fixture thread before replacement/deletion.
        // Implicit locks converted by a waiter can carry that waiter's P_S thread attribution instead.
        $q=$pdo->prepare('SELECT id FROM users WHERE activation_token=? FOR UPDATE');$q->execute([$input['token']]);$q->fetchAll();
        $mutation=$input['mutation']??'none';
        $sql=match($mutation) {
            'replace'=>'UPDATE users SET activation_token=? WHERE id=1',
            'expire'=>'UPDATE users SET token_expired=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE id=1',
            'natural-expiry'=>'UPDATE users SET token_expired=DATE_ADD(NOW(),INTERVAL 2 SECOND) WHERE id=1',
            'active'=>'UPDATE users SET status=1 WHERE id=1',
            'locked'=>'UPDATE users SET status=2 WHERE id=1',
            'delete'=>'DELETE FROM users WHERE id=1',
            'none'=>'SELECT id FROM users WHERE id=1 FOR UPDATE',
            default=>throw new RuntimeException('Unknown activation barrier.'),
        };
        $q=$pdo->prepare($sql);$q->execute($mutation==='replace'?[bin2hex(random_bytes(32))]:[]);$q->closeCursor();
        echo json_encode(['ready'=>true,'connection_id'=>(int)$pdo->query('SELECT CONNECTION_ID()')->fetchColumn()])."\n";flush();
        $command=trim(fgets(STDIN)?:'');
        if($command==='elapsed' && $mutation==='natural-expiry') {
            $deadline=microtime(true)+4;
            do{$expired=(int)$pdo->query('SELECT token_expired<NOW() FROM users WHERE id=1')->fetchColumn()===1;if($expired)break;usleep(20000);}while(microtime(true)<$deadline);
            if(!$expired)throw new RuntimeException('Expiry barrier timed out.');$command='commit';
        }
        if($command==='commit')$pdo->commit();
    }finally{if($pdo->inTransaction())$pdo->rollBack();}
} elseif ($mode==='waiting') {
    $q=$pdo->prepare("SELECT DISTINCT waiter.PROCESSLIST_ID AS requester,blocker.PROCESSLIST_ID AS blocker,requested.INDEX_NAME AS index_name
      FROM performance_schema.data_lock_waits w
      JOIN performance_schema.data_locks requested ON requested.ENGINE=w.ENGINE AND requested.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID
      JOIN performance_schema.data_locks held ON held.ENGINE=w.ENGINE AND held.ENGINE_LOCK_ID=w.BLOCKING_ENGINE_LOCK_ID
      JOIN performance_schema.threads blocker ON blocker.THREAD_ID=w.BLOCKING_THREAD_ID
      JOIN performance_schema.threads waiter ON waiter.THREAD_ID=w.REQUESTING_THREAD_ID
      WHERE (blocker.PROCESSLIST_ID=:owner OR blocker.PROCESSLIST_ID=:predecessor)
      AND held.OBJECT_SCHEMA=:held_schema AND requested.OBJECT_SCHEMA=:requested_schema
      AND held.OBJECT_NAME='users' AND requested.OBJECT_NAME='users'
      AND held.LOCK_STATUS='GRANTED' AND requested.LOCK_STATUS='WAITING'
      AND ((requested.INDEX_NAME='PRIMARY' AND requested.LOCK_DATA='1') OR (requested.INDEX_NAME='idx_user_activation' AND requested.LOCK_DATA=:token_row))
      AND (waiter.PROCESSLIST_INFO LIKE 'SELECT id FROM users WHERE activation_token%' OR waiter.PROCESSLIST_INFO LIKE 'SELECT id FROM users WHERE id=%')");
    $q->execute(['owner'=>(int)$input['owner'],'predecessor'=>(int)($input['predecessor']??0),'held_schema'=>$database,'requested_schema'=>$database,'token_row'=>"'".$input['token']."', 1"]);
    echo json_encode(['edges'=>$q->fetchAll()],JSON_THROW_ON_ERROR);
} elseif ($mode==='url') {
    require __DIR__.'/../final-api/app/common/mail.php';echo json_encode(['url'=>mail_token_url('hr_activation',$input['token'])],JSON_THROW_ON_ERROR);
} else { throw new RuntimeException('Unknown activation fixture mode.'); }
