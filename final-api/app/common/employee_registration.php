<?php
declare(strict_types=1);

require_once __DIR__ . '/api.php';
require_once __DIR__ . '/define.php';
require_once __DIR__ . '/mail.php';
require_once __DIR__ . '/upload.php';

/** Write requests use multipart, with JSON also accepted at confirmation when no file is supplied. */
function employee_form_body(bool $validateOnly): array
{
    $contentType = $_SERVER['CONTENT_TYPE'] ?? '';
    $type = strtolower(trim(explode(';', $contentType)[0]));
    $length = $_SERVER['CONTENT_LENGTH'] ?? null;
    if ($validateOnly && $type === 'application/json') {
        $input = read_json_body();
        return [$input, [], null, avatar_upload_validate(AVATAR_UPLOAD_EMPLOYEE, [], null, $input)];
    }
    if ($type !== 'multipart/form-data') {
        throw new ApiException(415, $validateOnly ? 'Hãy gửi JSON hoặc biểu mẫu multipart/form-data.'
            : 'Hãy gửi biểu mẫu multipart/form-data.');
    }
    if ((int) $length > 4 * 1024 * 1024) {
        throw new ApiException(413, 'Biểu mẫu vượt dung lượng cho phép.');
    }
    // Check files discarded by PHP before treating an empty multipart parse as malformed.
    $extension = avatar_upload_validate(AVATAR_UPLOAD_EMPLOYEE, $_FILES, $length, $_POST);
    if (!preg_match('/;\s*boundary=(?:"[^"\r\n]+"|[^;\s\r\n]+)/i', $contentType) || ($_POST === [] && $_FILES === [])) {
        throw new ApiException(400, 'Biểu mẫu multipart không hợp lệ.');
    }
    return [$_POST, $_FILES, $length, $extension];
}

function employee_form_avatar_error(AvatarUploadException $error): never
{
    $message = $error->reason === 'storage' ? 'Không thể lưu ảnh đại diện lúc này. Vui lòng thử lại.'
        : 'Ảnh phải là jpg, jpeg, png và không quá 2MB.';
    throw new ApiException($error->reason === 'storage' ? 503 : 422, $message, ['avatar' => $message]);
}

/** Normalize and validate the shared No9 field contract before checking database references. */
function employee_registration_fields(array $input, bool $editing = false): array
{
    $errors = [];
    $values = [];
    foreach (['code', 'name', 'email', 'phone', 'birthday', 'join_date'] as $field) {
        $value = $input[$field] ?? '';
        if (!is_string($value) || preg_match('/\p{Cc}/u', $value) !== 0) {
            $errors[$field] = 'Giá trị không hợp lệ.';
            $value = '';
        }
        $values[$field] = preg_replace('/^\s+|\s+$/u', '', $value);
    }

    $values['email'] = strtolower($values['email']);
    $today = new DateTimeImmutable('today');
    $birthday = employee_registration_date($values['birthday']);
    $age = $birthday !== null && $birthday <= $today ? $birthday->diff($today)->y : null;
    $joinDate = employee_registration_date($values['join_date']);
    $errors += array_filter([
        'code' => match (true) {
            $editing && $values['code'] === '' => 'Hãy nhập mã nhân viên.',
            mb_strlen($values['code']) > 10 => 'Không nhập quá 10 ký tự.',
            !preg_match('/\A[A-Z0-9]*\z/', $values['code']) => 'Mã chỉ gồm chữ in hoa và số.',
            default => null,
        },
        'name' => match (true) {
            $values['name'] === '' => 'Hãy nhập họ và tên.',
            mb_strlen($values['name']) > 100 => 'Không nhập quá 100 ký tự.',
            default => null,
        },
        'email' => match (true) {
            $values['email'] === '' => 'Hãy nhập email.',
            mb_strlen($values['email']) > 100 => 'Không nhập quá 100 ký tự.',
            !mail_valid_address($values['email']) => 'Email không đúng định dạng.',
            default => null,
        },
        'phone' => $values['phone'] !== '' && !preg_match('/\A0[0-9]{9,10}\z/', $values['phone'])
            ? 'Số điện thoại không hợp lệ.' : null,
        'birthday' => $values['birthday'] !== '' && ($age === null || $age < 16 || $age > 70)
            ? 'Ngày sinh không hợp lệ (tuổi từ 16 đến 70).' : null,
        'join_date' => match (true) {
            $values['join_date'] === '' => 'Hãy nhập ngày vào làm.',
            $joinDate === null || $joinDate > $today->modify('+60 days') => 'Ngày vào làm không hợp lệ.',
            default => null,
        },
    ]);

    foreach ([
        'gender' => [EMPLOYEE_GENDERS, 'Hãy chọn giới tính.'],
        'job_title' => [EMPLOYEE_JOB_TITLES, 'Hãy chọn chức danh.'],
        'level' => [EMPLOYEE_LEVELS, 'Hãy chọn cấp bậc.'],
        'contract_type' => [EMPLOYEE_CONTRACT_TYPES, 'Hãy chọn loại hợp đồng.'],
    ] as $field => [$choices, $message]) {
        $value = $input[$field] ?? null;
        if (!enum_has($choices, $value)) {
            $errors[$field] = $message;
        } else {
            $values[$field] = (int) $value;
        }
    }

    $department = $input['department_id'] ?? '';
    if ($department === '') {
        $errors['department_id'] = 'Hãy chọn phòng ban.';
    } elseif ((!is_int($department) && !is_string($department))
        || !preg_match('/\A[1-9][0-9]{0,9}\z/', (string) $department) || $department > 2147483647) {
        $errors['department_id'] = 'Phòng ban không hợp lệ.';
    } else {
        $values['department_id'] = (int) $department;
    }

    $skills = $input['skills'] ?? [];
    if (!is_array($skills) || !array_is_list($skills)) {
        $errors['skills'] = 'Kỹ năng không hợp lệ.';
    } else {
        foreach ($skills as $skill) {
            if (!is_string($skill) || $skill === '' || preg_match('/\p{C}/u', $skill) !== 0 || mb_strlen($skill) > 20) {
                $errors['skills'] = 'Kỹ năng không hợp lệ.';
                break;
            }
        }
        if (!isset($errors['skills'])) {
            $values['skills'] = array_values(array_unique($skills));
        }
    }

    $leave = $input['leave_days_per_year'] ?? '';
    if (is_float($leave)) {
        $leave = json_encode($leave);
    }
    if ($leave === '') {
        $errors['leave_days_per_year'] = 'Hãy nhập số ngày phép.';
    } elseif ((!is_string($leave) && !is_int($leave))
        || !preg_match('/\A(?:[0-9]|[12][0-9]|30)(?:\.(?:0+|50*))?\z/', (string) $leave) || (float) $leave > 30) {
        $errors['leave_days_per_year'] = 'Số ngày phép từ 0 đến 30, bước 0,5.';
    } else {
        $values['leave_days_per_year'] = (float) $leave;
    }

    if ($editing) {
        $status = $input['status'] ?? null;
        if (!enum_has(EMPLOYEE_STATUSES, $status)) {
            $errors['status'] = 'Hãy chọn trạng thái.';
        } else {
            $values['status'] = (int) $status;
            $values['resign_date'] = null;
            if ($values['status'] === 2) {
                $date = $input['resign_date'] ?? '';
                if ($date === '') {
                    $errors['resign_date'] = 'Hãy nhập ngày nghỉ việc.';
                } elseif (!is_string($date) || employee_registration_date($date) === null
                    || (!isset($errors['join_date']) && $date < $values['join_date'])) {
                    $errors['resign_date'] = 'Ngày nghỉ việc không hợp lệ.';
                } else {
                    $values['resign_date'] = $date;
                }
            }
        }
    }

    if ($errors !== []) {
        throw new ApiException(422, 'Vui lòng kiểm tra thông tin nhân viên.', $errors);
    }
    foreach (['code', 'phone', 'birthday'] as $field) {
        $values[$field] = $values[$field] === '' ? null : $values[$field];
    }
    return $values;
}

function employee_registration_date(string $value): ?DateTimeImmutable
{
    if (!preg_match('/\A[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}\z/', $value)) {
        return null;
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    return $date && $date->format('Y-m-d') === $value ? $date : null;
}
