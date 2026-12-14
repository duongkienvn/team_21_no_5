<?php
declare(strict_types=1);

// Manual opt-in only: this file is outside the public web root and never runs in CI.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../final-api/app/common/mail.php';
$recipient = getenv('MAIL_TEST_RECIPIENT');
if (!is_string($recipient) || !mail_valid_address($recipient)) {
    fwrite(STDERR, "Set MAIL_TEST_RECIPIENT to an explicitly authorized test mailbox.\n");
    exit(1);
}
try {
    // Synthetic token only, never stored; checks link shape, not activation/password workflows.
    $link = mail_token_url('hr_activation', bin2hex(random_bytes(32)));
    $text = "Xin chào! Đây là email kiểm tra SMTP của HRM.\nLiên kết kiểm tra (không kích hoạt tài khoản): $link";
    $html = '<p>Xin chào! Đây là email kiểm tra SMTP của HRM.</p><p><a href="'
        . mail_escape_html($link) . '">Liên kết kiểm tra</a> (không kích hoạt tài khoản)</p>';
    $result = mail_send($recipient, 'HRM — Kiểm tra email tiếng Việt', $text, $html);
} catch (Throwable) {
    fwrite(STDERR, "Check FRONTEND_PUBLIC_URL and local mail setup.\n");
    exit(1);
}
echo $result['success'] ? "SMTP accepted the message. Confirm receipt, Vietnamese text and link in the test inbox.\n"
    : "Mail failed: {$result['error']}. Check local configuration/provider access.\n";
exit($result['success'] ? 0 : 1);
