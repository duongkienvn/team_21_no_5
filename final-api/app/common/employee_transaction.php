<?php
declare(strict_types=1);

/** Same order as No14 punch. Lock the parent even for a previously empty day. */
function employee_transaction(
    PDO $db, int $cid, int $eid, ?int $hrId, callable $operation, ?callable $afterRollback = null
): mixed
{
    $db->exec('SET SESSION innodb_lock_wait_timeout = 5');
    $db->beginTransaction();
    $committing = false;
    try {
        $employee = $db->prepare(
            'SELECT id, name, code, email, avatar, join_date, resign_date, status, password IS NOT NULL AS has_password, leave_days_per_year
             FROM employees WHERE company_id=? AND id=? FOR UPDATE'
        );
        $employee->execute([$cid, $eid]);
        $person = $employee->fetch();
        if (!$person && $hrId !== null) {
            throw new ApiException(404, 'Không tìm thấy nhân viên.');
        }
        $company = $db->prepare(
            'SELECT c.work_start,c.work_end,c.break_start,c.break_end,c.late_grace_minutes,c.work_days,
                    c.name AS company_name,c.code AS company_code,u.id,u.email
             FROM companies c JOIN users u ON u.company_id=c.id WHERE c.id=? AND u.status=1 LOCK IN SHARE MODE'
        );
        $company->execute([$cid]);
        $settings = $company->fetch();
        if (!$settings || ($hrId !== null ? $settings['id'] !== $hrId
            : !$person || $person['status'] !== 1 || !$person['has_password'])) {
            throw new ApiException(403, 'Phiên đăng nhập không còn hợp lệ.', ['auth' => 'invalid_session']);
        }
        $result = $operation($person, $settings);
        $committing = true;
        if (!$db->commit()) {
            throw new RuntimeException('Commit unconfirmed');
        }
        return $result;
    } catch (Throwable $error) {
        $rolledBack = $db->inTransaction() && $db->rollBack();
        if (!$committing && $afterRollback !== null
            && ($rolledBack || ($error instanceof PDOException && (int) ($error->errorInfo[1] ?? 0) === 1213))) {
            $afterRollback();
        }
        if (!$committing && $error instanceof PDOException
            && in_array((int) ($error->errorInfo[1] ?? 0), [1062, 1205, 1213], true)) {
            throw new ApiException(409, 'Dữ liệu đã thay đổi hoặc đang được cập nhật. Vui lòng tải lại.');
        }
        throw $error;
    }
}

function employee_reason(mixed $value, int $limit, string $field, string $required): string
{
    $reason = is_string($value) ? preg_replace('/^\s+|\s+$/u', '', $value) : '';
    if ($reason === null || $reason === '' || !preg_match('/[^\p{C}\p{Z}]/u', $reason)) {
        throw new ApiException(422, $required, [$field => $required]);
    }
    if (mb_strlen($reason, 'UTF-8') > $limit) {
        $message = "Không nhập quá $limit ký tự.";
        throw new ApiException(422, $message, [$field => $message]);
    }
    return $reason;
}
