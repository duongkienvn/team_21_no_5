<?php
declare(strict_types=1);

// Loaded ONLY into the harness's disposable copy of db.php. Never a production endpoint.
final class ProfileFaultPDO extends PDO
{
    public function commit(): bool
    {
        $fault = getenv('PROFILE_TEST_FAULT');
        if ($fault === 'commit-before') { throw new RuntimeException('Unconfirmed commit.'); }
        $result = parent::commit();
        if ($fault === 'commit-after') { throw new RuntimeException('Lost commit acknowledgement.'); }
        if ($fault === 'lock-after') { parent::exec('UPDATE users SET status = 2 WHERE id = 1'); }
        return $result;
    }

    public function rollBack(): bool
    {
        if (getenv('PROFILE_TEST_FAULT') === 'rollback') { throw new RuntimeException('Rollback unconfirmed.'); }
        return parent::rollBack();
    }
}
