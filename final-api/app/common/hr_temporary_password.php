<?php
declare(strict_types=1);

/** No2 requires ten ASCII characters with all three classes; shuffle uses the same CSPRNG. */
function hr_temporary_password(): string
{
    $classes = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789'];
    $characters = [];
    foreach ($classes as $class) { $characters[] = $class[random_int(0, strlen($class) - 1)]; }
    $alphabet = implode('', $classes);
    for ($i = 3; $i < 10; $i++) { $characters[] = $alphabet[random_int(0, strlen($alphabet) - 1)]; }
    for ($i = 9; $i > 0; $i--) {
        $j = random_int(0, $i);
        [$characters[$i], $characters[$j]] = [$characters[$j], $characters[$i]];
    }
    return implode('', $characters);
}

function hr_password_reset_text(string $name, #[SensitiveParameter] string $password): string
{
    return "Xin chào {$name},\n\nTheo yêu cầu của bạn, quản trị viên đã cấp lại mật khẩu.\n\nMật khẩu mới: {$password}\n\nHãy đăng nhập và đổi mật khẩu ngay tại màn hình Hồ sơ.\n\nNếu bạn không yêu cầu, hãy liên hệ quản trị viên.";
}
