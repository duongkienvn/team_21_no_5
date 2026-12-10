# Testing and CI

[Project setup](../README.md#getting-started) · [Development guide](development.md) · [Authentication contract](authentication.md)

Commands below run from the repository root unless a different directory is stated.
Use the [configured runtime](development.md#runtime-and-configuration) and a MySQL account that can create
isolated test databases. Tests retain those databases for inspection; they do not overwrite the demo database
or automatically drop their test databases. Never point test setup at production credentials.

## Backend checks

Set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` as appropriate for your test environment,
or use the ignored local PHP configuration. Environment variables take precedence. Set `PHP_BIN` if PHP is
not on PATH (PowerShell example: `$env:PHP_BIN='C:\xampp\php\php.exe'`). No PHP `.env` loader is used.

```sh
php tests/config.php
php tests/database.php
node --test tests/login-http.test.mjs tests/session-http.test.mjs
```

Configuration tests cover precedence and empty values. Database tests create a random `hrm_phase0_test_*`
database and verify schema/seed import, table/record counts, bcrypt, UNIQUE/FK constraints, tenant isolation,
history preservation, employment dates, attendance calculations and approved full-day/half-day leave.

The login/session suites create their own `hrm_login_test_*` databases, private session directories under
`.local/` and PHP servers on available ports. They stop their servers in cleanup. Coverage includes five demo
accounts across three roles/two tenants; HR/Admin collision ordering; validation/status failures; session ID
regeneration, identity/metadata/last-login; restore/logout; CSRF bootstrap/rotation/cross-session failures;
malformed/multiple contexts; role matrix and forged client authority; deleted/locked/resigned accounts;
tenant-wide revocation; password removal; metadata refresh and temporary database failure.

`tests/login-fixture.php` and `tests/session-fixture.php` are CLI-only, limited to test database/session paths.
Role and tenant SQL checks call the real helpers through those fixtures, without a test endpoint or an auth
bypass in the public application. New business APIs must add their own cross-tenant and employee-ownership cases.

Lint every PHP source/test file. Bash:

```sh
find final-api tests -type f -name '*.php' -print0 | xargs -0 -r -n 1 php -l
```

PowerShell equivalent:

```powershell
Get-ChildItem final-api,tests -Recurse -File -Filter *.php | ForEach-Object {
  php -l $_.FullName
  if ($LASTEXITCODE -ne 0) { throw "PHP syntax check failed: $($_.FullName)" }
}
```

### HTTP integration servers

`tests/api-http.test.mjs` is read-only and expects two running PHP servers: normal health 200 and unavailable
database 503. Use a separate, empty test database imported using the [setup procedure](../README.md#database).
Start the normal server at 8000, then a second server with a process-local invalid DB port at 8001.
Do not change the normal server's database configuration to simulate failure.

```sh
php -S 127.0.0.1:8000 -t final-api/web
```

Second terminal (Bash):

```sh
DB_PORT=1 php -S 127.0.0.1:8001 -t final-api/web
```

PowerShell alternative, in that second terminal only:

```powershell
$env:DB_PORT='1'
php -S 127.0.0.1:8001 -t final-api/web
```

Third terminal, after confirming the health endpoints return 200/503 respectively:

```sh
node --test tests/api-http.test.mjs
```

Override `API_TEST_URL` / `API_DOWN_TEST_URL` if those ports are occupied. Checks cover the starter envelope,
PHP/MySQL traversal, CORS/preflight/credentials, rejected origins, methods, 404, private file exposure and 503
without configuration leakage. Stop both servers when finished; reset the invalid `DB_PORT` before reusing
that terminal for normal development.

## Frontend and UI checks

From `final-frontend/`:

```sh
npm ci
npm run lint
npm run format:check
npm test
npm run build
```

`npm test` includes API-client, login validation, auth/session-store and router/navigation suites, including
the workspace route-registry tests. It covers entry/login/Home, all role combinations, protected Foundation,
unavailable navigation, real-component registration, active-menu metadata, safe session presentation and
the eagerly loaded retry view. ESLint/Prettier check code style; the build verifies the production bundle.
Stop Vite before `npm ci` on Windows to release native module file locks.

From the repository root:

```sh
node --test tests/ui-tokens.test.mjs
git diff --check
```

Token tests compare all original JSON values, semantic Tailwind mappings and WCAG AA normal-text contrast.
Runtime CSS remains the single color source. The original `subtle` token is preserved; placeholders use
`muted` because subtle-on-white is approximately 4.45:1, below the 4.5:1 normal-text target.

## Continuous integration

The [CI workflow](../.github/workflows/ci.yml) runs on pull requests (including drafts) targeting `main`,
pushes to `main`, and manual dispatch. It has no path filters, uses read-only repository permissions, and
cancels older runs for the same PR/ref. Jobs run in parallel on Ubuntu 24.04:

| Check           | Runtime and steps                                                                                                                                                                                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Backend CI**  | PHP 8.2 with pdo_mysql/mbstring/session/fileinfo, Node.js 22, disposable MySQL 8.0 service; query readiness, schema/seed import, PHP syntax/config/database, login/session suites, HTTP servers/readiness/integration, failure logs and unconditional server cleanup; 15-minute timeout |
| **Frontend CI** | Node.js 22, npm lockfile cache/install, ESLint, Prettier, frontend tests, UI-token/contrast checks and production build; 10-minute timeout                                                                                                                                              |

MySQL uses a disposable `hrm_ci` database and service-only credentials; its root account needs CREATE DATABASE
for random test fixtures. Backend startup waits for actual health 200/503 responses, not a fixed sleep.
Local checks can use environment-only configuration without `config.local.php` or `.env.local`.
The workflow defines the two check names but does not configure repository rulesets or deployment.
Browser checks below remain manual; local success is not evidence that GitHub Actions ran for a new commit.

## Browser verification

Run against Vite and a dedicated PHP/MySQL test database, using the real five [demo accounts](../README.md#demo-accounts).
The browser harnesses issue real API requests without response interception. A PowerShell setup example,
after setting your MySQL connection variables, is:

```powershell
$env:DB_NAME='hrm_login_test_'+[Guid]::NewGuid().ToString('N').Substring(0,12)
php tests/login-fixture.php create
New-Item -ItemType Directory -Force .local/browser-sessions | Out-Null
$sessions=(Resolve-Path .local/browser-sessions).Path
php -d "session.save_path=$sessions" -S 127.0.0.1:8012 -t final-api/web
```

Keep that backend running. In a second terminal, from the repository root:

```powershell
$env:VITE_API_BASE_URL='http://127.0.0.1:8012'
Set-Location final-frontend
npm run dev
```

Open the app and paste the named function definitions from these files into DevTools Console before calling
them. They are review harnesses, not app routes/modules or business data:

| Harness                                       | How to run / purpose                                                                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [login-browser.js](../tests/login-browser.js) | `await loginBrowserTest()`; validation, visibility/loading/focus, five real logins, safe storage and role destinations                                              |
| [home-browser.js](../tests/home-browser.js)   | `await homeBrowserTest()`; five accounts, header/tenant metadata, role menu, disabled links, authenticated login redirect, wrong-role block and real logout         |
| [browser-smoke.js](../tests/browser-smoke.js) | After login, open dev `/foundation`, then `await foundationSmokeTest()`; modal focus/trap/cancel/backdrop, field error, search/empty/reset, pagination and overflow |

The Home harness ends logged out; log in again before Foundation or offline checks.
Component integration checks can be imported explicitly through Vite in the Console:

```js
await (await import("/src/layouts/layouts.browser.test.js")).runLayoutTests();
await (
  await import("/src/layouts/workspace.browser.test.js")
).runWorkspaceComponentTests();
```

Run on desktop and mobile. Fixtures are never imported into the application bundle. Checks include role
menus/header, Admin without Profile, avatar 32px/fallback, AuthLayout slots and SVG decoding, form choices,
table loading, confirm waiting for caller, unavailable profiles/navigation, dropdown arrows/Home/End/Tab/Escape,
outside click, drawer open/close/navigation and restored focus.

For offline recovery, log in, enable DevTools Offline, then run `await homeOfflineBrowserTest()` from the
Home harness. It must preserve identity and show retry. Disable Offline and press **Thử lại** to restore Home.
Also verify refresh/direct URLs, anonymous access to `/foundation`, real logout, invalid/locked/resigned
sessions and tenant separation. Use only the dedicated fixture database for account-revocation scenarios;
revalidation can be triggered with `auth.initialize({force:true})` on the existing auth store.

Inspect 1440px desktop, 1024px laptop, 390px mobile and 320px narrow mobile. Check no body overflow, internal table
scroll only where intended, actual keyboard tab order, visible focus, skip link, drawer/modal Escape and
restoration, required/hint/disabled/readonly states, long Vietnamese names and avatar/preview behavior.
Foundation's connection button must reach PHP/MySQL. Normal flows should have no console errors;
intentional wrong credentials, revoked sessions and Offline will produce expected 401/403/network failures.
Do not replace missing business APIs with hardcoded data or fake authentication for review.

## Recorded verification

These are implementation-review records carried forward from the previous README and UI guidelines,
not new application test runs for the documentation refactor. Verified local runtime: PHP 8.2.12,
Node.js 22.17/npm 11.2 and MySQL 8.0.39; PHP 8.6/Node.js 26 remain unverified.

| Review             | Retained results                                                                                                                                                                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial foundation | PHP syntax/config/database constraints/hash, 5 API-client tests, 4 HTTP checks, lint/format/build, health 200, unavailable database 503 and Vue recovery; UI smoke and no body overflow at 320/768/1024/1440                                                                  |
| UI foundation      | 3 token/contrast tests, 20 desktop/21 mobile layout checks and 10 smoke assertions; production verification before Foundation became dev-only; unchanged backend/schema/seed/API client/dependencies                                                                          |
| Role workspaces    | 47 login/session, 4 HTTP, 27 frontend, 3 token tests plus locked install/lint/format/build/diff checks; 69 Home assertions for five accounts on desktop/mobile, 26 login assertions, 39/45 workspace checks, legacy layouts 20/21 and 10 Foundation smoke assertions per size |

Foundation review also covered 1440×900, 1024×768, 390×844, 320px, 720×450 reflow and 844×390 landscape;
internal table keyboard scrolling, first-tab skip link/main focus, drawer Escape/hash navigation, page-size
reset, avatar preview and AuthLayout were checked. Smoke checks target the open dialog and the 19-item
component catalog's pagination. The 720px case demonstrates reflow, not native browser 200%
zoom certification; no complete screen-reader or cross-browser audit was recorded. Faulty-image fixtures
were removed after checks; normal-state console was clean.

Workspace review additionally verified refresh for all five accounts, identical employee email across tenants,
session revocation from MySQL, offline/retry and real Vue → PHP → MySQL health 200. The old README recorded
local validation before that implementation was pushed; it does not establish a current remote CI result.
Future mail/upload/business APIs still need their own tests as they are implemented.

### Existing review screenshots

| Surface       | Desktop                                        | Laptop                                    | Mobile / other                                                                           |
| ------------- | ---------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| Foundation    | [Desktop](ui/review/foundation-desktop.png)    | [Laptop](ui/review/foundation-laptop.png) | [Mobile](ui/review/foundation-mobile.png), [overview](ui/review/foundation-overview.png) |
| Login         | [Desktop](ui/review/login-desktop.png)         | [Laptop](ui/review/login-laptop.png)      | [Mobile](ui/review/login-mobile.png)                                                     |
| Admin Home    | [Desktop](ui/review/home-admin-desktop.png)    | —                                         | [Mobile](ui/review/home-admin-mobile.png)                                                |
| HR Home       | [Desktop](ui/review/home-hr-desktop.png)       | —                                         | [Mobile](ui/review/home-hr-mobile.png)                                                   |
| Employee Home | [Desktop](ui/review/home-employee-desktop.png) | —                                         | [Mobile](ui/review/home-employee-mobile.png)                                             |

Review images show actual seeded identities and unavailable navigation, intentionally differing from the
kit's fictional names/active demo links. Kit screenshots are [references](ui/screen-specs.md), not delivered
business features; remaining visual decisions and limitations are in [UI guidelines](ui/ui-guidelines.md).
