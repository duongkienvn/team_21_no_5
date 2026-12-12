<?php
declare(strict_types=1);

require_once __DIR__ . '/../app/common/api.php';
require_once __DIR__ . '/../app/common/config.php';
require_once __DIR__ . '/../app/common/db.php';
require_once __DIR__ . '/../app/controller/common.php';
require_once __DIR__ . '/../app/common/auth.php';

// Prepare cookie policy without opening an anonymous session for the health probe.
auth_configure_session();

api_init(array_values(array_filter(array_map('trim', explode(',', (string) config(
    'CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173'
))))));

// Explicit allowlist; never include a file derived from request input.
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
if (($_GET['route'] ?? '') === 'attendance') {
    require_once __DIR__ . '/../app/controller/attendance.php';
    (new AttendanceController())->index($_GET);
}
if (($_GET['route'] ?? '') === 'department-manager-options') {
    require_once __DIR__ . '/../app/controller/department_create.php';
    (new DepartmentCreateController())->managerOptions();
}
if (($_GET['route'] ?? '') === 'departments') {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
        $listController = __DIR__ . '/../app/controller/department.php';
        if (!is_file($listController)) {
            throw new ApiException(404, 'Department list endpoint not installed.');
        }
        require_once $listController;
        (new DepartmentController())->index($_GET);
    }
    require_once __DIR__ . '/../app/controller/department_create.php';
    (new DepartmentCreateController())->store();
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
