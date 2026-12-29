<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';
require_once __DIR__ . '/../model/employee_edit.php';

final class EmployeeEditController
{
    private const FIELDS = [
        'snapshot', 'code', 'name', 'email', 'phone', 'birthday', 'gender', 'department_id',
        'job_title', 'level', 'skills', 'contract_type', 'join_date', 'leave_days_per_year', 'status', 'resign_date',
    ];

    public function handle(array $query, bool $validateOnly): never
    {
        $method = require_method($validateOnly ? ['POST'] : ['GET', 'POST']);
        $identity = require_role('hr')['identity'];
        $id = positive_integer($query['id'] ?? null, 'id');
        if ($id > 2147483647) {
            throw new ApiException(422, 'ID nhân viên không hợp lệ.', ['id' => 'ID vượt giới hạn cho phép.']);
        }
        if (array_diff(array_keys($query), ['route', 'id']) !== []) {
            throw new ApiException(422, 'Tham số không được hỗ trợ.', ['fields' => 'Tham số không được hỗ trợ.']);
        }
        $companyId = $identity['company_id'];
        $model = new EmployeeEditModel(db());
        if ($method === 'GET') {
            json_response(true, 'Đã tải thông tin nhân viên.', $model->detail($companyId, $id));
        }

        try {
            if (!session_write_close()) {
                throw new RuntimeException('Session release not confirmed.');
            }
            [$input, $files, $length, $extension] = employee_form_body($validateOnly);
            if (array_diff(array_keys($input), self::FIELDS) !== [] || array_diff(array_keys($files), ['avatar']) !== []) {
                throw new ApiException(422, 'Biểu mẫu có trường không được phép.', ['fields' => 'Biểu mẫu có trường không được phép.']);
            }
            $snapshot = $input['snapshot'] ?? null;
            if (!is_string($snapshot) || !preg_match('/\A[a-f0-9]{64}\z/', $snapshot)) {
                throw new ApiException(422, 'Hãy tải lại thông tin nhân viên.', ['snapshot' => 'Phiên bản hồ sơ không hợp lệ.']);
            }
            $values = employee_registration_fields($input, editing: true);
            if ($validateOnly) {
                json_response(true, 'Thông tin cập nhật hợp lệ.', $model->validate($companyId, $id, $snapshot, $values, $extension));
            }
            $result = $model->update($companyId, $id, $identity['id'], $snapshot, $values, $files, $length, $input);
            json_response(true, 'Bạn đã cập nhật thành công nhân viên.', $result);
        } catch (AvatarUploadException $error) {
            employee_form_avatar_error($error);
        } catch (ApiException $error) {
            throw $error;
        } catch (Throwable) {
            error_log('Employee edit request unavailable.');
            if ($validateOnly) {
                throw new ApiException(503, 'Không thể xác nhận thông tin lúc này. Vui lòng thử lại.');
            }
            throw new ApiException(503, 'Chưa xác định được kết quả cập nhật. Hãy kiểm tra lại hồ sơ nhân viên.',
                ['reason' => 'outcome_unknown']);
        }
    }
}
