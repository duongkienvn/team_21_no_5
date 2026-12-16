<?php
declare(strict_types=1);

const AVATAR_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
const AVATAR_UPLOAD_MAX_PIXELS = 16_777_216;
const AVATAR_UPLOAD_HR = 'hr';
const AVATAR_UPLOAD_EMPLOYEE = 'employee';

final class AvatarUploadException extends RuntimeException
{
    public function __construct(public readonly string $reason)
    {
        parent::__construct('Avatar upload failed (' . $reason . ').');
    }
}

/** @internal The caller supplies a fixed scope for the feature. */
function avatar_upload_formats(string $scope): array
{
    $formats = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png'];
    return match ($scope) {
        AVATAR_UPLOAD_HR => $formats + ['gif' => 'image/gif'],
        AVATAR_UPLOAD_EMPLOYEE => $formats,
        default => throw new InvalidArgumentException('Invalid avatar scope.'),
    };
}

/** Return the canonical extension, or null for an absent optional field. Writes no files. */
function avatar_upload_validate(string $scope, array $files, ?string $contentLength = null, array $fields = []): ?string
{
    $formats = avatar_upload_formats($scope);
    $postMax = ini_parse_quantity((string) ini_get('post_max_size'));
    if ($postMax > 0 && $contentLength !== null && ctype_digit($contentLength) && (int) $contentLength > $postMax) {
        // PHP can discard both $_POST and $_FILES when the complete body exceeds this limit.
        throw new AvatarUploadException('size');
    }
    if (array_key_exists('avatar', $fields)) {
        throw new AvatarUploadException('malformed');
    }
    if (!array_key_exists('avatar', $files)) {
        return null;
    }
    $file = $files['avatar'];
    if (!is_array($file) || !is_string($file['name'] ?? null) || !is_string($file['type'] ?? null)
        || !is_string($file['tmp_name'] ?? null) || !is_int($file['error'] ?? null) || !is_int($file['size'] ?? null)
        || (array_key_exists('full_path', $file) && !is_string($file['full_path']))) {
        throw new AvatarUploadException('malformed');
    }
    $name = $file['name'];
    $temp = $file['tmp_name'];
    $fullPath = $file['full_path'] ?? $name;
    if ($file['error'] === UPLOAD_ERR_NO_FILE) {
        if ($name !== '' || $fullPath !== '' || $temp !== '' || $file['type'] !== '' || $file['size'] !== 0) {
            throw new AvatarUploadException('malformed');
        }
        return null;
    }
    if ($file['error'] !== UPLOAD_ERR_OK) {
        throw new AvatarUploadException(match ($file['error']) {
            UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => 'size',
            UPLOAD_ERR_PARTIAL => 'partial',
            UPLOAD_ERR_NO_TMP_DIR, UPLOAD_ERR_CANT_WRITE => 'storage',
            UPLOAD_ERR_EXTENSION => 'rejected',
            default => 'malformed',
        });
    }
    if ($temp === '' || str_contains($temp, "\0") || !is_uploaded_file($temp)) {
        throw new AvatarUploadException('malformed');
    }
    clearstatcache(true, $temp);
    $size = @filesize($temp);
    if ($size === false) {
        throw new AvatarUploadException('storage');
    }
    if ($size > AVATAR_UPLOAD_MAX_BYTES) {
        throw new AvatarUploadException('size');
    }
    $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    if ($size === 0 || $name === '' || $fullPath !== $name || strpbrk($name, "/\\:") !== false
        || preg_match('/[\x00-\x1f\x7f]/', $name) || !isset($formats[$extension])
        || preg_match('/(?:^|\.)(?:php\d*|phtml|pht|phar|shtml|cgi|pl|asp[x]?|jsp|js|html?|exe|bat|cmd|htaccess)\./i', $name)) {
        throw new AvatarUploadException('format');
    }
    if (!class_exists(finfo::class) || !function_exists('imagecreatefromstring')) {
        throw new AvatarUploadException('storage');
    }
    $mime = @(new finfo(FILEINFO_MIME_TYPE))->file($temp);
    $info = @getimagesize($temp);
    if ($mime !== $formats[$extension] || $info === false || $info['mime'] !== $mime
        || $info[0] <= 0 || $info[1] <= 0 || $info[0] > intdiv(AVATAR_UPLOAD_MAX_PIXELS, $info[1])) {
        throw new AvatarUploadException('format');
    }
    $bytes = @file_get_contents($temp);
    if ($bytes === false) {
        throw new AvatarUploadException('storage');
    }
    // Some decoders recover partial images. Require the format's end marker as well as a decode.
    $endMarker = match ($mime) {
        'image/jpeg' => "\xff\xd9",
        'image/png' => "IEND\xae\x42\x60\x82",
        'image/gif' => "\x3b",
    };
    if (!str_ends_with($bytes, $endMarker) || @imagecreatefromstring($bytes) === false) {
        throw new AvatarUploadException('format');
    }
    return $extension === 'jpeg' ? 'jpg' : $extension;
}

/** Persist a fresh HTTP upload. The caller owns the DB write and its transaction. */
function avatar_upload_persist(string $scope, array $files, ?string $contentLength = null, array $fields = []): ?string
{
    $extension = avatar_upload_validate($scope, $files, $contentLength, $fields);
    if ($extension === null) {
        return null;
    }
    try {
        $directory = avatar_upload_directory($scope);
        if (!is_writable($directory)) {
            throw new RuntimeException('Avatar directory is not writable.');
        }
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $filename = bin2hex(random_bytes(16)) . '.' . $extension;
            $path = $directory . DIRECTORY_SEPARATOR . $filename;
            if (!avatar_upload_try_reserve($path)) {
                continue;
            }
            if (@move_uploaded_file($files['avatar']['tmp_name'], $path)) {
                return $filename;
            }
            avatar_upload_cleanup_new($scope, $filename);
            break;
        }
    } catch (Throwable) {
        // Expose only the typed failure; filesystem paths and exception text stay private.
    }
    throw new AvatarUploadException('storage');
}

/** @internal Exclusive creation prevents overwriting another request's file on a collision. */
function avatar_upload_try_reserve(string $path): bool
{
    $reservation = @fopen($path, 'xb');
    if ($reservation !== false) {
        fclose($reservation);
        return true;
    }
    clearstatcache(true, $path);
    if (@lstat($path) !== false) {
        return false;
    }
    throw new RuntimeException('Cannot reserve an avatar path.');
}

/** Rollback compensation for a basename returned by this attempt's persist call. */
function avatar_upload_cleanup_new(string $scope, ?string $filename): string
{
    $formats = avatar_upload_formats($scope);
    if ($filename === null) {
        return 'none';
    }
    $valid = preg_match('/\A[a-f0-9]{32}\.(?:jpg|png|gif)\z/', $filename)
        && isset($formats[pathinfo($filename, PATHINFO_EXTENSION)]);
    return avatar_upload_cleanup($scope, $filename, $valid);
}

/** Clean up an old basename read from the DB, after confirmed commit. */
function avatar_upload_cleanup_replaced(PDO $db, string $scope, ?string $filename): string
{
    $formats = avatar_upload_formats($scope);
    if ($filename === null || $filename === '') {
        return 'none';
    }
    // Keep the legacy #26 basename convention; HR storage can still have employee references.
    $valid = strlen($filename) <= 250 && preg_match('/\A[a-zA-Z0-9][a-zA-Z0-9._-]*\.[a-zA-Z]+\z/', $filename)
        && isset($formats[strtolower(pathinfo($filename, PATHINFO_EXTENSION))]);
    return avatar_upload_cleanup($scope, $filename, $valid, $db);
}

/** @internal Follow #26's containment and cleanup status conventions. */
function avatar_upload_cleanup(string $scope, string $filename, bool $valid, ?PDO $db = null): string
{
    try {
        if (!$valid || ($db !== null && $db->inTransaction())) {
            throw new RuntimeException('Unsafe avatar cleanup.');
        }
        if ($db !== null) {
            $sql = $scope === AVATAR_UPLOAD_HR
                ? 'SELECT id FROM users WHERE avatar = :user_avatar UNION ALL SELECT id FROM employees WHERE avatar = :employee_avatar LIMIT 1'
                : 'SELECT id FROM employees WHERE avatar = :avatar LIMIT 1';
            $params = $scope === AVATAR_UPLOAD_HR
                ? ['user_avatar' => $filename, 'employee_avatar' => $filename]
                : ['avatar' => $filename];
            $references = $db->prepare($sql);
            if (!$references || !$references->execute($params)) {
                throw new RuntimeException('Avatar references unavailable.');
            }
            if ($references->fetchColumn() !== false) {
                return 'retained';
            }
        }
        $directory = avatar_upload_directory($scope, allowMissing: true);
        if ($directory === null) {
            return 'missing';
        }
        $path = $directory . DIRECTORY_SEPARATOR . $filename;
        clearstatcache(true, $path);
        if (is_link($path)) {
            throw new RuntimeException('Linked avatar rejected.');
        }
        if (@lstat($path) === false) {
            $entries = @scandir($directory);
            if ($entries === false || avatar_upload_has_entry($entries, $filename)) {
                throw new RuntimeException('Avatar metadata unavailable.');
            }
            return 'missing';
        }
        if (!avatar_upload_same_path(realpath($path), $path) || !is_file($path)) {
            throw new RuntimeException('Avatar escaped its directory.');
        }
        if (@unlink($path)) {
            return 'removed';
        }
        clearstatcache(true, $path);
        if (!file_exists($path) && !is_link($path)) {
            return 'missing';
        }
    } catch (Throwable) {
        // No rollback after commit. The status and log are safe for maintenance.
    }
    error_log('Avatar cleanup pending: ' . json_encode(['scope' => $scope, 'avatar' => $valid ? $filename : null]));
    return 'pending';
}

/** @internal Validate each in-app directory segment including Windows junctions. */
function avatar_upload_directory(string $scope, bool $allowMissing = false): ?string
{
    $directory = realpath(dirname(__DIR__, 2));
    if ($directory === false) {
        throw new RuntimeException('API directory unavailable.');
    }
    $segments = $scope === AVATAR_UPLOAD_HR ? ['web', 'avatar'] : ['web', 'avatar', 'employee'];
    foreach ($segments as $segment) {
        $path = $directory . DIRECTORY_SEPARATOR . $segment;
        clearstatcache(true, $path);
        $resolved = realpath($path);
        if (is_link($path)) {
            throw new RuntimeException('Linked avatar directory rejected.');
        }
        if ($resolved === false && $allowMissing && $segment !== 'web') {
            $entries = @scandir($directory);
            if ($entries !== false && !avatar_upload_has_entry($entries, $segment)) {
                return null;
            }
        }
        if (!avatar_upload_same_path($resolved, $path) || !is_dir($path) || !is_readable($path)) {
            throw new RuntimeException('Avatar directory unavailable or redirected.');
        }
        $directory = $resolved;
    }
    return $directory;
}

/** @internal */
function avatar_upload_same_path(string|false $resolved, string $expected): bool
{
    return $resolved !== false && (PHP_OS_FAMILY === 'Windows'
        ? strcasecmp($resolved, $expected) === 0
        : $resolved === $expected);
}

/** @internal NTFS names are usually case-insensitive, including for inaccessible entries. */
function avatar_upload_has_entry(array $entries, string $name): bool
{
    if (PHP_OS_FAMILY === 'Windows') {
        return in_array(strtolower($name), array_map('strtolower', $entries), true);
    }
    return in_array($name, $entries, true);
}
