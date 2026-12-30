<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/upload.php';
require_once __DIR__ . '/../common/config.php';

final class InactiveUsersBatchException extends RuntimeException
{
    public function __construct(public readonly string $outcome) { parent::__construct($outcome); }
}

final class InactiveUsersModel
{
    public function __construct(private PDO $db) {}

    public function deleteExpired(): array
    {
        $committing = false;
        $oldWait = null;
        $rows = [];
        try {
            $oldWait = (int) $this->db->query('SELECT @@SESSION.innodb_lock_wait_timeout')->fetchColumn();
            $this->db->exec('SET SESSION innodb_lock_wait_timeout=5');
            if (!$this->db->beginTransaction()) { throw new RuntimeException('Transaction unavailable.'); }
            // One database-clock cutoff for selection AND every conditional delete, including lock waits.
            $cutoff = $this->db->query('SELECT NOW() - INTERVAL 1 DAY')->fetchColumn();
            if (!is_string($cutoff)) { throw new RuntimeException('Database clock unavailable.'); }
            $candidates = $this->db->prepare('SELECT id FROM users FORCE INDEX (idx_user_status_created)
                WHERE status=0 AND created<:cutoff ORDER BY id');
            $candidates->execute(['cutoff' => $cutoff]);
            $ids = $candidates->fetchAll(PDO::FETCH_COLUMN);
            // Match No4's PRIMARY-before-secondary order, without locking a company after a user.
            // The index discovery is not authority: each current row is rechecked under its own lock.
            $select = $this->db->prepare('SELECT id,avatar FROM users WHERE id=:id AND status=0 AND created<:cutoff FOR UPDATE');
            foreach ($ids as $id) {
                $select->execute(['id' => (int) $id, 'cutoff' => $cutoff]);
                $row = $select->fetch(PDO::FETCH_ASSOC);
                if ($row !== false) { $rows[] = $row; }
            }
            $delete = $this->db->prepare('DELETE FROM users WHERE id=:id AND status=0 AND created<:cutoff');
            foreach ($rows as $row) {
                $delete->execute(['id' => (int) $row['id'], 'cutoff' => $cutoff]);
                if ($delete->rowCount() !== 1) { throw new RuntimeException('Selected/deleted set mismatch.'); }
            }
            $committing = true;
            if (!$this->db->commit()) { throw new RuntimeException('Commit not confirmed.'); }
        } catch (Throwable) {
            $rolledBack = false;
            try { if ($this->db->inTransaction()) { $rolledBack = $this->db->rollBack(); } } catch (Throwable) {}
            throw new InactiveUsersBatchException(!$committing && $rolledBack ? 'database_rolled_back' : 'transaction_outcome_unknown');
        } finally {
            if ($oldWait !== null) {
                try { $this->db->exec('SET SESSION innodb_lock_wait_timeout=' . $oldWait); } catch (Throwable) {}
            }
        }
        // No company/business-table mutation and no filesystem work before acknowledged commit.
        $pending = 0;
        $avatars = array_unique(array_column($rows, 'avatar'), SORT_STRING);
        foreach ($avatars as $avatar) {
            try {
                // HR uploads use web/avatar. Never silently delete from a root different from trusted config.
                $configured = config('AVATAR_DIRECTORY');
                if ($avatar !== null && $avatar !== '' && $configured !== null) {
                    $expected = realpath(dirname(__DIR__, 2)) . DIRECTORY_SEPARATOR . 'web' . DIRECTORY_SEPARATOR . 'avatar';
                    $normalized = is_string($configured) ? rtrim(str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $configured), DIRECTORY_SEPARATOR) : false;
                    if (!avatar_upload_same_path($normalized, $expected)) { throw new RuntimeException('Avatar root configuration mismatch.'); }
                }
                $state = avatar_upload_cleanup_replaced($this->db, AVATAR_UPLOAD_HR, $avatar);
            }
            catch (Throwable) { $state = 'pending'; }
            if ($state === 'pending') { $pending++; }
        }
        return ['deleted' => count($rows), 'cleanup_pending' => $pending];
    }
}
