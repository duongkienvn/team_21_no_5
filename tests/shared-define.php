<?php
declare(strict_types=1);

require __DIR__ . '/../final-api/app/model/employee.php';

function check(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$catalogues = [
    [EMPLOYEE_JOB_TITLES, ['Developer', 'Tester / QA', 'BA', 'PM', 'Designer', 'DevOps', 'HR', 'Kế toán', 'Khác'], 1],
    [EMPLOYEE_LEVELS, ['Intern', 'Fresher', 'Junior', 'Middle', 'Senior', 'Lead', 'Manager'], 1],
    [EMPLOYEE_CONTRACT_TYPES, ['Thử việc', 'Chính thức', 'Part-time', 'Freelance'], 1],
    [EMPLOYEE_STATUSES, ['Đang làm', 'Đã nghỉ việc'], 1],
    [LEAVE_TYPES, ['Phép năm', 'Nghỉ ốm', 'Nghỉ không lương', 'Việc riêng có lương'], 1],
    [LEAVE_STATUSES, ['Chờ duyệt', 'Đã duyệt', 'Từ chối', 'Đã hủy'], 1],
    [LEAVE_HALF_DAYS, ['Cả ngày', 'Buổi sáng', 'Buổi chiều'], 0],
];
foreach ($catalogues as [$map, $labels, $start]) {
    $expected = [];
    foreach ($labels as $offset => $label) {
        $code = $start + $offset;
        $expected[] = ['value' => $code, 'label' => $label];
        check(enum_has($map, $code) && enum_has($map, (string) $code), 'Valid code rejected');
        check(enum_label($map, (string) $code) === $label, 'Incorrect label');
    }
    check(enum_options($map) === $expected, 'Incorrect options or order');
    foreach ([-1, 99, null, true, false, 1.0, [], (object) [], '', ' 1', '01', '1e0', '+1'] as $invalid) {
        check(!enum_has($map, $invalid) && enum_label($map, $invalid) === null, 'Invalid code accepted');
    }
}

// Regression through the existing list model, with skills that exist only in the fixture DB.
$db = new PDO('sqlite::memory:');
$db->exec("CREATE TABLE departments (id INT, company_id INT, name TEXT);
    CREATE TABLE employees (id INT, company_id INT, department_id INT, code TEXT, name TEXT,
        job_title INT, level INT, contract_type INT, join_date TEXT, status INT);
    CREATE TABLE skills (id INT, code TEXT, name TEXT, sort_order INT);
    CREATE TABLE employee_skills (employee_id INT, skill_code TEXT);
    INSERT INTO departments VALUES (1, 1, 'Kế toán');
    INSERT INTO employees VALUES (1, 1, 1, 'NV0001', 'Nhân viên mẫu', 8, 7, 2, '2026-09-01', 1);
    INSERT INTO skills VALUES (1, 'a', 'Tùy chỉnh A', 5), (2, 'b', 'Tùy chỉnh B', 1);
    INSERT INTO employee_skills VALUES (1, 'a'), (1, 'b')");
$item = (new EmployeeModel($db))->listForCompany(1, ['offset' => 0, 'per_page' => 20, 'page' => 1], [
    'keyword' => '', 'department' => null, 'job_title' => null, 'skill' => [], 'status' => [1],
])['items'][0];
check($item['job_title'] === 'Kế toán' && $item['level'] === 'Manager' && $item['contract_type'] === 'Chính thức', 'List labels changed');
check($item['skills'] === ['Tùy chỉnh B', 'Tùy chỉnh A'], 'List skills must come from the DB in sort order');
echo "7 catalogues and employee list regression passed.\n";
