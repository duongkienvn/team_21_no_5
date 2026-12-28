<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/hr_leave.php';
require_once __DIR__ . '/../common/work_time.php';

final class HrLeaveController
{
    public function handle(string $route): never
    {
        require_method(['GET']);
        $actor = require_role('hr')['identity'];
        $model = new HrLeaveModel(db(), $actor['company_id']);
        if ($route === 'hr-leave-options') {
            json_response(true, 'Bộ lọc đơn nghỉ.', $model->options());
        }
        json_response(true, 'Danh sách đơn nghỉ.', $model->listing($this->filters($_GET)));
    }

    private function invalid(string $field, string $message = 'Giá trị không hợp lệ.'): never
    {
        throw new ApiException(422, $message, [$field => $message]);
    }

    private function filters(array $query): array
    {
        $status = $query['status'] ?? '1';
        if (!is_string($status) || strlen($status) > 100) {
            $this->invalid('status');
        }
        $statuses = $status === '' ? [] : array_unique(explode(',', $status));
        foreach ($statuses as $value) {
            if (!enum_has(LEAVE_STATUSES, $value)) {
                $this->invalid('status');
            }
        }
        if (isset($query['leave_type']) && !enum_has(LEAVE_TYPES, $query['leave_type'])) {
            $this->invalid('leave_type');
        }
        foreach (['department_id', 'page', 'per_page'] as $field) {
            if (isset($query[$field]) && (!is_string($query[$field])
                || !preg_match('/^[1-9][0-9]{0,9}$/D', $query[$field]) || (int) $query[$field] > 2147483647)) {
                $this->invalid($field);
            }
        }
        if (!in_array($query['per_page'] ?? '10', ['10', '20'], true)) {
            $this->invalid('per_page');
        }
        if (($query['page'] ?? 1) > 1000000) {
            $this->invalid('page');
        }
        foreach (['from', 'to'] as $field) {
            if (isset($query[$field])) {
                try {
                    work_time_date(is_string($query[$field]) ? $query[$field] : '');
                } catch (InvalidArgumentException) {
                    $this->invalid($field, 'Ngày không hợp lệ.');
                }
            }
        }
        if (isset($query['from'], $query['to']) && $query['from'] > $query['to']) {
            $this->invalid('to', 'Từ ngày phải trước hoặc bằng Đến ngày.');
        }
        try {
            $keyword = search_keyword($query);
        } catch (ApiException) {
            $this->invalid('q', 'Từ khóa phải là văn bản tối đa 100 ký tự.');
        }
        return [
            'statuses' => array_values($statuses), 'q' => $keyword,
            'department_id' => isset($query['department_id']) ? (int) $query['department_id'] : null,
            'leave_type' => $query['leave_type'] ?? null,
            'from' => $query['from'] ?? null, 'to' => $query['to'] ?? null,
        ] + pagination_params($query + ['per_page' => 10]);
    }
}
