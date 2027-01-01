<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../common/employee_registration.php';
require_once __DIR__ . '/../model/employee_profile.php';

final class EmployeeProfileController
{
    public function handle(bool $update): never
    {
        require_method($update ? ['POST'] : ['GET']);
        $identity = require_role('employee')['identity'];
        if (array_diff(array_keys($_GET), ['route']) !== []) {
            throw new ApiException(422, 'Tham số không được hỗ trợ.', ['fields' => 'Tham số không được hỗ trợ.']);
        }
        $model = new EmployeeProfileModel(db());
        $cid = $identity['company_id'];
        $eid = $identity['id'];
        $cleanup = 'none';
        try {
            if ($update) {
                [$input, $files, $length] = employee_form_body(false);
                if (array_diff(array_keys($input), ['phone']) !== [] || array_diff(array_keys($files), ['avatar']) !== []) {
                    throw new ApiException(422, 'Biểu mẫu có trường không được phép.', ['fields' => 'Biểu mẫu có trường không được phép.']);
                }
                $phone = $input['phone'] ?? null;
                $phone = is_string($phone) && preg_match('/\p{Cc}/u', $phone) === 0
                    ? preg_replace('/\A\s+|\s+\z/u', '', $phone) : null;
                if ($phone === null || ($phone !== '' && !preg_match('/\A0[0-9]{9,10}\z/', $phone))) {
                    throw new ApiException(422, 'Hãy kiểm tra thông tin.', ['phone' => 'Số điện thoại không hợp lệ.']);
                }
                [$profile, $cleanup] = $model->update($cid, $eid, $phone === '' ? null : $phone, $files, $length, $input);
            } else {
                $profile = $model->detail($cid, $eid);
            }

            // Keep the native session lock through refresh and preserve the existing identity shape.
            $identity['name'] = $profile['name'];
            $identity['code'] = $profile['code'];
            $_SESSION['employee'] = $identity;
            $data = auth_payload(['identity' => $identity, 'company' => $profile['company'], 'avatar' => $profile['avatar']])
                + ['profile' => $profile];
            if ($update) {
                $data += ['avatar_cleanup' => $cleanup,
                    'warning' => $cleanup === 'pending' ? 'Đã lưu hồ sơ; ảnh cũ đang chờ dọn dẹp.' : null];
            }
            if (!session_write_close()) {
                throw new RuntimeException('Session refresh unconfirmed.');
            }
        } catch (AvatarUploadException $error) {
            employee_form_avatar_error($error);
        } catch (ApiException $error) {
            if (($error->errors['auth'] ?? null) === 'invalid_session') {
                auth_invalid_session();
            }
            throw $error;
        } catch (Throwable) {
            error_log('Employee profile response unavailable.');
            if (!$update) {
                throw new ApiException(503, 'Chưa thể tải hồ sơ. Vui lòng thử lại.');
            }
            throw new ApiException(503, 'Chưa xác định được kết quả cập nhật. Hãy tải lại hồ sơ trước khi thử lại.',
                ['reason' => 'outcome_unknown']);
        }
        json_response(true, $update ? 'Đã cập nhật hồ sơ.' : 'Đã tải hồ sơ.', $data);
    }
}
