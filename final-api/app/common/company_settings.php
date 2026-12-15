<?php
declare(strict_types=1);

require_once __DIR__ . '/api.php';
require_once __DIR__ . '/work_time.php';

/** No6 accepts minute-precision wall times. SQL TIME values may include seconds. */
function company_settings_time(mixed $value, string $field, array &$errors): ?string
{
    if ($value === null || $value === '') {
        return null;
    }
    if (!is_string($value) || !preg_match('/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/D', $value)) {
        $errors[$field] = $field === 'break_end' ? 'Giờ nghỉ trưa không hợp lệ.' : 'Giờ không hợp lệ.';
        return null;
    }
    return $value;
}

/** Validate only No6's editable settings and return the same contract for both POST routes. */
function company_settings_validate(array $input): array
{
    $errors = [];
    $rawName = $input['name'] ?? null;
    $name = is_string($rawName) ? preg_replace('/^[\p{Z}\s\x{FEFF}]+|[\p{Z}\s\x{FEFF}]+$/u', '', $rawName) : null;
    if ($name === null || $name === '') {
        $errors['name'] = 'Hãy nhập tên công ty.';
    } elseif (mb_strlen($name, 'UTF-8') > 100) {
        $errors['name'] = 'Không nhập quá 100 ký tự.';
    }

    $start = company_settings_time($input['work_start'] ?? null, 'work_start', $errors);
    $end = company_settings_time($input['work_end'] ?? null, 'work_end', $errors);
    $breakStart = company_settings_time($input['break_start'] ?? null, 'break_start', $errors);
    $breakEnd = company_settings_time($input['break_end'] ?? null, 'break_end', $errors);
    if ($start === null) {
        $errors['work_start'] ??= 'Hãy nhập giờ bắt đầu.';
    }
    if ($end === null) {
        $errors['work_end'] ??= 'Hãy nhập giờ kết thúc.';
    }
    if ($breakStart !== null && $breakEnd === null) {
        $errors['break_end'] ??= 'Hãy nhập giờ kết thúc nghỉ trưa.';
    } elseif ($breakEnd !== null && $breakStart === null) {
        $errors['break_start'] ??= 'Hãy nhập giờ bắt đầu nghỉ trưa.';
    }

    $grace = $input['late_grace_minutes'] ?? null;
    if ($grace === null || $grace === '') {
        $errors['late_grace_minutes'] = 'Hãy nhập số phút.';
    } elseif (!is_int($grace) || $grace < 0 || $grace > 60) {
        $errors['late_grace_minutes'] = 'Số phút phải từ 0 đến 60.';
    }

    $days = $input['work_days'] ?? null;
    if ($days === null || $days === []) {
        $errors['work_days'] = 'Hãy chọn ít nhất 1 ngày làm việc.';
    } elseif (!is_array($days) || !array_is_list($days) || array_filter($days, static fn ($day) =>
        !is_int($day) || $day < 1 || $day > 7)) {
        $errors['work_days'] = 'Ngày làm việc không hợp lệ.';
    }

    $leave = $input['annual_leave_days'] ?? null;
    if ($leave === null || $leave === '') {
        $errors['annual_leave_days'] = 'Hãy nhập số ngày phép.';
    } elseif ((!is_int($leave) && !is_float($leave)) || !is_finite((float) $leave)
        || $leave < 0 || $leave > 30 || fmod($leave * 2, 1.0) !== 0.0) {
        $errors['annual_leave_days'] = 'Số ngày phép từ 0 đến 30, bước 0,5.';
    }

    if ($errors) {
        throw new ApiException(422, 'Hãy kiểm tra lại thông tin.', $errors);
    }

    $settings = [
        'name' => $name,
        'work_start' => $start,
        'work_end' => $end,
        'break_start' => $breakStart,
        'break_end' => $breakEnd,
        'late_grace_minutes' => $grace,
        'work_days' => $days,
        'annual_leave_days' => $leave,
    ];
    try {
        $schedule = work_time_config($settings);
    } catch (InvalidArgumentException) {
        // Work time owns schedule rules; translate a rejected range into No6 field feedback.
        if ($end <= $start) {
            $errors['work_end'] = 'Giờ kết thúc phải sau giờ bắt đầu.';
        } elseif ($breakStart !== null && ($breakStart < $start || $breakStart >= $end)) {
            $errors['break_start'] = 'Giờ nghỉ trưa phải nằm trong giờ làm.';
        } elseif ($breakEnd !== null && ($breakEnd > $end || $breakEnd <= $breakStart)) {
            $errors['break_end'] = 'Giờ nghỉ trưa không hợp lệ.';
        }
        throw new ApiException(422, 'Khung giờ làm việc không hợp lệ.', $errors);
    }
    $settings['work_days'] = $schedule['weekdays'];
    return $settings;
}
