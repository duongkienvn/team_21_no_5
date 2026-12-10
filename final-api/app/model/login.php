<?php
declare(strict_types=1);

class LoginModel
{
    public function __construct(private PDO $db) {}

    public function company(string $code): ?array
    {
        $query = $this->db->prepare('SELECT id, code, name FROM companies WHERE code = :code');
        $query->execute(['code' => $code]);
        return $query->fetch() ?: null;
    }

    public function employee(int $companyId, string $email): ?array
    {
        $query = $this->db->prepare(
            'SELECT e.id, e.company_id, e.code, e.name, e.avatar, e.password, e.status, u.status AS hr_status '
            . 'FROM employees e LEFT JOIN users u ON u.company_id = e.company_id '
            . 'WHERE e.company_id = :company_id AND e.email = :email'
        );
        $query->execute(['company_id' => $companyId, 'email' => $email]);
        return $query->fetch() ?: null;
    }

    public function hr(string $email): ?array
    {
        $query = $this->db->prepare(
            'SELECT u.id, u.company_id, u.email, u.name, u.avatar, u.password, u.status, '
            . 'c.code AS company_code, c.name AS company_name FROM users u '
            . 'JOIN companies c ON c.id = u.company_id WHERE u.email = :email'
        );
        $query->execute(['email' => $email]);
        return $query->fetch() ?: null;
    }

    public function admin(string $loginId): ?array
    {
        $query = $this->db->prepare('SELECT id, login_id, password, actived_flag FROM admins WHERE login_id = :login_id');
        $query->execute(['login_id' => $loginId]);
        return $query->fetch() ?: null;
    }

    public function recordLogin(string $role, int $id, string $loggedInAt): void
    {
        // Identifiers come from this fixed map, never a request field.
        $table = ['admin' => 'admins', 'hr' => 'users', 'employee' => 'employees'][$role];
        $query = $this->db->prepare("UPDATE $table SET last_login = :logged_in_at WHERE id = :id");
        $query->execute(['logged_in_at' => $loggedInAt, 'id' => $id]);
    }
}
