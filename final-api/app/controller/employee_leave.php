<?php
declare(strict_types=1);

require_once __DIR__ . '/../model/employee_leave.php';
require_once __DIR__ . '/../common/mail.php';

final class EmployeeLeaveController
{
    public function handle(string $route): never
    {
        $options = in_array($route, ['employee-leave', 'employee-leave-options'], true);
        require_method([$options ? 'GET' : 'POST']);
        $actor = require_role('employee')['identity'];
        $model = new EmployeeLeaveModel(db(), $actor['company_id'], $actor['id']);
        if ($options) {
            $year = $_GET['year'] ?? null;
            if ($year !== null && (!is_string($year) || !preg_match('/^[1-9][0-9]{3}$/D', $year))) {
                throw new ApiException(422, 'Năm không hợp lệ.');
            }
            if ($route === 'employee-leave') {
                if (array_diff(array_keys($_GET), ['route', 'year'])) {
                    throw new ApiException(422, 'Tham số không hợp lệ.');
                }
                json_response(true, 'Đơn nghỉ của tôi.', $model->history($year === null ? null : (int) $year));
            }
            json_response(true, 'Thông tin nghỉ phép.', $model->options($year === null ? null : (int) $year));
        }
        $input = read_json_body();
        if ($route === 'employee-leave-cancel') {
            $id = $input['leave_request_id'] ?? null;
            if (!is_int($id) || $id <= 0 || count($input) !== 1 || count($_GET) !== 1) {
                throw new ApiException(422, 'Mã đơn nghỉ không hợp lệ.');
            }
            json_response(true, 'Đã hủy đơn nghỉ.', $this->cancel($model, $id));
        }
        if ($route === 'employee-leave-validate') {
            json_response(true, 'Vui lòng xác nhận đơn nghỉ.', $model->preview($input));
        }
        $data = $this->submit($model, $input);
        json_response(true, 'Bạn đã đăng ký thành công đơn nghỉ.', $data, 201);
    }

    public function cancel(EmployeeLeaveModel $model, int $id, ?callable $transport = null): array
    {
        [$result, $notice] = $model->cancel($id);
        $result['email_warning'] = null;
        if ($notice !== null) {
            try {
                $sent = mail_send($notice['recipient'], 'HRM — Hủy đơn nghỉ đã duyệt', $notice['text'],
                    '<p>' . mail_escape_html($notice['text']) . '</p>', $transport)['success'];
            } catch (Throwable) {
                error_log('Leave cancellation notification unavailable.');
                $sent = false;
            }
            if (!$sent) {
                $result['email_warning'] = 'Đơn đã hủy nhưng chưa xác nhận được việc gửi email cho HR.';
            }
        }
        return $result;
    }

    public function submit(EmployeeLeaveModel $model, array $input, ?callable $transport = null): array
    {
        [$request, $recipient, $employee] = $model->create($input);
        // No delivery attempt until commit has returned successfully.
        try {
            $url = mail_frontend_base() . '/hr/leave';
            $text = "$employee đã gửi đơn {$request['type']}\n"
                . "{$request['start_date']} – {$request['end_date']} · {$request['period']} · {$request['days']} ngày\n"
                . "Lý do nghỉ\n{$request['reason']}";
            $html = '<p>' . nl2br(mail_escape_html($text)) . '</p><a href="' . mail_escape_html($url) . '">Duyệt đơn</a>';
            $sent = mail_send($recipient, 'HRM — Đơn nghỉ phép mới', "$text\nDuyệt đơn $url", $html, $transport)['success'];
        } catch (Throwable) {
            error_log('Leave notification unavailable.');
            $sent = false;
        }
        $request['email_warning'] = $sent ? null : 'Đơn đã được lưu nhưng chưa xác nhận được việc gửi email cho HR.';
        return $request;
    }
}
