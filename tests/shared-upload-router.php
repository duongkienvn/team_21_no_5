<?php
declare(strict_types=1);

// Test-only router, copied outside the scratch document root by the HTTP harness.
if ($_SERVER['REQUEST_URI'] === '/ready') {
    echo 'ready';
    return;
}
if (str_starts_with($_SERVER['REQUEST_URI'], '/avatar/')) {
    return false;
}

require __DIR__ . '/app/common/upload.php';

header('Content-Type: application/json');
$scope = $_GET['scope'] ?? 'hr';
$mode = $_GET['mode'] ?? 'validate';
$files = $_FILES;
$fields = $_POST;
$length = $_SERVER['CONTENT_LENGTH'] ?? null;
try {
    if (isset($_GET['error'])) {
        $files['avatar'] = ['name' => 'test.png', 'type' => '', 'size' => 0, 'tmp_name' => '', 'error' => (int) $_GET['error']];
    }
    if ($mode === 'reported-size') {
        $files['avatar']['size'] = 1;
    }
    if ($mode === 'validate') {
        $result = avatar_upload_validate($scope, $files, $length, $fields);
    } elseif (in_array($mode, ['persist', 'reported-size'], true)) {
        $result = avatar_upload_persist($scope, $files, $length, $fields);
    } elseif ($mode === 'recheck') {
        avatar_upload_validate($scope, $files, $length, $fields);
        file_put_contents($files['avatar']['tmp_name'], 'harmless damaged fixture');
        $result = avatar_upload_persist($scope, $files, $length, $fields);
    } elseif ($mode === 'collision') {
        $result = avatar_upload_try_reserve(__DIR__ . '/web/avatar/shared.png');
    } else {
        $db = new PDO('sqlite:' . __DIR__ . '/fixture.sqlite');
        $db->exec('CREATE TABLE IF NOT EXISTS users (id INT PRIMARY KEY, avatar TEXT);
            CREATE TABLE IF NOT EXISTS employees (id INT PRIMARY KEY, avatar TEXT)');
        $table = $scope === 'hr' ? 'users' : 'employees';
        $old = $_GET['old'] ?? null;
        if ($mode === 'company-cleanup') {
            require_once __DIR__ . '/app/common/config.php';
            require_once __DIR__ . '/app/common/company_avatar_cleanup.php';
            $result = company_avatar_cleanup($db, $old, 1);
        } elseif ($mode === 'cleanup') {
            $result = avatar_upload_cleanup_replaced($db, $scope, $old);
        } elseif ($mode === 'reference') {
            $db->prepare("INSERT INTO $table (id, avatar) VALUES (?, ?)")->execute([(int) $_GET['id'], $old]);
            $result = 'inserted';
        } else {
            $db->beginTransaction();
            $new = avatar_upload_persist($scope, $files, $length, $fields);
            try {
                $db->prepare("UPDATE $table SET avatar = ? WHERE id = 1")->execute([$new]);
                if ($mode === 'rollback') {
                    $db->exec("INSERT INTO $table VALUES (1, NULL)"); // Real duplicate primary-key failure.
                }
                $db->commit();
            } catch (PDOException $exception) {
                $db->rollBack();
                $result = ['new' => $new, 'cleanup' => avatar_upload_cleanup_new($scope, $new)];
                echo json_encode(['result' => $result, 'stored' => $db->query("SELECT avatar FROM $table WHERE id = 1")->fetchColumn()]);
                return;
            }
            $result = ['new' => $new, 'cleanup' => avatar_upload_cleanup_replaced($db, $scope, $old)];
            echo json_encode(['result' => $result, 'stored' => $db->query("SELECT avatar FROM $table WHERE id = 1")->fetchColumn()]);
            return;
        }
    }
    echo json_encode(['result' => $result]);
} catch (AvatarUploadException $exception) {
    http_response_code($exception->reason === 'storage' ? 500 : 422);
    echo json_encode(['error' => $exception->reason]);
}
