# HRM — Human Resource Management

[![CI](https://github.com/duongkienvn/team_21_no_5/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/duongkienvn/team_21_no_5/actions/workflows/ci.yml)

A multi-tenant HRM SaaS project for IT companies, built by Team 21.

## Overview

HRM provides separate workspaces for system administrators, company HR managers and employees.
The current application includes unified login, session-based authorization and role-specific Home pages,
with a Vietnamese interface based on the Quiet Workspace design system.

T2 also includes tenant-scoped HR department listing/creation, the basic employee list and sample monthly
attendance data (merged PRs [#14](https://github.com/duongkienvn/team_21_no_5/pull/14)–[#17](https://github.com/duongkienvn/team_21_no_5/pull/17), closed issues #9–#12).
Admin company-account listing/search, locking, unlocking and guarded deletion are available.
HR can view and update their own name/avatar at `/hr/profile` ([contract](docs/development.md#hr-profile-no5-issue-61)).
HR can change their password in an independent form on the same page, retaining their login through session
regeneration ([contract](docs/development.md#hr-password-change-no5-issue-62)). Employee profiles remain planned.
The optional [inactive HR cleanup batch](docs/development.md#inactive-hr-cleanup-batch-issue-63) is CLI-only:
it removes unactivated users older than a strict day while preserving companies/business data. Scheduling
instructions are provided; no scheduler is enabled. A deleted HR's old company code may remain reserved.
HR company registration (Issue #29) is implemented locally for review; it has not been published or merged.
See the [scope and checkpoints](docs/assignments.md) for ownership and progress.

## Key Features

- Unified login for Admin, HR and Employee accounts.
- Server-side session revalidation, role guards, tenant helpers and CSRF protection.
- Shared, responsive layouts with keyboard-accessible menus and a mobile navigation drawer.
- A development-only component showcase protected by authentication.
- MySQL schema and reproducible demo data for two independent companies.
- HR department management (list, search, create, edit and guarded deletion), employee search and conditional deletion, and monthly attendance with in-grid corrections and filtered CSV downloads. [Employee directory and deletion](docs/development.md#employee-directory-no8)
- HR company settings for work hours, breaks, workdays, grace minutes and default annual leave (merged PR #41). [No6 API and integration](docs/development.md#hr-company-settings-no6)
- Employees can review requests, cancel eligible leave and check yearly balances at `/employee/leave`.
- [Employee leave creation](docs/development.md#employee-leave-creation-no16) with confirmation and quota checks.
- [HR leave review](docs/development.md#hr-leave-review-no12) at `/hr/leave` with filters, annual balances, approval, rejection and employee email notifications.
- Employee check-in and check-out from Home or the attendance page, with confirmed checkout updates, monthly history, and annual leave balances. [No14 API and integration](docs/development.md#employee-attendance-history-and-home-no14)
- Shared SMTP service and [integration contract](docs/development.md#shared-email-service); real mailbox acceptance remains pending.
- Public [employee password setup/reset](docs/authentication.md#employee-invitation-and-password-reset-no13) using a single-use email token; verified independently with isolated fixtures.
- Public [HR forgot-password requests](docs/authentication.md#hr-forgot-password-requests-no1) with session rate limiting and administrator processing through No2.
- Public [HR company registration](docs/development.md#hr-company-registration-no3): input, confirmation, editing and completion, validated avatars, transactional expired-account replacement and shared activation mail. See [acceptance evidence](docs/testing.md#hr-company-registration-tests-no3) for review status.
- Public [HR email activation](docs/authentication.md#hr-account-activation-no4): single-use 24-hour links, distinct invalid/expired states and preserved sessions, connected to registration and Login.
- Admin [company-account management](docs/development.md#admin-company-account-actions-no2): cross-company search/pagination, lock/unlock, transactional deletion and [HR password reset](docs/development.md#admin-hr-password-reset-no2) through shared mail. External inbox acceptance remains pending.

![HR workspace showing role-specific navigation and unavailable business features](docs/ui/review/home-hr-desktop.png)

## Tech Stack

| Layer    | Technologies                                                     |
| -------- | ---------------------------------------------------------------- |
| Backend  | PHP, PDO, native PHP Sessions                                    |
| Frontend | Vue 3.5, JavaScript, Vite, Vue Router, Pinia, Tailwind CSS 4     |
| Database | MySQL 8, InnoDB, utf8mb4                                         |
| Tooling  | Node.js, npm, ESLint, Prettier, Node test runner, GitHub Actions |

## Project Structure

```text
final-api/          PHP application; web/ is the public document root
final-frontend/     Vue application and shared UI components
database/           Schema and demo seed data
tests/              Backend integration, UI-token and browser checks
docs/               Integration guides, assignments and UI references
.github/workflows/  Continuous integration
```

## Getting Started

### Prerequisites

- PHP 8.2+ with `pdo_mysql`, `mbstring`, `session`, `fileinfo` and `openssl`; Composer 2.
- Node.js 22.13+ within the 22.x line and npm, or another version allowed by [package.json](final-frontend/package.json).
- MySQL 8.0 and a MySQL client.

See [runtime compatibility and configuration](docs/development.md#runtime-and-configuration)
for tested versions and the course environment requirements.

```sh
git clone https://github.com/duongkienvn/team_21_no_5.git
cd team_21_no_5
composer install --working-dir=final-api --no-interaction --prefer-dist
```

SMTP is configured only when a feature sends mail; login/health/attendance do not require mail credentials.
Follow [SMTP setup and manual verification](docs/testing.md#mail-tests-and-real-smtp-verification) before testing delivery.

### Database

Create a new, empty database. Import the schema first, then the seed **once**.
In a MySQL client, replace the paths below with your checkout's absolute paths
(use forward slashes on Windows):

```sql
CREATE DATABASE hrm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE hrm;
SOURCE /absolute/path/to/team_21_no_5/database/schema.sql;
SOURCE /absolute/path/to/team_21_no_5/database/seed.sql;
```

### Backend

From the repository root, copy the configuration and set your database credentials:

```sh
cp final-api/config.example.php final-api/config.local.php
php -S 127.0.0.1:8000 -t final-api/web
```

The [health endpoint](http://127.0.0.1:8000/index.php?route=health) returns 200 when PHP and MySQL are connected.
Keep `final-api/web` as the document root when using Apache or Nginx too.

### Frontend

In another terminal, from the repository root:

```sh
cp final-frontend/.env.example final-frontend/.env.local
cd final-frontend
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173).
The example environment points to the backend at `http://127.0.0.1:8000`.
Use the same hostname for both servers so session cookies work consistently.
The ignored local configuration files must stay out of version control.

## Demo Accounts

All accounts below use **`Demo@123`** with the supplied demo seed.
Leave the company code blank for Admin and HR.

| Role                | Company code | Login ID / Email          |
| ------------------- | ------------ | ------------------------- |
| Admin               | —            | `admin`                   |
| HR · TechNova       | —            | `hr@technova.test`        |
| HR · CodeWave       | —            | `hr@codewave.test`        |
| Employee · TechNova | `technova`   | `employee01@example.test` |
| Employee · CodeWave | `codewave`   | `employee01@example.test` |

## Development & Testing

Run frontend checks from `final-frontend/`:

```sh
npm test
npm run lint
npm run format:check
npm run build
```

Backend checks run from the repository root and require MySQL access to create isolated test databases.
See [testing and CI](docs/testing.md) for PHP/config/database checks, HTTP suites,
test environment variables, browser verification and existing screenshots.

For feature integration, start with the [development guide](docs/development.md)
and [authentication contract](docs/authentication.md).
For the HR department screens and APIs, see [department management](docs/development.md#department-management-no7).
The authenticated component showcase is available at `/foundation` in Vite development mode.

## Documentation

| Guide                                                                  | Contents                                                                              |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [Development](docs/development.md)                                     | Configuration, API conventions, routes/navigation and B/C integration                 |
| [Authentication](docs/authentication.md)                               | Login, session, authorization, tenant isolation and CSRF                              |
| [Testing](docs/testing.md)                                             | Local checks, CI, browser verification and review evidence                            |
| [Assignments](docs/assignments.md)                                     | Team ownership, implementation scope and checkpoint checklists                        |
| [UI guidelines](docs/ui/ui-guidelines.md)                              | Quiet Workspace tokens, shared components and accessibility                           |
| [Screen references](docs/ui/screen-specs.md)                           | Six reference screens and their intended scope                                        |
| [Course specification](docs/specifications/No5_quan_ly_nhan_su_hrm.md) | Original No5 requirements and [assignment rules](docs/specifications/assigne_list.md) |

## Team Members

| Member | Name            | GitHub                                              | Responsibility                         |
| ------ | --------------- | --------------------------------------------------- | -------------------------------------- |
| A      | Dương Công Kiên | [duongkienvn](https://github.com/duongkienvn)       | Foundation, accounts and authorization |
| B      | Phạm Trung Hiếu | [trunghieu27-ai](https://github.com/trunghieu27-ai) | Organization and employee profiles     |
| C      | Vũ Viết Tấn     | [vuvietan170](https://github.com/vuvietan170)       | Attendance and leave                   |
