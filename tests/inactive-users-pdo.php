<?php
declare(strict_types=1);

// Only appended to db.php in the disposable API copy, never installed in the application.
if (!preg_match('/\Ahrm_registration_test_[a-f0-9]{12}\z/', getenv('DB_NAME') ?: '')) { exit(1); }
function inactive_batch_barrier(string $phase, PDO $db): void
{
    echo json_encode(['phase' => $phase, 'owner' => (int) $db->query('SELECT CONNECTION_ID()')->fetchColumn()]) . "\n";
    flush(); stream_set_timeout(STDIN, 10);
    if (trim(fgets(STDIN) ?: '') !== 'continue') { throw new RuntimeException('Private batch barrier aborted.'); }
}
final class InactiveBatchFixturePDO extends PDO
{
    public function __construct(#[SensitiveParameter] ...$arguments)
    {
        parent::__construct(...$arguments);
        $this->exec('SET timestamp=' . (int) getenv('REGISTRATION_TEST_CLOCK'));
        $this->setAttribute(PDO::ATTR_STATEMENT_CLASS, [InactiveBatchFixtureStatement::class]);
    }
    public function commit(): bool
    {
        $mode = PHP_SAPI === 'cli' ? getenv('BATCH_TEST_MODE') : '';
        if ($mode === 'before-commit') { inactive_batch_barrier('deleted', $this); }
        if ($mode === 'commit-before') { throw new PDOException('Private commit not acknowledged.'); }
        $result = parent::commit();
        if ($mode === 'commit-after') { throw new PDOException('Private commit acknowledgement lost.'); }
        if ($mode === 'after-commit') { inactive_batch_barrier('committed', $this); }
        if ($mode === 'log-rotate') {
            $log = getenv('REGISTRATION_API_ROOT') . '/batch/log/delete_inactive_users.log';
            if (!rename($log, $log . '.rotated')) { throw new RuntimeException('Private log rotation failed.'); }
        }
        return $result;
    }
    public function rollBack(): bool
    {
        if (getenv('BATCH_TEST_MODE') === 'rollback') { throw new PDOException('Private rollback unconfirmed.'); }
        return parent::rollBack();
    }
    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        $mode = PHP_SAPI === 'cli' ? getenv('BATCH_TEST_MODE') : '';
        if (str_starts_with($query, 'DELETE FROM users WHERE id=')) {
            if ($mode === 'selected') { inactive_batch_barrier('selected', $this); }
            if ($mode === 'advance-clock') { $this->exec('SET timestamp=' . ((int) getenv('REGISTRATION_TEST_CLOCK') + 86400)); }
            if ($mode === 'change-status') {
                $change = $this->prepare('UPDATE users SET status=1 WHERE id=?');
                $change->execute([(int) getenv('BATCH_TEST_ID')]);
            }
        }
        return parent::prepare($query, $options);
    }
}
final class InactiveBatchFixtureStatement extends PDOStatement
{
    private int $deletes = 0;
    protected function __construct() {}
    public function execute(?array $params = null): bool
    {
        $mode = PHP_SAPI === 'cli' ? getenv('BATCH_TEST_MODE') : '';
        $deleting = str_starts_with($this->queryString, 'DELETE FROM users WHERE id=');
        if ($deleting && ++$this->deletes === 2 && in_array($mode, ['delete-error', 'rollback'], true)) {
            throw new PDOException('Private database write failure.');
        }
        $result = parent::execute($params);
        return $result;
    }
    public function rowCount(): int
    {
        if (getenv('BATCH_TEST_MODE') === 'rowcount' && str_starts_with($this->queryString, 'DELETE FROM users WHERE id=')) { return 0; }
        return parent::rowCount();
    }
}
