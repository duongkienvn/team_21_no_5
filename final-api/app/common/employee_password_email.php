<?php
declare(strict_types=1);

require_once __DIR__ . '/mail.php';

function employee_password_token(): string
{
    return bin2hex(random_bytes(32));
}

/** A precondition for the dialog. Generation changes alone do not change its recipient or purpose. */
function employee_password_email_version(array $employee): string
{
    return hash('sha256', json_encode([
        (int) $employee['id'], $employee['email'], (int) $employee['status'], (bool) $employee['has_password'],
    ], JSON_THROW_ON_ERROR));
}

/** @return 'sent'|'failed'|'unknown' */
function send_employee_password_email(
    array $employee, array $company, #[SensitiveParameter] string $token, bool $reset = false
): string {
    try {
        $url = mail_token_url('employee_password', $token);
        $action = $reset ? 'Đặt lại mật khẩu' : 'Đặt mật khẩu';
        $subject = $reset ? 'Đặt lại mật khẩu tài khoản nhân viên' : 'Mời bạn đặt mật khẩu tài khoản nhân viên';
        $content = [
            'Xin chào ' . $employee['name'] . ',',
            'Công ty: ' . $company['name'],
            'Mã công ty: ' . $company['code'],
            'Email đăng nhập: ' . $employee['email'],
        ];
        if ($reset) {
            $content[] = 'Bộ phận nhân sự đã yêu cầu gửi liên kết đặt lại mật khẩu cho tài khoản của bạn.';
            $content[] = 'Mật khẩu hiện tại vẫn dùng được cho đến khi bạn lưu mật khẩu mới.';
        }
        $content[] = 'Liên kết ' . mb_strtolower($action, 'UTF-8') . ' có hiệu lực 72 giờ và dùng được một lần.';
        $html = '<p>' . implode('</p><p>', array_map('mail_escape_html', $content))
            . '</p><p><a href="' . mail_escape_html($url) . '">' . $action . '</a></p>';
        $mail = mail_send($employee['email'], '[Quản lý nhân sự (HRM)] ' . $subject,
            implode("\n", [...$content, $url]), $html, reportUncertainDelivery: true);
        return $mail['success'] ? 'sent' : ($mail['error'] === 'delivery_unknown' ? 'unknown' : 'failed');
    } catch (Throwable) {
        error_log('Employee password email unavailable.');
        return 'failed';
    }
}
