<?php
declare(strict_types=1);

// Private CLI-server router. This infrastructure is never deployed in the public web directory.
if (PHP_SAPI !== 'cli-server' || !preg_match('/\Ahrm_login_test_[a-f0-9]{12}\z/', getenv('DB_NAME') ?: '')) { exit(1); }
final class PasswordFixtureSession extends SessionHandler
{
    public static bool $armed = false;
    private bool $failed = false;
    private function fault(): string
    {
        $file = getenv('PROFILE_API_ROOT') . '/../session-fault';
        return is_file($file) ? trim((string) file_get_contents($file)) : (getenv('PROFILE_TEST_FAULT') ?: '');
    }
    public function destroy(string $id): bool
    {
        if (self::$armed && !$this->failed && $this->fault() === 'session-regenerate') {
            $this->failed = true; return false;
        }
        return parent::destroy($id);
    }
    public function write(string $id, string $data): bool
    {
        if (self::$armed && !$this->failed && $this->fault() === 'session-write') {
            $this->failed = true; return false;
        }
        return parent::write($id, $data);
    }
}
if (str_starts_with($_SERVER['REQUEST_URI'], '/avatar/')) { return false; }
session_set_save_handler(new PasswordFixtureSession(), true);
require getenv('PROFILE_API_ROOT') . '/web/index.php';
