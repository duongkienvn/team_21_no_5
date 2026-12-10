<?php
declare(strict_types=1);

require_once __DIR__ . '/api.php';
require_once __DIR__ . '/db.php';

/** Configure cookie policy without opening a health/preflight session. */
function auth_configure_session(): void
{
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('hrm_session');
    session_set_cookie_params([
        'lifetime' => 0, 'path' => '/',
        'secure' => filter_var(config('SESSION_SECURE', false), FILTER_VALIDATE_BOOLEAN),
        'httponly' => true, 'samesite' => 'Lax',
    ]);
}

function auth_start(): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        auth_configure_session();
        if (!session_start()) { throw new RuntimeException('Unable to start session.'); }
    }
}

/** Destroy this browser's session only, including its cookie and CSRF token. */
function auth_destroy(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        $_SESSION = [];
        if (!session_destroy()) { throw new RuntimeException('Unable to destroy session.'); }
    }
    $cookie = session_get_cookie_params();
    setcookie(session_name(), '', [
        'expires' => time() - 3600, 'path' => $cookie['path'], 'domain' => $cookie['domain'],
        'secure' => $cookie['secure'], 'httponly' => $cookie['httponly'], 'samesite' => $cookie['samesite'],
    ]);
    session_id('');
}

function auth_invalid_session(): never
{
    auth_destroy();
    throw new ApiException(403, 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.', ['auth' => 'invalid_session']);
}

/** Validate the canonical Issue #2 identity, never infer authority from request fields. */
function auth_valid_identity(mixed $identity, string $role): bool
{
    $fields = [
        'admin' => ['id', 'login_id', 'role', 'logged_in_at'],
        'hr' => ['id', 'company_id', 'email', 'name', 'avatar', 'role', 'logged_in_at'],
        'employee' => ['id', 'company_id', 'code', 'name', 'role', 'logged_in_at'],
    ][$role];
    if (!is_array($identity) || count($identity) !== count($fields)
        || array_diff($fields, array_keys($identity)) || ($identity['role'] ?? null) !== $role) { return false; }
    foreach ($identity as $field => $value) {
        if (in_array($field, ['id', 'company_id'], true)) {
            if (!is_int($value) || $value < 1) { return false; }
        } elseif ($field === 'avatar' && $value === null) {
            continue;
        } elseif (!is_string($value) || !mb_check_encoding($value, 'UTF-8')) {
            return false;
        }
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $identity['logged_in_at']);
    return $date !== false && $date->format('Y-m-d H:i:s') === $identity['logged_in_at'];
}

/** Returns verified {identity,company,avatar}, null for anonymous; invalid context throws 403 and is destroyed. */
function auth_current(?PDO $connection = null): ?array
{
    auth_start();
    $roles = ['admin' => 'admin', 'user' => 'hr', 'employee' => 'employee'];
    $keys = array_values(array_filter(array_keys($roles), fn ($key) => array_key_exists($key, $_SESSION)));
    if (!$keys) { return null; }
    if (count($keys) !== 1) { auth_invalid_session(); }
    $key = $keys[0];
    $role = $roles[$key];
    $stored = $_SESSION[$key];
    if (!auth_valid_identity($stored, $role)) { auth_invalid_session(); }
    // Sessions issued before Issue #3 can acquire a nonce on GET session; a corrupt nonce is rejected.
    if (array_key_exists('csrf_token', $_SESSION)
        && (!is_string($_SESSION['csrf_token']) || !preg_match('/^[a-f0-9]{64}$/D', $_SESSION['csrf_token']))) {
        auth_invalid_session();
    }
    $connection ??= db();
    $sql = match ($role) {
        'admin' => 'SELECT id,login_id,actived_flag AS status FROM admins WHERE id=:id',
        'hr' => 'SELECT u.id,u.company_id,u.email,u.name,u.avatar,u.status,c.code AS company_code,c.name AS company_name FROM users u JOIN companies c ON c.id=u.company_id WHERE u.id=:id AND u.company_id=:cid',
        'employee' => 'SELECT e.id,e.company_id,e.code,e.name,e.avatar,e.status,e.password IS NOT NULL AS has_password,u.status AS hr_status,c.code AS company_code,c.name AS company_name FROM employees e JOIN companies c ON c.id=e.company_id LEFT JOIN users u ON u.company_id=e.company_id WHERE e.id=:id AND e.company_id=:cid',
    };
    $query = $connection->prepare($sql);
    $query->execute(['id' => $stored['id']] + ($role === 'admin' ? [] : ['cid' => $stored['company_id']]));
    $row = $query->fetch();
    if (!$row || (int) $row['status'] !== 1
        || ($role === 'employee' && ((int) $row['hr_status'] !== 1 || !(int) $row['has_password']))) {
        auth_invalid_session();
    }
    // Refresh safe profile metadata; preserve this session's login time, not another browser's last_login.
    $identity = ['id' => (int) $row['id']];
    $company = null;
    if ($role === 'admin') {
        $identity['login_id'] = $row['login_id'];
    } else {
        $identity['company_id'] = (int) $row['company_id'];
        if ($role === 'hr') {
            $identity += ['email' => $row['email'], 'name' => $row['name'], 'avatar' => $row['avatar']];
        } else {
            $identity += ['code' => $row['code'], 'name' => $row['name']];
        }
        $company = ['id' => (int) $row['company_id'], 'code' => $row['company_code'], 'name' => $row['company_name']];
    }
    $identity += ['role' => $role, 'logged_in_at' => $stored['logged_in_at']];
    $_SESSION[$key] = $identity;
    return ['identity' => $identity, 'company' => $company, 'avatar' => $row['avatar'] ?? null];
}

function auth_is_authenticated(?PDO $connection = null): bool
{
    return auth_current($connection) !== null;
}

function auth_csrf_token(): string
{
    auth_start();
    if (!is_string($_SESSION['csrf_token'] ?? null) || !preg_match('/^[a-f0-9]{64}$/D', $_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

/** Explicitly call for login; require_auth automatically calls it for all protected writes. */
function auth_require_csrf(): void
{
    auth_start();
    $stored = $_SESSION['csrf_token'] ?? null;
    $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? null;
    if (!is_string($stored) || !is_string($provided) || !preg_match('/^[a-f0-9]{64}$/D', $stored)
        || !hash_equals($stored, $provided)) {
        throw new ApiException(403, 'Phiên bảo mật không hợp lệ. Vui lòng tải lại và thử lại.', ['auth' => 'csrf']);
    }
}

/** Require a verified account and, on writes, a session-bound CSRF header. */
function require_auth(?PDO $connection = null): array
{
    $account = auth_current($connection);
    if ($account === null) { throw new ApiException(403, 'Vui lòng đăng nhập.', ['auth' => 'unauthenticated']); }
    if (!in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD', 'OPTIONS'], true)) { auth_require_csrf(); }
    return $account;
}

function require_role(string|array $roles, ?PDO $connection = null): array
{
    $account = require_auth($connection);
    if (!in_array($account['identity']['role'], (array) $roles, true)) {
        throw new ApiException(403, 'Bạn không có quyền truy cập chức năng này.', ['auth' => 'forbidden']);
    }
    return $account;
}

function auth_company_id(?PDO $connection = null): int
{
    return require_role(['hr', 'employee'], $connection)['identity']['company_id'];
}

function auth_employee_id(?PDO $connection = null): int
{
    return require_role('employee', $connection)['identity']['id'];
}

/** Safe login/session response; csrf_token is the sole permitted security token in JSON. */
function auth_payload(?array $account): array
{
    $identity = $account['identity'] ?? null;
    return [
        'authenticated' => $identity !== null, 'role' => $identity['role'] ?? null,
        'identity' => $identity, 'company' => $account['company'] ?? null,
        'display_name' => $identity['name'] ?? $identity['login_id'] ?? null,
        'avatar' => $account['avatar'] ?? $identity['avatar'] ?? null,
        'employee_code' => ($identity['role'] ?? null) === 'employee' ? $identity['code'] : null,
        'logged_in_at' => $identity['logged_in_at'] ?? null,
        'csrf_token' => auth_csrf_token(),
    ];
}

/** Called only with a server-verified identity from LoginController. Clears the entire pre-session. */
function auth_login(array $identity, ?array $company, ?string $avatar = null): array
{
    auth_start();
    if (!session_regenerate_id(true)) { throw new RuntimeException('Unable to regenerate session.'); }
    $_SESSION = [];
    $key = ['admin' => 'admin', 'hr' => 'user', 'employee' => 'employee'][$identity['role']];
    $_SESSION[$key] = $identity;
    $data = auth_payload(['identity' => $identity, 'company' => $company, 'avatar' => $avatar]);
    if (!session_write_close()) { throw new RuntimeException('Unable to persist session.'); }
    return $data;
}
