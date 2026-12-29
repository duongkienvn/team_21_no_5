<?php
declare(strict_types=1);

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\SMTP;

require_once __DIR__ . '/config.php';

/** A single SMTP attempt. Test transports receive the prepared PHPMailer and return bool.
 * @return array{success: bool, error: ?string} Safe to inspect; never contains provider details.
 */
function mail_send(
    string $recipient,
    string $subject,
    #[SensitiveParameter] string $text,
    #[SensitiveParameter] ?string $html = null,
    ?callable $transport = null,
    bool $reportUncertainDelivery = false
): array {
    $failure = static function (string $code): array {
        error_log('Mail delivery failed: ' . $code);
        return ['success' => false, 'error' => $code];
    };
    if (!mail_valid_address($recipient) || !mail_valid_header($subject) || trim($subject) === ''
        || trim($text) === '' || preg_match('//u', $text) !== 1
        || ($html !== null && (trim($html) === '' || preg_match('//u', $html) !== 1))) {
        return $failure('invalid_message');
    }

    // Lazy loading/configuration keeps unrelated API routes independent of SMTP setup.
    try {
        $autoload = __DIR__ . '/../../vendor/autoload.php';
        if (!is_file($autoload)) {
            return $failure('configuration');
        }
        require_once $autoload;
        $settings = mail_settings();
        $mailer = new PHPMailer(true);
        $mailer->isSMTP();
        $mailer->Host = $settings['host'];
        $mailer->Port = $settings['port'];
        $mailer->SMTPAuth = true;
        $mailer->Username = $settings['username'];
        $mailer->Password = $settings['password'];
        $mailer->SMTPSecure = $settings['encryption'] === 'tls' ? PHPMailer::ENCRYPTION_STARTTLS : PHPMailer::ENCRYPTION_SMTPS;
        $mailer->SMTPAutoTLS = false; // Explicit TLS is mandatory; never opportunistic/plaintext.
        $mailer->SMTPDebug = SMTP::DEBUG_OFF;
        $mailer->SMTPKeepAlive = false;
        $mailer->Timeout = $settings['timeout'];
        $smtp = new class extends SMTP {
            public bool $deliveryUncertain = false;

            protected function sendCommand($command, $commandstring, $expect)
            {
                if ($command !== 'DATA END') {
                    return parent::sendCommand($command, $commandstring, $expect);
                }
                // Once the end of DATA is written, a lost final reply can mean the peer queued it.
                $this->deliveryUncertain = true;
                $accepted = parent::sendCommand($command, $commandstring, $expect);
                $replyCode = (int) ($this->getError()['smtp_code'] ?? 0);
                $this->deliveryUncertain = !$accepted && ($replyCode < 400 || $replyCode >= 600);
                return $accepted;
            }
        };
        $smtp->Timeout = $settings['timeout'];
        $smtp->Timelimit = $settings['timeout'];
        $mailer->setSMTPInstance($smtp);
        $mailer->SMTPOptions = ['ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'allow_self_signed' => false,
        ]];
        // No request-derived hostname in EHLO, Message-ID or other headers.
        $mailer->Hostname = 'hrm.local';
        $mailer->Helo = 'hrm.local';
        $mailer->CharSet = PHPMailer::CHARSET_UTF8;
        $mailer->Encoding = PHPMailer::ENCODING_BASE64;
        $mailer->setFrom($settings['from'], $settings['name']);
        $mailer->addAddress($recipient);
        $mailer->Subject = $subject;
        $mailer->isHTML($html !== null);
        $mailer->Body = $html ?? $text;
        $mailer->AltBody = $html !== null ? $text : '';
    } catch (Throwable) {
        return $failure('configuration');
    }

    try {
        $sent = $transport === null ? $mailer->send() : $transport($mailer);
        if ($sent === true) {
            return ['success' => true, 'error' => null];
        }
    } catch (Throwable) {
        // Do not log ErrorInfo/exception/SMTP dialogue: they may contain passwords or tokens.
    } finally {
        try { $mailer->smtpClose(); } catch (Throwable) { /* Preserve the safe result on disconnect failure. */ }
    }
    return $failure($reportUncertainDelivery && $smtp->deliveryUncertain ? 'delivery_unknown' : 'transport');
}

function mail_valid_header(string $value): bool
{
    return preg_match('/[\x00-\x1f\x7f]/', $value) === 0 && preg_match('//u', $value) === 1;
}

function mail_valid_address(string $address): bool
{
    return mail_valid_header($address) && filter_var($address, FILTER_VALIDATE_EMAIL) !== false;
}

/** Internal configuration boundary; never serialize the returned credentials. */
function mail_settings(): array
{
    $host = config('SMTP_HOST', '');
    $port = filter_var(config('SMTP_PORT', 587), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]]);
    $timeout = filter_var(config('SMTP_TIMEOUT', 10), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 60]]);
    $encryption = config('SMTP_ENCRYPTION', 'tls');
    $username = config('SMTP_USERNAME', '');
    $password = config('SMTP_PASSWORD', '');
    $from = config('MAIL_FROM_ADDRESS', '');
    $name = config('MAIL_FROM_NAME', 'HRM');
    if (!is_string($host) || $host === ''
        || (!filter_var($host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) && !filter_var($host, FILTER_VALIDATE_IP))
        || $port === false || $timeout === false || !in_array($encryption, ['tls', 'smtps'], true)
        || !is_string($username) || trim($username) === '' || !mail_valid_header($username)
        || !is_string($password) || $password === '' || preg_match('/[\r\n\x00]/', $password)
        || !is_string($from) || !mail_valid_address($from) || !is_string($name) || !mail_valid_header($name)) {
        throw new RuntimeException('Invalid mail configuration.');
    }
    return [
        'host' => filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) ? '[' . $host . ']' : $host,
        'port' => $port, 'timeout' => $timeout, 'encryption' => $encryption,
        'username' => $username, 'password' => $password, 'from' => $from, 'name' => $name,
    ];
}

/** Escape each dynamic value before inserting it into caller-owned HTML templates. */
function mail_escape_html(#[SensitiveParameter] string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** SPA link contract; token lifecycle/validation belongs to the business feature. */
function mail_token_url(string $purpose, #[SensitiveParameter] string $token): string
{
    $routes = ['hr_activation' => '/activate', 'employee_password' => '/employee/password'];
    if (!isset($routes[$purpose]) || $token === '') {
        throw new RuntimeException('Invalid mail link configuration or input.');
    }
    return mail_frontend_base() . $routes[$purpose] . '?' . http_build_query(['token' => $token], '', '&', PHP_QUERY_RFC3986);
}

function mail_frontend_base(): string
{
    $base = config('FRONTEND_PUBLIC_URL', '');
    $parts = is_string($base) ? parse_url($base) : false;
    if (!is_string($base) || !filter_var($base, FILTER_VALIDATE_URL)
        || preg_match('/[\x00-\x20\x7f\\\\]/', $base) || $parts === false
        || !isset($parts['scheme'], $parts['host'])
        || isset($parts['user']) || isset($parts['pass'])
        || isset($parts['query']) || isset($parts['fragment'])
        || (isset($parts['port']) && $parts['port'] < 1)
        || !in_array($parts['scheme'], ['https', 'http'], true)
        || ($parts['scheme'] === 'http' && !in_array($parts['host'], ['localhost', '127.0.0.1', '[::1]'], true))
        || !preg_match('#^(/[a-zA-Z0-9_~-]+)*/?$#', $parts['path'] ?? '')) {
        throw new RuntimeException('Invalid mail link configuration or input.');
    }
    return rtrim($base, '/');
}
