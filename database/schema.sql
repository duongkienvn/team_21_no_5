-- Import only into an empty database. No DROP, DELETE or implicit database selection.
SET NAMES utf8mb4;
SET time_zone = '+07:00';

CREATE TABLE admins (
    id INT(10) NOT NULL AUTO_INCREMENT,
    login_id VARCHAR(20) NOT NULL,
    password VARCHAR(64) NOT NULL,
    actived_flag INT(1) NOT NULL DEFAULT 1,
    reset_password_token VARCHAR(100) NULL DEFAULT NULL,
    last_login DATETIME NULL DEFAULT NULL, -- Technical addition: required by No1 login.
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_admin_login (login_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE companies (
    id INT(10) NOT NULL AUTO_INCREMENT,
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    work_start TIME NOT NULL DEFAULT '08:30:00',
    work_end TIME NOT NULL DEFAULT '17:30:00',
    break_start TIME NULL DEFAULT '12:00:00',
    break_end TIME NULL DEFAULT '13:00:00',
    late_grace_minutes INT(2) NOT NULL DEFAULT 5,
    work_days VARCHAR(20) NOT NULL DEFAULT '1,2,3,4,5',
    annual_leave_days DECIMAL(3,1) NOT NULL DEFAULT 12.0,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_company_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE users (
    id INT(10) NOT NULL AUTO_INCREMENT,
    email VARCHAR(100) NOT NULL,
    password VARCHAR(255) NOT NULL,
    name VARCHAR(50) NOT NULL,
    avatar VARCHAR(250) NULL DEFAULT NULL,
    status INT(1) NOT NULL DEFAULT 0,
    activation_token VARCHAR(64) NULL DEFAULT NULL,
    token_expired DATETIME NULL DEFAULT NULL,
    last_login DATETIME NULL DEFAULT NULL,
    reset_requested INT(1) NOT NULL DEFAULT 0,
    reset_requested_at DATETIME NULL DEFAULT NULL,
    company_id INT(10) NOT NULL,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_email (email),
    UNIQUE KEY uq_user_company (company_id),
    UNIQUE KEY uq_user_tenant_id (company_id, id),
    KEY idx_user_status_created (status, created),
    KEY idx_user_reset (reset_requested, created),
    KEY idx_user_activation (activation_token),
    CONSTRAINT fk_user_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE departments (
    id INT(10) NOT NULL AUTO_INCREMENT,
    company_id INT(10) NOT NULL,
    code VARCHAR(10) NOT NULL,
    name VARCHAR(100) NOT NULL,
    manager_id INT(10) NULL DEFAULT NULL,
    description VARCHAR(500) NULL DEFAULT NULL,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_department_code (company_id, code),
    UNIQUE KEY uq_department_tenant_id (company_id, id),
    KEY idx_department_name (company_id, name),
    KEY idx_department_manager (company_id, manager_id),
    CONSTRAINT fk_department_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE employees (
    id INT(10) NOT NULL AUTO_INCREMENT,
    company_id INT(10) NOT NULL,
    department_id INT(10) NOT NULL,
    code VARCHAR(10) NOT NULL,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL,
    password VARCHAR(255) NULL DEFAULT NULL,
    password_token VARCHAR(64) NULL DEFAULT NULL,
    token_expired DATETIME NULL DEFAULT NULL,
    phone VARCHAR(11) NULL DEFAULT NULL,
    birthday DATE NULL DEFAULT NULL,
    gender INT(1) NOT NULL,
    avatar VARCHAR(250) NULL DEFAULT NULL,
    job_title INT(2) NOT NULL,
    level INT(1) NOT NULL,
    contract_type INT(1) NOT NULL,
    join_date DATE NOT NULL,
    leave_days_per_year DECIMAL(3,1) NOT NULL,
    status INT(1) NOT NULL DEFAULT 1,
    resign_date DATE NULL DEFAULT NULL,
    last_login DATETIME NULL DEFAULT NULL,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_employee_code (company_id, code),
    UNIQUE KEY uq_employee_email (company_id, email),
    UNIQUE KEY uq_employee_tenant_id (company_id, id),
    KEY idx_employee_department (company_id, department_id, status),
    KEY idx_employee_status_name (company_id, status, name),
    KEY idx_employee_title (company_id, job_title),
    KEY idx_employee_dates (company_id, join_date, resign_date),
    KEY idx_employee_token (password_token),
    CONSTRAINT fk_employee_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_employee_department FOREIGN KEY (company_id, department_id) REFERENCES departments(company_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Resolve the department/employee cycle after both tables exist.
-- Clear manager_id explicitly in a transaction before deleting a manager (No8).
ALTER TABLE departments ADD CONSTRAINT fk_department_manager
    FOREIGN KEY (company_id, manager_id) REFERENCES employees(company_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE skills (
    id INT(10) NOT NULL AUTO_INCREMENT,
    code VARCHAR(20) NOT NULL,
    name VARCHAR(50) NOT NULL,
    sort_order INT(3) NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_skill_code (code),
    KEY idx_skill_sort (sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE employee_skills (
    id INT(10) NOT NULL AUTO_INCREMENT,
    employee_id INT(10) NOT NULL,
    skill_code VARCHAR(20) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_employee_skill (employee_id, skill_code),
    KEY idx_skill_employees (skill_code, employee_id),
    CONSTRAINT fk_employee_skill_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_employee_skill_code FOREIGN KEY (skill_code) REFERENCES skills(code) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE attendances (
    id INT(10) NOT NULL AUTO_INCREMENT,
    company_id INT(10) NOT NULL,
    employee_id INT(10) NOT NULL,
    work_date DATE NOT NULL,
    check_in DATETIME NULL DEFAULT NULL,
    check_out DATETIME NULL DEFAULT NULL,
    check_in_ip VARCHAR(45) NULL DEFAULT NULL,
    check_out_ip VARCHAR(45) NULL DEFAULT NULL,
    late_minutes INT(4) NOT NULL DEFAULT 0,
    early_minutes INT(4) NOT NULL DEFAULT 0,
    work_minutes INT(4) NOT NULL DEFAULT 0,
    edited_by INT(10) NULL DEFAULT NULL,
    edited_reason VARCHAR(255) NULL DEFAULT NULL,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_attendance_date (employee_id, work_date),
    KEY idx_attendance_company_date (company_id, work_date, employee_id),
    KEY idx_attendance_employee (company_id, employee_id),
    KEY idx_attendance_editor (company_id, edited_by),
    CONSTRAINT fk_attendance_employee FOREIGN KEY (company_id, employee_id) REFERENCES employees(company_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_attendance_editor FOREIGN KEY (company_id, edited_by) REFERENCES users(company_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE leave_requests (
    id INT(10) NOT NULL AUTO_INCREMENT,
    company_id INT(10) NOT NULL,
    employee_id INT(10) NOT NULL,
    leave_type INT(1) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    half_day INT(1) NOT NULL DEFAULT 0,
    days DECIMAL(4,1) NOT NULL,
    reason VARCHAR(500) NOT NULL,
    status INT(1) NOT NULL DEFAULT 1,
    approved_by INT(10) NULL DEFAULT NULL,
    approved_at DATETIME NULL DEFAULT NULL,
    reject_reason VARCHAR(255) NULL DEFAULT NULL,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_leave_company_status (company_id, status, created),
    KEY idx_leave_employee_dates (company_id, employee_id, start_date, end_date),
    KEY idx_leave_dates (company_id, start_date, end_date),
    KEY idx_leave_type (company_id, leave_type, status),
    KEY idx_leave_approver (company_id, approved_by),
    CONSTRAINT fk_leave_employee FOREIGN KEY (company_id, employee_id) REFERENCES employees(company_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_leave_approver FOREIGN KEY (company_id, approved_by) REFERENCES users(company_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
