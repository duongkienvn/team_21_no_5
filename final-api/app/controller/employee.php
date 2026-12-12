<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/employee.php';

final class EmployeeController
{
    private const PAGE_SIZE = 20;

    public function index(array $query): never
    {
        require_method(['GET']);
        $account = require_role('hr');
        $companyId = $account['identity']['company_id'];

        if (array_key_exists('per_page', $query)
            && positive_integer($query['per_page'], 'per_page') !== self::PAGE_SIZE) {
            throw new ApiException(422, 'Vui lòng kiểm tra số dòng mỗi trang.', [
                'per_page' => 'Danh sách nhân viên có 20 dòng mỗi trang.',
            ]);
        }
        $pagination = pagination_params(['page' => $query['page'] ?? 1, 'per_page' => self::PAGE_SIZE]);

        $model = new EmployeeModel(db());
        json_response(true, 'Đã tải danh sách nhân viên.', $model->listActive($companyId, $pagination));
    }
}
