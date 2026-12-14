<?php
declare(strict_types=1);

require_once __DIR__ . '/../final-api/app/common/work_time.php';

$passed = $failed = 0;
function workCase(string $name, mixed $expected, callable $evaluate): void
{
    global $passed, $failed;
    try {
        $actual = $evaluate();
    } catch (InvalidArgumentException $exception) {
        $actual = $exception::class;
    }
    if ($actual === $expected) {
        $passed++;
        return;
    }
    $failed++;
    fwrite(STDERR, "$name failed. Expected " . var_export($expected, true) . ', got ' . var_export($actual, true) . PHP_EOL);
}

date_default_timezone_set('America/Los_Angeles');
$company = [
    'work_start' => '08:30', 'work_end' => '17:30:00',
    'break_start' => '12:00', 'break_end' => '13:00:00',
    'late_grace_minutes' => '5', 'work_days' => '1,2,3,4,5',
];
$schedule = work_time_config($company);
$noBreak = work_time_config(['break_start' => null, 'break_end' => null] + $company);
$invalid = InvalidArgumentException::class;
workCase('canonical weekdays', [2, 6], fn () => work_time_config(['work_days' => [6, '2', 2]] + $company)['weekdays']);
foreach ([
    ['08:29:59', 0, 0], ['08:30:00', 0, 0], ['08:30:01', 0, 0], ['08:31:00', 0, 1],
    ['08:35:00', 5, 0], ['08:35:01', 5, 5], ['08:36:00', 5, 6],
    ['09:30:00', 60, 0], ['09:30:01', 60, 60],
] as [$in, $grace, $late]) {
    workCase("late $in/$grace", $late, fn () => work_time_attendance(
        '2024-02-29', "2024-02-29 $in", null, ['grace_minutes' => $grace] + $schedule
    )['late_minutes']);
}

foreach ([
    ['08:00', '18:00', 0, 540], ['08:30', '17:00', 30, 450], ['08:30', '17:30', 0, 480],
    ['11:00', '12:00', 330, 60], ['13:00', '14:00', 210, 60],
    ['11:30', '12:30', 300, 30], ['12:30', '13:30', 240, 30],
    ['12:10', '12:50', 280, 0], ['11:59:30', '13:00:30', 269, 1],
    ['17:29:59', '17:30:00', 0, 0], ['16:00', '17:29:59', 0, 89],
] as [$in, $out, $early, $work]) {
    workCase("break and checkout {$in}–$out", [$early, $work], function () use ($schedule, $in, $out) {
        $result = work_time_attendance('2024-02-29', "2024-02-29 $in", "2024-02-29 $out", $schedule);
        return [$result['early_minutes'], $result['work_minutes']];
    });
}
workCase('NULL break', 540, fn () => work_time_attendance('2024-02-29', '2024-02-29 08:30', '2024-02-29 17:30', $noBreak)['work_minutes']);
workCase('no punches', [0, 0, 0], fn () => array_values(work_time_attendance('2024-02-29', null, null, $schedule)));
workCase('missing checkout', [6, 0, 0], fn () => array_values(work_time_attendance('2024-02-29', '2024-02-29 08:36', null, $schedule)));
foreach ([
    [null, '2024-02-29 12:00'], ['2024-02-29 12:00', '2024-02-29 12:00'],
    ['2024-02-29 12:00', '2024-02-29 11:59:59'], ['2024-02-29 12:00', '2024-03-01 01:00'],
    ['2024-02-28 12:00', null], ['2024-02-29T12:00', null], ['2024-02-29 24:00:00', null],
    ['2024-02-29 08:30:60', null], ['2024-02-29 08:30:00+07:00', null],
] as [$in, $out]) {
    workCase("invalid punches $in/$out", $invalid, fn () => work_time_attendance('2024-02-29', $in, $out, $schedule));
}
foreach ([
    ['work_start' => '8:30'], ['work_end' => '03:30'], ['work_end' => '08:30'],
    ['break_start' => null], ['break_end' => null], ['break_end' => '18:00'],
    ['break_start' => '08:00'], ['break_end' => '12:00'], ['break_start' => '14:00'],
    ['late_grace_minutes' => -1], ['late_grace_minutes' => '61'], ['late_grace_minutes' => 0.0],
    ['late_grace_minutes' => false], ['work_days' => '1,0'], ['work_days' => ''],
    ['work_days' => [false]], ['work_days' => ['T2' => 1]], ['work_days' => null],
] as $override) {
    workCase('invalid config ' . json_encode($override), $invalid, fn () => work_time_config($override + $company));
}
workCase('missing break keys', $invalid, fn () => work_time_config(array_diff_key($company, ['break_start' => true])));
foreach (['2023-02-29', '2024-02-30', '2024-2-29', '2024-04-31', '0000-01-01', "2024-01-01\n"] as $date) {
    workCase("invalid date $date", $invalid, fn () => is_work_day($date, $schedule));
}
$oneDay = work_time_config(['work_days' => '6'] + $company);
$tueToSat = work_time_config(['work_days' => '2,3,4,5,6'] + $company);
foreach ([
    ['2024-02-29', '2024-02-29', 0, $schedule, 2],
    ['2024-02-29', '2024-02-29', 1, $schedule, 1],
    ['2024-02-29', '2024-02-29', '2', $schedule, 1],
    ['2024-03-02', '2024-03-02', 2, $schedule, 0],
    ['2024-03-02', '2024-03-02', 2, $tueToSat, 1],
    ['2024-02-29', '2024-03-04', 0, $schedule, 6],
    ['2023-12-30', '2024-01-06', 0, $oneDay, 4],
    ['2024-02-29', '2024-03-01', 1, $schedule, $invalid],
    ['2024-03-01', '2024-02-29', 0, $schedule, $invalid],
    ['2024-02-29', '2024-02-29', 3, $schedule, $invalid],
    ['2024-02-29', '2024-02-29', true, $schedule, $invalid],
] as [$start, $end, $half, $calendar, $expected]) {
    workCase("leave {$start}–$end/$half", $expected, fn () => work_time_leave_units($start, $end, $half, $calendar));
}

$now = new DateTimeImmutable('2024-03-04T10:30:01Z');
$inOnly = ['check_in' => '08:45', 'check_out' => null, 'late_minutes' => 15, 'early_minutes' => 0];
$complete = ['check_in' => '08:30', 'check_out' => '17:30', 'late_minutes' => 0, 'early_minutes' => 0];
foreach ([
    ['2024-03-05', $inOnly, [1 => 1], null, null, ''],
    ['2024-03-03', null, [1 => 1], null, null, 'gray'],
    ['2024-03-03', $complete, [], null, null, '✓'],
    ['2024-03-04', $inOnly, [1 => 2], null, null, '½P'],
    ['2024-03-04', $inOnly, [1 => 1, 2 => 4], null, null, 'P'],
    ['2024-03-04', $inOnly, [2 => 3], null, null, 'KL'],
    ['2024-03-04', $inOnly, [], null, null, '•'],
    ['2024-03-01', $inOnly, [], null, null, 'T'],
    ['2024-03-01', ['late_minutes' => 3] + $complete, [], null, null, 'M'],
    ['2024-03-01', ['early_minutes' => 3] + $complete, [], null, null, 'S'],
    ['2024-03-01', ['early_minutes' => 3, 'late_minutes' => 1] + $complete, [], null, null, 'MS'],
    ['2024-03-01', null, [], '2024-03-02', null, 'gray'],
    ['2024-03-01', null, [], null, '2024-02-29', 'gray'],
    ['2024-03-01', null, [], '2024-03-01', '2024-03-01', 'V'],
    ['2024-03-04', null, [], null, null, 'V'],
] as [$date, $attendance, $slots, $join, $resign, $expected]) {
    workCase("status $expected on $date", $expected, fn () => work_time_status($date, $now, $schedule, $attendance, $slots, $join, $resign));
}
workCase('absence only after end', '', fn () => work_time_status('2024-03-04', new DateTimeImmutable('2024-03-04T10:30:00Z'), $schedule));
workCase('UTC day rolls over in Vietnam', '•', fn () => work_time_status('2024-03-04', new DateTimeImmutable('2024-03-03T18:00:00Z'), $schedule, $inOnly));
$requests = [
    ['half_day' => '0', 'leave_type' => '4'],
    ['half_day' => '1', 'leave_type' => '3'],
    ['half_day' => '2', 'leave_type' => '2'],
    ['half_day' => '2', 'leave_type' => '2'],
];
workCase('dedup and overlap precedence', [1 => 3, 2 => 2], fn () => work_time_leave_slots($requests));
workCase('dedup and overlap precedence reversed', [1 => 3, 2 => 2], fn () => work_time_leave_slots(array_reverse($requests)));

foreach ([
    ['13:00', '16:00', [1 => 1], $schedule, 1],
    ['08:30', '12:00', [1 => 1], $schedule, 0],
    ['08:30', '13:00', [1 => 1], $schedule, 0],
    ['08:30', '13:00:01', [1 => 1], $schedule, 1],
    ['09:00', '12:00', [2 => 3], $schedule, 1],
    ['12:59:59', '13:10', [1 => 1], $noBreak, 1],
    ['08:30', '17:00', [1 => 1, 2 => 2], $schedule, 2],
    ['08:30', null, [], $schedule, 0],
] as [$in, $out, $slots, $config, $expected]) {
    workCase("work credit $in/$out", $expected, fn () => work_time_attended_units('2024-02-29', [
        'check_in' => "2024-02-29 $in",
        'check_out' => $out === null ? null : "2024-02-29 $out",
    ], $slots, $config));
}

echo "work_time: $passed passed, $failed failed." . PHP_EOL;
exit((int) ($failed > 0));
