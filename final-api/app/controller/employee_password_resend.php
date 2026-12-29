<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../model/employee_password_resend.php';

final class EmployeePasswordResendController
{
    public function handle(array $query): never
    {
        require_method(['POST']);
        $hr = require_role('hr')['identity'];
        $id = positive_integer($query['id'] ?? null, 'id');
        if ($id > 2147483647) {
            throw new ApiException(422, 'ID nhân viên không hợp lệ.', ['id' => 'ID vượt giới hạn cho phép.']);
        }
        $body = trim($_SERVER['CONTENT_TYPE'] ?? '') !== '' || file_get_contents('php://input', false, null, 0, 1) !== ''
            ? read_json_body() : [];
        if (array_diff(array_keys($query), ['route', 'id']) !== [] || array_diff(array_keys($body), ['version']) !== []) {
            throw new ApiException(422, 'Tham số không được hỗ trợ.', ['reason' => 'unexpected_field']);
        }
        $version = $body['version'] ?? null;
        if (array_key_exists('version', $body) && (!is_string($version) || !preg_match('/\A[a-f0-9]{64}\z/', $version))) {
            throw new ApiException(422, 'Phiên bản thông tin gửi email không hợp lệ.');
        }
        try {
            if (!session_write_close()) {
                throw new RuntimeException('Session release not confirmed.');
            }
            $result = (new EmployeePasswordResendModel(db()))->resend($hr['company_id'], $id, $hr['id'], $version);
        } catch (ApiException $error) {
            throw $error;
        } catch (Throwable) {
            error_log('Employee password resend outcome unavailable.');
            throw new ApiException(503, 'Chưa xác định được kết quả yêu cầu. Hãy kiểm tra email và dùng liên kết mới nhất.',
                ['reason' => 'outcome_unknown']);
        }
        $message = match ($result['email_delivery']) {
            'sent' => 'Đã gửi email tới ' . $result['email'] . '. Hãy dùng liên kết mới nhất.',
            'failed' => 'Không gửi được email. Liên kết cũ đã mất hiệu lực. Bạn có thể gửi lại.',
            'unknown' => 'Chưa xác định máy chủ thư đã nhận email hay chưa. Liên kết cũ đã mất hiệu lực. Hãy kiểm tra email và dùng liên kết mới nhất.',
        };
        json_response(true, $message, $result);
    }
}
