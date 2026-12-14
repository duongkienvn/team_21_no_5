<?php
declare(strict_types=1);

/** Interpret business dates and timestamps as local wall time in Vietnam. */
function work_time_date(string $date): DateTimeImmutable
{
    if (!preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/D', $date)
        || !checkdate((int) substr($date, 5, 2), (int) substr($date, 8, 2), (int) substr($date, 0, 4))) {
        throw new InvalidArgumentException('Date must be a valid YYYY-MM-DD.');
    }

    return new DateTimeImmutable($date, new DateTimeZone('Asia/Ho_Chi_Minh'));
}

function work_time_seconds(mixed $time, string $field): int
{
    if (!is_string($time) || !preg_match('/^([01][0-9]|2[0-3]):([0-5][0-9])(?::([0-5][0-9]))?$/D', $time, $parts)) {
        throw new InvalidArgumentException("$field must be a valid HH:MM or HH:MM:SS.");
    }

    return (int) $parts[1] * 3600 + (int) $parts[2] * 60 + (int) ($parts[3] ?? 0);
}

/**
 * Validate a company row and return schedule times as seconds since midnight,
 * a canonical ISO weekday list, and integer grace minutes.
 */
function work_time_config(array $company): array
{
    $start = work_time_seconds($company['work_start'] ?? null, 'work_start');
    $end = work_time_seconds($company['work_end'] ?? null, 'work_end');
    if ($end <= $start) {
        throw new InvalidArgumentException('work_end must be after work_start on the same day.');
    }
    if (!array_key_exists('break_start', $company) || !array_key_exists('break_end', $company)) {
        throw new InvalidArgumentException('Both break_start and break_end must be supplied.');
    }
    $breakStart = $company['break_start'];
    $breakEnd = $company['break_end'];
    if ($breakStart !== null || $breakEnd !== null) {
        $breakStart = work_time_seconds($breakStart, 'break_start');
        $breakEnd = work_time_seconds($breakEnd, 'break_end');
        if ($breakStart < $start || $breakEnd > $end || $breakEnd <= $breakStart) {
            throw new InvalidArgumentException('The break must be ordered and within working hours.');
        }
    }

    $grace = $company['late_grace_minutes'] ?? null;
    if ((!is_int($grace) && !(is_string($grace) && preg_match('/^(0|[1-9][0-9]?)$/D', $grace)))
        || $grace < 0 || $grace > 60) {
        throw new InvalidArgumentException('late_grace_minutes must be an integer from 0 to 60.');
    }

    $days = $company['work_days'] ?? null;
    if (is_string($days)) {
        $days = explode(',', $days);
    }
    if (!is_array($days) || !array_is_list($days) || !$days) {
        throw new InvalidArgumentException('work_days must contain at least one ISO weekday (1–7).');
    }
    $weekdays = [];
    foreach ($days as $day) {
        if (!in_array($day, [1, 2, 3, 4, 5, 6, 7, '1', '2', '3', '4', '5', '6', '7'], true)) {
            throw new InvalidArgumentException('work_days contains an invalid ISO weekday.');
        }
        $weekdays[(int) $day] = (int) $day;
    }
    sort($weekdays, SORT_NUMERIC);

    return [
        'start' => $start, 'end' => $end, 'break_start' => $breakStart, 'break_end' => $breakEnd,
        'grace_minutes' => (int) $grace, 'weekdays' => $weekdays,
    ];
}

/** Convert a local DATETIME on the supplied work date to seconds since midnight. */
function work_time_punch_seconds(string $date, string $timestamp, string $field): int
{
    if (substr($timestamp, 0, 11) !== "$date ") {
        throw new InvalidArgumentException("$field must be a local timestamp on the work date.");
    }

    return work_time_seconds(substr($timestamp, 11), $field);
}

/** Pass NULL for absent punches. All results count whole minutes after second-accurate calculations. */
function work_time_attendance(string $date, ?string $checkIn, ?string $checkOut, array $schedule): array
{
    work_time_date($date);
    $minutes = ['late_minutes' => 0, 'early_minutes' => 0, 'work_minutes' => 0];
    if ($checkIn === null) {
        if ($checkOut !== null) {
            throw new InvalidArgumentException('check_out requires check_in.');
        }
        return $minutes;
    }

    $in = work_time_punch_seconds($date, $checkIn, 'check_in');
    $lateSeconds = $in - $schedule['start'];
    if ($lateSeconds > $schedule['grace_minutes'] * 60) {
        $minutes['late_minutes'] = intdiv($lateSeconds, 60);
    }
    if ($checkOut === null) {
        return $minutes;
    }

    $out = work_time_punch_seconds($date, $checkOut, 'check_out');
    if ($out <= $in) {
        throw new InvalidArgumentException('check_out must be after check_in.');
    }

    $breakSeconds = $schedule['break_start'] === null ? 0
        : max(0, min($out, $schedule['break_end']) - max($in, $schedule['break_start']));
    $minutes['early_minutes'] = intdiv(max(0, $schedule['end'] - $out), 60);
    $minutes['work_minutes'] = intdiv($out - $in - $breakSeconds, 60);

    return $minutes;
}

function is_work_day(string $date, array $schedule): bool
{
    return in_array((int) work_time_date($date)->format('N'), $schedule['weekdays'], true);
}

/** Count an inclusive leave range in half-day units (2 = full day). */
function work_time_leave_units(string $start, string $end, mixed $halfDay, array $schedule): int
{
    $first = work_time_date($start);
    $last = work_time_date($end);
    if ($first > $last || !in_array($halfDay, [0, 1, 2, '0', '1', '2'], true)
        || ((int) $halfDay !== 0 && $first != $last)) {
        throw new InvalidArgumentException('Invalid leave range or half_day (0 full, 1 AM, 2 PM).');
    }

    if ((int) $halfDay !== 0) {
        return (int) in_array((int) $first->format('N'), $schedule['weekdays'], true);
    }

    $days = (int) $first->diff($last)->days + 1;
    $count = intdiv($days, 7) * count($schedule['weekdays']);
    $weekday = (int) $first->format('N') - 1;
    for ($offset = 0; $offset < $days % 7; $offset++) {
        $count += (int) in_array(($weekday + $offset) % 7 + 1, $schedule['weekdays'], true);
    }

    return $count * 2;
}

/**
 * The caller supplies approved requests that cover the day. Return leave types
 * by occupied half (1 AM, 2 PM). Unpaid wins an overlap; otherwise lowest type wins.
 */
function work_time_leave_slots(array $requests): array
{
    $slots = [];
    foreach ($requests as $request) {
        $type = $request['leave_type'] ?? null;
        $half = $request['half_day'] ?? null;
        if (!in_array($type, [1, 2, 3, 4, '1', '2', '3', '4'], true)
            || !in_array($half, [0, 1, 2, '0', '1', '2'], true)) {
            throw new InvalidArgumentException('Invalid approved leave type or half_day.');
        }
        $type = (int) $type;
        foreach ((int) $half === 0 ? [1, 2] : [(int) $half] as $slot) {
            if (!isset($slots[$slot]) || $type === 3 || ($slots[$slot] !== 3 && $type < $slots[$slot])) {
                $slots[$slot] = $type;
            }
        }
    }
    ksort($slots);
    return $slots;
}

/** Shared No11/No14 display priority. Minutes come from the saved attendance record. */
function work_time_status(
    string $date,
    DateTimeInterface $now,
    array $schedule,
    ?array $attendance = null,
    array $leaveSlots = [],
    ?string $joinDate = null,
    ?string $resignDate = null,
): string {
    $isWorkDay = is_work_day($date, $schedule);
    $localNow = DateTimeImmutable::createFromInterface($now)->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'));
    $today = $localNow->format('Y-m-d');
    if ($date > $today) {
        return '';
    }

    $employed = ($joinDate === null || $date >= work_time_date($joinDate)->format('Y-m-d'))
        && ($resignDate === null || $date <= work_time_date($resignDate)->format('Y-m-d'));
    $hasIn = isset($attendance['check_in']);
    $hasOut = isset($attendance['check_out']);
    if (!$hasIn && !$hasOut && (!$isWorkDay || !$employed)) {
        return 'gray';
    }
    if ($leaveSlots) {
        return in_array(3, $leaveSlots, true) ? 'KL' : (count($leaveSlots) === 1 ? '½P' : 'P');
    }
    if ($hasIn && !$hasOut) {
        return $date === $today ? '•' : 'T';
    }
    if ($hasIn && $hasOut) {
        $late = $attendance['late_minutes'] > 0;
        $early = $attendance['early_minutes'] > 0;
        return $late || $early ? (($late ? 'M' : '') . ($early ? 'S' : '')) : '✓';
    }
    if (!$hasOut && ($date < $today || work_time_seconds($localNow->format('H:i:s'), 'now') > $schedule['end'])) {
        return 'V';
    }

    return '';
}

/** Work credit for two saved punches. Only a single leave slot changes work credit. */
function work_time_attended_units(string $date, array $attendance, array $leaveSlots, array $schedule): int
{
    if (!isset($attendance['check_in'], $attendance['check_out'])) {
        return 0;
    }
    if (count($leaveSlots) !== 1) {
        return 2;
    }

    // Use the configured break to divide the halves, or the shift midpoint without a break.
    $midpoint = intdiv($schedule['start'] + $schedule['end'], 2);
    [$start, $end] = isset($leaveSlots[1])
        ? [$schedule['break_end'] ?? $midpoint, $schedule['end']]
        : [$schedule['start'], $schedule['break_start'] ?? $midpoint];

    try {
        $in = work_time_punch_seconds($date, $attendance['check_in'], 'check_in');
        $out = work_time_punch_seconds($date, $attendance['check_out'], 'check_out');
    } catch (InvalidArgumentException) {
        // Historical rows may contain invalid punches. Keep them visible without granting half credit.
        return 0;
    }
    return (int) (min($out, $end) > max($in, $start));
}
