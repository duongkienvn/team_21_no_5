<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/employee.php';
require_once __DIR__ . '/../common/upload.php';

final class EmployeeController
{
    public function delete(array $query): never
    {
        require_method(['DELETE']);
        $identity = require_role('hr')['identity'];
        $id = positive_integer($query['id'] ?? null, 'id');
        if ($id > 2147483647) {
            throw new ApiException(422, 'ID nhân viên không hợp lệ.', ['id' => 'ID vượt giới hạn cho phép.']);
        }
        $connection = db();
        $avatar = (new EmployeeModel($connection))->delete($identity['company_id'], $id, $identity['id']);
        $cleanup = avatar_upload_cleanup_replaced($connection, AVATAR_UPLOAD_EMPLOYEE, $avatar);
        json_response(true, 'Đã xóa nhân viên.', ['id' => $id, 'deleted' => true, 'avatar_cleanup' => $cleanup]);
    }

    public function index(array $query): never
    {
        require_method(['GET']);
        $account = require_role('hr');
        $companyId = $account['identity']['company_id'];

        $perPage = positive_integer($query['per_page'] ?? 10, 'per_page');
        if (!in_array($perPage, [10, 20], true)) {
            $this->invalidFilter('per_page', 'Chỉ được chọn 10 hoặc 20 dòng mỗi trang.');
        }
        $pagination = pagination_params(['page' => $query['page'] ?? 1, 'per_page' => $perPage]);

        $keyword = search_keyword($query);
        if (str_contains($query['q'] ?? '', "\0")) {
            $this->invalidFilter('q', 'Từ khóa không hợp lệ.');
        }
        $department = $query['department'] ?? '';
        $departmentId = $department === '' ? null : positive_integer($department, 'department');
        $jobTitle = $query['job_title'] ?? '';
        if ($jobTitle !== '' && !enum_has(EMPLOYEE_JOB_TITLES, $jobTitle)) {
            $this->invalidFilter('job_title', 'Chức danh không hợp lệ.');
        }
        $skills = $this->selectedCodes($query['skill'] ?? '', 'skill');
        $statuses = $this->selectedCodes($query['status'] ?? '1', 'status');
        foreach ($statuses as $status) {
            if (!enum_has(EMPLOYEE_STATUSES, $status)) {
                $this->invalidFilter('status', 'Trạng thái không hợp lệ.');
            }
        }
        $model = new EmployeeModel(db());
        if ($departmentId !== null && ($departmentId > 2147483647 || !$model->hasDepartment($companyId, $departmentId))) {
            $this->invalidFilter('department', 'Phòng ban không hợp lệ.');
        }
        if ($skills !== [] && array_diff($skills, array_column($model->skillOptions(), 'value')) !== []) {
            $this->invalidFilter('skill', 'Kỹ năng không hợp lệ.');
        }

        json_response(true, 'Đã tải danh sách nhân viên.', $model->listForCompany($companyId, $pagination, [
            'keyword' => $keyword,
            'department' => $departmentId,
            'job_title' => $jobTitle === '' ? null : (int) $jobTitle,
            'skill' => $skills,
            'status' => array_map('intval', $statuses),
        ]));
    }

    public function filterOptions(): never
    {
        require_method(['GET']);
        $account = require_role('hr');
        $model = new EmployeeModel(db());
        json_response(true, 'Đã tải bộ lọc nhân viên.', [
            'departments' => $model->departmentOptions($account['identity']['company_id']),
            'job_titles' => enum_options(EMPLOYEE_JOB_TITLES),
            'skills' => $model->skillOptions(),
            'statuses' => enum_options(EMPLOYEE_STATUSES),
        ]);
    }

    private function selectedCodes(mixed $value, string $field): array
    {
        if ($value === '') {
            return [];
        }
        if (!is_string($value) || strlen($value) > 8192 || !mb_check_encoding($value, 'UTF-8')) {
            $this->invalidFilter($field, 'Danh sách mã không hợp lệ.');
        }
        $codes = explode(',', $value);
        foreach ($codes as $code) {
            if ($code === '' || mb_strlen($code, 'UTF-8') > 20) {
                $this->invalidFilter($field, 'Danh sách mã không hợp lệ.');
            }
        }
        return array_values(array_unique($codes));
    }

    private function invalidFilter(string $field, string $message): never
    {
        throw new ApiException(422, 'Vui lòng kiểm tra bộ lọc nhân viên.', [$field => $message]);
    }
}
