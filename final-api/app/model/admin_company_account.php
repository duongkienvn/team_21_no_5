<?php
declare(strict_types=1);

final class AdminCompanyAccountModel
{
    public function __construct(private PDO $db) {}

    public function search(?int $status, string $keyword, bool $pendingReset, array $pagination): array
    {
        $conditions = []; $params = [];
        if ($status !== null) { $conditions[] = 'status = :status'; $params['status'] = $status; }
        if ($pendingReset) { $conditions[] = 'reset_requested = 1'; }
        if ($keyword !== '') {
            // Explicit escape character keeps %, _, backslash and ! literal with native prepares.
            $pattern = '%' . strtr($keyword, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
            $conditions[] = "(email LIKE :email_keyword ESCAPE '!' OR name LIKE :name_keyword ESCAPE '!')";
            $params['email_keyword'] = $params['name_keyword'] = $pattern;
        }
        $where = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
        $count = $this->db->prepare('SELECT COUNT(*) FROM users' . $where);
        $count->execute($params);
        $total = (int) $count->fetchColumn();
        $items = [];
        if ($pagination['offset'] < $total) {
            $list = $this->db->prepare(
                "SELECT id, avatar, email, name, status, DATE_FORMAT(created, '%Y-%m-%d %H:%i') AS created, reset_requested
                 FROM users" . $where . ' ORDER BY users.created DESC, users.id DESC LIMIT :limit OFFSET :offset'
            );
            foreach ($params as $key => $value) { $list->bindValue(':' . $key, $value, is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR); }
            $list->bindValue(':limit', $pagination['per_page'], PDO::PARAM_INT);
            $list->bindValue(':offset', $pagination['offset'], PDO::PARAM_INT);
            $list->execute();
            foreach ($list->fetchAll() as $row) {
                foreach (['id', 'status', 'reset_requested'] as $field) { $row[$field] = (int) $row[$field]; }
                // Existing uploads use generated image basenames under web/avatar, never external URLs.
                if (!is_string($row['avatar']) || strlen($row['avatar']) > 250
                    || !preg_match('/\A[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:png|jpe?g|gif)\z/iD', $row['avatar'])) {
                    $row['avatar'] = null;
                }
                $items[] = $row;
            }
        }
        return ['items' => $items, 'pagination' => [
            'page' => $pagination['page'], 'per_page' => $pagination['per_page'],
            'total' => $total, 'total_pages' => max(1, (int) ceil($total / $pagination['per_page'])),
        ]];
    }
}
