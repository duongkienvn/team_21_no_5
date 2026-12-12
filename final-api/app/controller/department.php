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

        $model = new DepartmentModel(db());
        json_response(true, 'Đã tải danh sách phòng ban.', $model->listForCompany($companyId, $pagination));
    }
}
