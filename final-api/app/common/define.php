<?php
declare(strict_types=1);

// Employee codes from No5, section No9.
const EMPLOYEE_GENDERS = [
    1 => 'Nam',
    2 => 'Nữ',
    3 => 'Khác',
];

const EMPLOYEE_JOB_TITLES = [
    1 => 'Developer',
    2 => 'Tester / QA',
    3 => 'BA',
    4 => 'PM',
    5 => 'Designer',
    6 => 'DevOps',
    7 => 'HR',
    8 => 'Kế toán',
    9 => 'Khác',
];

const EMPLOYEE_LEVELS = [
    1 => 'Intern',
    2 => 'Fresher',
    3 => 'Junior',
    4 => 'Middle',
    5 => 'Senior',
    6 => 'Lead',
    7 => 'Manager',
];

const EMPLOYEE_CONTRACT_TYPES = [
    1 => 'Thử việc',
    2 => 'Chính thức',
    3 => 'Part-time',
    4 => 'Freelance',
];

const EMPLOYEE_STATUSES = [
    1 => 'Đang làm',
    2 => 'Đã nghỉ việc',
];

// Leave codes from No5, leave_requests and No16.
const LEAVE_TYPES = [
    1 => 'Phép năm',
    2 => 'Nghỉ ốm',
    3 => 'Nghỉ không lương',
    4 => 'Việc riêng có lương',
];

const LEAVE_STATUSES = [
    1 => 'Chờ duyệt',
    2 => 'Đã duyệt',
    3 => 'Từ chối',
    4 => 'Đã hủy',
];

const LEAVE_HALF_DAYS = [
    0 => 'Cả ngày',
    1 => 'Buổi sáng',
    2 => 'Buổi chiều',
];

/** Accept JSON integer codes and canonical integer strings from form fields and PDO. */
function enum_label(array $labels, mixed $code): ?string
{
    if (!is_int($code) && !(is_string($code) && preg_match('/\A-?(?:0|[1-9][0-9]*)\z/', $code))) {
        return null;
    }
    return $labels[$code] ?? null;
}

function enum_has(array $labels, mixed $code): bool
{
    return enum_label($labels, $code) !== null;
}

/** @return list<array{value:int,label:string}> */
function enum_options(array $labels): array
{
    $options = [];
    foreach ($labels as $code => $label) {
        $options[] = ['value' => $code, 'label' => $label];
    }
    return $options;
}
