<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../model/hr_profile.php';

final class HrProfileController
{
    public function handle(bool $update): never
    {
        require_method($update ? ['POST'] : ['GET']);
        $account = require_role('hr');
        if (array_diff(array_keys($_GET), ['route']) !== []) {
            throw new ApiException(422, 'Tham số không được hỗ trợ.', ['fields' => 'Tham số không được hỗ trợ.']);
        }
        if (!$update) { json_response(true, 'Đã tải hồ sơ.', auth_payload($account)); }
        try {
            $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
            $length = $_SERVER['CONTENT_LENGTH'] ?? null;
            if ($type === 'application/json') {
                $input = read_json_body();
            } elseif ($type === 'multipart/form-data') {
                avatar_upload_validate(AVATAR_UPLOAD_HR, $_FILES, $length, $_POST);
                if (!preg_match('/;\s*boundary=(?:"[^"\r\n]+"|[^;\s\r\n]+)/i', $_SERVER['CONTENT_TYPE'] ?? '')
                    || ($_POST === [] && $_FILES === [])) {
                    throw new ApiException(400, 'Biểu mẫu multipart không hợp lệ.');
                }
                $input = $_POST;
            } else {
                throw new ApiException(415, 'Hãy gửi JSON hoặc biểu mẫu multipart/form-data.');
            }
            if (array_diff(array_keys($input), ['name']) !== [] || array_diff(array_keys($_FILES), ['avatar']) !== []) {
                throw new ApiException(422, 'Biểu mẫu có trường không được phép.', ['fields' => 'Biểu mẫu có trường không được phép.']);
            }
            $name = hr_profile_name($input['name'] ?? null);
            avatar_upload_validate(AVATAR_UPLOAD_HR, $_FILES, $length, $input);
            // Keep the native session lock through refresh; logout cannot race and resurrect stale identity.
            $cleanup = (new HrProfileModel(db()))->update($account['identity'], $name, $_FILES, $length, $input);
            $current = auth_current();
            if ($current === null) { auth_invalid_session(); }
            $data = auth_payload($current) + ['avatar_cleanup' => $cleanup,
                'warning' => $cleanup === 'pending' ? 'Đã lưu hồ sơ; ảnh cũ đang chờ dọn dẹp.' : null];
            if (!session_write_close()) { throw new RuntimeException('Session refresh unconfirmed.'); }
            json_response(true, 'Đã cập nhật hồ sơ.', $data);
        } catch (AvatarUploadException $error) {
            $message = match ($error->reason) {
                'size' => 'Avatar không vượt quá 2MB.',
                'format' => 'Avatar phải là ảnh jpg, jpeg, png hoặc gif.',
                'storage' => 'Không thể lưu ảnh đại diện lúc này. Vui lòng thử lại.',
                default => 'Tệp ảnh đại diện không hợp lệ. Vui lòng chọn lại.',
            };
            throw new ApiException($error->reason === 'storage' ? 503 : 422, $message, ['avatar' => $message]);
        } catch (ApiException $error) {
            if (($error->errors['auth'] ?? null) === 'invalid_session') { auth_invalid_session(); }
            throw $error;
        } catch (Throwable) {
            error_log('HR profile response unavailable.');
            throw new ApiException(503, 'Chưa xác định được kết quả cập nhật. Hãy tải lại hồ sơ trước khi thử lại.',
                ['reason' => 'outcome_unknown']);
        }
    }
}
