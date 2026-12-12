<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/department_create.php';

final class DepartmentCreateController
{
    public function managerOptions(): never
    {
        require_method(['GET']);
        $companyId = require_role('hr')['identity']['company_id'];
        $options = (new DepartmentCreateModel(db()))->managerOptions($companyId);

        json_response(true, 'Đã tải danh sách trưởng phòng.', ['items' => $options]);
    }

    public function store(): never
    {
        require_method(['POST']);
        $companyId = require_role('hr')['identity']['company_id'];
        $department = $this->validate(read_json_body());
        $id = (new DepartmentCreateModel(db()))->create($companyId, $department);

        json_response(true, 'Đã tạo phòng ban.', [
            'id' => $id,
            'code' => $department['code'],
            'name' => $department['name'],
        ], 201);
    }

    private function validate(array $input): array
    {
        $code = $input['code'] ?? '';
        $name = $input['name'] ?? '';
        $trimmedName = is_string($name) ? trim($name) : '';
        $managerId = $input['manager_id'] ?? null;
        $description = $input['description'] ?? null;
        $errors = [];

        if (!is_string($code) || !preg_match('/\A[A-Z0-9]{1,10}\z/', $code)) {
            $errors['code'] = 'Nhập mã phòng ban gồm 1–10 ký tự A–Z hoặc 0–9.';
        }
        if (preg_match('/\A\s*\z/u', $trimmedName) || mb_strlen($name, 'UTF-8') > 100) {
            $errors['name'] = 'Nhập tên phòng ban từ 1 đến 100 ký tự.';
        }
        if ($description !== null && (!is_string($description) || mb_strlen($description, 'UTF-8') > 500)) {
            $errors['description'] = 'Mô tả phải là văn bản tối đa 500 ký tự.';
        }
        if ($managerId !== null && (!is_int($managerId) || $managerId < 1)) {
            $errors['manager_id'] = 'Mã định danh trưởng phòng phải là số nguyên dương.';
        }
        foreach (array_diff(array_keys($input), ['code', 'name', 'manager_id', 'description']) as $field) {
            $errors[$field] = 'Trường này không được hỗ trợ.';
        }
        if ($errors !== []) {
            throw new ApiException(422, 'Vui lòng kiểm tra thông tin phòng ban.', $errors);
        }

        return [
            'code' => $code,
            'name' => $trimmedName,
            'manager_id' => $managerId,
            'description' => $description,
        ];
    }
}
