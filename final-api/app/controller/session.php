<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/auth.php';

class SessionController
{
    public function show(): never
    {
        require_method(['GET']);
        // Anonymous bootstrap supplies the synchronizer token for login CSRF protection.
        json_response(true, 'Session ready.', auth_payload(auth_current()));
    }

    public function destroy(): never
    {
        require_method(['POST']);
        require_auth(); // Includes CSRF; invalid/forbidden requests never clear a valid session.
        auth_destroy();
        json_response(true, 'Đã đăng xuất.');
    }
}
