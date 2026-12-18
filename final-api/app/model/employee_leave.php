<?php
declare(strict_types=1);

require_once __DIR__ . '/leave_balance.php';
require_once __DIR__ . '/../common/employee_transaction.php';
require_once __DIR__ . '/../common/work_time.php';
require_once __DIR__ . '/../common/define.php';

final class EmployeeLeaveModel
{
    public function __construct(private PDO $db, private int $cid, private int $eid, private ?Closure $clock = null) {}

    private function today(): DateTimeImmutable
    {
        $zone = new DateTimeZone('Asia/Ho_Chi_Minh');
        return $this->clock ? ($this->clock)()->setTimezone($zone)->setTime(0, 0) : new DateTimeImmutable('today', $zone);
    }

    private function context(): array
    {
        $read = $this->db->prepare(
            'SELECT e.leave_days_per_year, c.work_start,c.work_end,c.break_start,c.break_end,c.late_grace_minutes,c.work_days
             FROM employees e JOIN companies c ON c.id=e.company_id JOIN users u ON u.company_id=e.company_id
             WHERE e.company_id=? AND e.id=? AND e.status=1 AND e.password IS NOT NULL AND u.status=1'
        );
        $read->execute([$this->cid, $this->eid]);
        return $read->fetch() ?: throw new ApiException(403, 'Phiên đăng nhập không còn hợp lệ.', ['auth' => 'invalid_session']);
    }

    public function options(?int $year): array
    {
        $context = $this->context();
        $today = $this->today();
        return [
            'today' => $today->format('Y-m-d'),
            'minimum' => $today->modify('-7 days')->format('Y-m-d'),
            'types' => enum_options(LEAVE_TYPES),
            'periods' => enum_options(LEAVE_HALF_DAYS),
            'work_days' => work_time_config($context)['weekdays'],
            'leave' => leave_balance($this->db, $this->cid, $this->eid, $year ?? (int) $today->format('Y'), $context['leave_days_per_year']),
        ];
    }

    public function preview(array $input): array
    {
        return $this->validate($input, $this->context(), false);
    }

    private function validate(array $input, array $context, bool $lock): array
    {
        $errors = [];
        if (!enum_has(LEAVE_TYPES, $input['leave_type'] ?? null)) {
            $errors['leave_type'] = 'Hãy chọn loại nghỉ.';
        }
        if (!enum_has(LEAVE_HALF_DAYS, $input['half_day'] ?? null)) {
            $errors['half_day'] = 'Hãy chọn buổi nghỉ.';
        }
        foreach (['start_date' => 'Hãy chọn từ ngày.', 'end_date' => 'Hãy chọn đến ngày.'] as $key => $message) {
            try {
                if (!is_string($input[$key] ?? null)) {
                    throw new InvalidArgumentException();
                }
                work_time_date($input[$key]);
            } catch (InvalidArgumentException) {
                $errors[$key] = $message;
            }
        }
        if (!isset($errors['start_date']) && $input['start_date'] < $this->today()->modify('-7 days')->format('Y-m-d')) {
            $errors['start_date'] = 'Chỉ được xin nghỉ bù tối đa 7 ngày trước hôm nay.';
        }
        try {
            $reason = employee_reason($input['reason'] ?? null, 500, 'reason', 'Hãy nhập lý do.');
        } catch (ApiException $error) {
            $errors += $error->errors;
        }
        if ($errors) {
            throw new ApiException(422, 'Vui lòng kiểm tra đơn nghỉ.', $errors);
        }

        $start = $input['start_date'];
        $end = $input['end_date'];
        $year = (int) substr($start, 0, 4);
        $type = (int) $input['leave_type'];
        $half = (int) $input['half_day'];
        if ($end < $start) {
            $errors['end_date'] = 'Đến ngày phải sau hoặc bằng Từ ngày.';
        } elseif ($year !== (int) substr($end, 0, 4)) {
            $errors['end_date'] = 'Đơn nghỉ không được kéo sang năm sau, hãy tách 2 đơn.';
        } elseif ($half && $start !== $end) {
            $errors['half_day'] = 'Nghỉ nửa ngày chỉ áp dụng cho đơn 1 ngày.';
        }
        if ($errors) {
            throw new ApiException(422, reset($errors), $errors);
        }

        $units = work_time_leave_units($start, $end, $half, work_time_config($context));
        if (!$units) {
            throw new ApiException(422, 'Khoảng thời gian chọn không có ngày làm việc.');
        }
        $overlap = $this->db->prepare(
            'SELECT id FROM leave_requests WHERE company_id=? AND employee_id=? AND status IN (1,2)
             AND start_date<=? AND end_date>=?
             AND NOT (start_date=end_date AND start_date=? AND half_day IN (1,2) AND half_day+?=3)
             LIMIT 1' . ($lock ? ' FOR UPDATE' : '')
        );
        $overlap->execute([$this->cid, $this->eid, $end, $start, $start, $half]);
        if ($overlap->fetchColumn() !== false) {
            throw new ApiException(422, 'Đã có đơn nghỉ khác trong khoảng thời gian này.');
        }
        $balance = leave_balance($this->db, $this->cid, $this->eid, $year, $context['leave_days_per_year'], $lock);
        if ($type === 1 && $units > $balance['annual_remaining'] * 2) {
            throw new ApiException(422, "Bạn chỉ còn {$balance['annual_remaining']} ngày phép năm.");
        }
        return [
            'leave_type' => $type, 'type' => LEAVE_TYPES[$type], 'start_date' => $start, 'end_date' => $end,
            'half_day' => $half, 'period' => LEAVE_HALF_DAYS[$half], 'reason' => $reason, 'days' => $units / 2,
            'leave' => $balance,
        ];
    }

    public function create(array $input): array
    {
        return employee_transaction($this->db, $this->cid, $this->eid, null,
            function (array $person, array $company) use ($input): array {
                $request = $this->validate($input, $person + $company, true);
                $insert = $this->db->prepare(
                    'INSERT INTO leave_requests(company_id,employee_id,leave_type,start_date,end_date,half_day,reason,days,status)
                     VALUES (?,?,?,?,?,?,?,?,1)'
                );
                $insert->execute([$this->cid, $this->eid, $request['leave_type'], $request['start_date'],
                    $request['end_date'], $request['half_day'], $request['reason'], $request['days']]);
                if ($insert->rowCount() !== 1) {
                    throw new RuntimeException('Leave request was not saved.');
                }
                $request['id'] = (int) $this->db->lastInsertId();
                $request['status'] = 1;
                $request['leave']['pending_count']++;
                if ($request['leave_type'] === 1) {
                    $request['leave']['annual_remaining'] -= $request['days'];
                }
                return [$request, $company['email'], $person['code'] . ' · ' . $person['name']];
            });
    }
}
