<?php
declare(strict_types=1);

final class AdminCompanyAccountActionModel
{
    public const EMPLOYEES = 'Công ty đã có dữ liệu nhân viên, không thể xóa. Hãy khóa tài khoản.';
    public function __construct(private PDO $db) {}

    public function changeStatus(int $id, bool $lock): void
    {
        $statement = $this->db->prepare('UPDATE users SET status=:next WHERE id=:id AND status=:previous');
        $statement->execute(['id' => $id, 'previous' => $lock ? 1 : 2, 'next' => $lock ? 2 : 1]);
        if ($statement->rowCount() === 1) { return; }
        $exists = $this->db->prepare('SELECT id FROM users WHERE id=:id');
        $exists->execute(['id' => $id]);
        if ($exists->fetchColumn() === false) { $this->notFound(); }
        throw new ApiException(409, 'Trạng thái tài khoản đã thay đổi hoặc không cho phép thao tác này. Hãy tải lại danh sách.', ['reason' => 'invalid_status']);
    }

    /** Returns the DB-owned avatar only after commit; never delete files inside this transaction. */
    public function delete(int $id): ?string
    {
        $this->db->beginTransaction();
        try {
            $target = $this->db->prepare('SELECT company_id FROM users WHERE id=:id');
            $target->execute(['id' => $id]);
            $companyId = $target->fetchColumn();
            if ($companyId === false) { $this->notFound(); }
            $companyId = (int) $companyId;
            // Parent first: FK checks for concurrent employee/department INSERTs require a shared lock here.
            $company = $this->db->prepare('SELECT id FROM companies WHERE id=:id FOR UPDATE');
            $company->execute(['id' => $companyId]);
            if ($company->fetchColumn() === false) { $this->notFound(); }
            $target = $this->db->prepare('SELECT company_id,avatar FROM users WHERE id=:id FOR UPDATE');
            $target->execute(['id' => $id]);
            $row = $target->fetch();
            if (!$row) { $this->notFound(); }
            if ((int) $row['company_id'] !== $companyId) {
                throw new ApiException(409, 'Tài khoản đã thay đổi. Hãy tải lại danh sách.', ['reason' => 'concurrent_change']);
            }
            // Locking/current read sees employees committed while the parent lock was being acquired.
            $employees = $this->db->prepare('SELECT id FROM employees WHERE company_id=:company_id LIMIT 1 FOR UPDATE');
            $employees->execute(['company_id' => $companyId]);
            if ($employees->fetchColumn() !== false) { throw new ApiException(409, self::EMPLOYEES, ['reason' => 'has_employees']); }
            $user = $this->db->prepare('DELETE FROM users WHERE id=:id AND company_id=:company_id');
            $user->execute(['id' => $id, 'company_id' => $companyId]);
            if ($user->rowCount() !== 1) { throw new ApiException(409, 'Tài khoản đã thay đổi. Hãy tải lại danh sách.', ['reason' => 'concurrent_change']); }
            $departments = $this->db->prepare('DELETE FROM departments WHERE company_id=:company_id');
            $departments->execute(['company_id' => $companyId]);
            $company = $this->db->prepare('DELETE FROM companies WHERE id=:id');
            $company->execute(['id' => $companyId]);
            if ($company->rowCount() !== 1) { throw new ApiException(409, 'Công ty đã thay đổi. Hãy tải lại danh sách.', ['reason' => 'concurrent_change']); }
            $this->db->commit();
            return $row['avatar'];
        } catch (Throwable $failure) {
            if ($this->db->inTransaction()) {
                try { $this->db->rollBack(); } catch (Throwable) { error_log('Company account deletion rollback failed.'); }
            }
            throw $failure;
        }
    }

    private function notFound(): never
    {
        throw new ApiException(404, 'Tài khoản không tồn tại hoặc đã bị xóa.', ['reason' => 'account_not_found']);
    }
}
