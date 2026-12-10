<?php
declare(strict_types=1);

// The model only queries the database; it does not read $_GET/$_POST or output JSON.
class AnnouncementModel
{
    private PDO $db;

    public function __construct(PDO $db)
    {
        $this->db = $db;
    }

    public function search(string $keyword, array $pagination): array
    {
        // Escape LIKE wildcards so % and _ in the keyword are treated as literal characters.
        $pattern = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $keyword) . '%';
        $where = " WHERE title LIKE :title ESCAPE '!' OR content LIKE :content ESCAPE '!'";

        $count = $this->db->prepare('SELECT COUNT(*) FROM announcements' . $where);
        $count->execute(['title' => $pattern, 'content' => $pattern]);
        $total = (int) $count->fetchColumn();

        $statement = $this->db->prepare(
            'SELECT id, title, content, created_at, updated_at FROM announcements'
            . $where . ' ORDER BY created_at DESC, id DESC LIMIT :limit OFFSET :offset'
        );
        $statement->bindValue(':title', $pattern, PDO::PARAM_STR);
        $statement->bindValue(':content', $pattern, PDO::PARAM_STR);
        $statement->bindValue(':limit', $pagination['per_page'], PDO::PARAM_INT);
        $statement->bindValue(':offset', $pagination['offset'], PDO::PARAM_INT);
        $statement->execute();

        return [
            'items' => array_map([$this, 'normalize'], $statement->fetchAll()),
            'pagination' => [
                'page' => $pagination['page'],
                'per_page' => $pagination['per_page'],
                'total' => $total,
                'total_pages' => max(1, (int) ceil($total / $pagination['per_page'])),
            ],
        ];
    }

    public function find(int $id): ?array
    {
        $statement = $this->db->prepare(
            'SELECT id, title, content, created_at, updated_at FROM announcements WHERE id = :id'
        );
        $statement->execute(['id' => $id]);
        $row = $statement->fetch();
        return $row === false ? null : $this->normalize($row);
    }

    public function create(array $data): array
    {
        $statement = $this->db->prepare(
            'INSERT INTO announcements (title, content) VALUES (:title, :content)'
        );
        $statement->execute(['title' => $data['title'], 'content' => $data['content']]);
        return $this->find((int) $this->db->lastInsertId());
    }

    public function update(int $id, array $data): ?array
    {
        $statement = $this->db->prepare(
            'UPDATE announcements SET title = :title, content = :content, '
            . 'updated_at = CURRENT_TIMESTAMP WHERE id = :id'
        );
        $statement->execute(['title' => $data['title'], 'content' => $data['content'], 'id' => $id]);
        // Do not infer a 404 from rowCount(): saving unchanged values may return 0.
        return $this->find($id);
    }

    public function delete(int $id): bool
    {
        $statement = $this->db->prepare('DELETE FROM announcements WHERE id = :id');
        $statement->execute(['id' => $id]);
        return $statement->rowCount() > 0;
    }

    private function normalize(array $row): array
    {
        $row['id'] = (int) $row['id'];
        return $row;
    }
}
