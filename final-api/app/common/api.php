<?php
declare(strict_types=1);

// Controllers can throw HTTP exceptions without building JSON responses at every call site.
class ApiException extends RuntimeException
{
    public int $status;
    public array $errors;

    /**
     * Create an API error with an HTTP status, a public message, and optional
     * field-level validation errors.
     */
    public function __construct(int $status, string $message, array $errors = [])
    {
        parent::__construct($message);
        $this->status = $status;
        $this->errors = $errors;
    }
}

/**
 * Configure error logging, the timezone, JSON exception handling, and CORS.
 * Call this once before processing a request or sending any output.
 */
function api_init(array $allowedOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
]): void {
    ini_set('display_errors', '0');
    ini_set('log_errors', '1');
    error_reporting(E_ALL);
    date_default_timezone_set('Asia/Ho_Chi_Minh');

    // Return API errors as JSON; log unexpected errors without exposing details.
    set_exception_handler(function (Throwable $exception): void {
        if ($exception instanceof ApiException) {
            json_response(false, $exception->getMessage(), null, $exception->status, $exception->errors);
        }
        error_log((string) $exception);
        json_response(false, 'Server error. Please check the database settings and PHP logs.', null, 500);
    });

    handle_cors($allowedOrigins);
}

/**
 * Send the standard JSON response and terminate the current request.
 * The code field matches the HTTP status, and errors is always a JSON object.
 */
function json_response(
    bool $success,
    string $message,
    mixed $data = null,
    int $status = 200,
    array $errors = []
): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode([
        'success' => $success,
        'code' => $status,
        'message' => $message,
        'data' => $data,
        'errors' => (object) $errors,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

/**
 * Set CORS headers and reject a supplied origin if it is not in the allowlist.
 * Complete OPTIONS preflight requests with HTTP 204 and an empty response body.
 */
function handle_cors(array $allowedOrigins): void
{
    header('Vary: Origin');
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '') {
        if (!in_array($origin, $allowedOrigins, true)) {
            throw new ApiException(403, 'This origin is not allowed.');
        }
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Access-Control-Allow-Credentials: true');
    }

    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token');

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

/**
 * Return the request method when it is allowed.
 * Otherwise, set the Allow header and throw an HTTP 405 API error.
 */
function require_method(array $allowed): string
{
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($method, $allowed, true)) {
        header('Allow: ' . implode(', ', $allowed));
        throw new ApiException(405, 'HTTP method not supported.');
    }
    return $method;
}

/**
 * Read a JSON object from the request body and return its fields as an array.
 * Require application/json, enforce the 1 MB limit, and reject invalid JSON
 * or a body that is not an object.
 */
function read_json_body(): array
{
    $contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($contentType !== 'application/json') {
        throw new ApiException(415, 'Send the request with Content-Type: application/json.');
    }

    // This limit applies only to JSON. Image uploads should use a separate endpoint.
    $raw = file_get_contents('php://input', false, null, 0, 1048577);
    if ($raw === false || strlen($raw) > 1048576) {
        throw new ApiException(413, 'The request body exceeds 1 MB.');
    }
    try {
        $body = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $exception) {
        throw new ApiException(400, 'Invalid JSON content.');
    }
    if (!$body instanceof stdClass) {
        throw new ApiException(400, 'The JSON body must be an object.');
    }
    return get_object_vars($body);
}
