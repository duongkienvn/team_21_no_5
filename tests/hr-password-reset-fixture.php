<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(1);
require __DIR__.'/../final-api/app/common/config.php';
$database=getenv('DB_NAME')?:'';
if(!preg_match('/\Ahrm_hr_reset_test_[a-f0-9]{12}\z/D',$database))throw new RuntimeException('Private reset DB required.');
$input=json_decode(fgets(STDIN)?:'{}',true,512,JSON_THROW_ON_ERROR);
$mode=$argv[1]??'';
$pdo=new PDO(sprintf('mysql:host=%s;port=%s;charset=utf8mb4',config('DB_HOST','127.0.0.1'),config('DB_PORT',3306)),config('DB_USER','root'),config('DB_PASSWORD',''),[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_EMULATE_PREPARES=>false]);
$pdo->exec("SET time_zone='+07:00'");
if($mode==='create'){$pdo->exec("CREATE DATABASE `$database` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");$pdo->exec("USE `$database`");$pdo->exec(file_get_contents(__DIR__.'/../database/schema.sql'));}else{$pdo->exec("USE `$database`");}
if(in_array($mode,['create','reset'],true)){
    $pdo->exec('DROP TRIGGER IF EXISTS reset_update_failure');
    foreach(['leave_requests','attendances','employee_skills','employees','departments','users','companies','admins'] as $table)$pdo->exec("DELETE FROM $table");
    $hash=password_hash('ResetFixture@123',PASSWORD_BCRYPT);
    $q=$pdo->prepare('INSERT INTO admins(id,login_id,password) VALUES(1,?,?)');$q->execute(['reset-admin',$hash]);
    $c=$pdo->prepare('INSERT INTO companies(id,code,name) VALUES(?,?,?)');
    $u=$pdo->prepare("INSERT INTO users(id,company_id,email,name,password,status,activation_token,token_expired,reset_requested,reset_requested_at) VALUES(?,?,?,?,?,?,?,'2020-01-01 00:00:00',?,'2020-01-01 00:00:00')");
    for($id=1;$id<=6;$id++){$c->execute([$id,'reset-'.$id,'Công ty thử '.$id]);$u->execute([$id,$id,'hr'.$id.'@reset.test','HR thử '.$id,$hash,$id===3?2:($id===4?0:1),hash('sha256','reset-token-'.$id),$id===2?0:1]);}
    $pdo->exec("INSERT INTO departments(id,company_id,code,name) VALUES(11,1,'P11','Phòng thử')");
    $q=$pdo->prepare("INSERT INTO employees(id,company_id,department_id,code,name,email,password,gender,job_title,level,contract_type,join_date,leave_days_per_year) VALUES(11,1,11,'NV11','NV thử','employee@reset.test',?,1,1,1,1,'2026-01-01',12)");$q->execute([$hash]);echo '{}';
}elseif($mode==='inspect'){
    $result=[];
    foreach($pdo->query('SELECT * FROM users ORDER BY id')->fetchAll() as $r){
        $safe=['id'=>(int)$r['id'],'status'=>(int)$r['status'],'pending'=>(int)$r['reset_requested'],'at'=>$r['reset_requested_at'],'hash'=>hash('sha256',$r['password']),'bcrypt'=>str_starts_with($r['password'],'$2y$'),'old'=>password_verify('ResetFixture@123',$r['password']),'candidate'=>isset($input['password'])?password_verify($input['password'],$r['password']):false];
        unset($r['password'],$r['reset_requested'],$r['updated'],$r['last_login']);$safe['other']=hash('sha256',json_encode($r,JSON_THROW_ON_ERROR));$result[]=$safe;
    }
    $tables=[];foreach(['companies','departments','employees','attendances','leave_requests'] as $table)$tables[$table]=hash('sha256',json_encode($pdo->query("SELECT * FROM $table ORDER BY id")->fetchAll(),JSON_THROW_ON_ERROR));
    echo json_encode(['users'=>$result,'tables'=>$tables],JSON_THROW_ON_ERROR);
}elseif($mode==='update-failure'){
    $pdo->exec("CREATE TRIGGER reset_update_failure BEFORE UPDATE ON users FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='private controlled SQL detail'");echo '{}';
}elseif($mode==='zero-update'){
    $pdo->exec('CREATE TRIGGER reset_update_failure BEFORE UPDATE ON users FOR EACH ROW SET NEW.password=OLD.password,NEW.reset_requested=OLD.reset_requested,NEW.updated=OLD.updated');echo '{}';
}elseif($mode==='admin-off'){$pdo->exec('UPDATE admins SET actived_flag=0 WHERE id=1');echo '{}';
}elseif($mode==='invalid-session'){
    $dir=realpath($input['directory']??'');$root=realpath(__DIR__.'/../.local');$id=$input['id']??'';
    if(!$dir||!$root||!str_starts_with($dir,$root.DIRECTORY_SEPARATOR)||!is_string($id)||!preg_match('/\A[a-zA-Z0-9,-]{1,128}\z/D',$id))throw new RuntimeException('Private session required.');
    ini_set('session.use_cookies','0');session_save_path($dir);session_id($id);session_start();$_SESSION['admin']['logged_in_at']='invalid';session_write_close();echo '{}';
}elseif($mode==='hold'){
    $pdo->exec('SET SESSION innodb_lock_wait_timeout=5');$pdo->beginTransaction();
    try{
        if(($input['kind']??'')==='delete'){$pdo->query('SELECT id FROM companies WHERE id=5 FOR UPDATE')->fetch();$pdo->exec('DELETE FROM users WHERE id=5');$pdo->exec('DELETE FROM companies WHERE id=5');}
        else{$pdo->exec('UPDATE users SET reset_requested=1,reset_requested_at=NOW() WHERE id=2');}
        echo json_encode(['ready'=>true,'connection_id'=>(int)$pdo->query('SELECT CONNECTION_ID()')->fetchColumn()])."\n";flush();
        if(trim(fgets(STDIN)?:'')==='commit')$pdo->commit();
    }finally{if($pdo->inTransaction())$pdo->rollBack();}
}elseif($mode==='waiting'){
    $q=$pdo->prepare("SELECT DISTINCT r.PROCESSLIST_ID AS requester,l.OBJECT_NAME AS object_name,l.INDEX_NAME AS index_name,l.LOCK_DATA AS lock_data FROM performance_schema.data_lock_waits w JOIN performance_schema.data_locks l ON l.ENGINE=w.ENGINE AND l.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID JOIN performance_schema.threads b ON b.THREAD_ID=w.BLOCKING_THREAD_ID JOIN performance_schema.threads r ON r.THREAD_ID=w.REQUESTING_THREAD_ID WHERE b.PROCESSLIST_ID=:blocker AND l.OBJECT_SCHEMA=:schema AND l.LOCK_STATUS='WAITING' AND (r.PROCESSLIST_INFO LIKE 'SELECT %FROM users%' OR r.PROCESSLIST_INFO LIKE 'SELECT id FROM companies%' OR r.PROCESSLIST_INFO LIKE 'UPDATE users SET%')");
    $q->execute(['blocker'=>(int)$input['blocker'],'schema'=>$database]);echo json_encode(['waits'=>$q->fetchAll()],JSON_THROW_ON_ERROR);
}else{throw new RuntimeException('Unknown reset fixture mode.');}
