<?php
declare(strict_types=1);

// Private CLI-server infrastructure; never copied inside the public document root.
if (PHP_SAPI !== 'cli-server' || !preg_match('/\Ahrm_registration_test_[a-f0-9]{12}\z/D', getenv('DB_NAME') ?: '')) { exit(1); }
$root = realpath(getenv('REGISTRATION_API_ROOT') ?: '');
if ($root === false) { exit(1); }
if (!in_array($_GET['route'] ?? '', ['hr-register', 'hr-register-validate'], true)) {
    require $root . '/web/index.php'; return;
}
require_once $root . '/app/common/api.php';
require_once $root . '/app/common/config.php';
require_once $root . '/app/common/db.php';
require_once $root . '/app/common/auth.php';
require_once $root . '/app/controller/hr_registration.php';
auth_configure_session();
api_init(explode(',', (string) config('CORS_ORIGINS', 'http://127.0.0.1:5173')));
final class RegistrationFixturePDO extends PDO {
    public string $fault = '';
    public function commit(): bool {
        if ($this->fault === 'before-commit-throw') { throw new PDOException('Controlled commit failure before acknowledgement.'); }
        if ($this->fault === 'rollback-throw') { parent::rollBack(); throw new PDOException('Controlled commit uncertainty.'); }
        if ($this->fault === 'commit-throw') { parent::commit(); throw new PDOException('Controlled commit uncertainty.'); }
        return parent::commit();
    }
}
$db = new RegistrationFixturePDO(sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', config('DB_HOST'), config('DB_PORT'), getenv('DB_NAME')),
    config('DB_USER'), config('DB_PASSWORD', ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);
$db->exec("SET time_zone='+07:00'");
$db->exec('SET timestamp=' . (int) getenv('REGISTRATION_TEST_CLOCK'));
$draws = 0;
$tokenFactory = getenv('REGISTRATION_COLLISION') === '1' ? static function () use ($db, &$draws): string {
    if (++$draws === 1) {
        $existing = $db->query('SELECT activation_token FROM users WHERE activation_token IS NOT NULL ORDER BY id LIMIT 1')->fetchColumn();
        if (is_string($existing)) { return $existing; }
    }
    return bin2hex(random_bytes(32));
} : null;
$transport = static function (#[SensitiveParameter] PHPMailer\PHPMailer\PHPMailer $mailer) use ($db, &$draws): bool {
    // Materialize INSERT's implicit unique-index locks in the owning connection before P_S observes a waiter.
    // Otherwise InnoDB implicit-lock conversion can attribute the blocker to the requesting thread.
    $owner = $db->prepare('SELECT company_id FROM users FORCE INDEX (uq_user_email) WHERE email=? FOR UPDATE');
    $owner->execute([$mailer->getToAddresses()[0][0]]);
    $companyId = (int) $owner->fetchColumn();
    $company = $db->prepare('SELECT code FROM companies WHERE id=?'); $company->execute([$companyId]);
    $codeLock = $db->prepare('SELECT id FROM companies FORCE INDEX (uq_company_code) WHERE code=? FOR UPDATE');
    $codeLock->execute([$company->fetchColumn()]); $codeLock->fetch();
    $peer = stream_socket_client('tcp://127.0.0.1:' . (int) getenv('REGISTRATION_PEER_PORT'), $code, $message, 2);
    if (!$peer) { throw new RuntimeException('Private mail peer unavailable.'); }
    try {
        stream_set_timeout($peer, 12);
        $payload = json_encode(['auth' => getenv('REGISTRATION_PEER_NONCE'), 'recipient' => $mailer->getToAddresses()[0][0],
            'subject' => $mailer->Subject, 'body' => $mailer->Body, 'token_draws' => $draws,
            'connection_id' => (int) $db->query('SELECT CONNECTION_ID()')->fetchColumn()], JSON_THROW_ON_ERROR) . "\n";
        for ($offset = 0; $offset < strlen($payload); $offset += $written) {
            $written = fwrite($peer, substr($payload, $offset));
            if (!$written) { throw new RuntimeException('Private mail peer interrupted.'); }
        }
        $reply = json_decode(fgets($peer, 4096) ?: '{}', true, 512, JSON_THROW_ON_ERROR);
        $db->fault = $reply['fault'] ?? '';
        if (($reply['mode'] ?? '') === 'throw') { throw new RuntimeException('Controlled transport exception.'); }
        return ($reply['mode'] ?? '') === 'accept';
    } finally { fclose($peer); }
};
(new HrRegistrationController(new HrRegistrationModel($db, $transport, $tokenFactory)))
    ->handle(($_GET['route'] ?? '') === 'hr-register-validate');
