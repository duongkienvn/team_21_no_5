<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/department.php';

final class DepartmentController
{
    public function index(array $query): never
    {
        require_method(['GET']);
        $account = require_role('hr');
        $companyId = $account['identity']['company_id'];

        $pagination = pagination_params($query + ['per_page' => 10]);
        if (!in_array($pagination['per_page'], [10, 20], true)) {
            throw new ApiException(422, 'Invalid pagination parameters.', [
                'per_page' => 'Must be 10 or 20.',
            ]);
        }

        $keyword = $this->trimmedText(search_keyword($query)) ?? '';
        $model = new DepartmentModel(db());
        json_response(true, 'Đã tải danh sách phòng ban.', $model->listForCompany($companyId, $pagination, $keyword));
    }

    public function handle(array $query): never
    {
        $method = require_method(['GET', 'PUT', 'DELETE']);
        $companyId = require_role('hr')['identity']['company_id'];
        $id = positive_integer($query['id'] ?? null, 'id');
        $model = new DepartmentModel(db());

        if ($method === 'GET') {
            json_response(true, 'Đã tải thông tin phòng ban.', $model->detail($companyId, $id));
        }
        if ($method === 'PUT') {
            $department = $this->validate(read_json_body());
            json_response(true, 'Đã lưu phòng ban.', $model->update($companyId, $id, $department));
        }
        $model->delete($companyId, $id);
        json_response(true, 'Đã xóa phòng ban.', ['id' => $id]);
    }

    public function managerOptions(): never
    {
        require_method(['GET']);
        $companyId = require_role('hr')['identity']['company_id'];
        $options = (new DepartmentModel(db()))->managerOptions($companyId);

        json_response(true, 'Đã tải danh sách trưởng phòng.', ['items' => $options]);
    }

    public function store(): never
    {
        require_method(['POST']);
        $companyId = require_role('hr')['identity']['company_id'];
        $department = $this->validate(read_json_body());
        $id = (new DepartmentModel(db()))->create($companyId, $department);

        json_response(true, 'Đã tạo phòng ban.', [
            'id' => $id,
            'code' => $department['code'],
            'name' => $department['name'],
        ], 201);
    }

    private function validate(array $input): array
    {
        $code = $this->trimmedText($input['code'] ?? '');
        $name = $this->trimmedText($input['name'] ?? '');
        $description = isset($input['description']) ? $this->trimmedText($input['description']) : null;
        $managerId = $input['manager_id'] ?? null;
        $errors = [];

        if ($code === null) {
            $errors['code'] = 'Mã phòng ban phải là văn bản.';
        } elseif ($code === '') {
            $errors['code'] = 'Hãy nhập mã phòng ban.';
        } elseif (mb_strlen($code, 'UTF-8') > 10) {
            $errors['code'] = 'Không nhập quá 10 ký tự.';
        } elseif (!preg_match('/\A[A-Z0-9]+\z/D', $code)) {
            $errors['code'] = 'Mã chỉ gồm chữ in hoa và số.';
        }
        if ($name === null) {
            $errors['name'] = 'Tên phòng ban phải là văn bản.';
        } elseif ($name === '') {
            $errors['name'] = 'Hãy nhập tên phòng ban.';
        } elseif (mb_strlen($name, 'UTF-8') > 100) {
            $errors['name'] = 'Không nhập quá 100 ký tự.';
        }
        if (isset($input['description']) && $description === null) {
            $errors['description'] = 'Mô tả phải là văn bản.';
        } elseif ($description !== null && mb_strlen($description, 'UTF-8') > 500) {
            $errors['description'] = 'Không nhập quá 500 ký tự.';
        }
        if ($managerId !== null && (!is_int($managerId) || $managerId < 1)) {
            $errors['manager_id'] = 'Trưởng phòng không hợp lệ.';
        }
        foreach (array_diff(array_keys($input), ['code', 'name', 'manager_id', 'description']) as $field) {
            $errors[$field] = 'Trường này không được hỗ trợ.';
        }
        if ($errors !== []) {
            throw new ApiException(422, 'Vui lòng kiểm tra thông tin phòng ban.', $errors);
        }

        return ['code' => $code, 'name' => $name, 'manager_id' => $managerId, 'description' => $description];
    }

    private function trimmedText(mixed $value): ?string
    {
        if (!is_string($value) || !mb_check_encoding($value, 'UTF-8')) { return null; }
        // Match ECMAScript String.trim(), including NBSP and BOM, before measuring code points.
        $space = '[\x{0009}-\x{000D}\x{0020}\x{00A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]';
        return preg_replace('/\A' . $space . '+|' . $space . '+\z/u', '', $value);
    }
}
