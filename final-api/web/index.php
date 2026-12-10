<?php
declare(strict_types=1);

require_once __DIR__ . '/../app/common/api.php';
require_once __DIR__ . '/../app/common/config.php';
require_once __DIR__ . '/../app/common/db.php';
require_once __DIR__ . '/../app/controller/common.php';

// Prepare cookie policy without opening an anonymous session for the health probe.
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');
session_name('hrm_session');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => filter_var(config('SESSION_SECURE', false), FILTER_VALIDATE_BOOLEAN),
    'httponly' => true,
    'samesite' => 'Lax',
]);

api_init(array_values(array_filter(array_map('trim', explode(',', (string) config(
    'CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173'
))))));

// Explicit allowlist; never include a file derived from request input.
if (($_GET['route'] ?? '') === 'login') {
    require_method(['POST']);
    $input = read_json_body();
    require_once __DIR__ . '/../app/controller/login.php';
    (new LoginController(new LoginModel(db())))->store($input);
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
