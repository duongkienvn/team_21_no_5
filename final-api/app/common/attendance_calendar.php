<?php
declare(strict_types=1);

require_once __DIR__ . '/work_time.php';
require_once __DIR__ . '/define.php';

/** No14 stops at today. No11 renders the whole month, without private audit notes. */
function attendance_calendar(
    DateTimeImmutable $first,
    string $last,
    DateTimeImmutable $now,
    array $schedule,
    array $employee,
    array $attendance,
    array $requests,
    bool $grid = false,
): array {
    $today = $now->format('Y-m-d');
    $days = [];
    $workUnits = $paidUnits = $unpaidUnits = $lateCount = $lateMinutes = $earlyCount = 0;
    for ($day = $first; $day->format('Y-m-d') <= $last; $day = $day->modify('+1 day')) {
        $date = $day->format('Y-m-d');
        $record = $date <= $today ? ($attendance[$date] ?? null) : null;
        $employed = $date >= $employee['join_date']
            && ($employee['resign_date'] === null || $date <= $employee['resign_date']);
        $isWorkDay = is_work_day($date, $schedule);
        $covering = array_filter($requests, static fn (array $request): bool =>
            $request['start_date'] <= $date && $request['end_date'] >= $date);
        $slots = $employed ? work_time_leave_slots($covering) : [];

        if ($isWorkDay) {
            foreach ($slots as $type) {
                $paidUnits += (int) ($type !== 3);
                $unpaidUnits += (int) ($type === 3);
            }
        }
        if (!$grid && $date > $today) {
            continue;
        }

        $hasIn = isset($record['check_in']);
        $hasOut = isset($record['check_out']);
        if ($employed && $hasIn) {
            $late = (int) $record['late_minutes'];
            $lateCount += (int) ($late > 0);
            $lateMinutes += $late;
            $earlyCount += (int) ($hasOut && $record['early_minutes'] > 0);
            if ($hasOut) {
                $workUnits += work_time_attended_units($date, $record, $isWorkDay ? $slots : [], $schedule);
            }
        }

        $leaveTypes = array_unique(array_column($covering, 'leave_type'), SORT_NUMERIC);
        sort($leaveTypes, SORT_NUMERIC);
        $days[] = [
            'date' => $date,
            'weekday' => (int) $day->format('N'),
            'is_work_day' => $isWorkDay,
            'status' => work_time_status($date, $now, $schedule, $record, $slots, $employee['join_date'], $employee['resign_date']),
            'check_in' => $hasIn ? substr($record['check_in'], 11) : null,
            'check_out' => $hasOut ? substr($record['check_out'], 11) : null,
            'work_minutes' => $hasIn && $hasOut ? (int) $record['work_minutes'] : null,
            'late_minutes' => $hasIn ? (int) $record['late_minutes'] : null,
            'early_minutes' => $hasIn && $hasOut ? (int) $record['early_minutes'] : null,
            'edited_reason' => $record['edited_reason'] ?? null,
            'approved_leave' => array_map(static fn ($type) => LEAVE_TYPES[$type], $leaveTypes),
        ];
        if ($grid) {
            $index = array_key_last($days);
            unset($days[$index]['edited_reason'], $days[$index]['approved_leave']);
            $days[$index]['editable'] = $employed && $date <= $today;
            if (!$employed) {
                $days[$index]['status'] = 'gray';
            }
        }
    }

    return [
        'summary' => [
            'work_days' => $workUnits / 2,
            'late_count' => $lateCount,
            'late_minutes' => $lateMinutes,
            'early_count' => $earlyCount,
            'leave_days' => ($paidUnits + $unpaidUnits) / 2,
            'unpaid_leave_days' => $unpaidUnits / 2,
        ],
        'days' => $days,
    ];
}
