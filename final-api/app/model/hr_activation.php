<?php
declare(strict_types=1);

final class HrActivationModel
{
    public function __construct(private PDO $db) {}

    public function activate(#[SensitiveParameter] string $token): string
    {
        $oldWait = null;
        try {
            $oldWait = (int) $this->db->query('SELECT @@SESSION.innodb_lock_wait_timeout')->fetchColumn();
            $this->db->exec('SET SESSION innodb_lock_wait_timeout=5');
            $this->db->beginTransaction();
            $query = $this->db->prepare('SELECT id FROM users WHERE activation_token=:token ORDER BY id LIMIT 2');
            $query->execute(['token' => $token]);
            $rows = $query->fetchAll(PDO::FETCH_ASSOC);
            $outcome = 'invalid';
            if (count($rows) === 1) {
                $id = (int) $rows[0]['id'];
                // Serialize consumers on the PRIMARY row before locking the token index range.
                // Locking that range first can deadlock concurrent consumers while clearing its entry.
                $query = $this->db->prepare('SELECT id FROM users WHERE id=:id FOR UPDATE');
                $query->execute(['id' => $id]);
                $query->fetch();
                $query = $this->db->prepare('SELECT id FROM users WHERE activation_token=:token ORDER BY id LIMIT 2 FOR UPDATE');
                $query->execute(['token' => $token]);
                $current = $query->fetchAll(PDO::FETCH_ASSOC);
                if (count($current) === 1 && (int) $current[0]['id'] === $id) { $outcome = $this->linkState($id, $token); }
            }
            if ($outcome === 'valid') {
                $query = $this->db->prepare(
                    'UPDATE users SET status=1,activation_token=NULL,token_expired=NULL
                     WHERE id=:id AND activation_token=:token AND status=0 AND token_expired>=NOW()'
                );
                $query->execute(['id' => (int) $rows[0]['id'], 'token' => $token]);
                if ($query->rowCount() === 1) {
                    if (!$this->db->commit()) { throw new RuntimeException('Activation commit not confirmed.'); }
                    return 'success';
                }
                // Time may cross the expiry boundary between validation and UPDATE; never claim success twice.
                $outcome = $this->linkState((int) $rows[0]['id'], $token);
                if ($outcome === 'valid') { throw new RuntimeException('Activation update not confirmed.'); }
            }
            if (!$this->db->rollBack()) { throw new RuntimeException('Activation rollback not confirmed.'); }
            return $outcome;
        } catch (Throwable $failure) {
            if ($this->db->inTransaction()) {
                try { $this->db->rollBack(); } catch (Throwable) { /* Controller returns a generic service error. */ }
            }
            throw $failure;
        } finally {
            if ($oldWait !== null) {
                try { $this->db->exec('SET SESSION innodb_lock_wait_timeout=' . $oldWait); } catch (Throwable) { /* Preserve the operation outcome. */ }
            }
        }
    }

    private function linkState(int $id, #[SensitiveParameter] string $token): string
    {
        // NOW() is statement-start time in MySQL: evaluate it AFTER the locking read has completed.
        $query = $this->db->prepare(
            "SELECT CASE WHEN status<>0 OR activation_token IS NULL OR activation_token<>:token OR token_expired IS NULL THEN 'invalid'
                         WHEN token_expired<NOW() THEN 'expired' ELSE 'valid' END
             FROM users WHERE id=:id FOR UPDATE"
        );
        $query->execute(['token' => $token, 'id' => $id]);
        return $query->fetchColumn() ?: 'invalid';
    }
}
