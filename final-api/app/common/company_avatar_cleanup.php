<?php
declare(strict_types=1);

/** Narrow No2 post-commit cleanup. No upload/rename operation; directory comes only from trusted config. */
function company_avatar_cleanup(PDO $db, ?string $filename, int $accountId, ?Closure $remove = null): string
{
    if ($filename === null || $filename === '') { return 'none'; }
    $valid = strlen($filename) <= 250 && preg_match('/\A[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:png|jpe?g|gif)\z/iD', $filename);
    try {
        if (!$valid) { throw new RuntimeException('Unsafe avatar basename.'); }
        // Conservative across both current avatar consumers, regardless of employment/account status.
        $references = $db->prepare('SELECT id FROM users WHERE avatar=:user_avatar UNION ALL SELECT id FROM employees WHERE avatar=:employee_avatar LIMIT 1');
        $references->execute(['user_avatar' => $filename, 'employee_avatar' => $filename]);
        if ($references->fetchColumn() !== false) { return 'retained'; }
        $directory = config('AVATAR_DIRECTORY', __DIR__ . '/../../web/avatar');
        if (!is_string($directory) || $directory === '' || is_link($directory)) { throw new RuntimeException('Unsafe avatar directory.'); }
        $root = realpath($directory);
        if ($root === false) {
            $parent = realpath(dirname($directory));
            if ($parent !== false && is_readable($parent) && !file_exists($directory)) { return 'missing'; }
            throw new RuntimeException('Avatar directory unavailable.');
        }
        // PHP on Windows may report an NTFS junction as a directory rather than is_link().
        // Resolve the parent separately so a redirected storage leaf cannot silently redefine containment.
        $parent = realpath(dirname($directory));
        $expected = $parent === false ? false : $parent . DIRECTORY_SEPARATOR . basename($directory);
        if ($expected === false || (PHP_OS_FAMILY === 'Windows' ? strcasecmp($root, $expected) !== 0 : $root !== $expected)) {
            throw new RuntimeException('Redirected avatar directory rejected.');
        }
        if (!is_dir($root) || !is_readable($root)) { throw new RuntimeException('Avatar directory unavailable.'); }
        $candidate = $root . DIRECTORY_SEPARATOR . $filename;
        clearstatcache(true, $candidate);
        if (is_link($candidate)) { throw new RuntimeException('Linked avatar rejected.'); }
        if (@lstat($candidate) === false) {
            $entries = @scandir($root);
            if ($entries === false || in_array($filename, $entries, true)) { throw new RuntimeException('Avatar metadata unavailable.'); }
            return 'missing';
        }
        $resolved = realpath($candidate);
        $samePath = $resolved !== false && (PHP_OS_FAMILY === 'Windows' ? strcasecmp($resolved, $candidate) === 0 : $resolved === $candidate);
        if (!$samePath || dirname($resolved) !== $root || !is_file($resolved)) { throw new RuntimeException('Avatar containment failed.'); }
        // Internal removal boundary permits deterministic I/O failure tests and a future B-owned adapter.
        if (($remove ? $remove($resolved) : @unlink($resolved)) !== true) {
            clearstatcache(true, $resolved);
            if (!file_exists($resolved) && !is_link($resolved)) { return 'missing'; }
            throw new RuntimeException('Avatar removal failed.');
        }
        return 'removed';
    } catch (Throwable) {
        // Strict basename is safe for remediation logs; never log arbitrary stored paths or exception text.
        error_log('Company avatar cleanup pending: ' . json_encode(['account_id' => $accountId, 'avatar' => $valid ? $filename : null], JSON_UNESCAPED_SLASHES));
        return 'pending';
    }
}
