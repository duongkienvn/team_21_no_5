<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/admin_hr_password_reset.php';

final class AdminHrPasswordResetController
{
    public function __construct(private ?AdminHrPasswordResetModel $model = null) {}

    public function handle(): never
    {
        require_method(['POST']);
        try {
            require_role('admin');
            $input = read_json_body();
            $id = positive_integer($input['id'] ?? null, 'id');
            if ($id > 2147483647) { throw new ApiException(422, 'ID tài khoản không hợp lệ.', ['id' => 'ID vượt giới hạn cho phép.']); }
            $email = ($this->model ?? new AdminHrPasswordResetModel(db()))->reset($id);
            json_response(true, 'Đã gửi mật khẩu mới tới ' . $email . '.', ['id' => $id, 'email' => $email, 'reset_requested' => 0]);
        } catch (PDOException) {
            error_log('HR password reset authorization service unavailable.');
            throw new ApiException(503, 'Không thể cấp lại mật khẩu lúc này. Vui lòng thử lại.', ['reason' => 'reset_service_unavailable']);
        }
    }
}
