<?php
declare(strict_types=1);

final class EmployeePasswordModel
{
    public function __construct(private PDO $db) {}

    public function identity(#[SensitiveParameter] string $token): ?array
    {
        $query = $this->db->prepare(
            'SELECT e.id, c.name AS company_name, c.code AS company_code,
                    e.code AS employee_code, e.name AS employee_name, e.email AS employee_email
             FROM employees e JOIN companies c ON c.id = e.company_id
             WHERE e.password_token = :token AND e.token_expired >= NOW() AND e.status = 1 LIMIT 2'
        );
        $query->execute(['token' => $token]);
        $rows = $query->fetchAll(PDO::FETCH_ASSOC);
        // Fail closed if an issuer accidentally assigns the same token to multiple accounts.
        if (count($rows) !== 1) { return null; }
        return $rows[0];
    }

    public function consume(#[SensitiveParameter] string $token, #[SensitiveParameter] string $password): ?array
    {
        $identity = $this->identity($token);
        if ($identity === null) { return null; }
        // Argon2id preserves the full 8–32 Unicode characters, avoiding bcrypt's 72-byte truncation.
        if (!in_array('argon2id', password_algos(), true)) {
            throw new RuntimeException('Employee password hashing is unavailable.');
        }
        $hash = password_hash($password, PASSWORD_ARGON2ID);
        $query = $this->db->prepare(
            'UPDATE employees SET password = :password, password_token = NULL, token_expired = NULL
             WHERE id = :id AND password_token = :token AND token_expired >= NOW() AND status = 1'
        );
        $query->execute(['password' => $hash, 'id' => $identity['id'], 'token' => $token]);
        // The predicate is rechecked by MySQL after any concurrent writer releases its row lock.
        return $query->rowCount() === 1 ? $identity : null;
    }
}
