<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

function db(): PDO
{
    // Reuse one connection per request instead of opening one for every query.
    static $connection = null;
    if ($connection instanceof PDO) {
        return $connection;
    }

    // Keep the starter's PDO connection; resolve settings outside the public root.
    $config = [
        'host' => config('DB_HOST', '127.0.0.1'),
        'port' => config('DB_PORT', 3306),
        'name' => config('DB_NAME', 'hrm'),
        'username' => config('DB_USER', 'root'),
        'password' => config('DB_PASSWORD', ''),
    ];
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $config['host'],
        $config['port'],
        $config['name']
    );

    $connection = new PDO($dsn, $config['username'], $config['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_STRINGIFY_FETCHES => false,
    ]);
    $connection->exec("SET time_zone = '+07:00'");
    return $connection;
}
