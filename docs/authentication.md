# Authentication and Authorization

[Project overview](../README.md) · [Development and integration](development.md) · [Testing](testing.md)

This is the implemented contract shared by Admin, HR and Employee features.
The [course specification](specifications/No5_quan_ly_nhan_su_hrm.md) defines the business requirements;
this guide describes the current PHP session/API behavior.

## Integrated access checks

The [route map and role matrix](handover.md#routes) pair Vue paths with the actual PHP allowlist.
The [acceptance journey](testing.md#final-acceptance) reuses one tenant and separate cookie jars.
It exercises real CSRF bootstraps, password rotation, denial of another HR's resource IDs,
Admin exclusion from personnel data, loss of both live HR and employee access during a lock,
and the next login after a reset. A lock is evaluated on protected requests. An idle browser
that makes no request during the lock has no global logout guarantee after unlock.

Serve only `final-api/web`. Avatar files are static resources. API authorization on the profile
does not itself protect a known file URL. Keep upload paths non-executable and avoid logging
query strings on the SPA host. Use private disposable mailboxes for development.

## Login and session lifecycle

Requests use `/index.php?route=...` relative to the configured API base URL.
The available endpoints and JSON envelope are listed in [API conventions](development.md#api-conventions).

1. Call `GET session` with credentials included. It establishes the HttpOnly cookie and returns `data.csrf_token`.
2. Send `POST login` with `Content-Type: application/json` and the token in `X-CSRF-Token`.
3. On success, use the returned identity/company metadata and new CSRF token. The session ID is regenerated;
   the complete pre-session, previous role context and previous token are replaced.
4. Restore an existing login with `GET session`; do not infer authentication from browser storage.
5. Send `POST logout`, JSON `{}`, with the current CSRF header. The backend revalidates the account and token
   before deleting the context, destroying the session file and expiring the cookie with the same policy.
   The response is 200 with `data:null`; other browsers' sessions are unaffected.

Example login body (demo credentials are listed in the [README](../README.md#demo-accounts)):

```json
{ "company_code": "", "username": "admin", "password": "Demo@123" }
```

`company_code` is optional and at most 20 characters. `username` is required with at least 4 characters;
`password` is required with at least 6. A supplied company code selects **only Employee** authentication
within that company. The employee must be working, have a password and belong to an active HR account.
Incorrect company/email/password/status uses one common error message.

With no company code, the backend looks for HR by email first. It tries Admin by login ID only when no HR
record exists; an HR password or status failure never falls back to Admin. Demo passwords use bcrypt and
`password_verify`, including Admin: no legacy Admin hashing algorithm was provided by the starter, so none
is guessed or silently converted. Accounts awaiting password setup have a NULL password.

## Employee invitation and password reset (No13)

The public Vue route is `/employee/password?token=...`, matching
`mail_token_url('employee_password', $token)`. It is outside role-protected workspace children and is not
guest-only: anonymous, Admin, HR and Employee visitors can all open it directly or refresh it.

API requests use the standard JSON envelope at `index.php?route=...`:

| Method / route | Request | Successful `data` |
| --- | --- | --- |
| `GET employee-password` | No token or credentials in URL | `{csrf_token}` only |
| `POST employee-password-info` | JSON `{token}`, `X-CSRF-Token` | `{company_name, company_code, employee_code, employee_name, employee_email}` |
| `POST employee-password` | JSON `{token, password, password_confirmation}`, `X-CSRF-Token` | Same minimal identity, after the committed update |

The first GET reuses `auth_start`/`auth_csrf_token` and the existing cookie; it never calls `auth_current`,
changes a role or destroys an existing identity. Both POSTs require the existing synchronizer nonce and
origin allowlist. The public page uses a private instance of the shared API client, keeping this nonce in
memory and leaving the global auth store untouched. After a CSRF/session change, explicitly recheck the
link; POSTs are never retried automatically. Login navigation follows the existing guest-only guard:
an already authenticated visitor returns to their Home and must log out to sign in as someone else.

Tokens are lowercase 64-character hexadecimal strings from `bin2hex(random_bytes(32))`. No13 validates
format and uses prepared statements to find the account only by token, `status=1` and
`token_expired >= NOW()` in the DB's `+07:00` session timezone. Missing, malformed, expired, consumed,
replaced or resigned cases all return the same **404**, `errors:{link:"invalid"}`, `data:null` and message:
“Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng liên hệ HR để được cấp lại liên kết.”
Service/DB failures instead return **503**, not an invalid-link verdict. Wrong methods return 405;
malformed JSON/type/size uses the existing 400/415/413 rules. Missing/wrong CSRF returns 403 `errors.auth=csrf`.

Password validation returns **422** with `errors.password` / `errors.password_confirmation` and the original
Vietnamese messages. Passwords are not trimmed: 8–32 Unicode code points, at least one Unicode letter and
one digit `0–9`; confirmation must match exactly. Arrays/objects/invalid text/NUL are rejected. No13 hashes
with native **Argon2id**, verified by the unchanged employee `password_verify()` login path. PHP must expose
`argon2id` in `password_algos()` (verified on local PHP 8.2.12 and required by the integration suite); otherwise
save fails safely with 503. This avoids bcrypt truncation for multibyte passwords longer than 72 bytes.

There is no schema change. A single conditional UPDATE rechecks the server-resolved employee ID, token,
expiry and working status while setting the password hash and clearing both token columns to NULL. Its
affected-row count must be one; simultaneous/replayed/replaced requests cannot both succeed. An ambiguous
duplicate token fails closed. The old password remains valid until the update succeeds; No13 never issues
tokens, sends mail, creates authenticated sessions or automatically logs the employee in.

**HR-lock distinction:** No13 follows its explicit employee-status/token predicate and does not add an HR
status restriction. A working employee can set a valid token's password while HR is locked. Login and
protected APIs still require active HR and retain their existing revocation behavior. Opening No13 alone
does not revalidate or destroy an existing locked-HR session.

All No13 JSON responses are `Cache-Control: no-store` and `Referrer-Policy: no-referrer`; the SPA HTML also
sets an early `no-referrer` meta policy. Tokens travel in JSON bodies, not API query strings. No token or
password enters Web Storage. Password fields clear on route change/unmount, success or uncertain writes;
request state is local to the component.
Only a static service failure message is logged. No raw SQL exception, hash, token or password is returned.
On a lost save acknowledgement, the UI requires a link recheck instead of claiming success or retrying.

The original email query remains in the browser URL to support refresh. Deployment must serve this SPA
route with history fallback and no-store headers, redact/omit its query from proxy/web-server access logs,
and avoid logging API request bodies or sending this URL to analytics/error reporting. PHP/Vite cannot
control upstream access logs; this is a deployment requirement, not a claim of infrastructure-wide redaction.

No9 and No10 issue random 72-hour links through the shared mail helper. Resending replaces
the earlier token and leaves the current password usable until No13 succeeds. A delivery failure
after commit does not revert the new employee or token. The invitation and resend HTTP suites
exercise TLS loopback and the single-use link. External inbox delivery is still unverified.

## Employee self-profile (#67)

`GET employee-profile` and `POST employee-profile-update` require a verified employee session.
Both derive the employee and company from that session. The POST uses the existing CSRF header
and locks the employee row and checks the company's active HR under the same transaction.
Successful reads and saves return refreshed session metadata for the header, including the
current avatar. Login time, role and the native employee session identity fields follow the
existing contract. An invalidated employee session is destroyed. See the
[profile API and transaction details](development.md#employee-self-profile-no17-issue-67).

## Employee self-service password change (#68)

`POST employee-password-change` requires an authenticated Employee session and its existing
CSRF token. The employee ID and company ID come from the session. The employee transaction locks
the employee and rechecks that both the employee and the company's HR are active before checking
the current password. The update stores an Argon2id hash, including when the old hash was bcrypt.

After confirmed commit, PHP regenerates the native session ID, deletes the old ID and returns the
canonical session payload with the same login time, tenant and CSRF token. Other authenticated
devices retain their existing sessions. A pending HR-issued password link remains usable until
the existing No13 rules expire, replace or consume it.

An unconfirmed change requires reauthentication. A session GET can establish who is signed in
but cannot establish which password is valid. See the
[endpoint contract and error responses](development.md#employee-password-change-no17-issue-68).

## HR profile updates (#61)

`GET hr-profile` and `POST hr-profile-update` call `require_role('hr')`: every request revalidates the
native session against the current account/company, and writes require the existing X-CSRF-Token.
User and company IDs are taken exclusively from that verified identity. Extra IDs/identity/email/status/
password fields are rejected, not used as authority. The scoped user-row lock rechecks activity immediately
before writing; Admin lock/delete that wins the lock prevents the write. Session refresh after commit
revalidates again, so subsequent revocation never restores stale identity.

Name/avatar updates preserve the session ID, login timestamp, CSRF, password and login behavior.
The response uses the same safe payload below, with cleanup metadata on POST. Pinia replaces canonical
metadata only after a successful response; older bootstrap results cannot overwrite that profile refresh.
Draft and preview clear when session ownership changes. There is no Web Storage persistence. A lost or
unconfirmed save response requires explicit profile retrieval before another manual save, without automatic
mutation retries. See [API and transaction details](development.md#hr-profile-no5-issue-61).

## HR self-service password change (#62)

`POST hr-password-change` is a separate active-HR-only, CSRF-protected JSON action. Its ID/company scope
is resolved from auth_current and checked again under the user-row lock. Current password is verified
against that latest bcrypt/Argon2id hash; the new 8–32-code-point letter/digit password is hashed with
Argon2id. Exact bytes are preserved. No reset/activation/profile field is changed.

Only acknowledged commit is followed by session_regenerate_id(true). It deletes this browser's old session
ID while retaining login time, identity, tenant and CSRF. A freshly revalidated canonical payload updates
Pinia; profile dirty state remains independent. Other devices are not revoked by this feature. Validation,
wrong-current, CSRF and confirmed rollback errors do not unnecessarily rotate IDs.

Session regeneration/write failures after commit preserve the committed hash, clear/expire the current
browser session best-effort and return invalid_session with password_session_failed, explaining login with
the new password. Native warnings are sanitized. Commit acknowledgement loss instead returns outcome_unknown;
the UI clears all secrets and prevents blind retry, including on malformed HTTP 2xx acknowledgements.
Reauthenticate explicitly; a session GET cannot establish which password is currently valid. The session-local
five/600-second limiter uses its own bucket and does not lock the tenant or change forgot-password behavior.
See [API, concurrency, pending-reset semantics and limitations](development.md#hr-password-change-no5-issue-62).

## Session payload

Successful login and session responses contain these keys in `data`:

```text
authenticated, role, identity, company, display_name, avatar,
employee_code, logged_in_at, csrf_token
```

`company` is null for Admin, otherwise `{id, code, name}` read from MySQL.
Names, avatar and employee code are database metadata, not frontend fixtures.
`avatar` is a filename or null; SQL does not construct an image URL. Employee avatar is outside `identity`.

Exactly one authenticated PHP session context is permitted:

| PHP session key | Identity fields                                               |
| --------------- | ------------------------------------------------------------- |
| `admin`         | `id, login_id, role: admin, logged_in_at`                     |
| `user`          | `id, company_id, email, name, avatar, role: hr, logged_in_at` |
| `employee`      | `id, company_id, code, name, role: employee, logged_in_at`    |

`logged_in_at` and the account's `last_login` are set to the same login instant in `Y-m-d H:i:s`, UTC+07:00.
Restoration keeps this browser's login time even if another browser later updates `last_login`.
The header displays minute precision. Responses never expose password/hash, activation/reset/password
tokens or session IDs. The CSRF nonce is the only security token returned in JSON and stays in frontend memory.

Anonymous `GET session` returns 200, `authenticated:false`, null identity/company/display metadata and a
pre-session CSRF token. It is a public bootstrap, not business authorization. Well-formed existing sessions
without a nonce can acquire one; malformed identities, corrupt nonces or multiple role contexts are destroyed.
Health checks and CORS preflight do not open/read a session.

## HR company registration (No3)

Public `/register` (`hr-register`) is guest-only. The unified Login shows its explicitly HR-labelled link
when company code is blank and username is blank or email-like; Employee/company-code and Admin/login-ID
contexts do not show it. Direct API access independently checks the live session: every authenticated role
receives 403 with its own Home redirect, preserving identity. `/hr/home` remains the authenticated registration
fallback; HR My Profile is available separately at `/hr/profile`. The route guard's forbidden-query exception applies only to Login.

`GET hr-register` bootstraps public CSRF. Both POST actions require that nonce and reject authenticated
clients. Confirmation validates without writes or mail; final submission repeats validation and database
checks under locks. The PHP session lock is released before transaction/mail work. Passwords and selected
File/preview remain in component memory only, clear on unmount/success/security errors, and never enter
confirmation responses, storage, logs or URLs. Confirmation displays a constant mask.

New users are inactive and cannot log in. Argon2id preserves complete Unicode passwords up to 32 characters,
including more than bcrypt's 72-byte limit, consistent with No13 and existing `password_verify` Login.
Registration never authenticates or automatically activates. No4 consumes the emailed token; Login remains
a separate deliberate step. Read the [transaction/mail contract](development.md#hr-company-registration-no3)
and existing activation URL deployment privacy requirements below.

## HR account activation (No4)

Public Vue `/activate?token=...` is the implemented target of
`mail_token_url('hr_activation', $token)`, preserving the course `activate.php?token=...` semantics.
It is not guest-only: anonymous/Admin/HR/Employee visitors may open or refresh it. Opening a valid link
automatically bootstraps CSRF and sends one POST; there is no extra required confirmation.

| Method / route | Request | Successful `data` |
| --- | --- | --- |
| `GET hr-activation` | No token in API URL; bootstrap only, never activates | `{csrf_token}` |
| `POST hr-activation` | JSON `{token}`, `X-CSRF-Token` | `{activated:true}` after confirmed commit |

Responses retain `{success,code,message,data,errors}`. The success message is exactly
`Kích hoạt tài khoản thành công. Bạn có thể đăng nhập.`. Missing/malformed/non-scalar/uppercase tokens,
unknown/used/deleted links, status other than 0, NULL expiry or duplicate tokens return **404**,
`errors:{link:"invalid"}`, `data:null`, with `Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.`.
A uniquely found status-0 token with `token_expired < NOW()` returns **410**, `errors:{link:"expired"}`,
`data:null`, with `Liên kết kích hoạt đã hết hạn. Vui lòng đăng ký lại.`. Equality is valid.
DB/lock/service/commit failures return **503**, `errors:{activation:"unavailable"}`, not an invalid or
expired verdict; an unchanged still-valid row after UPDATE also represents service failure. Shared
method/JSON/origin/CSRF checks retain their existing 405/400/415/413/403 contracts.

Only lowercase ASCII hex64 strings are accepted. Prepared statements resolve `users` exclusively by
token; supplied ID/email/company/status/expiry cannot select an account or change the rules. No identity,
password, activation token or expiry is returned. The existing nullable schema is retained: successful
activation sets `status=1,activation_token=NULL,token_expired=NULL`; NULL represents the specification's
empty/consumed token, matching the established No13 convention. Password/reset flags/company state remain
unchanged. Token creation and its registration-time +24-hour expiry belong to No3, not this endpoint.

Within a transaction, a nonlocking lookup checks uniqueness, then a PRIMARY user lock serializes consumers,
followed by a current token-range lock and uniqueness/identity recheck. Current reads evaluate expiry only
after the blocking lock is acquired: MySQL NOW() is fixed at statement start. The conditional UPDATE repeats
ID/token/status=0/expiry>=NOW() and requires exactly one affected row. Expiry/state is reclassified safely
after a zero-row UPDATE. Commit must succeed before returning success. A second concurrent consumer or
replay gets invalid; replacement/deletion/status changes cannot activate the stale target. Lock waits are
bounded to 5 seconds for this transaction and the previous session setting is restored. No automatic DB
mutation retry is performed. Duplicate matching tokens across any statuses fail closed.

GET/POST use public session/CSRF helpers without `auth_current`, login, session regeneration or role changes.
The session file lock is released before DB work, so two tabs sharing one cookie are protected by the DB
predicate rather than serial PHP session locking. Existing identities, cookies and CSRF survive success,
invalid/expired links and service errors, including a session whose HR has subsequently been locked.
The normal next protected request still performs its usual revalidation. Vue uses a private instance of
the existing API client and never changes the global auth store. The Login link retains the usual Home
redirect for an already authenticated visitor; signing in as another account requires deliberate logout.

No4 API responses are `no-store`/`no-referrer`; SPA HTML has the early no-referrer meta policy. Token stays
in its original email URL to support refresh, and is sent to PHP only in POST JSON, never Web Storage,
session data, response bodies or application logs. Parameters are marked sensitive and service logs are
static messages. As for No13, deployments must serve `/activate` with SPA fallback and **no-store HTML
headers**, redact/omit its query from web-server/proxy logs, and exclude URLs/request bodies from analytics
and error reporting. PHP/Vue cannot guarantee redaction in upstream infrastructure or browser history.

Network/server errors have explicit retry; no timer or automatic replay is used. If a response is lost
after commit, a deliberate retry returns invalid/used, never fabricated success. Token changes and unmount
abort owned requests and ignore late responses. [No3 handover](development.md#hr-activation-and-no3-handover)
defines the registration-again destination integrated in PR #43. [No3 tests](testing.md#hr-company-registration-tests-no3)
verify registration→No4→Login with controlled mail; the #29 inbox attempt previously encountered DNS failure. No external verification was run for #80.

## Cookies and CSRF

PHP uses strict mode, cookies only, an HttpOnly `hrm_session` cookie, `SameSite=Lax`, path `/` and session lifetime.
Set `SESSION_SECURE=true` on HTTPS deployments. CORS configuration and hostname guidance are in
[runtime and configuration](development.md#runtime-and-configuration); CORS/SameSite do not replace CSRF.

The synchronizer token is generated with `random_bytes(32)` and encoded as 64 hexadecimal characters.
It is stable within a session, rotates with login and is checked with `hash_equals`.
Send it only through `X-CSRF-Token`, never query/body/logs. Login checks it explicitly;
`require_auth`/`require_role` check it automatically for methods other than GET, HEAD and OPTIONS.
A token from another browser/session, or from before login/logout, cannot authorize a write.

## Errors and frontend behavior

Errors use the shared envelope with `data:null` and an `errors` object.

| HTTP / `errors.auth`  | Required handling                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------------------- |
| 403 `unauthenticated` | Protected request has no account; return to login                                                              |
| 403 `invalid_session` | Invalid context or deleted/locked/resigned account/tenant; clear identity and return to login                  |
| 403 `forbidden`       | Valid session, wrong role; preserve identity and show missing permission; route guard returns to login per No1 |
| 403 `csrf`            | Preserve identity, refresh the token before another attempt; never retry a write automatically                 |
| 401 / 403 from login  | Show credential/status error; do not create a new context or erase a current login                             |
| 422 / 405 / 404       | Field validation / wrong method / missing or out-of-tenant resource                                            |
| Network / 5xx         | Show a retryable error; preserve the last known identity, not a false logout                                   |

The existing API client and Pinia store implement these distinctions and reject stale responses.
See [frontend authentication](development.md#frontend-authentication) for their public interface.

## HR forgot-password requests (No1)

`/forgot-password` is public for anonymous and already authenticated visitors. Login links here for HR;
Employees still contact their company's HR. Returning to `/login` retains the existing Home redirect for
authenticated visitors. Requests neither establish nor replace identity, rotate session/CSRF, or validate
the current account. The public API uses the same native cookie, CORS/origin and CSRF helpers as No13.

| Route (`index.php?route=…`) | Method | Contract |
| --- | --- | --- |
| `hr-forgot-password` | GET | Bootstrap only: `data:{csrf_token}`; does not consume an attempt |
| `hr-forgot-password` | POST | JSON `{email:string}` with `X-CSRF-Token`; no account IDs or role accepted as authority |

Normalize surrounding ASCII whitespace like Login, preserving case. Email is required, valid and at most
100 characters after normalization; reject non-string/malformed values. Validation 422 uses `errors.email`:
`Hãy nhập email.` or `Email không đúng định dạng.`. Database collation determines case-insensitive lookup.

One prepared statement performs `UPDATE users SET reset_requested=1, reset_requested_at=NOW()
WHERE email=:email AND status=1`. This refreshes a pending request without another record and guards against
concurrent locking. No Admin/Employee row, password, activation/token field or schema is changed.
There is no mail call, token/password generation, row-count response or account-dependent lookup/branch.
Eligible, missing, inactive, locked, Admin-only and Employee-only emails all receive the same 200 envelope:

```json
{"success":true,"code":200,"message":"Đã ghi nhận yêu cầu. Nếu email đã đăng ký, mật khẩu mới sẽ được gửi tới email sau khi quản trị viên xác nhận.","data":null,"errors":{}}
```

Real DB failure returns generic retryable 503, never a false acknowledgement or SQL detail. All responses
are `no-store` with `Referrer-Policy: no-referrer`. Request bodies and raw database errors are not logged.

Rate limiting uses a **rolling 600-second window** with at most five integer timestamps under
`hr_forgot_password_attempts` in the native PHP session. Reserve an attempt while holding the session lock,
then close it before body parsing/DB work. This serializes concurrent reservations across PHP workers.
Every CSRF-valid POST reaching this reservation counts, including malformed JSON/content-type/oversize,
validation failure and DB 503. GET, preflight, rejected origins/methods/CSRF and already blocked requests
do not count. Changing email does not reset the quota; separate sessions are independent. Existing auth
session creation/destruction retains its normal lifecycle, so logging in/out starts a new quota.

The sixth attempt returns 429 with message `Vui lòng thử lại sau.`, `data:null`,
`errors:{rate_limit:"hr_forgot_password",retry_after:N}` and matching `Retry-After` header (1–600 seconds).
Attempts with timestamp `<= now-600` expire: the exact 600-second boundary becomes eligible, and remaining
recent attempts stay counted. Blocked requests do not extend the window. Stale/malformed entries are
discarded; future entries are clamped to the current time after clock rollback. History never exceeds five
timestamps. Only the internal helper accepts a test clock; no public clock or bypass parameter exists.
The UI displays retry information and preserves input on failure, with explicit retry and no automatic
write retry. Session limiting meets the assignment but is not comprehensive distributed abuse prevention.

**No2 password reset (#27):** Admin reviews pending requests and calls the
[guarded password/mail transaction](development.md#admin-hr-password-reset-no2). No1 only records intent;
its success message does not mean a password was changed or sent. No2 requires a live Admin and CSRF;
HR/Employee cannot call it. Targets resolve solely from `users`, never `admins` or `employees`.
Reset eligibility is `reset_requested=1`, independent of status: status 0/2 remains 0/2 and still cannot
log in with the new password. Password reset preserves existing session policy; it does not revoke
already valid HR sessions or log anyone in. New login verifies the new bcrypt hash after commit.

## PHP helpers and tenant isolation

### Inactive-account batch (#63)

The batch has no authenticated HTTP action: it rejects non-CLI before configuration/DB/log work and is
outside final-api/web. Only status=0 users older than a strict DB-clock day can be deleted; status=1/2,
employees and admins are preserved. Current PRIMARY row locks and repeated eligibility predicates protect
activation/registration races. If activation wins, the now-active row survives; if deletion wins, the old
activation token is invalid and cannot restore the account. Existing request-time DB revalidation denies
any stale context referencing a deleted user. No session or password policy is changed by the job.

Company/business rows survive. Email reuse with a fresh company code is supported; the old UNIQUE company
code may remain reserved after its HR disappears. There is no ownership inference or code reassignment
from a deleted email. Logging/cleanup never include credentials or tokens. See
[CLI, transaction, storage and scheduling contract](development.md#inactive-hr-cleanup-batch-issue-63).

No2's read-only `GET admin-company-accounts` calls `require_role('admin')` before query validation/work.
Its intentional cross-company access is limited to HR account metadata from `users`; it grants no Admin
access to Employee/attendance/leave APIs. Missing/invalid/revoked sessions retain the standard 403 contract,
and a valid wrong-role session is preserved on `forbidden`. DB failure returns generic 503 without clearing
identity. See the [list contract and allowed fields](development.md#admin-company-account-list-no2).
The [No2 mutation endpoints](development.md#admin-company-account-actions-no2) also require live Admin
authorization and CSRF. Locking changes only HR `users.status`; existing `auth_current` checks then reject
that HR and all company Employees on their next protected request. New HR/Employee logins are denied.
Unlocking permits fresh eligible logins, without reviving destroyed sessions or changing Employee status,
passwords, tokens, pending-reset flags or business history. Resigned/passwordless Employees remain denied.

Register every endpoint through the allowlist in `final-api/web/index.php`.
Include `app/common/auth.php`; do not open a second session or derive actor/tenant authority from request fields.
PDO parameters below are optional, allowing a feature to use the same connection/transaction; the default is `db()`.

| Helper                                     | Result / behavior                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `auth_start(): void`                       | Opens the session using the configured cookie policy                                             |
| `auth_current(?PDO): ?array`               | Verified `{identity,company,avatar}`, null if anonymous; destroys invalid context and throws 403 |
| `auth_is_authenticated(?PDO): bool`        | Revalidates the account; invalid context still throws 403                                        |
| `require_auth(?PDO): array`                | Requires a valid account and CSRF on writes                                                      |
| `require_role(string\|array, ?PDO): array` | Adds a role allowlist check; wrong role is 403                                                   |
| `auth_company_id(?PDO): int`               | Verified HR/Employee tenant ID; Admin is denied                                                  |
| `auth_employee_id(?PDO): int`              | Current Employee ID; HR/Admin are denied                                                         |
| `auth_require_csrf(): void`                | Checks the session/header token; explicit for login, automatic for protected writes              |
| `auth_csrf_token(): string`                | Creates/reads the nonce; used by auth controllers to bootstrap metadata                          |
| `auth_destroy(): void`                     | Clears this browser's context/cookie after the appropriate authorization/CSRF checks             |

Protected helper calls read account status from MySQL: active Admin, HR with status=1, Employee with status=1, a
password and active HR in the same company. A locked HR account revokes its employees too. Account status
is not cached across requests. Database failure does not destroy a valid session.
`auth_login`, `auth_payload`, identity validation and cookie configuration are internal auth-controller helpers;
never call them with unverified client data.

For an **HR-only** resource, treat the request's resource ID as a target, not as authority:

```php
require_method(['GET']);
require_role('hr');
$query = db()->prepare('SELECT id, name FROM employees WHERE company_id=:cid AND id=:id');
$query->execute(['cid' => auth_company_id(), 'id' => $requestedId]);
$employee = $query->fetch();
if (!$employee) { throw new ApiException(404, 'Not found.'); }
```

For an **Employee-only** resource, scope by both tenant and the current employee:

```php
require_method(['GET']);
require_role('employee');
$query = db()->prepare('SELECT id, name FROM employees WHERE company_id=:cid AND id=:eid');
$query->execute(['cid' => auth_company_id(), 'eid' => auth_employee_id()]);
```

For writes, call `require_method` then `require_role` before validation/model changes. Scope SELECT, UPDATE,
DELETE, JOINs and ownership checks using verified `:cid`/`:eid`; another tenant's resource is 404.
Composite foreign keys supplement these checks. Admin company-account operations use `require_role('admin')`
and must not expose company HR data. These examples guide future features; they are not public business endpoints.
