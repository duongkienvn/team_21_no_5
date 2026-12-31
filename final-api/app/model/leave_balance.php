<?php
declare(strict_types=1);

/** No14/15/16 reserve annual leave in the start year. Pending count spans all years and types. */
function leave_balance(PDO $db, int $cid, int $eid, int $year, string $entitlement, bool $lock = false, bool $details = false): array
{
    $query = $db->prepare(
        'SELECT COUNT(CASE WHEN status=1 THEN 1 END) AS pending_count,
                COALESCE(SUM(CASE WHEN leave_type=1 AND status=2 AND start_date BETWEEN ? AND ? THEN days END),0) AS used_days,
                COALESCE(SUM(CASE WHEN leave_type=1 AND status=1 AND start_date BETWEEN ? AND ? THEN days END),0) AS reserved
         FROM leave_requests WHERE company_id=? AND employee_id=? AND status IN (1,2)' . ($lock ? ' FOR UPDATE' : '')
    );
    $dates = ["$year-01-01", "$year-12-31"];
    $query->execute([...$dates, ...$dates, $cid, $eid]);
    $row = $query->fetch();
    $used = (float) $row['used_days'];
    $reserved = (float) $row['reserved'];
    $balance = ['year' => $year, 'annual_remaining' => (float) $entitlement - $used - $reserved,
        'pending_count' => (int) $row['pending_count']];
    return $details ? $balance + ['entitlement' => (float) $entitlement, 'used' => $used, 'reserved' => $reserved] : $balance;
}

// Remaining already excludes all reservations. Restore this one only if counted.
function leave_before_balance(array $row, float $remaining): ?float
{
    if ($row['leave_type'] !== 1) {
        return null;
    }
    return $remaining + (in_array($row['status'], [1, 2], true) ? (float) $row['days'] : 0);
}
