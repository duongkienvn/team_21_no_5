<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/company_settings.php';
require_once __DIR__ . '/../model/company_settings.php';

final class CompanySettingsController
{
    public function handle(bool $validateOnly): never
    {
        $method = require_method($validateOnly ? ['POST'] : ['GET', 'POST']);
        try {
            $account = require_role('hr');
            $companyId = $account['identity']['company_id'];
            if ($method === 'GET') {
                $model = new CompanySettingsModel(db());
                json_response(true, 'Đã tải cấu hình công ty.', $model->show($companyId));
            }

            $settings = company_settings_validate(read_json_body());
            if ($validateOnly) {
                json_response(true, 'Thông tin cấu hình hợp lệ.', $settings);
            }
            $model = new CompanySettingsModel(db());
            json_response(true, 'Bạn đã cập nhật thành công cấu hình công ty.', $model->save($companyId, $settings));
        } catch (PDOException $error) {
            error_log((string) $error);
            throw new ApiException(503, 'Không thể truy cập cấu hình công ty. Vui lòng thử lại.');
        }
    }
}
