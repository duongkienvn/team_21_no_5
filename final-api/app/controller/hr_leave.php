<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/hr_leave.php';
require_once __DIR__ . '/../common/work_time.php';
require_once __DIR__ . '/../common/mail.php';

final class HrLeaveController
{
    public function handle(string $route): never
    {
        try {
            $this->dispatch($route);
        } catch (ApiException $error) {
            throw $error;
        } catch (Throwable) {
            // A driver exception can contain employee details or leave reasons.
            error_log('HR leave request failed.');
            throw new ApiException(500, 'Không thể xác nhận kết quả. Vui lòng tải lại danh sách.');
        }
    }

    private function dispatch(string $route): never
    {
        require_method([$route === 'hr-leave-decision' ? 'POST' : 'GET']);
        $actor = require_role('hr')['identity'];
        $model = new HrLeaveModel(db(), $actor['company_id']);
        if ($route === 'hr-leave-decision') {
            $result = $this->submit($model, $actor['id'], read_json_body());
            json_response(true, $result['status'] === 2 ? 'Đã duyệt đơn nghỉ.' : 'Đã từ chối đơn nghỉ.', $result);
        }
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

    public function submit(HrLeaveModel $model, int $hrId, array $input, ?callable $transport = null): array
    {
        $id = $input['id'] ?? null;
        if ((!is_int($id) && !is_string($id)) || !preg_match('/^[1-9][0-9]{0,9}$/D', (string) $id) || $id > 2147483647) {
            $this->invalid('id', 'Mã đơn không hợp lệ.');
        }
        if (!in_array($input['action'] ?? null, ['approve', 'reject'], true)) {
            $this->invalid('action', 'Thao tác không hợp lệ.');
        }
        $approve = $input['action'] === 'approve';
        $reason = $approve ? null : employee_reason($input['reject_reason'] ?? null, 255, 'reject_reason', 'Hãy nhập lý do từ chối.');
        [$decision, $row] = $model->decide((int) $id, $hrId, $approve, $reason);

        // employee_transaction has confirmed the commit. Never retry an ambiguous delivery.
        $decision['action'] = $approve ? 'approve' : 'reject';
        $decision['status_label'] = LEAVE_STATUSES[$decision['status']];
        try {
            $text = "{$row['company']}\nNhân viên: {$row['name']}\nLoại nghỉ: " . LEAVE_TYPES[$row['leave_type']]
                . "\nThời gian: {$row['start_date']} – {$row['end_date']} · " . LEAVE_HALF_DAYS[$row['half_day']]
                . " · {$row['days']} ngày\nKết quả: {$decision['status_label']}";
            if (!$approve) {
                $text .= "\nLý do từ chối: {$decision['reject_reason']}";
            }
            $sent = mail_send($row['email'], 'Kết quả duyệt nghỉ phép', $text,
                '<p>' . nl2br(mail_escape_html($text)) . '</p>', $transport)['success'];
        } catch (Throwable) {
            error_log('Leave decision notification unavailable.');
            $sent = false;
        }
        $decision['email_warning'] = $sent ? null : 'Đã lưu kết quả nhưng chưa xác nhận được việc gửi email cho nhân viên.';
        return $decision;
    }
}
