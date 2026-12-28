<?php
declare(strict_types=1);

/** No14/15/16 reserve annual leave in the start year. Pending count spans all years and types. */
function leave_balance(PDO $db, int $cid, int $eid, int $year, string $entitlement, bool $lock = false): array
{
    $query = $db->prepare(
        'SELECT COUNT(CASE WHEN status=1 THEN 1 END) AS pending_count,
                2 * (CAST(? AS DECIMAL(3,1)) - COALESCE(SUM(CASE WHEN leave_type=1
                    AND start_date BETWEEN ? AND ? THEN days END),0)) AS units
         FROM leave_requests WHERE company_id=? AND employee_id=? AND status IN (1,2)' . ($lock ? ' FOR UPDATE' : '')
    );
    $query->execute([$entitlement, "$year-01-01", "$year-12-31", $cid, $eid]);
    $row = $query->fetch();
    return ['year' => $year, 'annual_remaining' => (int) $row['units'] / 2, 'pending_count' => (int) $row['pending_count']];
}

// Remaining already excludes all reservations. Restore this one only if counted.
function leave_before_balance(array $row, float $remaining): ?float
{
    if ($row['leave_type'] !== 1) {
        return null;
    }
    return $remaining + (in_array($row['status'], [1, 2], true) ? (float) $row['days'] : 0);
}
