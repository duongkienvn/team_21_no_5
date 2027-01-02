# Development and Integration

[Project overview and setup](../README.md) · [Authentication contract](authentication.md) · [Testing and CI](testing.md)

Use this guide when extending the existing application. Business scope, owners and deadlines remain in
[assignments](assignments.md); original course documents under `specifications/` are preserved unchanged.

[Integrated acceptance](testing.md#final-acceptance) · [Architecture, data model and demo](handover.md)

## Runtime and configuration

| Component | Course baseline    | Previously verified locally                                | Current CI              |
| --------- | ------------------ | ---------------------------------------------------------- | ----------------------- |
| PHP       | 8.6.0 / 8.6.x      | 8.2.12 with `pdo_mysql`, `mbstring`, `session`, `fileinfo` | 8.2                     |
| Node.js   | 26.14.0 / 26.x LTS | 22.17.0                                                    | 22                      |
| npm       | Not specified      | 11.2.0                                                     | Bundled with Node       |
| Vue       | 3.5.47 / 3.5.x     | 3.5.47                                                     | Installed from lockfile |
| MySQL     | Not specified      | 8.0.39                                                     | 8.0                     |

The PHP/Node course baselines have not been verified locally. The source currently uses PHP 8.2-compatible
syntax; the exact frontend engine range is `^20.19.0 || ^22.13.0 || >=24` in
[package.json](../final-frontend/package.json). Use `npm ci` to keep the existing lockfile.
If XAMPP PHP is not on PATH, replace `php` with its executable path. Install Composer 2 and run
`composer install --working-dir=final-api --no-interaction --prefer-dist` from the repository root.
SMTP requires `openssl`; Composer verifies PHP extension requirements. Commit `composer.json`/`composer.lock`,
never `vendor/`. The backend remains plain PHP. Enable GD, OpenSSL and Argon2id for the full app.
Create writable `final-api/web/avatar` and `final-api/web/avatar/employee` after cloning.
They are ignored by Git. The upload helper rejects missing or redirected storage.
Use `pdo_sqlite` and the OpenSSL command line for the isolated suites.

Backend precedence is **process environment > ignored `final-api/config.local.php` > code default**.
PHP does not load `.env` files automatically. See [config.example.php](../final-api/config.example.php).

| Setting             | Default                                       | Purpose                                        |
| ------------------- | --------------------------------------------- | ---------------------------------------------- |
| `DB_HOST`           | `127.0.0.1`                                   | MySQL host                                     |
| `DB_PORT`           | `3306`                                        | MySQL port                                     |
| `DB_NAME`           | `hrm`                                         | Database imported during setup                 |
| `DB_USER`           | `root`                                        | Local MySQL account                            |
| `DB_PASSWORD`       | Empty                                         | Local MySQL password                           |
| `CORS_ORIGINS`      | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated, explicit credentialed origins |
| `SESSION_SECURE`    | `false`                                       | Set to `true` on HTTPS deployments             |
| `VITE_API_BASE_URL` | `http://127.0.0.1:8000`                       | Frontend only, via Vite env / `.env.local`     |

Use one hostname consistently for frontend and backend; mixing localhost with 127.0.0.1 can break cookie behavior.
Vite uses port 5173 with `strictPort:true`; include the actual frontend origin in CORS if you change it.
Production needs its real origin allowlist and HTTPS. Cookie/CSRF behavior is defined in
[authentication](authentication.md#cookies-and-csrf), not replaced by CORS.

Always serve **only `final-api/web`**, including on Apache/Nginx. Configuration, tests and application internals
stay outside that public root. PHP runs in `Asia/Ho_Chi_Minh`; the MySQL connection uses `+07:00` and utf8mb4.

## Database and demo fixtures

Follow the [database setup](../README.md#database) in a new, empty database. SQL files neither select a database
nor erase an existing one; import schema before seed, once. The schema has nine tables, including tenant-scoped
relationships. The nullable `admins.last_login` column supports login metadata.

The seed contains fixed, fictional records for repeatable development:

| Data                 | Seed contents                                         |
| -------------------- | ----------------------------------------------------- |
| Accounts and tenants | 1 Admin, 2 active HR accounts, 2 companies            |
| Organization         | 8 departments, 40 employees                           |
| Skills               | 11 skills, 80 employee-skill links                    |
| Attendance           | 1,608 records across October–November 2026            |
| Leave                | 16 requests, all four types/states and half-day cases |

Each company has an `NV0019` who resigned and an `NV0020` awaiting password setup, joining on December 1.
Attendance stops at resignation and excludes approved full-day leave. Demo login details live only in the
[README account table](../README.md#demo-accounts).

| Company  | Schedule    | Break       | Working days     | Full scheduled day |
| -------- | ----------- | ----------- | ---------------- | ------------------ |
| TechNova | 08:30–17:30 | 12:00–13:00 | Monday–Friday    | 480 minutes        |
| CodeWave | 09:00–18:00 | 12:30–13:15 | Tuesday–Saturday | 495 minutes        |

The seed reflects those calendars and half-day leave. Late minutes count from the shift start once the
five-minute grace is exceeded; half-day leave can still coexist with late/early minutes under the attendance
formula, while leave symbols take display precedence. Missing checkout and HR edits are represented.
Use October or November 2026 to compare the seeded rows through No11, No12, No14 and No15.

Composite foreign keys reject cross-tenant references. RESTRICT preserves attendance/leave history;
only dependent `employee_skills` rows cascade on an otherwise permitted employee deletion.
See [database tests](testing.md#backend-checks) for constraint, date and calculation verification.

## API conventions

Reuse the starter Model–Controller structure and helpers:

- `final-api/app/common/api.php`: JSON responses, CORS, HTTP exceptions and method/body checks.
- `final-api/app/controller/common.php`: existing validation, search and pagination helpers.
- `final-api/app/common/db.php`: PDO configuration and connection/timezone setup.
- `final-api/app/common/auth.php`: verified session, role, tenant and CSRF helpers.
- `final-frontend/src/services/api.js`: the shared Fetch client and `ApiError`.

The retained announcement model/controllers are starter examples, not exposed endpoints; there is no
announcements table. Do not add business APIs or include files from untrusted request paths.

The public entry point is `index.php?route=...`, with an explicit allowlist in
[web/index.php](../final-api/web/index.php):

| Method | Route     | Current purpose                                                             |
| ------ | --------- | --------------------------------------------------------------------------- |
| GET    | `health`  | PHP → MySQL probe; 200 when connected, 503 when the database is unavailable |
| GET    | `session` | Anonymous bootstrap or real session restoration                             |
| POST   | `login`   | Unified authentication with CSRF                                            |
| POST   | `logout`  | Revalidated, CSRF-protected session destruction                             |

T2 business routes also include HR `GET attendance`, `GET employees`, `GET/POST departments` and
`GET department-manager-options`; all enforce session/tenant authorization, with CSRF on writes.
Department search, edit and deletion follow the [No7 contract](#department-management-no7).
Public No13 bootstrap/verify/save routes are defined in the [employee password contract](authentication.md#employee-invitation-and-password-reset-no13).
Public `/activate` and GET/POST `hr-activation` follow the [No4 activation contract](authentication.md#hr-account-activation-no4).
Public `/forgot-password` and GET/POST `hr-forgot-password` follow the [No1 request contract](authentication.md#hr-forgot-password-requests-no1).
Like No13, this view uses a private API client and public CSRF bootstrap without altering the auth store.
Login's HR recovery link opens it; Employee guidance still directs users to HR.
Admin-only `GET admin-company-accounts` is described [below](#admin-company-account-list-no2).
Employee attendance reads and writes are described in the [No14 contract](#employee-attendance-history-and-home-no14).
The HR company settings routes follow the [No6 contract](#hr-company-settings-no6).
See the [complete route map](handover.md#routes) for the remaining features. Unknown routes return 404. Auth request/payload details are in the [authentication contract](authentication.md).

Successful `attendance-export` returns a CSV download. JSON responses use this envelope.

```json
{ "success": true, "code": 200, "message": "...", "data": {}, "errors": {} }
```

`code` matches the HTTP status, `errors` is always an object, and failures normally have `data:null`;
the health 503 response retains diagnostic `php`/`database` status data. Use `json_response` and `ApiException`
rather than constructing competing formats. Reuse method, validation and pagination helpers, with each
feature's required page sizes/limits. JSON requests must be objects, use `application/json` and fit the 1 MB
body limit; invalid content/type/size produces 400/415/413. OPTIONS preflight returns 204 without a JSON body.

For a new feature, register its controller through the allowlist, check method and role before model work,
and scope every resource query using the [tenant helpers and SQL examples](authentication.md#php-helpers-and-tenant-isolation).
Client-side navigation metadata is never backend authorization. Use PDO prepared statements and add
cross-tenant/role tests with the feature; do not put mock success handlers in the public API.

## Employee self-profile (No17, issue #67)

The employee workspace links to `/employee/profile` through the existing profile menu.
Both endpoints return the standard envelope and the usual auth payload in `data`. The
`data.profile` object contains company, employee code, name, email, department, job title,
level, skill names, contract type, join date, phone and avatar. The enum values are display
labels from the shared employee catalogue. An unassigned department is returned as null.

| Route | Input |
| --- | --- |
| `GET employee-profile` | Employee session cookie |
| `POST employee-profile-update` | Employee session cookie, CSRF header and multipart form with `phone` and optional `avatar` |

Send an empty `phone` to clear it. Nonempty phone values are trimmed and stored as strings
of 10–11 digits starting with 0. Omitting the avatar retains the locked row's current image.
Uploads use the shared employee JPG/JPEG/PNG policy (2 MiB). The response includes
`avatar_cleanup` and a nullable `warning` on writes. A confirmed rollback compensates the new
upload. An unconfirmed commit preserves possible file references and returns `outcome_unknown`.
The profile page asks for a canonical reload before another write and applies the returned
session metadata to the header. The contact form owns its own draft and feedback.

## Employee password change (No17, issue #68)

| Route | Input | Successful `data` |
| --- | --- | --- |
| `POST employee-password-change` | Employee session, `X-CSRF-Token`, JSON with exactly `current_password`, `new_password`, `confirm_password` | Canonical auth payload after session rotation |

The new password must contain 8–32 Unicode code points, a Unicode letter and an ASCII digit.
The confirmation must match and the new password must differ from the stored credential. Each
field must be valid UTF-8, at most 4096 bytes and contain no NUL. Passwords are compared as entered.
The endpoint permits five attempts per 600 seconds per native session using a dedicated bucket
that survives rotation. A throttled request returns 429 with `Retry-After`.

The employee transaction locks the row, checks active employee and HR status, verifies the latest
hash and updates exactly one row. Only the password and its update timestamp are written. This
serializes self-service changes and reset-link consumption through the employee row lock. Pending
token and expiry columns keep the existing issuance and consumption lifecycle.

Field errors return 422. A confirmed rollback returns 503 with `password_change_unavailable`
and permits a deliberate retry. Unconfirmed commit or rollback returns 503 with `outcome_unknown`.
An acknowledged password change whose session cannot be renewed returns 403 with
`invalid_session` and `password_session_failed`, advising login with the new password.
On an uncertain or malformed response, the UI clears the password fields and requires
reauthentication before submitting again. Success displays **Đã đổi mật khẩu.**, updates
the Pinia auth state and preserves the contact form's phone and avatar draft.

## HR profile (No5, Issue #61)

`/hr/profile` is an HR-only child of WorkspaceLayout. Registering `hr-profile` enables the existing
header My Profile item and sidebar entry. Its information form is independent of the password section below.
No employee profile is implemented here.

| Method / API route | Input | Successful `data` |
| --- | --- | --- |
| `GET hr-profile` | Session cookie; no resource IDs | Canonical `auth_payload`: identity includes own email/name/avatar; company, display_name, logged_in_at, csrf_token |
| `POST hr-profile-update` | CSRF header; JSON `{name}` or multipart `name` plus optional file `avatar` | Same freshly revalidated session payload, plus `avatar_cleanup` and nullable `warning` |

All requests retain `{success,code,message,data,errors}` and no-store. POST success is 200 with
`message: "Đã cập nhật hồ sơ."`. Body fields other than `name`, file parts other than `avatar`,
and query parameters other than `route` are consistently rejected with 422 `errors.fields`.
Thus email, IDs, role, status, password, activation/reset flags and tenant cannot be mass-assigned.
An `avatar` text/base64 part is invalid; only a real HTTP upload is accepted. Do not set multipart
boundaries manually in the API client.

PHP validates the required trimmed display name, at most 50 Unicode code points (not bytes), rejecting
arrays, invalid UTF-8 and control characters. Errors are `errors.name`, with the specification's
“Hãy nhập tên hiển thị.” / “Không nhập quá 50 ký tự.”. Optional JPG/JPEG/PNG/GIF uploads use
`AVATAR_UPLOAD_HR` and the existing MIME/extension/decode/2 MiB checks. File errors use `errors.avatar`
and the No5 format/size messages. Normal method, JSON and content-type errors remain 405/400/415/413;
PHP-discarded oversized multipart bodies are mapped to the avatar size error. Keep PHP upload/body
limits large enough for a 2 MiB file plus multipart overhead (the fixture uses 2500K/3M).

The model locks `users WHERE id=:id AND company_id=:cid FOR UPDATE`, verifies status=1 under the lock,
then stores a unique random basename and updates only name/avatar/updated with the same tenant and active
predicate. No-op saves succeed. A missing file preserves the latest locked avatar. Different sessions
serialize on that row: the last committed name wins, and each replacement cleans up the actual prior
avatar. The native session lock stays held through canonical refresh, avoiding a same-session logout
resurrecting identity. Other sessions are not locked by PHP.

Confirmed pre-commit rollback compensates the new file; unexpected DB failure returns 503
`errors.reason=profile_unavailable`, with `errors.avatar_cleanup`. An unconfirmed commit or rollback
returns 503 `errors.reason=outcome_unknown` and retains the possible new reference. Never automatically
replay this write or delete its file based on an uncertain outcome. After acknowledged commit,
`avatar_upload_cleanup_replaced` checks both users and legacy employee references, root containment,
basenames and symlinks. Cleanup status is none/removed/missing/retained/pending. Pending returns 200,
keeps the committed profile and supplies a maintenance warning; it never rolls back a committed save.

`auth_current`/`auth_payload` refresh the native session after commit. ID, company, role, login time,
CSRF and session ID remain unchanged; a concurrently revoked account returns the actual invalid-session
status rather than restoring cached authority. The Vue composable applies only current-session,
mounted-route responses. `applyProfileSession` supersedes older bootstrap responses, immediately updating
header name/avatar. Files/object URLs stay in component memory and clear on replacement, successful read/save,
session change or disposal. Validation errors preserve the draft; ambiguous responses disable saving until
an explicit GET read-back. This read-back reports current DB state, not proof that an earlier write never ran.

Issue #62 adds `HrPasswordChangeForm.vue` as a sibling in `.hr-profile-sections`, with its own state and endpoint.
Password submission does not depend on profile dirty/validation/loading state; canonical session refresh
preserves the profile draft because the CSRF/identity ownership key stays unchanged.
Uncertain orphan files and pending cleanup require operator reconciliation; there is no new background job.

## HR password change (No5, Issue #62)

POST `index.php?route=hr-password-change`, JSON `{current_password,new_password,confirm_password}` only,
requires a live active HR session and `X-CSRF-Token`. Extra body/query fields are rejected with 422;
user/company IDs come exclusively from the native session. GET returns 405, wrong content type 415,
malformed JSON/UTF-8/non-object body 400, JSON over 1 MiB 413. No password/hash is returned.

| Result | Contract |
| --- | --- |
| 200 | `message: "Đã đổi mật khẩu."`; canonical `auth_payload` with refreshed identity/company/CSRF metadata |
| 422 | Vietnamese No5 field errors on current_password/new_password/confirm_password; no credential or session rotation |
| 403 | Existing unauthenticated/forbidden/invalid_session/CSRF contract |
| 429 | `errors:{rate_limit:"hr_password_change",retry_after:N}`, `Retry-After: N`; no mutation |
| 503, reason=password_change_unavailable | Confirmed pre-commit failure/rollback; explicit manual retry is allowed |
| 503, reason=outcome_unknown | Commit/rollback not confirmed; never replay without reauthentication |
| 403, auth=invalid_session, reason=password_session_failed | Password committed but session regeneration/persistence failed; browser session cleared/expired best-effort; sign in with the new password |

Passwords are never trimmed or normalized. New password uses the No13/No3 policy: 8–32 Unicode code points,
at least one Unicode letter and ASCII digit; confirmation must match exactly. All three fields reject
non-strings, invalid UTF-8, NUL and more than 4096 bytes. Current is required and verified with password_verify
against the latest locked hash. New must not verify against that hash. Existing bcrypt credentials remain
valid for verification; new hashes use native Argon2id, with no silent bcrypt fallback if unavailable.

The model locks `users WHERE id=:id AND company_id=:cid FOR UPDATE`, rechecks status=1, verifies current,
hashes and updates only password/updated using the same scoped active predicate and affected-row check.
A five-second InnoDB lock deadline bounds contention. Same-current concurrent changes cannot both win;
an Admin reset that commits first makes the old current password invalid. Profile updates serialize on
the same row and cannot overwrite credentials. Parent-first No2 locks are compatible because this operation
does not acquire a parent lock after locking the user. No mutation is automatically retried after a deadlock,
rollback or lost acknowledgement. `reset_requested` and `reset_requested_at` remain unchanged: only No2
consumes that request. A pending Admin reset may therefore still issue another password later.

The controller holds the native session lock until commit, then calls session_regenerate_id(true), revalidates
auth and confirms session_write_close. Identity, tenant, role, logged_in_at and CSRF remain intact; the old ID
cannot access protected APIs. There is no global session registry: other devices' existing sessions remain
subject to normal status revalidation, not password-based revocation. Native renewal warnings are converted
to fixed exceptions so IDs/paths do not enter logs. Failure after commit cannot roll back the password;
the current browser is directed to sign in again. Failed storage cleanup is logged with a static message;
an unavailable session backend may need operator repair.

The existing five-attempt/600-second session limiter is reused with an independent fixed
`hr_password_change_attempts` bucket. A CSRF-valid request reserves an attempt before parsing; rejected
CSRF/roles/methods do not consume it. The default forgot-password bucket and behavior are unchanged.
This is session-local throttling, not a distributed account lockout or comprehensive abuse protection.

The password form uses local component state, appropriate autocomplete and keyboard-accessible visibility
controls. Validation/confirmed failures allow explicit correction; success, logout, ownership change and
disposal clear sensitive fields. Network loss, malformed/truncated 2xx JSON, invalid envelopes/session data
and other unconfirmed acknowledgements clear secrets and block further changes. GET session cannot prove
which credential won; use the explicit “Đăng nhập lại” action, then try the new password (or old if unchanged).
Passwords never enter Pinia, Web Storage, URLs or logs. The employee flow uses its own endpoint and the same password policy.

## Inactive HR cleanup batch (Issue #63)

`final-api/batch/delete_inactive_users.php` is CLI-only, with no API route or frontend. The first guard
rejects every SAPI other than `cli` before loading configuration, connecting to MySQL or creating logs.
All paths use `__DIR__`; execution is independent of CWD on Windows/XAMPP and Linux. PDO/config and
the existing `+07:00` database timezone are reused. There are no cutoff/ID/environment override arguments
and no dry-run mode; use disposable fixtures for a read-only review of the intended scope before deployment.

Eligibility is exactly `users.status=0 AND users.created < NOW() - INTERVAL 1 DAY`. Equality at 24 hours,
recent registrations, active and locked users survive. Token expiry, updated and last_login do not replace
created. The transaction captures one DB-clock cutoff, discovers IDs through idx_user_status_created,
then locks/rechecks current rows in increasing PRIMARY ID order, matching activation's lock order.
The discovery snapshot confers no deletion authority: only currently eligible locked rows supply IDs/avatars.
Prepared per-ID DELETE repeats status and the same cutoff; any affected-row mismatch rolls back the whole set.
New rows inserted after discovery are not in that set. Account activation or creation-time refresh that wins
the row lock is respected. Registration that wins first leaves a fresh ID outside the snapshot; batch-first
stale registration may return 422 and can be resubmitted explicitly with a fresh registration check.

Only users are deleted. No parent company lock is acquired after locking users; companies, departments,
employees, history, admins and catalogues are not modified. Foreign keys remain enabled: an audit reference
to an expired HR makes the transaction fail/roll back, rather than deleting history or clearing references.
InnoDB waits are bounded at five seconds and the previous connection setting is restored. Overlapping
invocations serialize on current row locks; later writers skip rows already deleted. Deadlocks/timeouts
fail safely without mutation retries. Unacknowledged commit or rollback is logged as transaction_outcome_unknown;
files are retained even when the commit may actually have happened.

After acknowledged commit, distinct captured avatar basenames pass through
`avatar_upload_cleanup_replaced(..., AVATAR_UPLOAD_HR, ...)`. It checks all surviving HR and legacy employee
references, NULL/missing files, basenames, symlinks and containment. Employee-directory files are never removed.
The scope is the same physical web/avatar directory used by No3/No5 uploads. If optional AVATAR_DIRECTORY
is configured, it must align with this absolute directory; a different/unsafe root produces cleanup_pending
instead of silently deleting from either location. External storage migration is a separate decision.

The company-code limitation is intentional: deleting an expired users row releases its email but leaves
its companies row and UNIQUE code reserved. No3 can register the email with a new unused code. The old code
may still be rejected, because the deleted email no longer proves ownership of that company. No orphan-company
cleanup, code reassignment, schema change or cascading deletion is introduced by this batch.

### Batch logs and exit status

Before any deletion, the program opens `final-api/batch/log/delete_inactive_users.log`, outside the public
web root and already ignored by Git. A missing log directory is safely created (0750; new log 0640 on Unix).
Directories/files must be regular, writable and unredirected; symlinks, hardlinks and Windows junctions are
rejected. Append uses a bounded exclusive flock, path/descriptor revalidation, complete-line writes and flush.
The append lock is not held through DB work; overlapping jobs use DB locks for their selected sets.

One result line is written for each CLI invocation when logging is available, in application timezone:

```text
2026-12-30 16:00:00  deleted 0 users
2026-12-30 17:00:00  deleted 3 users
2026-12-30 18:00:00  ERROR database_rolled_back; no avatar cleanup; do not automatically retry
2026-12-30 19:00:00  ERROR committed deleted 1 users; avatar_cleanup_pending 1; do not replay deletion
```

Exit 0 means DB commit and result logging succeeded with no pending cleanup (including N=0). Exit 1 means
preflight/arguments/DB/log failure, unknown transaction outcome, or committed deletion with pending avatar
cleanup. `transaction_outcome_unknown` never claims a deletion count. A post-commit log failure reports
`ERROR committed deleted N users; ... log_write_failed; do not replay deletion` directly to STDERR.
Every CLI failure writes one safe diagnostic to STDERR regardless of PHP's error_log configuration;
when PHP logging has an available separate configured destination, the same diagnostic is also sent there.
The default CLI stderr destination is not written twice. A configured PHP log file known to be unwritable
is skipped, since PHP would fall back to stderr and duplicate the explicit diagnostic. If the batch log
is unavailable/unwritable/locked past its deadline, a file entry cannot be guaranteed;
stderr is the execution record and deletion is prevented when detected during preflight. Partial appends are
truncated back under the lock where possible. Errors contain fixed status/counts, not emails, paths, hashes,
tokens, credentials or raw exceptions. Never interpret a committed cleanup/log warning as a DB rollback.

### Manual execution and hourly scheduling

First run the [isolated tests](testing.md#inactive-hr-cleanup-batch-issue-63), check the selected fixture
rows and log, and verify the intended DB configuration. The command itself is destructive by default:

```sh
php /absolute/path/final-api/batch/delete_inactive_users.php
# Linux schedule example only; this repository does not install/enable it:
0 * * * * php /var/www/final-api/batch/delete_inactive_users.php
```

Use an absolute PHP executable if cron's PATH differs. Deploy with document root final-api/web only.
Give the task account read access to code/ignored config, SELECT needed for eligibility/reference checks,
DELETE on users and filesystem rights for its log and HR avatars; do not grant business-table DELETE or DROP.
Keep credentials in the existing protected config/environment, not command arguments or crontab output.

Windows Task Scheduler example (configuration instructions only): create a task under a dedicated account;
Program/script `C:\xampp\php\php.exe`; Arguments
`"C:\xampp\htdocs\final-api\batch\delete_inactive_users.php"`; Start in
`C:\xampp\htdocs\final-api\batch`. Substitute the actual absolute deployment paths. Set a daily trigger
at 00:00, repeat every 1 hour for 1 day, daily, so each invocation starts at minute zero. Use the appropriate
run-whether-logged-on setting and filesystem/DB permissions. Prefer “Do not start a new instance” for
operational simplicity, although DB/log concurrency is tested. Do not enable automatic restart-on-failure
for an uncertain destructive result. Windows permissions use ACLs; POSIX mode bits are not a substitute.

Monitor the file plus cron stderr/journal or Task Scheduler Last Run Result (0 success, 1 needs attention).
Investigate pending avatar files separately using reference/containment checks; do not replay DELETE to
repair files. Rotate logs only when no invocation is writing; preserve ownership/permissions and avoid links.
To disable: remove/comment the cron line with crontab -e, or Disable the Windows task. No scheduler has
been installed or activated as part of #63, and no real development/production cleanup was executed.

## HR company settings (No6)

HR opens `/hr/company` from Home or the sidebar. All three API operations revalidate the active HR
session. The POST operations require the existing `X-CSRF-Token` header. The company comes from the
verified identity. Client `id`, `company_id`, `code` and other unlisted fields have no effect.

| Method | `index.php?route=` | Successful `data` |
| --- | --- | --- |
| GET | `company-settings` | Current settings and read-only `code` |
| POST | `company-settings-validate` | Normalized editable fields for the confirmation step, without a database write |
| POST | `company-settings` | Saved settings and read-only `code`, including on an unchanged save |

Both POST operations accept the same JSON object of editable fields:

```json
{
  "name": "Công ty mẫu",
  "work_start": "08:30",
  "work_end": "17:30",
  "break_start": null,
  "break_end": null,
  "work_days": [1, 2, 3, 4, 5],
  "late_grace_minutes": 5,
  "annual_leave_days": 12.5
}
```

Names are trimmed and limited to 100 Unicode characters. Times use `HH:mm` in `Asia/Ho_Chi_Minh`.
Working hours must be in ascending order on the same day. An optional break requires both ends
within the working interval, with its end after its start. Empty break fields normalize to paired
`null`. A nonempty `work_days` array contains ISO weekday integers from 1 (Monday) to 7 (Sunday).
The response has sorted unique weekday integers, and MySQL stores them as a comma-separated string.
Grace takes an integer from 0 to 60. Annual leave takes a number from 0 to 30 in half-day increments.

A save whose canonical settings match the persisted values succeeds without issuing an UPDATE or
changing `companies.updated`. The comparison uses the current row inside the transaction's row lock,
including full persisted time precision, normalized ISO weekdays and numeric leave values.

Field and schedule errors return 422 with the standard envelope. A revoked session returns 403 and
the shared auth client redirects to login. An unavailable database returns 503 with a public message.
After an unconfirmed save, the UI offers a fresh GET to compare persisted settings before it enables
another update. Saved settings feed new attendance operations through `work_time.php` and provide
default annual leave for newly created employees. Existing attendance minutes and employee quotas are
preserved. The separate `company-settings-preview.html` entry uses fixtures for UI review.

### Department management (No7)

Create and edit open a dialog on `/hr/departments`. The standalone URLs `/hr/departments/new` and
`/hr/departments/:id/edit` remain available for direct navigation and opening in a new tab. They render
the same department form and return to the supplied list query. The form uses the authenticated API
client. Only verified active HR can access these endpoints. The server takes the company ID from the
verified session, and PUT, POST and DELETE require the session's `X-CSRF-Token` header.

The edit dialog loads detail by ID before enabling a save. On a confirmed save the list refreshes with
the current keyword, page and page size, and moves to the last available page if the current page is
empty. For an unconfirmed write, the form keeps the draft and blocks resubmission. The dialog can check
the current data using GET by ID for edits or a search for the submitted code followed by GET by ID
for creates. It reports whether the current fields match the submitted data. Closing the dialog after
an unconfirmed write refreshes the directory so HR can inspect the current records.

| Method and route | Request | Success data |
| --- | --- | --- |
| `GET departments` | Optional `q` (valid UTF-8, max 100 characters), `page` (1–1000000), `per_page` (10 or 20, default 10) | `items` with `id, code, name, manager_name, employee_count`, and `pagination` with `page, per_page, total, total_pages` |
| `POST departments` | JSON `code, name, description?, manager_id?` | 201 with `id, code, name` |
| `GET department&id=<id>` | Positive integer ID | `id, code, name, description, manager_id, manager_name` |
| `PUT department&id=<id>` | Positive integer ID and the same JSON fields as POST | Updated detail, including after a valid no-op save |
| `DELETE department&id=<id>` | Positive integer ID | `{ "id": ... }` |
| `GET department-manager-options` | No filter required | `items` with `id, code, name` for active employees in the HR tenant |

List results match code or name under the database's Unicode collation, with literal `%`, `_` and
`!` in the keyword. Blank keywords return the full list. Results sort by descending ID and count
only active employees. Count and rows use the same statement and predicate. An out-of-range page
retains the requested page with empty items and the matching total. An empty result has one
logical page.

Create and update require an uppercase ASCII alphanumeric code of at most 10 characters and a name
of at most 100 Unicode characters. Description allows 500 characters and may be null.
`manager_id` may be null or a positive integer selecting an active employee in the same company.
The selected employee may belong to another department. Duplicate codes in the same company and
invalid fields return 422. Detail preserves the previous manager's identity so the edit form can
ask HR to replace or clear an ineligible manager. Both writes check the manager under a row lock and
the tenant's unique index arbitrates competing writes. Missing or foreign IDs return the same 404.

Deletion uses the composite `fk_employee_department` RESTRICT constraint in the scoped InnoDB
DELETE statement. Any employee reference, including a resigned employee, produces a 409 with
“Phòng ban còn nhân viên, không thể xóa.” The write and the FK check hold database locks together
so a concurrent employee assignment and deletion cannot both succeed. The list corrects an empty
last page after a successful deletion. If the response leaves the deletion outcome unknown, the
UI offers a fresh list read to verify the result.

### Employee directory (No8)

`/hr/employees` uses the authenticated API client. The endpoints require an active HR session
revalidated against the database. The server scopes employee and department data to that session's
company. Supplying `company_id` in a query has no effect.
The employee name and the **Sửa** action both open `/hr/employees/:id/edit`.

| GET `employees` query | Accepted values |
| --- | --- |
| `q` | Optional UTF-8 keyword up to 100 characters. Matches a substring of code, name, email or phone under the database collation. The characters `%`, `_` and `!` are literal. |
| `department` | Optional exact department ID. An unknown or foreign department returns the same 422 field error. |
| `job_title` | Optional exact code from `EMPLOYEE_JOB_TITLES`. |
| `skill` | Optional comma-separated skill codes from the DB catalogue, with any selected skill matching. |
| `status` | Comma-separated codes from `EMPLOYEE_STATUSES`. Omit for active only or send `status=` for all statuses. |
| `page`, `per_page` | Page from 1 to 1000000 (default 1). Page size 10 or 20 (default 10). |

Query inputs are scalar, selection duplicates are deduplicated, and empty optional filters are
ignored. Filter groups combine by AND. For example,
`index.php?route=employees&department=1&job_title=1&skill=PHP%2CSQL&status=&per_page=20`
matches both active and resigned Developers in department 1 with at least one of PHP or SQL.

`GET employee-filter-options` returns `data.departments`, `data.job_titles`, `data.skills` and
`data.statuses`, each an array of `{value, label}` entries. Department values are integer IDs, job
and status values are integer codes and skill values are string codes. Skills follow catalogue sort order.

`GET employees` keeps `data.items` with `id, code, name, department_name, job_title, level, skills,
contract_type, join_date, status` and `data.pagination` with `page, per_page, total, total_pages`.
Title, level and contract type are labels. Skills are an array of labels loaded in one batch for the
page, and status remains an integer code. Count and rows share the same conditions and query snapshot.
Rows sort by descending ID. An out-of-range page returns empty items with the requested page and
matching total. Zero results have one logical page.

#### Conditional employee deletion

`DELETE index.php?route=employee&id=<id>` takes a positive scalar employee ID in the query and
requires the session's CSRF header. The HR's company comes from the session. A missing employee
and an employee in another company both return 404. The request works for active and resigned
employees. Any attendance or leave request, including canceled and rejected leave, returns
409 with `errors.reason = "has_history"`.

The transaction locks the employee before checking history, clears same-company department manager
references, and deletes the employee. Foreign keys preserve history and cascade skill links.
On success, `data` contains `id`, `deleted: true`, and `avatar_cleanup`. Cleanup runs in the employee
avatar directory after confirmed commit and reports `none`, `retained`, `removed`, `missing`, or `pending`.
Pending cleanup still returns a confirmed deletion.

After success or an uncertain outcome, the list reloads the applied filters and page, moving to the
last available page when needed. The client never retries DELETE automatically.

### Employee registration (No9)

`/hr/employees/new` opens from the employee directory. All three API operations require an active
HR session. POST also requires the session's `X-CSRF-Token`. The server selects the company from
that session.

| Request to `index.php?route=…` | Successful response |
| --- | --- |
| GET `employee-registration-options` | 200 with `departments`, `skills`, `genders`, `job_titles`, `levels` and `contract_types` as `{value,label}` arrays, plus `defaults.leave_days_per_year` from company settings. |
| POST `employee-registration-validate` | 200 with normalized field values for review, including sorted skill codes, nullable automatic `code` and nullable avatar extension. Accepts JSON or multipart. Performs read-only validation. |
| POST `employees` | 201 with `data: {id, code, email, email_delivery}`. Requires multipart. `email_delivery` is `sent` when SMTP accepts the message and `failed` otherwise. Both outcomes mean the registration committed. |

The POST fields are `code`, `name`, `email`, `phone`, `birthday`, `gender`, `department_id`,
`job_title`, `level`, `skills`, `contract_type`, `join_date`, `leave_days_per_year` and the
optional multipart `avatar` file. Encode skills as repeated `skills[]` parts or as a JSON array
for JSON validation. The form initializes its required leave value from options, sends that value
explicitly and permits HR to edit it. File validation uses the employee scope (JPG/JPEG/PNG,
2 MiB). Field errors, including tenant duplicates, use 422 and the field name. A lock or reference
conflict that reaches the DB constraint uses 409 with `errors.reason = "registration_conflict"`.

Both manual and automatic creation lock the tenant's company row. The automatic code is one
greater than the highest current `NV` plus four digits in that tenant. Lowercase legacy variants
occupy the same number under the DB collation. Other code shapes are excluded, and `NV9999`
requires entering a manual code. Validation checks the current department and skills again during
save. The transaction writes the employee and all skill links, and a pre-commit failure cleans up
any newly persisted avatar. Provision writable `final-api/web/avatar/employee/` for uploaded images
as described under Shared avatar uploads.

The employee starts active with a NULL password. The invitation token expires 72 hours from DB
time, and the shared mail helper builds the No13 link from `FRONTEND_PUBLIC_URL` after confirmed
commit. Mail problems preserve the employee, skill links, avatar and token. When the commit response
is uncertain, the server returns 503 with `errors.reason = "outcome_unknown"` and retains the
avatar to avoid deleting a potentially committed reference. The form directs HR to check the list
before trying again if the registration response was lost.

### Employee editing and resignation (No10, #54)

HR opens `/hr/employees/:id/edit` from the employee directory. Each request revalidates the
active HR session and takes company scope from that session. POST requires `X-CSRF-Token`.
Use a positive integer employee ID. Unknown and other-company IDs return the same 404.

| Request to `index.php?route=…` | Successful response |
| --- | --- |
| GET `employee-edit&id=…` | 200 with `{employee, options, snapshot, password_email_version}`. The employee contains its ID, the 16 edit fields and boolean `has_password`. Options match No9 and add `statuses`. |
| POST `employee-edit-validate&id=…` | 200 with `{values, labels, avatar_extension}`. Accepts JSON or multipart. The read-only response contains normalized fields, the current avatar basename, catalogue labels keyed by field and the validated extension of a new file, if present. |
| POST `employee-edit&id=…` | 200 with `{employee, snapshot}`. Uses multipart, rechecks all rules and commits the profile and skills in one transaction. |

Both POST operations accept the No9 fields plus `status`, `resign_date` and the opaque `snapshot`
returned by GET. `code` is required. Row and tenant IDs, credential fields and other fields outside
the allowlist receive 422. Use repeated `skills[]` multipart parts, or a JSON array for confirmation.
Omit all skill parts to clear the selection. With no avatar file, the saved basename is retained.
A file must pass the existing employee-avatar checks and replaces the previous image. Old images
are eligible for cleanup after confirmed commit, subject to the helper's reference check.

Status 2 requires a valid resignation date on or after `join_date`, including future dates.
Access ends immediately when status 2 commits. The attendance grid keeps history through the
resignation month. Status 1 stores `resign_date` as NULL. HR must clear or reassign department
manager duties before resigning a manager. The write follows employee → company and active HR →
catalogues. Email changes and transitions to status 2 clear pending link fields in that transaction.
The existing password, login timestamp, attendance records and leave requests are preserved.

Field errors use 422. A stale profile or skill snapshot returns 409 with
`errors.reason = "stale_edit"`. A DB lock conflict returns 409. A confirmed rollback after an
unexpected persistence error returns 503 with `errors.reason = "edit_unavailable"` and cleans up
a new avatar if one was stored. An unconfirmed save returns 503 with
`errors.reason = "outcome_unknown"`. The form retains the draft and links to the latest profile
in a new tab after a stale or uncertain result.

### Employee password email resend (No10, #55)

POST `employee-password-resend&id=…` requires the verified active HR session and
`X-CSRF-Token`. A missing or foreign employee ID returns 404. Only active employees are eligible.
The edit form sends JSON `{version}` using the detail's opaque `password_email_version`.
The server also accepts a bodyless POST. The version checks the saved recipient, status and
password presence again under the employee lock. It gives the HR user a chance to reconfirm
if the email recipient or invitation/reset purpose changed. A stale version or inactive employee
returns 409 with `stale_email_action` or `employee_inactive`. The API rejects caller-supplied email,
tenant and credential fields.

The employee-first transaction replaces the pending No13 token and expiry together.
The expiry uses database time plus 72 hours. The token rotates even if a mail attempt later fails.
The existing password remains valid until No13 saves the new one. An email change or resignation
revokes any pending link. Only the most recently issued link can work, regardless of inbox order.

After a confirmed commit the server attempts SMTP once and returns HTTP 200 with
`{id, email, purpose, email_delivery}` in `data`. `purpose` is `invite` or `reset`.
`email_delivery` is `sent` for SMTP acceptance, `failed` for configuration or definitive transport
failure, or `unknown` when the SMTP final acceptance reply is uncertain. A confirmed persistence
rollback returns 503 with `issuance_failed`. An unconfirmed mutation returns 503 with
`outcome_unknown` and the server sends no mail without a confirmed commit. If the browser
loses the response, it asks HR to check the result and leaves any further send to HR.

The `employee-email-actions` slot is available at the end of the input step. The confirmation
dialog shows the persisted recipient and requires HR to save or restore pending email or
employment-status edits first. Link issuance is separate from saving the employee profile.

## Admin company-account list (No2)

Vue `/admin/accounts` (`admin-accounts`) uses the existing Admin workspace/guard, Home shortcut and sidebar
entry. It calls **GET `index.php?route=admin-company-accounts`** through the shared authenticated API client.
The server revalidates Admin before validation/query work; anonymous, HR, Employee and invalid/revoked
sessions are denied using the standard auth contract. This is intentional cross-company access to `users`
only, without tenant filters or joins to employee/business records. Client role/company/user IDs confer no authority.

| Query parameter | Default | Accepted values / semantics |
| --- | --- | --- |
| `status` | omitted/empty | All; otherwise exactly `0`, `1`, `2`. Zero means Chưa kích hoạt, not empty |
| `q` | empty | UTF-8 string, at most 100 characters before existing ASCII `trim`; partial email OR display name |
| `reset_requested` | `0` | Exactly `0` (no restriction) or `1` (pending only) |
| `page` | `1` | Positive integer, maximum 1000000, following shared pagination validation |
| `per_page` | `10` | Exactly 10 or 20 |

Filters use AND between status, keyword and pending groups. `%`, `_`, backslash and `!` in the keyword
are **literal characters**: bound LIKE patterns use explicit `ESCAPE '!'`. Existing `utf8mb4_unicode_ci`
matching is preserved, including case/accent behavior. Arrays/objects, invalid enums/Boolean values,
invalid UTF-8/NUL keywords, overlength and invalid/oversized pagination return 422 with field-keyed `errors`.
The count and list reuse one WHERE/parameter construction. Sort uses the original `users.created DESC,
users.id DESC` including seconds, even though the display format is minute precision. LIMIT/OFFSET are
bound integers; the existing page cap bounds the offset to 19999980. Existing status/reset indexes suffice;
no schema change or speculative index is added. There is no full-table fetch or N+1 query.

Success 200 uses the shared envelope and message `Đã tải danh sách tài khoản công ty.`:

```json
{"items":[{"id":12,"avatar":null,"email":"hr@example.test","name":"Nguyễn Văn An","status":1,"created":"2026-12-01 08:30","reset_requested":1}],"pagination":{"page":1,"per_page":10,"total":1,"total_pages":1}}
```

The example is `data`, not a separate envelope. Exactly these seven item fields are returned. There are
no company/private employee records, hashes, activation tokens, expiries or session fields. Registration
dates are formatted in MySQL as `Y-m-d H:i` in the configured project timezone; Vue never converts them
through UTC. Avatar is a nullable image basename: ASCII letters/digits/dot/underscore/hyphen, beginning
with a letter/digit, maximum 250 bytes, extension png/jpg/jpeg/gif. Unsafe stored paths/URLs become null.
Vue defensively builds an encoded URL below API `/avatar/`; shared BaseAvatar falls back on missing/broken
images. A valid avatar is a button. Activating it opens the original in BaseModal on the same page.
Escape, ×, the footer action and a backdrop click dismiss it and restore focus. Filters remain applied.

Empty results use `items:[]`, `total:0`, `total_pages:1`. Out-of-range pages retain the requested page and
accurate totals with no items, following existing lists; the UI offers a return to page 1. SQL/service failure
returns generic retryable 503, never raw query details. GET and rejected methods do not modify business
records; [dedicated actions](#admin-company-account-actions-no2) are separate from this read-only endpoint.
Responses remain `no-store` and use shared CORS policy.

Search applies only on submit, resetting to page 1 while retaining page size. Draft edits do not fetch or
alter applied filters; pagination uses applied filters. Clear resets all filters/page/page-size defaults.
Like the department list, state is component-local: a hard refresh/deep link restores Admin through the
session and starts at default filters/page 1/size 10; no query or account data is stored in browser storage.
In-flight identical requests are deduplicated; new selections abort older ones. Logout/session/role changes
clear rows immediately and abort work; late success/error after abort/unmount is ignored. Retry is explicit.

`reset_requested=1` integrates directly with No1's recorded requests; listing does not consume/clear them
or change the password. Lock/unlock/delete now use each row's `id` and `status` as described below.
Issue #27 adds pending-request password reset through the [dedicated contract below](#admin-hr-password-reset-no2).

## Admin company-account actions (No2)

All routes use the existing envelope, live `require_role('admin')`, native session and CSRF header.
Body is JSON `{id:positive integer}` (integer/string accepted by shared validation; maximum 2147483647).
Only the target ID is accepted; role/actor/company/status/email/avatar fields confer no authority.

| Route | Method | Success `data` |
| --- | --- | --- |
| `admin-company-account-lock` | POST | `{id,status:2}`; only 1→2 |
| `admin-company-account-unlock` | POST | `{id,status:1}`; only 2→1 |
| `admin-company-account` | DELETE | `{id,deleted:true,avatar_cleanup}` |

Status transitions are conditional prepared UPDATEs with expected previous status and checked row count.
Status 0 cannot be activated this way; repeated/stale transitions return 409 `errors.reason=invalid_status`.
Missing/deleted targets return 404 `account_not_found`; invalid IDs/body use 422/400/415/413, wrong method 405,
and auth/CSRF retain the shared 403 contract. FK conflicts (1451/1452), deadlocks (1213) and lock waits (1205)
return 409 `concurrent_change` after rollback. Other DB errors return 503 `verify_required`: the outcome must
be checked by reloading before another write, particularly if the connection was lost during commit.
No SQL text, credentials, avatar paths or stack traces are exposed. These actions do not call SMTP.

Lock/unlock changes only status (plus the schema's automatic `updated` timestamp), preserving credentials,
activation/token fields and reset requests. Existing auth revalidation revokes company-wide access; no
employee status updates or additional revocation system are introduced. Unlock never auto-authenticates.

Deletion accepts any HR status but **any Employee record**, including resigned, causes 409 `has_employees`:
`Công ty đã có dữ liệu nhân viên, không thể xóa. Hãy khóa tài khoản.` The current DB is authoritative.
In one transaction: resolve company ID from `users`, lock `companies` parent FOR UPDATE, lock/revalidate the
target user/relationship, then check employees with a **locking/current read**, without status filtering.
Delete target `users` → company `departments` → `companies`, check single-user/company affected rows and
commit. Department/Employee manager cycles are safe because no Employee can exist. No Employee, attendance
or leave record is deleted, FK checks remain enabled, and all failures roll back the graph before file cleanup.

**Creation and deletion.** Lock the company first, then the HR account
and required department, revalidate active HR and insert within that transaction. Existing FK parent checks
also take shared locks on company rows. An insertion holding that lock first makes deletion wait; after
its commit, deletion's current Employee read rejects it. If deletion owns the parent first, later insertion
waits and cannot leave an orphan; a FK/deadlock failure aborts the losing transaction. A status write uses
only the user row and may serialize before deletion or find the user gone after deletion. Two opposite
operations may both succeed in a valid serial order; there is no promise of a permanent state after response.
Keep transaction operations in this order and handle conflicts; never rely on a count made before locking.

### Avatar cleanup handover to B

`common/company_avatar_cleanup.php` handles No2 post-commit removal. It takes the filename read from the
locked DB row, never request input. New uploads use the shared contract below.
Trusted optional `AVATAR_DIRECTORY` sets the physical directory (default `final-api/web/avatar`); keep it
aligned with API `/avatar/` serving. Configure an absolute, application-owned directory with trusted parents.
Use fresh unique image basenames for future uploads; never reassign a filename being removed or reuse old
basenames concurrently. Reference checks cover both users and employees, conservatively retaining shared
names; they do not serialize a future uncoordinated writer that adds a new reference after the check.

Cleanup accepts only the same image basenames as the list, resolves containment, rejects redirected storage
roots (including Windows junctions), symlink leaves and nonregular files, and preserves shared references.
NULL/empty/missing files are safe. Only after confirmed DB commit may an unreferenced regular file be removed.
The internal optional removal Closure accepts a verified canonical path and returns true only on removal;
it allows a future B adapter and deterministic I/O failure tests, with no HTTP override.

`avatar_cleanup` is `none`, `missing`, `removed`, `retained` or `pending`. Pending cleanup still returns 200
with `deleted:true` and the explicit warning that the account is deleted but its avatar needs attention.
It never claims rollback or retries the delete. A safe server log contains account ID and a validated basename
(unsafe stored paths are omitted). Operators can check that basename inside configured storage, verify both
reference tables and remove an orphan through the same checks. Use an orphan inventory or backup for
invalid stored names.

The Vue page reuses BaseModal with exact confirmation wording, focus trap/restoration, disabled pending
controls and duplicate-submit guards. Status 1 shows Khóa/Xóa, status 2 Mở khóa/Xóa, status 0 only Xóa.
Confirmed writes refresh applied filters/page size, with a bounded correction to an earlier valid page
after a final-row deletion. Draft filters are not accidentally applied. Failure/uncertain network outcomes
offer **Tải lại danh sách** (read/nonce refresh), never an automatic write retry. Logout/unmount/session changes
abort local work and discard stale feedback; confirmed deletion plus cleanup/list-refresh warning remains
distinct from an unconfirmed write. Password reset remains Issue #27.

## Frontend authentication

`src/main.js` connects `auth.connect()` once to the existing API client and installs the shared guard.
Use `useAuthStore()` from `src/stores/auth.js`:

| Interface                                                        | Behavior                                                       |
| ---------------------------------------------------------------- | -------------------------------------------------------------- |
| `await auth.initialize()`                                        | Deduplicated, memoized real session restoration                |
| `await auth.initialize({ force: true })`                         | Revalidates against the server                                 |
| `await auth.login(credentials)`                                  | Bootstrap/CSRF plus real login                                 |
| `await auth.logout()`                                            | Real logout; preserves identity on a retryable network failure |
| `authenticated`, `role`, `status`                                | Shared authentication getters                                  |
| `initialized`, `initializing`, `loading`, `error`, `fieldErrors` | Loading/error states for the UI                                |

Identity, company, avatar and CSRF stay in memory; passwords exist only in the form/request and are cleared
after submission. Do not use localStorage/sessionStorage for authentication. Request ownership prevents
stale restore/login responses from overwriting a newer account or resurrecting identity after logout.

Import `api`/`ApiError` from `src/services/api.js`. Available helpers are `get`, `post`, `put`, `delete` and
`request`. Requests include credentials, serialize JSON, preserve the browser's FormData boundary, and attach
CSRF to writes. Once a backend route exists, use `await api.post('registered-route', form)` (or `api.put`)
for submissions and `await api.get('registered-route', { params: filters })` for reads;
`api.delete('registered-route', { params: { id } })` passes the target ID without inventing a tenant.
Handle `ApiError.status`/`.errors` with existing form/alert components. The client does not
automatically retry writes; [auth errors](authentication.md#errors-and-frontend-behavior) define invalidation
versus forbidden/CSRF/network recovery. API base URL export is also used for avatar presentation.

## Routes and navigation

`WorkspaceLayout` adapts the real auth store/session and navigation into one shared `AppLayout`; its children
reuse the same header/sidebar. `HomeView` serves the three Home routes. `AuthLayout` provides presentation slots.

| Path                                        | Behavior                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------ |
| `/`                                         | Restores session, then chooses login or the current role's Home          |
| `/login`                                    | Unified login; an authenticated visitor goes to their Home               |
| `/admin/home`, `/hr/home`, `/employee/home` | Protected Home for exactly the corresponding role                        |
| `/login?reason=forbidden`                   | No1 wrong-role notice; preserves the session and offers the correct Home |
| `/auth/unavailable`                         | Retryable session/network error, not a logout                            |
| `/foundation`                               | Authenticated component showcase, registered only in Vite dev            |

The old `/login/result/:role` receipt is removed. Refresh/deep links await real session restoration;
unauthenticated protected paths redirect to `/login?redirect=...`. Only internal return paths are accepted.
Standalone protected routes use `meta: { requiresAuth:true, roles:['hr'] }` (or employee/admin); omit roles
only if all authenticated accounts may enter. Keep `AuthStatusView` eagerly supplied in `router/index.js`
so the offline retry view does not need another network-loaded chunk.

### Registering B/C views

Add **implemented view components** to `featureRoutes` in `final-frontend/src/router/routes.js` under their role.
Child paths are relative to the role prefix. The registry enforces `requiresAuth:true` and `roles:[role]`,
and supplies default title/active `navId` from `src/navigation/workspace.js`. Do not create another guard,
auth store, API client or layout.

| Owner / scope            | Child path under `/hr/` | Route name              | Active menu   |
| ------------------------ | ----------------------- | ----------------------- | ------------- |
| B — No7 list             | `departments`           | `hr-departments`        | `departments` |
| B — No7 create           | `departments/new`       | `hr-departments-create` | `departments` |
| B — No7 edit             | `departments/:id/edit`  | `hr-departments-edit`   | `departments` |
| B — No8 list             | `employees`             | `hr-employees`          | `employees`   |
| C — No11 attendance view | `attendance`            | `hr-attendance`         | `attendance`  |

The registry also covers company settings, employee creation and editing, leave review,
HR and employee profiles, employee attendance and leave, and the direct correction route.
See [the route map](handover.md#routes). Related create/edit routes share their parent's navigation.
Admin has a separate company-account list. The public routes include registration, activation,
HR recovery and employee password setup.

### Home integration and shared UI

HR Home follows the [reference screen](ui/screenshots/03-home.png): welcome card and six shortcuts, without
analytics/KPIs. Admin has only company-account navigation. Header names/company/code/time come from session
metadata; Admin always uses a 32px default person icon and only Logout. HR My Profile now opens `/hr/profile`;
Employee My Profile opens `/employee/profile`. The presenter builds safe avatar URLs below API `/avatar/`; failed images use a fallback.

The Employee branch in `HomeView.vue` mounts `EmployeeAttendanceOverview` in the two No14 panels.
The [No14 contract](#employee-attendance-history-and-home-no14) covers the history route, today's
attendance data and the shared check-in/out controls.

The `@` alias resolves to `src`. Runtime tokens live in `src/assets/tokens.css`, mapped into Tailwind 4 by
`assets/main.css`; styles are separated into primitives, layouts, showcase, login and Home. Reuse existing
components and retain the [Quiet Workspace guidelines](ui/ui-guidelines.md), [screen specs](ui/screen-specs.md)
and [original token JSON](ui/design-tokens.json). Component ownership remains in [assignments](assignments.md).
Foundation retains its real PHP/MySQL health check; its catalog/color/form fixtures are explicitly UI examples.
See [browser verification and screenshots](testing.md#browser-verification) for integration checks and evidence.

## Shared email service

Include `final-api/app/common/mail.php` from backend code. It has no session, database, HTTP response or
transaction dependencies. No sending/test endpoint is added. Configuration and Composer autoload are checked
only when sending, so missing SMTP settings do not prevent login, health or attendance.

[PHPMailer](https://github.com/PHPMailer/PHPMailer) 7.5.0 is locked with Composer. It handles SMTP, MIME,
UTF-8 headers and text/HTML alternatives without implementing a protocol or adding a framework. It supports
our PHP 8.2 runtime, has no additional runtime packages, and uses LGPL-2.1-only. Review the lockfile and run
`composer audit --working-dir=final-api` when updating it; keep its license in installed distributions.

### Configuration

Use process environment or ignored `final-api/config.local.php`, with the same precedence as DB settings.
PHP does not load `.env`. Copy the placeholder mail settings from `config.example.php`; never commit local
configuration, credentials or `vendor/`. Obtain provider credentials/app passwords for an authorized mailbox.

| Setting | Contract |
| --- | --- |
| `SMTP_HOST` | One SMTP DNS name/IP, required; no URI prefix, port or fallback host list |
| `SMTP_PORT` | Integer 1–65535; default 587; usually 465 for implicit TLS |
| `SMTP_ENCRYPTION` | `tls` (default, mandatory STARTTLS) or `smtps` (implicit TLS); no plaintext mode |
| `SMTP_USERNAME`, `SMTP_PASSWORD` | Both required, provider credentials; no anonymous fallback |
| `MAIL_FROM_ADDRESS` | Required, single valid sender authorized by the provider |
| `MAIL_FROM_NAME` | UTF-8 display name, default `HRM`; no header control characters |
| `SMTP_TIMEOUT` | Integer seconds 1–60, default 10; connection/read/operation timeout, not a total request deadline. PHPMailer allows up to twice the operation limit for the DATA acknowledgement |
| `FRONTEND_PUBLIC_URL` | Trusted absolute Vue base URL, e.g. `https://hrm.example.test/app`; HTTPS required except HTTP on `localhost`, `127.0.0.1`, `[::1]`. No credentials, query, fragment or dot segments; subpath segments use letters/digits/underscore/hyphen/tilde |

TLS always verifies peer certificates and hostnames, including implicit TLS; configure the PHP/OpenSSL CA
store correctly if verification fails. Never disable verification or use a self-signed exception. Debug output
and persistent SMTP connections are disabled. Each call makes one attempt to one recipient, then closes.

### Functions and result

```php
mail_send(string $recipient, string $subject, string $text,
    ?string $html = null, ?callable $transport = null): array;
mail_escape_html(string $value): string;
mail_token_url(string $purpose, string $token): string;
```

`mail_send` accepts one bare email address (not a display-name/list), nonempty UTF-8 subject/text and optional
nonempty UTF-8 HTML. Text is required even for HTML. Header controls/CRLF/NUL are rejected in address,
subject and configured sender name. Escape **every dynamic HTML value**, including link attributes, with
`mail_escape_html`; HTML is a caller-owned template, not automatically sanitized. Use plain text for No2's
temporary password. SMTP settings are never taken from message/request input.

Result shape is always `['success' => bool, 'error' => ?string]`:

| Result | Meaning |
| --- | --- |
| `true`, `null` | SMTP accepted the message, or the injected test transport returned strict `true`; inbox receipt is not guaranteed |
| `false`, `invalid_message` | Invalid recipient/header/content; transport not invoked |
| `false`, `configuration` | Missing dependencies or invalid SMTP configuration; transport not invoked |
| `false`, `transport` | Connection, TLS, authentication, timeout, recipient/DATA rejection, exception or non-true transport result |

Only these static failure codes are logged. Provider dialogue, exception traces, recipients, account passwords,
tokens and bodies are never logged or returned. Callers inspect the result and choose a course-defined public
message through the existing JSON helpers; do not expose internal provider details. `mail_token_url` throws
a generic `RuntimeException` for missing/unsafe URL configuration, unknown purpose or empty token; prepare
links before database/file mutations, or handle that exception in the caller's cleanup path.

The optional transport is **trusted backend/test code**, `callable(PHPMailer): bool`, never request data or a
global production override. It receives the configured message so deterministic tests can inspect MIME or
replace the SMTP peer. Production callers omit it. Internal `mail_settings` returns secrets and must not be logged.

### Integration examples for A, B and C

The examples below illustrate service calls. The models and controllers own persistence and transaction boundaries.

```php
// A, No2: AdminHrPasswordResetModel owns the guarded UPDATE → shared mail_send → COMMIT.
// Its exact subject/body and rollback/uncertainty contract are documented below.

// A, No3: business code generates/persists a secure token with its 24-hour expiry.
$activationUrl = mail_token_url('hr_activation', $activationToken);
$result = mail_send($hrEmail, 'HRM — Kích hoạt tài khoản', "Kích hoạt trong 24 giờ: $activationUrl");
// Failure: caller cleans up new users/companies and uploaded avatar, including orphan records/files.

// B, No9/No10: business code owns token generation/replacement and 72-hour expiry.
$url = mail_token_url('employee_password', $passwordToken);
$text = "Công ty: $companyName\nMã công ty: $companyCode\nEmail: $employeeEmail\nĐặt mật khẩu trong 72 giờ: $url";
$html = '<p>' . mail_escape_html($employeeName) . '</p><p>'
    . nl2br(mail_escape_html($text)) . '</p>';
$result = mail_send($employeeEmail, 'HRM — Đặt mật khẩu', $text, $html);
// No9: send AFTER commit; failure preserves the employee and reports that No10 resend is needed.
// No10: issue a new token, invalidating the previous one; old password remains until successful setup.

// C, No16: after saving the request, notify the tenant's HR; No12 sends the decision to the employee.
$result = mail_send($hrEmail, 'HRM — Đơn nghỉ phép mới', $leaveNotificationText);
$result = mail_send($employeeEmail, 'HRM — Kết quả duyệt nghỉ phép', $decisionNotificationText);
// C selects recipients from authorized tenant records, composes required details/reason/link,
// and determines failure handling according to No12/No16. No mail helper changes leave state.
```

SMTP and DB cannot commit atomically: a lost acknowledgement can leave delivery uncertain, and a later DB
commit can fail after SMTP acceptance. There are no automatic retries; callers must not blindly repeat a
write/send. Apply each workflow's specified rollback/cleanup behavior and require a deliberate recovery.

### Email link conventions

Links use only `FRONTEND_PUBLIC_URL`, never `Host`, forwarded headers, request scheme or frontend input.
`http_build_query(..., PHP_QUERY_RFC3986)` encodes the `token` query parameter. The link helper does not
generate, store, expire, consume or replace tokens; those checks belong in the feature's backend.

| Purpose | Vue path | Original semantics retained |
| --- | --- | --- |
| `hr_activation` | `/activate?token=...` | No3/No4 `activate.php?token=...`; `bin2hex(random_bytes(32))`, 24 hours, single use; clear token/expiry on activation |
| `employee_password` | `/employee/password?token=...` | No9/No10/No13 `employee_password.php?token=...`; 64 hex characters from `bin2hex(random_bytes(32))`, 72 hours, single use; resend replaces token, successful setup clears token/expiry |

The employee-password route and its [public token APIs](authentication.md#employee-invitation-and-password-reset-no13)
and HR [activation](authentication.md#hr-account-activation-no4) are implemented. Neither flow automatically logs in. Configure
the frontend server's SPA fallback and any Vite/router subpath base consistently. The No16 HR
notification targets the protected No12 path `/hr/leave` (the existing `hr-leave` navigation target); it requires normal HR login and
tenant authorization, not an activation token. Business code must not log token URLs.

## Admin HR password reset (No2)

`POST index.php?route=admin-company-account-reset-password`, JSON `{ "id": 123 }`, live Admin session
and `X-CSRF-Token`. ID is a positive scalar integer/string, maximum 2147483647; other body fields are
ignored. Recipient/name/company/pending flag come exclusively from the target `users` row.

| HTTP | Result within `{success,code,message,data,errors}` |
| --- | --- |
| 200 | `Đã gửi mật khẩu mới tới {email}.`; `data:{id,email,reset_requested:0}`; mail accepted and commit confirmed |
| 403 | Standard auth/CSRF failure; revalidate Admin even with a previous valid cookie |
| 405 / 422 | POST required / invalid ID; no mail or password change |
| 404 | `errors.reason:account_not_found`, including a deleted account |
| 409 | `reset_not_pending` when flag is not 1; `concurrent_change` for bounded lock/FK conflicts |
| 502 | `Không gửi được email, vui lòng thử lại.`; `reason:mail_failed`, DB rollback confirmed; `mail_outcome:not_submitted` for configuration/invalid message, otherwise `unknown` |
| 503 | `reset_service_unavailable` before confirmed mail acceptance, or `reset_outcome_unknown` after mail acceptance/uncertain commit or rollback; investigate before replay |

Only `reset_requested=1` is eligible. Status 0/2 may reset but stays unchanged and still denies login.
Exactly 10 ASCII letters/digits are generated with guaranteed uppercase/lowercase/digit selections,
seven further selections and Fisher–Yates shuffling, all using `random_int()`. Store only bcrypt via
`password_hash()`, compatible with current Login. Plaintext exists temporarily in memory solely for
hashing and the specified email; it never enters API data, Vue/session/storage/logs or artifacts.

Transaction order: discover company ID → shared current lock on company (`FOR SHARE`) → exclusive
current lock on user (`FOR UPDATE`) → recheck relation/flag → generate/hash → conditional
`UPDATE users SET password=:hash,reset_requested=0 WHERE id=:id AND reset_requested=1` → verify one
affected row → `mail_send()` → COMMIT only for strict mail success. Any pre-commit failure rolls back;
preserve `reset_requested_at`, status, activation fields and all unrelated state. No Employee records
are selected. Parent-before-user matches #26 deletion; locks concern only this company/account.
Session InnoDB wait timeout is temporarily 5 seconds, then restored; shared mail retains bounded SMTP
timeouts. Locks are held while sending, so slow SMTP can cause another operation to time out safely.

Two Admin workers serialize on the user: one consumes this pending cycle, the loser returns conflict
without generating/sending/replacing the committed hash. A failed mail attempt rolls back, permitting
a later deliberate attempt. No1 UPDATE ordered after the reset's user lock waits, then sets flag 1 with
a new timestamp after reset commits; the new request remains pending. If No1 obtains the row first,
reset sees that committed request and can consume it. The boolean schema has no request/version ID;
these are database-order semantics, not global deduplication across independent later requests.
Lock/unlock serialize on user without changing the reset result. Delete first prevents reset mail;
reset first prevents deletion until mail/commit, after which deletion may legitimately succeed.

The shared service sends plain UTF-8 with exact No2 subject `[Quản lý nhân sự (HRM)] Mật khẩu mới của bạn`
and required greeting/instructions. It directs HR to the separate No5 self-service password-change form.
Emailing a password is required by the assignment and exposes it to mailbox/provider
access; no forced-change, token workflow, queue or session-revocation infrastructure is added.

SMTP and MySQL cannot commit atomically. SMTP acceptance is not inbox receipt/read confirmation; a
disconnect can lose the acknowledgement, COMMIT can fail afterward, and HTTP success can be lost.
Rollback cannot recall accepted mail. A 502 confirms DB rollback but transport failure may still have
an unknown SMTP outcome; 503 `reset_outcome_unknown` never claims rollback or success. Inspect pending
state and safe operational diagnostics, investigate delivery, and decide deliberately before another
attempt. Neither service nor Vue automatically retries a send/write. Diagnostics are fixed strings,
never provider/SQL exception messages, message bodies or credentials.

Vue extends the existing action composable and BaseModal: reset appears exactly when pending across
all statuses. Cancel/Escape sends nothing; busy disables controls and repeated confirmation. Confirmed
success refreshes applied filters/size with existing page correction; pending-filter rows disappear.
Already-processed conflict closes the stale dialog, warns and refreshes. Mail failure preserves pending
state with explicit close/verify/reopen; uncertain outcomes require verification, never automatic replay.
Logout/role/session changes and unmount abort owned work and suppress late results. The Admin never
receives the temporary credential. See [test and external inbox boundaries](testing.md#admin-hr-password-reset-tests-no2).

## HR company registration (No3)

PR #43 integrated #29. The [loopback acceptance journey](testing.md#final-acceptance)
exercises registration, activation and login against the same database. No schema migration is needed.

| Route in `index.php?route=...` | Contract |
| --- | --- |
| `GET hr-register` | Anonymous-only public CSRF bootstrap, 200 `{csrf_token}` |
| `POST hr-register-validate` | CSRF + anonymous-only; canonical validation, duplicate/expiry/dependency checks and upload validation; 200 `{company_name,company_code,email,name,avatar}`; no writes/files/mail |
| `POST hr-register` | Same checks repeated, then transactional registration and one mail attempt; 201 `{registered:true,email,avatar_cleanup}` only after acknowledged commit |

POST accepts JSON without an image, or `multipart/form-data` with exactly `company_name`, `company_code`,
`email`, `password`, `password_confirmation`, `name`, plus optional file `avatar`. The browser lets Fetch
set the multipart boundary. Other auth JSON endpoints are unchanged. Wrong types/unknown fields are rejected;
role/status/company-ID/settings cannot be supplied. No password/confirmation/token is returned.

Company/display names are Unicode-trimmed, required and limited to 100/50 characters. Company code uses
ASCII trim, 3–20 lowercase letters/digits/hyphens. Email uses the existing Login ASCII-trim convention,
is valid and at most 100 characters; database uniqueness is case-insensitive. Password is unchanged,
8–32 Unicode characters with a letter and ASCII digit; confirmation must match. Validation errors use
422 and `errors.<field>`; malformed/unsupported/oversized bodies use 400/415/413, invalid CSRF/auth 403,
mail failure 502, unavailable/uncertain service 503. Existing CORS, no-store and no-referrer policies apply.

The final model hashes with Argon2id outside the transaction, then opens one PDO transaction. For an existing
email it locks the company PRIMARY row, then that user's PRIMARY row (No2's company-before-user order).
It evaluates age with a new statement **after** waiting: MySQL NOW() is fixed at statement start. Replacement
requires status=0 and `created < NOW() - INTERVAL 1 DAY`; equality is not expired, and `token_expired` does
not decide eligibility. Missing company ownership or any departments/employees/attendance/leave history
fails closed. It locks dependency ranges, repeats conditional deletion predicates, deletes the expired
user/company and inserts the replacement in the same transaction. An orphan company code remains reserved.

Unique email/company-code constraints arbitrate simultaneous new registrations. Locked current reads and
rechecks serialize competing replacements, activation and administrative changes. Lock waits are bounded
to five seconds and the previous setting is restored. There is no automatic write/deadlock retry. Tokens use
`bin2hex(random_bytes(32))`, bounded collision prechecks and a locking range uniqueness check before mail;
the existing nonunique No4 index is preserved. `token_expired=NOW()+24 HOURS`, status=0. Inserts supply only
company code/name, inheriting schema work/break/workday/grace/leave defaults used by settings and attendance.

The shared `AVATAR_UPLOAD_HR` helper validates genuine JPG/JPEG/PNG/GIF, extension/MIME and 2 MiB limit.
Confirmation keeps the File/blob preview in browser memory and writes no permanent file. Final submission
persists a fresh random basename in the shared `avatar/` root; the DB stores only that basename. Confirmed
rollback reclaims only the new file. After confirmed commit, shared reference-aware cleanup reclaims the old
avatar; missing/shared/protected files are handled conservatively. `avatar_cleanup=pending` keeps a genuine
201 success with a cleanup notice. An uncertain transaction outcome preserves files for reconciliation.

Mail uses the existing SMTP service, exact subject `[Quản lý nhân sự (HRM)] Kích hoạt tài khoản`, Vietnamese
content and `mail_token_url('hr_activation', token)` with trusted `FRONTEND_PUBLIC_URL`. Neither Host nor
client fields define the origin. No password is mailed. The message includes 24-hour validity, the inactive
account deletion policy and an ignore-if-unrequested notice. Delivery failure rolls back rows/replacement
and reports `Không gửi được email kích hoạt, vui lòng thử lại sau.` with static internal diagnostics only.

SMTP and MySQL cannot commit atomically. A send may reach the provider before a network/commit failure;
201 means provider submission plus confirmed DB commit, not inbox proof. Configuration failure is
`mail_outcome=not_submitted`; transport uncertainty is `mail_outcome=unknown`. Accepted mail followed by
unconfirmed commit is `reason=registration_outcome_unknown`. The UI blocks repeated writes/editing in
uncertain cases and directs the user to check mail/contact Admin. It never fabricates completion or retries
automatically. No3 uses the existing No4 activation route; activation and subsequent Login are separate.

## HR activation and No3 handover

No4 (#28) implements `HrActivationModel`, `HrActivationController`, GET/POST `hr-activation`, the public
`HrActivationView` and its request-owning composable. It reuses session/CSRF, the shared API client,
AuthLayout and Quiet Workspace alerts/loading/focus patterns. There is no schema migration: `users`
already has nullable `activation_token`/`token_expired` and the token index. No4 performs no registration,
token issuance, mail/resend, expired-account cleanup or automatic login.

No3 (#29, PR #43) issues activation links as follows.

1. Persist companies/users according to No3, with `users.status=0`, a unique lowercase hex64 token from
   `bin2hex(random_bytes(32))`, and `token_expired=registration time +24 hours` using the database clock.
   Reject/replace a collision during issuance; No4 deliberately fails closed on ambiguous token data.
2. Use `mail_token_url('hr_activation', $token)` and the securely configured `FRONTEND_PUBLIC_URL`;
   never build URLs from request Host/email/ID. It opens Vue `/activate?token=...`, which automatically
   activates via CSRF-protected POST. No4 consumes the token to NULL and clears expiry to NULL.
3. Registration uses canonical Vue **`/register`**, route name **`hr-register`**. No4's expired state and
   the HR context on Login now link to that real route. Authenticated visitors return to their own Home.
4. Preserve distinct 404 invalid/used and 410 expired states from No4. An expired account is not deleted
   or resent here; No3 owns its original registration-again/old-account cleanup rules. Do not add a
   No4 resend endpoint, token issuance endpoint or mandatory activation confirmation step.
5. With an authorized isolated account/mailbox, verify registration → actual inbox link → No4 → Login;
   check inclusive expiry, replay, existing Admin/HR/Employee sessions, and registration-again navigation.
   No4's independent fixture/loopback evidence does not establish No3 or real inbox acceptance.

The page automatically processes a new valid-format token once per mounted token value. It shows the
three exact No4 outcomes; network/service errors offer intentional retry with acknowledgement-loss
guidance. It ignores stale responses, prevents duplicate retry while loading and stores no credentials.
Returning to Login preserves an existing identity/Home redirect. Deployment must apply the
[token URL privacy policy](authentication.md#hr-account-activation-no4) to HTML, logs and analytics.

## Shared avatar and catalogues (#33)

These helpers were merged through PR #42 (`94d62e3`). Issue #29 consumes this shared contract.

`app/common/upload.php` accepts one multipart field named `avatar`. The PHP caller chooses a fixed scope.

| Caller | Scope | File types | Storage relative to `final-api/web` | URL on the API origin |
| --- | --- | --- | --- | --- |
| #29 HR signup and No5 HR profile | `AVATAR_UPLOAD_HR` | JPG, JPEG, PNG, GIF | `avatar/` | `/avatar/{basename}` |
| No9 employee creation, No10 employee edit, No17 employee profile | `AVATAR_UPLOAD_EMPLOYEE` | JPG, JPEG, PNG | `avatar/employee/` | `/avatar/employee/{basename}` |

Each feature keeps its own auth, CSRF, business checks and JSON response. At **Xác nhận**, validate
and let Vue retain the selected `File`. At **Lưu**, submit the multipart file again. Use the same arguments
in each action, with the constant from the table above.

```php
// #29 uses AVATAR_UPLOAD_HR. No9, No10 and No17 use AVATAR_UPLOAD_EMPLOYEE.
$avatarRequest = [$scope, $_FILES, $_SERVER['CONTENT_LENGTH'] ?? null, $_POST];
$extension = avatar_upload_validate(...$avatarRequest); // Xác nhận
$newAvatar = avatar_upload_persist(...$avatarRequest);  // Lưu, in a separate request
```

Validation returns `jpg`, `png`, `gif` or `null`. Persist revalidates and returns a new random basename or
`null`. Save the basename or SQL `NULL` on creation. On edits, a null result keeps the stored avatar.
Read the prior basename from the locked row. After a confirmed rollback, call
`avatar_upload_cleanup_new($scope, $newAvatar)` with the result of this attempt. After a confirmed commit
that replaced or deleted the old reference, call `avatar_upload_cleanup_replaced($db, $scope, $oldAvatar)`.
This includes replacing an expired inactive signup in #29. Preserve files on an uncertain commit and
verify the DB state before cleanup. Writers must always generate fresh basenames for new references.

Cleanup returns `none`, `missing`, `removed`, `retained` or `pending` and checks references across all
accounts and statuses. HR checks both `users.avatar` and legacy `employees.avatar` references, matching
the existing No2 helper. Employee cleanup checks `employees.avatar` within its separate directory.
`pending` means cleanup needs follow-up. The database outcome still stands.

The shared header resolves No9 employee uploads at `/avatar/employee/{basename}` and supports
legacy images at `/avatar/{basename}`.

Map `AvatarUploadException::$reason` to the feature envelope and `errors.avatar`. For HR, map `size`
to **Avatar không vượt quá 2MB.** and `format` to **Avatar phải là ảnh jpg, jpeg, png hoặc gif.** For
employee forms, map both to **Ảnh phải là jpg, jpeg, png và không quá 2MB.** The helper also reports
`malformed`, `partial`, `rejected` and `storage`. A storage failure is a server error. The messages
sent to the client should omit exception details and server paths.

Provision both directories with trusted parents, no symlinks or junctions, and write access for the
PHP account. Keep the No2 `AVATAR_DIRECTORY` setting aligned with the physical HR directory. Enable
PHP Fileinfo and GD with JPEG, PNG and GIF support. The helper checks the actual file against the
2 MiB limit (2,097,152 bytes), matches the extension with Fileinfo and image metadata, and requires a
complete image that GD can decode within a budget of 16,777,216 pixels. For example, use
`upload_max_filesize=2M`, `post_max_size=4M`, and `display_errors=Off` in the HTTP PHP configuration.
Size the reverse proxy body limit to accommodate the complete multipart request.

The API document root is `final-api/web`. Serve `/avatar/` and `/avatar/employee/` as static images with
the correct Content-Type and `X-Content-Type-Options: nosniff`. On Nginx, use a dedicated
`location ^~ /avatar/` with no PHP/FastCGI handler. Restrict it to image basenames and use
`try_files $uri =404`. On Apache, disable executable handlers and overrides within the upload directory
and allow only the intended image extensions. Keep directory listing off. Store no scripts in these
directories. Use the existing BaseAvatar fallback for a missing image or null basename.

`app/common/define.php` keeps the No8 employee title, level and contract labels and adds the No12/No16
leave type, status and half-day codes. `enum_has` validates integer codes or canonical form strings
including `0`. `enum_label` returns the label or `null`. Send `enum_options(EMPLOYEE_JOB_TITLES)` or
`enum_options(LEAVE_TYPES)` in the authorized feature payload as ordered `{value, label}` entries for Vue.
The No8 list already returns resolved labels. Skills come from the database `skills` table ordered by
`sort_order` and `id`. Leave status codes apply only to leave records.

## Shared work time (No11 / No14 / No16)

Load `final-api/app/common/work_time.php` and pass the current company row to
`work_time_config($company)`. It requires `work_start`, `work_end`, both break keys,
`late_grace_minutes`, and `work_days`. Accepts `HH:MM` or `HH:MM:SS`, integer grace
0–60, and ISO work days as CSV (DB format) or a list. The result uses seconds since
midnight, integer grace minutes, sorted unique ISO weekdays, and two NULLs for no
break. Invalid input throws `InvalidArgumentException`. Work and break periods
must be ordered within one day, and the break may touch the schedule boundaries.

```php
$schedule = work_time_config($company);
// No14 check-in: save late_minutes, leaving checkout NULL.
$minutes = work_time_attendance('2024-02-29', '2024-02-29 08:36:00', null, $schedule);
// No14 checkout: update only early_minutes and work_minutes from this result.
// No11 HR edit: save all three using the edited punches and current config.
$minutes = work_time_attendance('2024-02-29', $editedIn, $editedOut, $schedule);
$isWorking = is_work_day('2024-02-29', $schedule);
$days = work_time_leave_units('2024-02-29', '2024-02-29', 1, $schedule) / 2;
```

Dates are strict `YYYY-MM-DD`. Punches are local `YYYY-MM-DD HH:MM[:SS]` in
`Asia/Ho_Chi_Minh`. Callers supply the date and timestamps, including the clock
instant for `work_time_status`. Two NULL punches return zero minutes. An open
check-in returns late minutes and zero early/work minutes. Checkout alone, checkout
at or before check-in, and punches from another date are invalid.

Compare grace in seconds, then round each final duration down to whole minutes.
With start 08:30 and grace 5, 08:35:00 is within grace, 08:35:01 records 5 minutes,
and 08:36:00 records 6. With grace 0, lateness under a minute rounds to zero.
Subtract only the seconds overlapping the break before rounding work time. Keep
time worked outside scheduled hours. With break 12:00–13:00, 11:59:30–13:00:30
records one minute. Use stored minutes for history after a config change.

Leave ranges count scheduled weekdays inclusively in integer half-units. Codes
0/1/2 mean whole day/morning/afternoon. A nonzero code requires a single date.
Weekends or other non-work dates contribute zero. For display, pass only approved
requests covering the day to `work_time_leave_slots`. A slot is counted once.
Unpaid leave (type 3) wins a collision, then the lowest paid type code. Opposite
half-days occupy both slots. Unpaid in either slot displays KL, one paid slot
displays ½P, and two paid slots display P.

Use `work_time_status($date, $serverNow, $schedule, $savedAttendance, $leaveSlots,
$joinDate, $resignDate)` with stored minutes. Future days are blank. Non-work or
out-of-employment dates with no punches are gray. Then apply approved leave,
today's open punch (•), a past open punch (T), M/S/MS, and ✓. Only scheduled
employment days with no punches can show V, after the end time for today or on
a past date. Join and resignation dates are inclusive. A punch on a non-work day
can still receive an attendance status. The helper contains no I/O, quota or
approval workflow. Verify the config contract against saved settings when #34 lands.

## Employee attendance history and Home (No14)

| Method | Route | Response data |
| --- | --- | --- |
| GET | `employee-attendance` | `month`, `current_month`, `days`, `summary`, `leave` |
| GET | `employee-attendance-overview` | `current_month`, offset-aware `server_time`, `schedule`, `today`, `has_missing_checkout`, `leave` |
| POST | `employee-attendance-check-in` | Overview fields and `recorded_date` |
| POST | `employee-attendance-check-out` | Overview fields and `recorded_date` |

All four routes use `index.php?route=…` and the existing Employee session with active HR
revalidation. Reads use the session company and employee IDs. History accepts an
optional `month=YYYY-MM` (1000–9999), defaults to the server month in
`Asia/Ho_Chi_Minh`, and rejects future, invalid or array values with 422. Four
prepared reads after auth fetch employment and schedule, saved punches, approved
leave overlapping the range, and quota/pending totals. Overview reads today's
punches and approved leave, plus a flag when prior days are missing checkout.
Attendance payloads exclude IPs and employee IDs.

Daily rows provide `date`, ISO `weekday`, `is_work_day`, the #36 `status`, local
`check_in`/`check_out` as `HH:MM:SS` or NULL, stored minute fields when
applicable, `edited_reason`, and `approved_leave` as display labels. Past months
show every date; the server month stops at today. Out-of-employment days without
punches are gray. Current company work days classify historical dates because the
schema stores no schedule history. The saved late, early and work minutes are
preserved. Leave labels use the shared #33 map.

The monthly work card counts complete punches during employment, including valid
punches on non-work days. With exactly one approved half-day on a work day, credit
is 0.5 only when the punch interval overlaps the other scheduled half for positive
time. The scheduled break divides the halves; the shift midpoint divides a
schedule without a break. Two occupied slots or a full-day request display as
full leave, with complete punches counted independently as attendance. An open
punch can contribute late minutes while contributing zero days worked. The leave
card counts approved scheduled halves within the selected month and employment
dates, including future approved dates in the selected server month, and shows
the unpaid portion separately. The daily table still ends at today.

The `leave` object follows No15 and is independent of the selected month.
`annual_remaining` is the employee entitlement minus stored `days` for annual
type 1 with status 1 or 2 and start date in the server year. Negative balances
remain visible. `pending_count` counts all pending requests for the employee
across types and years. These read-only results can be used while leave workflows
are under development.

### Punch requests and conflicts

Both POST routes use the existing session, JSON envelope and `X-CSRF-Token`
header. Check-in accepts `{ "expected_date": "2026-12-14" }`. Checkout also
requires `expected_check_in` and `expected_check_out` from the overview's
`today` object. The values are local `HH:MM:SS` or NULL. NULL
`expected_check_out` attempts the first checkout. A saved time in that field
explicitly confirms replacement of that exact checkout. The confirmation dialog
freezes the observed punches when opened. Its displayed time previews the
server-derived clock. The backend uses the actual server time at processing.

The expected date and times are comparison values. The actor comes from the
verified session, the IP from `REMOTE_ADDR` and the new punch date/time from
`Asia/Ho_Chi_Minh`. Extra IDs, IPs and proposed timestamps have no effect.
The transaction locks the scoped employee row, rechecks the employment and
company/HR state, and locks the attendance row for checkout. The UNIQUE index
also protects check-in. Checkout compares both observed punches under the lock,
requires a strictly later new time, and updates only checkout fields and its
calculated minutes. The date is rechecked after a possible wait. Current company
settings apply to the operation, and the original check-in, late minutes and HR
audit remain intact.

HTTP 409 returns the current overview in `data` and a reason in
`errors.attendance`. Reasons include `already_checked_in`,
`record_without_check_in`, `not_checked_in`, `checkout_conflict`,
`checkout_too_soon`, `date_changed` and `outside_employment`.
A second write in the already stored second is rejected because the schema stores
punches at second precision. An attendance row missing check-in requires HR
review. An open punch from a previous day remains visible in history.

### Shared controls and refresh

The Employee route is `/employee/attendance`. It and Home mount the same
`EmployeeAttendanceOverview`, connected to the employee attendance store.
The clock advances from the server timestamp and the elapsed time since the
snapshot was received. The component owns the timer and refreshes on tab
visibility or local date change. The store owns a pending POST across navigation.
A successful response applies the overview directly. A failed or uncertain POST
triggers a new GET before another write is possible. No POST is replayed
automatically.

The history view reloads the displayed month when a confirmed or recovered
write changes data for the current server month. It supersedes any earlier GET
for that month and keeps the month selector value. A past month remains
selected and uses its existing rows.

### No11 monthly grid

HR GET `attendance-grid` accepts optional month (YYYY-MM through server month),
department_id, literal q (100 characters) and page (20 employees). T2 GET
`attendance` remains unchanged. One snapshot returns current_month, month,
departments, calendar, pagination and items ordered by department name/id then
code/id. Each item's id and days[].date identify the cell. Only editable days
are within employment through today. No14 and No11 share attendance_calendar
and #33 labels. Future cells are blank. Gray denotes days off without punches
or outside employment. Approved KL/½P/P precedes open •/T, MS/M/S, ✓ and V.
V counts elapsed working days with neither punch nor approval (today after end).
Summary includes No14 work_days, late_count, early_count and unpaid_leave_days,
plus paid_leave_days (types 1, 2, 4) and absent_days. Approved slots count
once on employed working days, including future approvals in the selected
month. Complete punches during the other half earn half credit. The schema
has no schedule history, so weekdays and half boundaries use current settings,
while recorded minutes remain unchanged.

### No11 HR corrections

Select an editable day to open the shared form in BaseModal (#73). The link still opens
`/hr/attendance/:employeeId/:date/edit` with the applied query in a new tab.
A confirmed save refreshes the current grid page and totals and restores cell focus.
GET `attendance-detail` takes employee_id and date, returning employee,
date, nullable record (timestamps, original IPs, saved minutes and audit),
editor, approved_leave and version. POST `attendance-edit` requires the same
identity, version, explicit check_in/check_out (HH:mm[:ss] or null) and
edited_reason (1–255 characters). A new row needs a check-in. Clearing an
existing row retains audit and original IPs and requires HR to restore
check-in per No14. Successful saves return employee_id and date and reload
the grid. A lost response requires reading detail again.

Like No14, lock employee first, then company and active user shared, then
the target attendance for update. Coordinate this order with #45. Compare
a digest of the keyed snapshot (including absence, punches and audit)
under lock because updated has second precision. Return 409 on conflicts.
The schema allows one HR per company and stores only the latest correction.

### Employee leave creation (No16)

The employee Home shortcut and sidebar open `/employee/leave/new`. All
routes use the standard JSON envelope, live Employee and HR checks, and
session employee/company IDs. Both POSTs require JSON objects and CSRF.

| Method | route | Contract |
| --- | --- | --- |
| GET | `employee-leave-options` | Optional year (YYYY), defaults to server year. Returns today, minimum, types, periods, work_days and No14 leave balance. |
| POST | `employee-leave-validate` | Send leave_type, start_date, end_date, half_day, reason. Returns normalized fields, type and period labels, days and leave. Read only. |
| POST | `employee-leave-create` | Same input. HTTP 201 returns canonical fields, id, status 1, updated leave and nullable email_warning. |

Codes follow define.php. The inclusive range starts at most seven calendar
days before today in Asia/Ho_Chi_Minh and stays within one year. Half days
require one working date. The browser shows an estimate. PHP counts half
units using company work_days. Pending and approved date ranges block all
types except opposite halves on one date. Only annual requests in those
statuses reserve quota by start year. No14 and No16 use leave_balance,
including negative balances and all-year pending counts. The schema has
one current employee entitlement and one calendar, with no year versions.

Final creation locks the employee, then the company and active HR as for
No11, then checks overlap and balance with locking reads. No12 and No15
writers should follow this order. Approval fields remain null. Confirmation
never reserves time. The Vue client refreshes the No14 store after success
or an uncertain response and never automatically retries a POST.

After commit, mail_send attempts one notification to the tenant HR, using
the validated FRONTEND_PUBLIC_URL base and `/hr/leave`. Missing configuration, SMTP
failure or uncertain delivery leaves the saved request intact with an
email_warning. There is no outbox or automatic resend. On a lost response
check pending requests or contact HR before resubmitting.

### HR leave review (No12)

The HR menu and No16 email open the protected Vue route `hr-leave` at
`/hr/leave`. All endpoints use `index.php?route=...`, the existing
`{success,code,message,data,errors}` envelope and an active HR session.
The server takes the company and HR IDs from the revalidated identity.

| Method | Route | Request and data on success |
| --- | --- | --- |
| GET | `hr-leave-options` | `statuses`, `types`, `departments` as tenant-scoped value/label choices |
| GET | `hr-leave` | `items` and `pagination` with page, per_page, total and total_pages |
| POST | `hr-leave-decision` | Equivalent of leave.php. Send JSON `{"id":42,"action":"approve"}` or `{"id":42,"action":"reject","reject_reason":"Thiếu thông tin"}` with X-CSRF-Token. Returns id, action, status, status_label, approved_by, approved_at, reject_reason and nullable email_warning. |

Omit status for pending, use `status=1,2` for multiple states or `status=`
for all. Codes 1–4 mean pending, approved, rejected and cancelled. Optional
filters include leave_type (1–4), department_id, q (literal employee code
or name substring, up to 100 Unicode characters) and inclusive ISO dates.
The request must end on or after from and start on or before to. Each
bound works alone. Order is created then id ascending, including former
employees. Page starts at 1 and per_page defaults to 10 or accepts 20.
An out-of-range page returns empty items with the actual count.

Rows include identity and department labels, dates and period, stored days,
reason, status, rejection and approver metadata. For annual leave,
before_balance uses current employee entitlement less pending and approved
annual days in the same start year, excluding this request. The list computes
DECIMAL totals for the page in one batch and restores this row's reservation
only for status 1 or 2. Historical values can change when entitlement changes.
Negative balances are preserved. Other types have null before_balance.
The server sets insufficient when the annual request exceeds this balance.

The list is advisory. Resolve the employee by tenant and request ID, then
use employee_transaction with a five-second InnoDB lock wait. Lock employee
first, company and active HR next, then re-read the scoped request FOR UPDATE.
Approval checks other pending and approved periods and annual quota with
current locking reads. Opposite halves on a single date can coexist. Preserve
the original days even if workdays changed. Rejection requires 1–255 Unicode
characters after trimming and releases any annual reservation. Approval keeps
that reservation. Both updates require the same tenant, employee, ID and
status 1, exactly one affected row, HR ID and database NOW(). Errors roll
back. Missing or foreign IDs return 404, stale decisions or lock conflicts
409, and invalid input, overlap or insufficient leave 422.

Only the committed winner calls mail_send once for the employee address
read under lock. Failure or uncertain SMTP acknowledgement keeps HTTP 200
and sets email_warning. SMTP acceptance cannot guarantee inbox receipt.
On conflict or an unconfirmed POST, refresh the list without retrying the
mutation. No11 and No14 read approved periods directly. Attendance stays
unchanged. See No15 for cancellation.

### Employee leave history (No15, #71)

GET `employee-leave` takes only optional `year` (join year through the current
Asia/Ho_Chi_Minh year). The employee session supplies both IDs. One repeatable
read returns year, years, items with can_cancel and balance. Historical requests
belong entirely to their start year. The schema stores only today's entitlement,
so prior years use it too. Annual approved and pending days reduce the balance,
which can be negative. pending_count covers every year and type.

### Employee cancellation (#72)

POST `employee-leave-cancel` accepts only a positive JSON integer
`leave_request_id` and requires the employee CSRF token. Under the employee,
company/HR and request locks, pending requests and approved requests starting
strictly after today can transition to 4. Returns id, status, balance for the
start year and nullable email_warning. Only a confirmed approved cancellation
triggers HR mail. On 409 or a lost response, read the history before another action.

### No11 CSV export (#74)

HR can select **Xuất CSV** at `/hr/attendance`. GET `attendance-export`
accepts the same optional month, department_id and q as the grid. Extra
parameters, including pagination and company IDs, are rejected. The UI
sends only the applied filters. The server reuses the grid in batches of
20 within one repeatable read and writes the complete UTF-8 BOM file to a
temporary stream before sending download headers. Allow temporary space
for one file per concurrent export. Empty results include the header.

The file contains three identity columns, daily grid symbols and the six
display totals. Gray cells are empty. Spreadsheet formula prefixes and
leading tabs or line breaks in identity fields are protected with an
apostrophe. The client checks the media type, byte length when supplied,
BOM, header prefix and final line ending before starting a download.
