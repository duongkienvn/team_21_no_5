<?php
declare(strict_types=1);

require_once __DIR__ . '/upload.php';

/** Only fixed application-owned paths; no CLI, request or database path input. */
function inactive_users_log_open(): array
{
    $root = realpath(dirname(__DIR__, 2));
    if ($root === false) { throw new RuntimeException('Log unavailable.'); }
    $batch = $root . DIRECTORY_SEPARATOR . 'batch';
    if (is_link($batch) || !avatar_upload_same_path(realpath($batch), $batch) || !is_dir($batch)) {
        throw new RuntimeException('Log unavailable.');
    }
    $directory = $batch . DIRECTORY_SEPARATOR . 'log';
    clearstatcache(true, $directory);
    if (@lstat($directory) === false) { @mkdir($directory, 0750); }
    if (is_link($directory) || !avatar_upload_same_path(realpath($directory), $directory)
        || !is_dir($directory) || !is_writable($directory)) { throw new RuntimeException('Log unavailable.'); }
    $path = $directory . DIRECTORY_SEPARATOR . 'delete_inactive_users.log';
    clearstatcache(true, $path);
    $metadata = @lstat($path);
    if ($metadata === false) {
        $handle = @fopen($path, 'x+b');
        if ($handle !== false) { @chmod($path, 0640); }
        else { $handle = null; }
    } else { $handle = null; }
    // The exclusive-create winner may race another invocation; validate the resulting path before append.
    if ($handle === null) {
        if (is_link($path) || !is_file($path) || !is_writable($path)
            || !avatar_upload_same_path(realpath($path), $path)) { throw new RuntimeException('Log unavailable.'); }
        $handle = @fopen($path, 'ab');
    }
    if (!is_resource($handle)) { throw new RuntimeException('Log unavailable.'); }
    $log = ['handle' => $handle, 'path' => $path, 'directory' => $directory];
    try {
        inactive_users_log_validate($log);
        inactive_users_log_lock($handle);
        if (!@flock($handle, LOCK_UN)) { throw new RuntimeException('Log lock unavailable.'); }
        return $log;
    } catch (Throwable $error) { fclose($handle); throw $error; }
}

function inactive_users_log_validate(array $log): void
{
    clearstatcache(true, $log['path']);
    clearstatcache(true, $log['directory']);
    $open = @fstat($log['handle']);
    $current = @lstat($log['path']);
    if (is_link($log['directory']) || !avatar_upload_same_path(realpath($log['directory']), $log['directory'])
        || is_link($log['path']) || !avatar_upload_same_path(realpath($log['path']), $log['path'])
        || !is_file($log['path']) || !is_writable($log['path']) || !$open || !$current
        || ($open['mode'] & 0170000) !== 0100000 || $open['nlink'] !== 1
        || $open['ino'] !== $current['ino'] || $open['dev'] !== $current['dev']) {
        throw new RuntimeException('Log path unavailable.');
    }
}

function inactive_users_log_lock($handle): void
{
    $deadline = hrtime(true) + 5_000_000_000;
    do {
        if (@flock($handle, LOCK_EX | LOCK_NB)) { return; }
        usleep(20_000);
    } while (hrtime(true) < $deadline);
    throw new RuntimeException('Log lock deadline exceeded.');
}

function inactive_users_log_write(array $log, string $result): void
{
    $handle = $log['handle'];
    inactive_users_log_lock($handle);
    $size = null;
    try {
        inactive_users_log_validate($log);
        $metadata = fstat($handle);
        $size = $metadata['size'];
        if (fseek($handle, 0, SEEK_END) !== 0) { throw new RuntimeException('Log seek failed.'); }
        $line = date('Y-m-d H:i:s') . '  ' . $result . PHP_EOL;
        for ($offset = 0; $offset < strlen($line); $offset += $written) {
            $written = @fwrite($handle, substr($line, $offset));
            if (!$written) { throw new RuntimeException('Log append failed.'); }
        }
        if (!@fflush($handle) || (function_exists('fsync') && !@fsync($handle))) {
            throw new RuntimeException('Log flush failed.');
        }
    } catch (Throwable $error) {
        if ($size !== null) { @ftruncate($handle, $size); @fflush($handle); }
        throw $error;
    } finally { @flock($handle, LOCK_UN); }
}
