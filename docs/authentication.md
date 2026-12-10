# Authentication and Authorization

[Project overview](../README.md) · [Development and integration](development.md) · [Testing](testing.md)

This is the implemented contract shared by Admin, HR and Employee features.
The [course specification](specifications/No5_quan_ly_nhan_su_hrm.md) defines the business requirements;
this guide describes the current PHP session/API behavior.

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

## PHP helpers and tenant isolation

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
