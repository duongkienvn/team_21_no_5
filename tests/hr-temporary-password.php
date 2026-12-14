<?php
declare(strict_types=1);
require __DIR__.'/../final-api/app/common/hr_temporary_password.php';
for ($i=0;$i<512;$i++) {
    $password=hr_temporary_password();
    if (preg_match('/\A[A-Za-z0-9]{10}\z/D',$password)!==1 || !preg_match('/[A-Z]/',$password) || !preg_match('/[a-z]/',$password) || !preg_match('/[0-9]/',$password)) { throw new RuntimeException('Password structural invariant failed.'); }
    if ($i<3 && !password_verify($password,password_hash($password,PASSWORD_BCRYPT))) { throw new RuntimeException('Hash verification failed.'); }
    $password='';
}
echo "512 password structural samples and 3 bcrypt checks passed.\n";
