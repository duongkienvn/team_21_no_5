<?php
declare(strict_types=1);
// Explicit CLI server router OUTSIDE web root. Production requests cannot select this infrastructure.
if (PHP_SAPI!=='cli-server' || !preg_match('/\Ahrm_hr_reset_test_[a-f0-9]{12}\z/D',getenv('DB_NAME')?:'')) { exit(1); }
if (($_GET['route']??'')!=='admin-company-account-reset-password') { require __DIR__.'/../final-api/web/index.php'; return; }
require_once __DIR__.'/../final-api/app/common/api.php';
require_once __DIR__.'/../final-api/app/common/config.php';
require_once __DIR__.'/../final-api/app/common/db.php';
require_once __DIR__.'/../final-api/app/controller/common.php';
require_once __DIR__.'/../final-api/app/common/auth.php';
require_once __DIR__.'/../final-api/app/controller/admin_hr_password_reset.php';
auth_configure_session();
api_init(['http://127.0.0.1:5173','http://localhost:5173']);
final class ResetFixturePDO extends PDO {
    public string $fault='';
    public function commit(): bool {
        if ($this->fault==='rollback-throw') { parent::rollBack(); throw new PDOException('Controlled commit uncertainty.'); }
        if ($this->fault==='commit-throw') { parent::commit(); throw new PDOException('Controlled commit uncertainty.'); }
        return parent::commit();
    }
}
$db=new ResetFixturePDO(sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',config('DB_HOST','127.0.0.1'),config('DB_PORT',3306),getenv('DB_NAME')),config('DB_USER','root'),config('DB_PASSWORD',''),[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_EMULATE_PREPARES=>false]);
$db->exec("SET time_zone='+07:00'");
$transport=static function (#[SensitiveParameter] PHPMailer\PHPMailer\PHPMailer $mailer) use($db): bool {
    $peer=stream_socket_client('tcp://127.0.0.1:'.(int)getenv('RESET_PEER_PORT'),$code,$message,2);
    if (!$peer) { throw new RuntimeException('Controlled transport unavailable.'); }
    try {
        stream_set_timeout($peer,12);
        $payload=json_encode(['auth'=>getenv('RESET_PEER_NONCE'),'recipient'=>$mailer->getToAddresses()[0][0],'subject'=>$mailer->Subject,'body'=>$mailer->Body,'connection_id'=>(int)$db->query('SELECT CONNECTION_ID()')->fetchColumn()],JSON_THROW_ON_ERROR)."\n";
        $offset=0;
        while($offset<strlen($payload)) { $n=fwrite($peer,substr($payload,$offset));if(!$n)throw new RuntimeException('Controlled transport interrupted.');$offset+=$n; }
        $payload='';
        $reply=json_decode(fgets($peer,4096)?:'{}',true,512,JSON_THROW_ON_ERROR);
        $db->fault=$reply['fault']??'';
        if (($reply['mode']??'')==='throw') { throw new RuntimeException('Controlled transport exception.'); }
        return ($reply['mode']??'')==='accept';
    } finally { fclose($peer); }
};
(new AdminHrPasswordResetController(new AdminHrPasswordResetModel($db,$transport)))->handle();
