<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../model/hr_activation.php';

final class HrActivationController
{
    public const SUCCESS = 'Kích hoạt tài khoản thành công. Bạn có thể đăng nhập.';
    public const INVALID = 'Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.';
    public const EXPIRED = 'Liên kết kích hoạt đã hết hạn. Vui lòng đăng ký lại.';

    public function handle(): never
    {
        header('Referrer-Policy: no-referrer');
        header('Cache-Control: no-store');
        $method = require_method(['GET', 'POST']);
        if ($method === 'GET') {
            // Public CSRF bootstrap intentionally does not revalidate, replace or destroy a role context.
            json_response(true, 'Phiên bảo mật đã sẵn sàng.', ['csrf_token' => auth_csrf_token()]);
        }
        $input = read_json_body();
        auth_require_csrf();
        session_write_close();
        $token = $input['token'] ?? null;
        if (!is_string($token) || !preg_match('/\A[a-f0-9]{64}\z/D', $token)) { $this->invalid(); }
        try {
            $outcome = (new HrActivationModel(db()))->activate($token);
        } catch (Throwable) {
            // Bound tokens can occur in SQL exception traces; never log the exception or its context.
            error_log('HR activation service unavailable.');
            throw new ApiException(503, 'Không thể kích hoạt lúc này. Vui lòng thử lại.', ['activation' => 'unavailable']);
        }
        if ($outcome === 'expired') { throw new ApiException(410, self::EXPIRED, ['link' => 'expired']); }
        if ($outcome !== 'success') { $this->invalid(); }
        json_response(true, self::SUCCESS, ['activated' => true]);
    }

    private function invalid(): never
    {
        throw new ApiException(404, self::INVALID, ['link' => 'invalid']);
    }
}
