<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/employee_transaction.php';
require_once __DIR__ . '/../common/employee_password_email.php';

final class EmployeePasswordResendModel
{
    public function __construct(private PDO $db) {}

    public function resend(int $companyId, int $employeeId, int $hrId, ?string $version): array
    {
        $issueLink = function (array $employee, array $settings) use ($companyId, $employeeId, $version): array {
            if ($employee['status'] !== 1) {
                throw new ApiException(409, 'Chỉ có thể gửi email cho nhân viên đang làm.',
                    ['reason' => 'employee_inactive']);
            }
            if ($version !== null && !hash_equals(employee_password_email_version($employee), $version)) {
                throw new ApiException(409, 'Email hoặc trạng thái tài khoản đã thay đổi. Hãy kiểm tra lại hồ sơ.',
                    ['reason' => 'stale_email_action']);
            }
            $token = employee_password_token();
            // No13 consumes with a conditional UPDATE on this same employee row.
            $update = $this->db->prepare(
                'UPDATE employees SET password_token = ?, token_expired = DATE_ADD(NOW(), INTERVAL 72 HOUR)
                 WHERE company_id = ? AND id = ? AND status = 1'
            );
            $update->execute([$token, $companyId, $employeeId]);
            if ($update->rowCount() !== 1) {
                throw new RuntimeException('Employee password link write failed.');
            }
            return [$employee, ['name' => $settings['company_name'], 'code' => $settings['company_code']], $token];
        };
        $rolledBack = false;
        try {
            [$employee, $company, $token] = employee_transaction(
                $this->db, $companyId, $employeeId, $hrId, $issueLink,
                static function () use (&$rolledBack): void {
                    $rolledBack = true;
                },
            );
        } catch (Throwable $error) {
            if ($rolledBack && !($error instanceof ApiException)) {
                error_log('Employee password resend rolled back.');
                throw new ApiException(503, 'Không thể cấp liên kết gửi email. Bạn có thể thử lại.',
                    ['reason' => 'issuance_failed']);
            }
            throw $error;
        }

        $reset = (bool) $employee['has_password'];
        return [
            'id' => $employeeId,
            'email' => $employee['email'],
            'purpose' => $reset ? 'reset' : 'invite',
            'email_delivery' => send_employee_password_email($employee, $company, $token, $reset),
        ];
    }
}
