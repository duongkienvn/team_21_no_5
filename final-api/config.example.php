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
    // Optional absolute avatar storage directory; default final-api/web/avatar. Never take from request input.
    // 'AVATAR_DIRECTORY' => '/absolute/path/to/final-api/web/avatar',
    // Mail is checked only when sending. Replace placeholders in ignored local config.
    'SMTP_HOST' => 'smtp.example.invalid',
    'SMTP_PORT' => 587,
    'SMTP_ENCRYPTION' => 'tls', // tls = required STARTTLS; smtps = implicit TLS (usually 465).
    'SMTP_USERNAME' => 'replace-with-smtp-username',
    'SMTP_PASSWORD' => 'replace-with-smtp-password',
    'MAIL_FROM_ADDRESS' => 'noreply@example.invalid',
    'MAIL_FROM_NAME' => 'HRM',
    'SMTP_TIMEOUT' => 10, // Seconds per connection/read/SMTP operation; integer 1–60.
    'FRONTEND_PUBLIC_URL' => 'https://frontend.example.invalid', // Trusted Vue deployment, optional subpath.
];
