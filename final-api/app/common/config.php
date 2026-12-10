<?php
declare(strict_types=1);

/** Environment > ignored local file > explicit default. Never serve this directory. */
function config(string $key, mixed $default = null): mixed
{
    static $local = null;
    if ($local === null) {
        $path = __DIR__ . '/../../config.local.php';
        $local = is_file($path) ? require $path : [];
        if (!is_array($local)) {
            throw new RuntimeException('Local configuration must return an array.');
        }
    }
    $value = getenv($key);
    return $value !== false ? $value : ($local[$key] ?? $default);
}
