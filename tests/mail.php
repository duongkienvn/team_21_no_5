<?php
declare(strict_types=1);

require __DIR__ . '/../final-api/app/common/mail.php';
require __DIR__ . '/../final-api/vendor/autoload.php';

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\SMTP;

// In-memory SMTP peer: exercise PHPMailer MIME, TLS/auth ordering and failure paths without sockets.
final class TestMailSmtp extends SMTP
{
    public array $events = [];
    public string $message = '';
    private bool $open = false;

    public function __construct(private string $failure = '') {}
    public function connected() { return $this->open; }
    public function connect($host, $port = null, $timeout = 30, $options = []) {
        $this->events[] = ['connect', $host, $port, $timeout, $options];
        if ($this->failure === 'timeout') { throw new RuntimeException('Timed out: secret-password private-body private-token'); }
        return $this->open = $this->failure !== 'connection';
    }
    public function hello($host = '') { $this->events[] = ['hello', $host]; return true; }
    public function startTLS() { $this->events[] = ['tls']; return $this->failure !== 'tls'; }
    public function authenticate($username, $password, $authtype = null, $OAuth = null) {
        $this->events[] = ['auth'];
        if ($this->failure === 'authentication') {
            $this->setError('secret-password private-body private-token', '', '535');
            return false;
        }
        return true;
    }
    public function mail($from, $ret = '', $envid = '') { return true; }
    public function recipient($address, $dsn = '') { return $this->failure !== 'recipient'; }
    public function data($msg_data) { $this->message = $msg_data; return $this->failure !== 'delivery'; }
    public function quit($close_on_error = true) { $this->close(); return true; }
    public function close() { $this->open = false; }
}

$count = 0;
function mail_check(bool $condition, string $message): void {
    global $count;
    if (!$condition) { throw new RuntimeException('FAIL ' . $message); }
    ++$count;
    echo 'PASS ' . $message . PHP_EOL;
}

$settings = [
    'SMTP_HOST' => 'smtp.example.test', 'SMTP_PORT' => '587', 'SMTP_ENCRYPTION' => 'tls',
    'SMTP_USERNAME' => 'test-user', 'SMTP_PASSWORD' => 'secret-password',
    'MAIL_FROM_ADDRESS' => 'noreply@example.test', 'MAIL_FROM_NAME' => 'Nhân sự Việt Nam',
    'SMTP_TIMEOUT' => '3', 'FRONTEND_PUBLIC_URL' => 'https://hrm.example.test/app/',
];
$original = [];
foreach ($settings as $key => $value) { $original[$key] = getenv($key); putenv("$key=$value"); }
$directory = __DIR__ . '/../.local';
if (!is_dir($directory)) { mkdir($directory, 0700, true); }
$log = tempnam($directory, 'mail-test-');
$oldLog = ini_set('error_log', $log);
$oldDisplay = ini_set('display_errors', '0');
$results = [];
ob_start();
try {
    $subject = 'Thông báo kích hoạt tài khoản';
    $text = 'Xin chào Kiên. Nội dung tiếng Việt: nghỉ phép.';
    $smtp = new TestMailSmtp();
    $transport = static function (PHPMailer $mailer) use ($smtp, $subject, $text): bool {
        mail_check($mailer->Subject === $subject && $mailer->Body === $text, 'Vietnamese subject/body preserved');
        mail_check($mailer->CharSet === 'utf-8' && $mailer->Mailer === 'smtp', 'UTF-8 SMTP transport');
        mail_check($mailer->Timeout === 3 && $mailer->getSMTPInstance()->Timelimit === 3, 'finite connection and operation timeouts');
        mail_check($mailer->SMTPDebug === 0 && !$mailer->SMTPAutoTLS && !$mailer->SMTPKeepAlive, 'debug, opportunistic TLS and keepalive disabled');
        $mailer->setSMTPInstance($smtp);
        return $mailer->send();
    };
    mail_check(mail_send('kien+tag@example.test', $subject, $text, null, $transport) === ['success' => true, 'error' => null], 'SMTP peer accepts message');
    mail_check(str_contains($smtp->message, base64_encode($text)), 'Vietnamese plain-text MIME round trip');
    preg_match('/Subject: (.+)\r\n/', $smtp->message, $matches);
    mail_check(mb_decode_mimeheader($matches[1]) === $subject, 'Vietnamese MIME subject round trip');
    mail_check(array_column($smtp->events, 0) === ['connect', 'hello', 'tls', 'hello', 'auth'], 'STARTTLS required before authentication');
    mail_check($smtp->events[0][4]['ssl'] === ['verify_peer' => true, 'verify_peer_name' => true, 'allow_self_signed' => false], 'TLS verifies certificate and hostname');
    mail_check(!$smtp->connected(), 'SMTP connection closed after send');

    putenv('SMTP_ENCRYPTION=smtps'); putenv('SMTP_PORT=465');
    $implicit = new TestMailSmtp();
    mail_check(mail_send('a@example.test', 'Subject', 'Body', null, static function ($m) use ($implicit) {
        $m->setSMTPInstance($implicit); return $m->send();
    })['success'] && $implicit->events[0][1] === 'ssl://smtp.example.test'
        && $implicit->events[0][2] === 465 && !in_array('tls', array_column($implicit->events, 0), true), 'SMTPS uses implicit TLS');
    putenv('SMTP_ENCRYPTION=tls'); putenv('SMTP_PORT=587');

    $escaped = mail_escape_html('<img src=x onerror="alert(1)"> & \'Kiên\'');
    mail_check($escaped === '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#039;Kiên&#039;', 'dynamic HTML text and attributes escaped');
    mail_check(mail_send('a@example.test', 'HTML', $text, '<p>' . $escaped . '</p>', static function ($m) use ($text, $escaped) {
        mail_check($m->AltBody === $text && $m->Body === '<p>' . $escaped . '</p>', 'HTML includes caller-provided text alternative');
        $m->preSend();
        return str_contains($m->getSentMIMEMessage(), 'multipart/alternative');
    })['success'], 'HTML multipart MIME prepared');
    foreach (['a@example.test', 'first.last+tag@sub.example.test'] as $address) {
        mail_check(mail_send($address, 'Subject', 'Body', null, static fn ($m) => true)['success'], 'valid recipient ' . $address);
    }
    $invalid = [
        ['', 'Subject', 'Body'], ['bad', 'Subject', 'Body'], ['a@', 'Subject', 'Body'],
        ['a@example.test,b@example.test', 'Subject', 'Body'], ['Name <a@example.test>', 'Subject', 'Body'],
        ["a@example.test\r\nBcc: b@example.test", 'Subject', 'Body'],
        ['a@example.test', "Hello\r\nBcc: b@example.test", 'Body'],
        ['a@example.test', "Subject\0Bcc", 'Body'], ['a@example.test', '', 'Body'],
        ['a@example.test', 'Subject', ''], ['a@example.test', "\xff", 'Body'],
        ['a@example.test', 'Subject', "\xff"],
    ];
    foreach ($invalid as $index => [$to, $title, $body]) {
        $result = mail_send($to, $title, $body, null, static function () { throw new LogicException('Must reject before transport'); });
        $results[] = $result;
        mail_check($result === ['success' => false, 'error' => 'invalid_message'], 'invalid message/header injection case ' . $index);
    }
    $invalidConfig = [
        ['SMTP_HOST', ''], ['SMTP_HOST', 'smtp.test;other.test'], ['SMTP_HOST', 'tls://smtp.test'],
        ['SMTP_PORT', '0'], ['SMTP_PORT', '65536'], ['SMTP_PORT', 'abc'],
        ['SMTP_ENCRYPTION', ''], ['SMTP_ENCRYPTION', 'none'], ['SMTP_ENCRYPTION', 'ssl'],
        ['SMTP_USERNAME', ''], ['SMTP_PASSWORD', ''], ['MAIL_FROM_ADDRESS', 'invalid'],
        ['MAIL_FROM_ADDRESS', "a@example.test\r\nBcc:x@example.test"], ['MAIL_FROM_NAME', "HR\nBcc:x"],
        ['SMTP_TIMEOUT', '0'], ['SMTP_TIMEOUT', '61'], ['SMTP_TIMEOUT', '1.5'],
    ];
    foreach ($invalidConfig as [$key, $value]) {
        putenv("$key=$value");
        $called = false;
        $result = mail_send('a@example.test', 'Subject', 'Body', null, static function () use (&$called) { $called = true; return true; });
        $results[] = $result;
        mail_check(!$called && $result === ['success' => false, 'error' => 'configuration'], 'invalid configuration ' . $key . ' rejected');
        putenv($key . '=' . $settings[$key]);
    }
    foreach (['authentication', 'connection', 'timeout', 'tls', 'recipient', 'delivery'] as $failure) {
        $peer = new TestMailSmtp($failure);
        $result = mail_send('a@example.test', 'Subject', 'private-body private-token', null, static function ($m) use ($peer) {
            $m->setSMTPInstance($peer); return $m->send();
        });
        $results[] = $result;
        mail_check($result === ['success' => false, 'error' => 'transport'] && !$peer->connected(), $failure . ' has safe failure contract and closes connection');
        mail_check(count(array_filter($peer->events, static fn ($e) => $e[0] === 'connect')) === 1, $failure . ' never retries');
        if ($failure === 'tls') { mail_check(!in_array('auth', array_column($peer->events, 0), true), 'TLS failure prevents credentials being sent'); }
    }
    foreach ([false, null, 'true'] as $value) {
        mail_check(mail_send('a@example.test', 'Subject', 'Body', null, static fn () => $value) === ['success' => false, 'error' => 'transport'], 'only strict true is delivery success');
    }
    $token = 'a+b/c?d=& #Tiếng Việt';
    $_SERVER['HTTP_HOST'] = 'attacker.test'; $_SERVER['SERVER_NAME'] = 'attacker.test';
    $activation = mail_token_url('hr_activation', $token);
    mail_check($activation === 'https://hrm.example.test/app/activate?token=' . rawurlencode($token), 'trusted subpath and RFC3986 token encoding');
    mail_check(mail_token_url('employee_password', str_repeat('a', 64)) === 'https://hrm.example.test/app/employee/password?token=' . str_repeat('a', 64), 'employee invitation/reset SPA route');
    mail_check(!str_contains($activation . $smtp->message, 'attacker.test'), 'Host header cannot change links or MIME hostname');
    foreach (['', 'http://evil.test', '//evil.test', 'https://user:pass@hrm.test', 'https://hrm.test/?next=x', 'https://hrm.test/#x', 'https://hrm.test/../evil', "https://hrm.test/\n", 'https://hrm.test/\\evil'] as $base) {
        putenv('FRONTEND_PUBLIC_URL=' . $base);
        $rejected = false;
        try { mail_token_url('hr_activation', 'private-token'); } catch (RuntimeException $e) {
            $results[] = $e->getMessage(); $rejected = true;
        }
        mail_check($rejected, 'unsafe frontend base URL rejected');
    }
    foreach (['http://localhost:5173', 'http://127.0.0.1:5173', 'https://hrm.example.test'] as $base) {
        putenv('FRONTEND_PUBLIC_URL=' . $base);
        mail_check(str_starts_with(mail_token_url('hr_activation', 'token'), $base . '/activate?'), 'approved local/HTTPS base URL');
    }
    foreach ([['unknown', 'token'], ['hr_activation', '']] as [$purpose, $value]) {
        $rejected = false;
        try { mail_token_url($purpose, $value); } catch (RuntimeException) { $rejected = true; }
        mail_check($rejected, 'unknown link purpose or empty token rejected');
    }
    $output = ob_get_contents();
    mail_check(!preg_match('/secret-password|test-user|private-body|private-token|a\+b\/c/', file_get_contents($log) . json_encode($results) . $output), 'logs, output and public results contain no credentials, bodies or tokens');
    echo "Mail: $count passed, 0 failed; no external mail sent.\n";
} finally {
    $output = ob_get_clean();
    ini_set('error_log', $oldLog); ini_set('display_errors', $oldDisplay);
    foreach ($original as $key => $value) { putenv($value === false ? $key : "$key=$value"); }
    unlink($log);
    echo $output;
}
