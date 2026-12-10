<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/api.php';
require_once __DIR__ . '/../common/db.php';
require_once __DIR__ . '/common.php';
require_once __DIR__ . '/../model/announcement.php';

class AnnouncementController
{
    private AnnouncementModel $model;

    public function __construct(AnnouncementModel $model)
    {
        $this->model = $model;
    }

    public function index(array $query): void
    {
        $keyword = search_keyword($query);
        $pagination = pagination_params($query);
        json_response(true, 'List loaded.', $this->model->search($keyword, $pagination));
    }

    public function show(int $id): void
    {
        $item = $this->model->find($id);
        if ($item === null) {
            throw new ApiException(404, 'Announcement not found.');
        }
        json_response(true, 'Announcement loaded.', $item);
    }

    public function store(array $input): void
    {
        $data = validate_announcement($input);
        json_response(true, 'Announcement created.', $this->model->create($data), 201);
    }

    public function update(int $id, array $input): void
    {
        $data = validate_announcement($input);
        $item = $this->model->update($id, $data);
        if ($item === null) {
            throw new ApiException(404, 'Announcement not found.');
        }
        json_response(true, 'Announcement updated.', $item);
    }

    public function destroy(int $id): void
    {
        if (!$this->model->delete($id)) {
            throw new ApiException(404, 'Announcement not found.');
        }
        json_response(true, 'Announcement deleted.');
    }
}

// Run from final-api: php -S 127.0.0.1:8000
// Sample endpoint: /app/controller/announcement.php
// Execute requests only when this controller is called directly.
if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === realpath(__FILE__)) {
    api_init();
    $method = require_method(['GET', 'POST', 'PUT', 'DELETE']);
    $id = isset($_GET['id']) ? positive_integer($_GET['id'], 'id') : null;
    if (in_array($method, ['PUT', 'DELETE'], true) && $id === null) {
        throw new ApiException(422, 'Missing announcement ID.', ['id' => 'Please provide an ID.']);
    }
    if ($method === 'POST' && $id !== null) {
        throw new ApiException(400, 'Creating an announcement does not accept an ID parameter.');
    }

    $controller = new AnnouncementController(new AnnouncementModel(db()));
    switch ($method) {
        case 'GET':
            $id === null ? $controller->index($_GET) : $controller->show($id);
            break;
        case 'POST':
            $controller->store(read_json_body());
            break;
        case 'PUT':
            $controller->update($id, read_json_body());
            break;
        case 'DELETE':
            $controller->destroy($id);
            break;
    }
}
