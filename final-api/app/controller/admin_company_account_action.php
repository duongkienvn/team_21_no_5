<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/admin_company_account_action.php';
require_once __DIR__ . '/../common/company_avatar_cleanup.php';

final class AdminCompanyAccountActionController
{
    public function handle(string $action): never
    {
        require_method([$action === 'delete' ? 'DELETE' : 'POST']);
        try {
            require_role('admin'); // Includes live account revalidation and CSRF for every mutation.
            $input = read_json_body();
            $id = positive_integer($input['id'] ?? null, 'id');
            if ($id > 2147483647) { throw new ApiException(422, 'ID tài khoản không hợp lệ.', ['id' => 'ID vượt giới hạn cho phép.']); }
            $model = new AdminCompanyAccountActionModel(db());
            if ($action === 'delete') {
                $avatar = $model->delete($id);
                $cleanup = company_avatar_cleanup(db(), $avatar, $id);
                $message = $cleanup === 'pending'
                    ? 'Đã xóa tài khoản công ty. Ảnh đại diện chưa được dọn; quản trị viên cần kiểm tra lưu trữ.'
                    : 'Đã xóa tài khoản công ty.';
                json_response(true, $message, ['id' => $id, 'deleted' => true, 'avatar_cleanup' => $cleanup]);
            }
            $lock = $action === 'lock';
            $model->changeStatus($id, $lock);
            json_response(true, $lock ? 'Đã khóa tài khoản công ty.' : 'Đã mở khóa tài khoản công ty.', ['id' => $id, 'status' => $lock ? 2 : 1]);
        } catch (PDOException $error) {
            if (in_array((int) ($error->errorInfo[1] ?? 0), [1205, 1213, 1451, 1452], true)) {
                throw new ApiException(409, 'Dữ liệu công ty đã thay đổi hoặc đang được xử lý. Hãy tải lại danh sách.', ['reason' => 'concurrent_change']);
            }
            error_log('Company account operation could not be confirmed.');
            throw new ApiException(503, 'Không thể xác nhận kết quả. Hãy tải lại danh sách để kiểm tra trước khi thao tác lại.', ['reason' => 'verify_required']);
        }
    }
}
