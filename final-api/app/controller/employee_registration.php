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
            [$input, $files, $length, $extension] = employee_form_body($validateOnly);

            $values = employee_registration_fields($input);
            $model = new EmployeeRegistrationModel(db());
            if ($validateOnly) {
                $values = $model->validate($identity['company_id'], $values);
                json_response(true, 'Thông tin đăng ký hợp lệ.', $values + ['avatar' => $extension]);
            }
            $result = $model->create($identity['company_id'], $identity['id'], $values, $files, $length, $input);
            $message = $result['email_delivery'] === 'sent' ? 'Bạn đã đăng ký thành công nhân viên.'
                : 'Đã tạo nhân viên nhưng chưa gửi được email mời. Hãy bấm Gửi lại email ở màn hình Sửa.';
            json_response(true, $message, $result, 201);
        } catch (AvatarUploadException $error) {
            employee_form_avatar_error($error);
        } catch (ApiException $error) {
            throw $error;
        } catch (Throwable) {
            error_log('Employee registration request unavailable.');
            throw new ApiException(503, 'Không thể đăng ký lúc này. Vui lòng thử lại sau.',
                ['reason' => 'registration_unavailable']);
        }
    }
}
