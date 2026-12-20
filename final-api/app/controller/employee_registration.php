<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../model/employee_registration.php';

final class EmployeeRegistrationController
{
    public function options(): never
    {
        require_method(['GET']);
        $identity = require_role('hr')['identity'];
        json_response(true, 'Đã tải biểu mẫu đăng ký nhân viên.',
            (new EmployeeRegistrationModel(db()))->options($identity['company_id']));
    }

    public function submit(bool $validateOnly): never
    {
        require_method(['POST']);
        $identity = require_role('hr')['identity'];
        try {
            if (!session_write_close()) {
                throw new RuntimeException('Session release not confirmed.');
            }
            $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
            $length = $_SERVER['CONTENT_LENGTH'] ?? null;
            if ($validateOnly && $type === 'application/json') {
                $input = read_json_body();
                $extension = avatar_upload_validate(AVATAR_UPLOAD_EMPLOYEE, [], null, $input);
            } elseif ($type === 'multipart/form-data') {
                if ((int) $length > 4 * 1024 * 1024) {
                    throw new ApiException(413, 'Biểu mẫu vượt dung lượng cho phép.');
                }
                // Check for files discarded by PHP before treating an empty multipart parse as malformed.
                $extension = avatar_upload_validate(AVATAR_UPLOAD_EMPLOYEE, $_FILES, $length, $_POST);
                if (!preg_match('/;\s*boundary=(?:"[^"\r\n]+"|[^;\s\r\n]+)/i', $_SERVER['CONTENT_TYPE'] ?? '')
                    || ($_POST === [] && $_FILES === [])) {
                    throw new ApiException(400, 'Biểu mẫu multipart không hợp lệ.');
                }
                $input = $_POST;
            } else {
                throw new ApiException(415, $validateOnly ? 'Hãy gửi JSON hoặc biểu mẫu multipart/form-data.'
                    : 'Hãy gửi biểu mẫu multipart/form-data.');
            }

            $values = employee_registration_fields($input);
            $model = new EmployeeRegistrationModel(db());
            if ($validateOnly) {
                $values = $model->validate($identity['company_id'], $values);
                json_response(true, 'Thông tin đăng ký hợp lệ.', $values + ['avatar' => $extension]);
            }
            $result = $model->create($identity['company_id'], $identity['id'], $values, $_FILES, $length, $_POST);
            $message = $result['email_delivery'] === 'sent' ? 'Bạn đã đăng ký thành công nhân viên.'
                : 'Đã tạo nhân viên nhưng chưa gửi được email mời. Hãy bấm Gửi lại email ở màn hình Sửa.';
            json_response(true, $message, $result, 201);
        } catch (AvatarUploadException $error) {
            $message = $error->reason === 'storage' ? 'Không thể lưu ảnh đại diện lúc này. Vui lòng thử lại.'
                : 'Ảnh phải là jpg, jpeg, png và không quá 2MB.';
            throw new ApiException($error->reason === 'storage' ? 503 : 422, $message, ['avatar' => $message]);
        } catch (ApiException $error) {
            throw $error;
        } catch (Throwable) {
            error_log('Employee registration request unavailable.');
            throw new ApiException(503, 'Không thể đăng ký lúc này. Vui lòng thử lại sau.',
                ['reason' => 'registration_unavailable']);
        }
    }
}
