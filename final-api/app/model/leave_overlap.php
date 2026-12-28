<?php
declare(strict_types=1);

function check_leave_overlap(
    PDO $db, int $cid, int $eid, string $start, string $end, int $half, bool $lock, int $exceptId = 0
): void {
    // Only single-date requests can share a day with the opposite half.
    $slot = $start === $end ? $half : 0;
    $overlap = $db->prepare(
        'SELECT id FROM leave_requests WHERE company_id=? AND employee_id=? AND status IN (1,2)
         AND id<>? AND start_date<=? AND end_date>=?
         AND NOT (start_date=end_date AND start_date=? AND half_day IN (1,2) AND half_day+?=3)
         LIMIT 1' . ($lock ? ' FOR UPDATE' : '')
    );
    $overlap->execute([$cid, $eid, $exceptId, $end, $start, $start, $slot]);
    if ($overlap->fetchColumn() !== false) {
        throw new ApiException(422, 'Đã có đơn nghỉ khác trong khoảng thời gian này.');
    }
}
