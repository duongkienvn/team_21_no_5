<?php
declare(strict_types=1);

require_once __DIR__ . '/../common/work_time.php';
require_once __DIR__ . '/../common/api.php';

final class CompanySettingsModel
{
    public function __construct(private PDO $db) {}

    public function show(int $companyId): array
    {
        $query = $this->db->prepare(
            'SELECT code, name, work_start, work_end, break_start, break_end, late_grace_minutes,
                    work_days, annual_leave_days FROM companies WHERE id = :company_id'
        );
        $query->execute(['company_id' => $companyId]);
        $settings = $query->fetch();
        if ($settings === false) {
            throw new ApiException(404, 'Không tìm thấy công ty.');
        }
        $schedule = work_time_config($settings);
        foreach (['work_start', 'work_end', 'break_start', 'break_end'] as $field) {
            $settings[$field] = $settings[$field] === null ? null : substr($settings[$field], 0, 5);
        }
        $settings['late_grace_minutes'] = $schedule['grace_minutes'];
        $settings['work_days'] = $schedule['weekdays'];
        $settings['annual_leave_days'] = (float) $settings['annual_leave_days'];
        return $settings;
    }

    public function save(int $companyId, array $settings): array
    {
        $this->db->beginTransaction();
        try {
            // A matching locked row distinguishes a successful no-op from a missing company.
            $company = $this->db->prepare('SELECT code FROM companies WHERE id = :company_id FOR UPDATE');
            $company->execute(['company_id' => $companyId]);
            $code = $company->fetchColumn();
            if ($code === false) {
                throw new ApiException(404, 'Không tìm thấy công ty.');
            }

            $update = $this->db->prepare(
                'UPDATE companies SET name = :name, work_start = :work_start, work_end = :work_end,
                    break_start = :break_start, break_end = :break_end, late_grace_minutes = :late_grace_minutes,
                    work_days = :work_days, annual_leave_days = :annual_leave_days WHERE id = :company_id'
            );
            $update->execute([
                'name' => $settings['name'],
                'work_start' => $settings['work_start'],
                'work_end' => $settings['work_end'],
                'break_start' => $settings['break_start'],
                'break_end' => $settings['break_end'],
                'late_grace_minutes' => $settings['late_grace_minutes'],
                'work_days' => implode(',', $settings['work_days']),
                'annual_leave_days' => $settings['annual_leave_days'],
                'company_id' => $companyId,
            ]);
            $this->db->commit();
            return ['code' => $code] + $settings;
        } finally {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
        }
    }
}
