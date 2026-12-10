<?php
// Copy to config.local.php (ignored). Environment variables take precedence.
return [
    'DB_HOST' => '127.0.0.1',
    'DB_PORT' => 3306,
    'DB_NAME' => 'hrm',
    'DB_USER' => 'root',
    'DB_PASSWORD' => '',
    'CORS_ORIGINS' => 'http://localhost:5173,http://127.0.0.1:5173',
    'SESSION_SECURE' => false, // Set true on HTTPS deployments.
];
