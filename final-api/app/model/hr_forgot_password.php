<?php
declare(strict_types=1);

final class HrForgotPasswordModel
{
    public function __construct(private PDO $db) {}

    public function request(#[SensitiveParameter] string $email): void
    {
        // One statement for every valid email; eligibility is rechecked atomically by MySQL.
        $query = $this->db->prepare('UPDATE users SET reset_requested=1, reset_requested_at=NOW() WHERE email=:email AND status=1');
        $query->execute(['email' => $email]);
    }
}
