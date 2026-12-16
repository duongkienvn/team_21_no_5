<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../model/hr_registration.php';

final class HrRegistrationController
{
    public function __construct(private ?HrRegistrationModel $model = null) {}

    public function handle(bool $validateOnly = false): never
    {
        header('Referrer-Policy: no-referrer');
        $method = require_method($validateOnly ? ['POST'] : ['GET', 'POST']);
        try {
            if ($method === 'POST') { auth_require_csrf(); }
            $account = auth_current();
            if ($account !== null) {
                $role = $account['identity']['role'];
                throw new ApiException(403, 'Bạn đã đăng nhập. Vui lòng trở về không gian làm việc của mình.',
                    ['auth' => 'authenticated', 'redirect' => '/' . $role . '/home']);
            }
            if ($method === 'GET') { json_response(true, 'Phiên bảo mật đã sẵn sàng.', ['csrf_token' => auth_csrf_token()]); }
            if (!session_write_close()) { throw new RuntimeException('Session release not confirmed.'); }
            $input = $this->input();
            $values = hr_registration_validate($input);
            $length = $_SERVER['CONTENT_LENGTH'] ?? null;
            $extension = avatar_upload_validate(AVATAR_UPLOAD_HR, $_FILES, $length, $_POST);
            $model = $this->model ?? new HrRegistrationModel(db());
            if ($validateOnly) {
                $model->validateAvailability($values);
                unset($values['password']);
                $values['avatar'] = $extension;
                json_response(true, 'Thông tin đăng ký hợp lệ.', $values);
            }
            $result = $model->register($values, $_FILES, $length, $_POST);
            json_response(true, 'Đăng ký thành công. Email kích hoạt đã được gửi tới ' . $result['email'] . '. Vui lòng bấm vào liên kết trong email trong vòng 24 giờ.', $result, 201);
        } catch (AvatarUploadException $error) {
            $message = match ($error->reason) {
                'size' => 'Avatar không vượt quá 2MB.',
                'format' => 'Avatar phải là ảnh jpg, jpeg, png hoặc gif.',
                'storage' => 'Không thể lưu ảnh đại diện lúc này. Vui lòng thử lại.',
                default => 'Tệp ảnh đại diện không hợp lệ. Vui lòng chọn lại.',
            };
            throw new ApiException($error->reason === 'storage' ? 503 : 422, $message, ['avatar' => $message]);
        } catch (ApiException $error) { throw $error; }
        catch (Throwable) {
            error_log('HR registration request unavailable.');
            throw new ApiException(503, 'Không thể đăng ký lúc này. Vui lòng thử lại sau.', ['reason' => 'registration_unavailable']);
        }
    }

    private function input(): array
    {
        $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
        if ($type === 'application/json') { return read_json_body(); }
        if ($type !== 'multipart/form-data') { throw new ApiException(415, 'Hãy gửi JSON hoặc biểu mẫu multipart/form-data.'); }
        if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 4 * 1024 * 1024) { throw new ApiException(413, 'Biểu mẫu vượt dung lượng cho phép.'); }
        // Ask the shared helper about discarded oversized bodies before treating an empty parse as malformed.
        avatar_upload_validate(AVATAR_UPLOAD_HR, $_FILES, $_SERVER['CONTENT_LENGTH'] ?? null, $_POST);
        if (!preg_match('/;\s*boundary=(?:"[^"\r\n]+"|[^;\s\r\n]+)/i', $_SERVER['CONTENT_TYPE'] ?? '') || ($_POST === [] && $_FILES === [])) {
            throw new ApiException(400, 'Biểu mẫu multipart không hợp lệ.');
        }
        return $_POST;
    }
}
