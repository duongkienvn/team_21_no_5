<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/admin_company_account.php';

final class AdminCompanyAccountController
{
    public function index(array $query): never
    {
        require_method(['GET']);
        try {
            require_role('admin'); // Deliberately cross-company, restricted to HR account metadata.
            $pagination = pagination_params($query + ['per_page' => 10]);
            if (!in_array($pagination['per_page'], [10, 20], true)) {
                throw new ApiException(422, 'Vui lòng kiểm tra số dòng mỗi trang.', ['per_page' => 'Chỉ chấp nhận 10 hoặc 20.']);
            }
            $status = $query['status'] ?? '';
            if (!is_string($status) || !in_array($status, ['', '0', '1', '2'], true)) {
                throw new ApiException(422, 'Vui lòng kiểm tra trạng thái.', ['status' => 'Trạng thái phải là 0, 1, 2 hoặc để trống.']);
            }
            $reset = $query['reset_requested'] ?? '0';
            if (!is_string($reset) || !in_array($reset, ['0', '1'], true)) {
                throw new ApiException(422, 'Vui lòng kiểm tra yêu cầu reset.', ['reset_requested' => 'Chỉ chấp nhận 0 hoặc 1.']);
            }
            $keyword = search_keyword($query);
            if (str_contains($query['q'] ?? '', "\0")) {
                throw new ApiException(422, 'Vui lòng kiểm tra từ khóa.', ['q' => 'Từ khóa không hợp lệ.']);
            }
            $model = new AdminCompanyAccountModel(db());
            json_response(true, 'Đã tải danh sách tài khoản công ty.', $model->search(
                $status === '' ? null : (int) $status, $keyword, $reset === '1', $pagination
            ));
        } catch (PDOException) {
            error_log('Admin company-account list unavailable.');
            throw new ApiException(503, 'Không thể tải danh sách lúc này. Vui lòng thử lại.');
        }
    }
}
