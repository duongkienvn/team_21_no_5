<?php
declare(strict_types=1);

require_once __DIR__ . '/../app/common/api.php';
require_once __DIR__ . '/../app/common/config.php';
require_once __DIR__ . '/../app/common/db.php';
require_once __DIR__ . '/../app/controller/common.php';
require_once __DIR__ . '/../app/common/auth.php';

// Prepare cookie policy without opening an anonymous session for the health probe.
auth_configure_session();

$employeePasswordRoute = in_array($_GET['route'] ?? '', ['employee-password', 'employee-password-info'], true);
if ($employeePasswordRoute || in_array($_GET['route'] ?? '', ['hr-forgot-password', 'hr-activation'], true)) { header('Referrer-Policy: no-referrer'); }

api_init(array_values(array_filter(array_map('trim', explode(',', (string) config(
    'CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173'
))))));

if (($_GET['route'] ?? '') === 'hr-password-change') {
    require_once __DIR__ . '/../app/controller/hr_password_change.php';
    (new HrPasswordChangeController())->handle();
}
if (($_GET['route'] ?? '') === 'employee-password-change') {
    require_once __DIR__ . '/../app/controller/employee_password_change.php';
    (new EmployeePasswordChangeController())->handle();
}
if (in_array($_GET['route'] ?? '', ['hr-profile', 'hr-profile-update'], true)) {
    require_once __DIR__ . '/../app/controller/hr_profile.php';
    (new HrProfileController())->handle($_GET['route'] === 'hr-profile-update');
}
if (in_array($_GET['route'] ?? '', ['employee-profile', 'employee-profile-update'], true)) {
    require_once __DIR__ . '/../app/controller/employee_profile.php';
    (new EmployeeProfileController())->handle($_GET['route'] === 'employee-profile-update');
}

if (in_array($_GET['route'] ?? '', ['hr-leave', 'hr-leave-options', 'hr-leave-decision'], true)) {
    require_once __DIR__ . '/../app/controller/hr_leave.php';
    (new HrLeaveController())->handle($_GET['route']);
}
if (in_array($_GET['route'] ?? '', ['employee-leave', 'employee-leave-cancel', 'employee-leave-options', 'employee-leave-validate', 'employee-leave-create'], true)) {
    require_once __DIR__ . '/../app/controller/employee_leave.php';
    (new EmployeeLeaveController())->handle($_GET['route']);
}

// Explicit allowlist; never include a file derived from request input.
if (in_array($_GET['route'] ?? '', ['hr-register', 'hr-register-validate'], true)) {
    require_once __DIR__ . '/../app/controller/hr_registration.php';
    (new HrRegistrationController())->handle($_GET['route'] === 'hr-register-validate');
}
if (($_GET['route'] ?? '') === 'hr-activation') {
    require_once __DIR__ . '/../app/controller/hr_activation.php';
    (new HrActivationController())->handle();
}
if (($_GET['route'] ?? '') === 'admin-company-account-reset-password') {
    require_once __DIR__ . '/../app/controller/admin_hr_password_reset.php';
    (new AdminHrPasswordResetController())->handle();
}
$accountActions = ['admin-company-account-lock' => 'lock', 'admin-company-account-unlock' => 'unlock', 'admin-company-account' => 'delete'];
if (is_string($_GET['route'] ?? null) && isset($accountActions[$_GET['route']])) {
    require_once __DIR__ . '/../app/controller/admin_company_account_action.php';
    (new AdminCompanyAccountActionController())->handle($accountActions[$_GET['route']]);
}
if (($_GET['route'] ?? '') === 'admin-company-accounts') {
    require_once __DIR__ . '/../app/controller/admin_company_account.php';
    (new AdminCompanyAccountController())->index($_GET);
}
if (($_GET['route'] ?? '') === 'hr-forgot-password') {
    require_once __DIR__ . '/../app/controller/hr_forgot_password.php';
    (new HrForgotPasswordController())->handle();
}
if ($employeePasswordRoute) {
    require_once __DIR__ . '/../app/controller/employee_password.php';
    (new EmployeePasswordController())->handle($_GET['route'] === 'employee-password-info');
}
if (in_array($_GET['route'] ?? '', ['session', 'logout'], true)) {
    require_once __DIR__ . '/../app/controller/session.php';
    $controller = new SessionController();
    if ($_GET['route'] === 'session') { $controller->show(); }
    $controller->destroy();
}
if (($_GET['route'] ?? '') === 'login') {
    require_method(['POST']);
    $input = read_json_body();
    auth_require_csrf();
    require_once __DIR__ . '/../app/controller/login.php';
    (new LoginController(new LoginModel(db())))->store($input);
}
if (in_array($_GET['route'] ?? '', ['employee-attendance-check-in', 'employee-attendance-check-out'], true)) {
    require_once __DIR__ . '/../app/controller/employee_attendance.php';
    (new EmployeeAttendanceController())->record($_GET['route'] === 'employee-attendance-check-out');
}
if (in_array($_GET['route'] ?? '', ['employee-attendance', 'employee-attendance-overview'], true)) {
    require_once __DIR__ . '/../app/controller/employee_attendance.php';
    (new EmployeeAttendanceController())->show($_GET, $_GET['route'] === 'employee-attendance');
}
if (in_array($_GET['route'] ?? '', ['attendance-detail', 'attendance-edit'], true)) {
    require_once __DIR__ . '/../app/controller/attendance_edit.php';
    (new AttendanceEditController())->handle($_GET['route'] === 'attendance-edit');
}
if (in_array($_GET['route'] ?? '', ['attendance', 'attendance-grid', 'attendance-export'], true)) {
    require_once __DIR__ . '/../app/controller/attendance.php';
    (new AttendanceController())->index($_GET);
}
if (in_array($_GET['route'] ?? '', ['company-settings', 'company-settings-validate'], true)) {
    require_once __DIR__ . '/../app/controller/company_settings.php';
    (new CompanySettingsController())->handle($_GET['route'] === 'company-settings-validate');
}
if (($_GET['route'] ?? '') === 'department-manager-options') {
    require_once __DIR__ . '/../app/controller/department.php';
    (new DepartmentController())->managerOptions();
}
if (($_GET['route'] ?? '') === 'department') {
    require_once __DIR__ . '/../app/controller/department.php';
    (new DepartmentController())->handle($_GET);
}
if (($_GET['route'] ?? '') === 'departments') {
    require_once __DIR__ . '/../app/controller/department.php';
    $controller = new DepartmentController();
    $method = require_method(['GET', 'POST']);
    if ($method === 'GET') {
        $controller->index($_GET);
    }
    $controller->store();
}
if (in_array($_GET['route'] ?? '', ['employee-edit', 'employee-edit-validate'], true)) {
    require_once __DIR__ . '/../app/controller/employee_edit.php';
    (new EmployeeEditController())->handle($_GET, $_GET['route'] === 'employee-edit-validate');
}
if (($_GET['route'] ?? '') === 'employee-password-resend') {
    require_once __DIR__ . '/../app/controller/employee_password_resend.php';
    (new EmployeePasswordResendController())->handle($_GET);
}
if (in_array($_GET['route'] ?? '', ['employee-registration-options', 'employee-registration-validate'], true)) {
    require_once __DIR__ . '/../app/controller/employee_registration.php';
    $registration = new EmployeeRegistrationController();
    if ($_GET['route'] === 'employee-registration-options') {
        $registration->options();
    }
    $registration->submit(validateOnly: true);
}
if (in_array($_GET['route'] ?? '', ['employees', 'employee-filter-options', 'employee'], true)) {
    require_once __DIR__ . '/../app/controller/employee.php';
    $controller = new EmployeeController();
    if ($_GET['route'] === 'employee-filter-options') {
        $controller->filterOptions();
    }
    if ($_GET['route'] === 'employee') {
        $controller->delete($_GET);
    }
    if (require_method(['GET', 'POST']) === 'POST') {
        require_once __DIR__ . '/../app/controller/employee_registration.php';
        (new EmployeeRegistrationController())->submit(validateOnly: false);
    }
    $controller->index($_GET);
}
if (($_GET['route'] ?? '') !== 'health') {
    throw new ApiException(404, 'API endpoint not found.');
}
require_method(['GET']);

try {
    $statement = db()->prepare('SELECT 1');
    $statement->execute();
    if ((int) $statement->fetchColumn() !== 1) {
        throw new RuntimeException('Database probe failed.');
    }
} catch (PDOException $exception) {
    error_log((string) $exception);
    json_response(false, 'Database unavailable.', ['php' => 'ok', 'database' => 'unavailable'], 503);
}
json_response(true, 'Foundation connected.', ['php' => 'ok', 'database' => 'ok']);
