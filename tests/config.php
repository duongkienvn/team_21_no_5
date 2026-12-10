<?php
declare(strict_types=1);

require __DIR__ . '/../final-api/app/common/config.php';
putenv('DB_NAME=hrm_test_config');
if (config('DB_NAME', 'hrm') !== 'hrm_test_config') {
    throw new RuntimeException('Environment must override local configuration.');
}
putenv('DB_NAME');
if (config('UNSET_FOUNDATION_KEY', 'fallback') !== 'fallback') {
    throw new RuntimeException('Missing setting must use the explicit default.');
}
putenv('DB_PASSWORD=');
if (config('DB_PASSWORD', 'fallback') !== '') {
    throw new RuntimeException('An explicitly empty environment value must be preserved.');
}
echo "PASS configuration precedence and empty values\n";
