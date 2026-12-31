<?php
declare(strict_types=1);

function attendance_csv_text(string $value): string
{
    return preg_match('/^[\p{Z}\p{C}]*[=+@\x2d\t\r\n]/u', $value) ? "'" . $value : $value;
}

function attendance_csv(AttendanceGridModel $model, int $cid, DateTimeImmutable $first, DateTimeImmutable $now,
    ?int $department, string $keyword, array $pagination): never
{
    // Encode one row at a time in memory so even a short write to disk is detectable.
    $file = tmpfile();
    $line = fopen('php://memory', 'w+b');
    if (!$file || !$line || fwrite($file, "\xEF\xBB\xBF") !== 3) {
        throw new RuntimeException('Cannot prepare CSV.');
    }
    $write = static function (array $fields) use ($file, $line): void {
        if (!rewind($line) || !($length = fputcsv($line, $fields, ',', '"', '', "\r\n"))
            || !rewind($line) || stream_copy_to_stream($line, $file, $length) !== $length) {
            throw new RuntimeException('Cannot write CSV row.');
        }
    };
    $write(['Mã', 'Họ và tên', 'Phòng ban', ...range(1, (int) $first->format('t')),
        'Công', 'Muộn', 'Sớm', 'Phép', 'KL', 'Vắng']);
    $model->read($cid, $first, $now, $department, $keyword, $pagination, static function (array $item) use ($write): void {
        $totals = $item['summary'];
        $days = array_map(static fn ($day) => $day['status'] === 'gray' ? '' : $day['status'], $item['days']);
        $write([attendance_csv_text($item['code']), attendance_csv_text($item['name']),
            attendance_csv_text($item['department_name']), ...$days, $totals['work_days'], $totals['late_count'],
            $totals['early_count'], $totals['paid_leave_days'], $totals['unpaid_leave_days'], $totals['absent_days']]);
    });
    fclose($line);
    $size = ftell($file);
    if (!$size || !fflush($file) || fstat($file)['size'] !== $size || !rewind($file)) {
        throw new RuntimeException('Incomplete CSV.');
    }
    $name = 'attendance_' . $first->format('Y-m') . '.csv';
    header('Content-Type: text/csv; charset=UTF-8');
    header('Content-Disposition: attachment; filename="' . $name . '"');
    header('Cache-Control: no-store');
    header('Content-Length: ' . $size);
    if (fpassthru($file) !== $size) {
        error_log('Incomplete attendance CSV transfer.');
    }
    fclose($file);
    exit;
}
