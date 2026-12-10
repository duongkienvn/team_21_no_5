# Development and Integration

[Project overview and setup](../README.md) · [Authentication contract](authentication.md) · [Testing and CI](testing.md)

Use this guide when extending the existing application. Business scope, owners and deadlines remain in
[assignments](assignments.md); original course documents under `specifications/` are preserved unchanged.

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
If XAMPP PHP is not on PATH, replace `php` with its executable path. Composer is not currently required.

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
This is test data, not an implemented attendance/leave API.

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

Other routes return 404. Auth request/payload details are in the [authentication contract](authentication.md).

All JSON responses keep the starter envelope:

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
| B — No8 list             | `employees`             | `hr-employees`          | `employees`   |
| C — No11 attendance view | `attendance`            | `hr-attendance`         | `attendance`  |

For example, once B has created the actual view, replace the corresponding registry array (the import
below illustrates a future file; it is not present yet):

```js
export const featureRoutes = {
  admin: [],
  hr: [
    {
      path: "departments",
      name: "hr-departments",
      component: () => import("../views/DepartmentsView.vue"),
    },
  ],
  employee: [],
};
```

A menu/shortcut becomes a link only when the router has its configured route name. Otherwise it displays
**Chưa khả dụng** (unavailable), without a dead link, empty page or business API call. For a new feature outside
the existing list, add its navigation entry to `workspace.js`. Related create/edit routes share their parent
menu's `navId`. No B/C business views are currently registered.

### Home integration and shared UI

HR Home follows the [reference screen](ui/screenshots/03-home.png): welcome card and six shortcuts, without
analytics/KPIs. Admin has only company-account navigation. Header names/company/code/time come from session
metadata; Admin always uses a 32px default person icon and only Logout. HR/Employee profiles stay unavailable
until real routes exist. The presenter builds safe avatar URLs below API `/avatar/`; failed images use a fallback.

In `HomeView.vue`, C can later replace the unavailable bodies at `#employee-attendance` and
`#employee-leave-summary` with the shared No14 attendance block and server-calculated leave/pending-request
summary. There is currently no clock, check-in/out, balance calculation, hardcoded business data or business API.

The `@` alias resolves to `src`. Runtime tokens live in `src/assets/tokens.css`, mapped into Tailwind 4 by
`assets/main.css`; styles are separated into primitives, layouts, showcase, login and Home. Reuse existing
components and retain the [Quiet Workspace guidelines](ui/ui-guidelines.md), [screen specs](ui/screen-specs.md)
and [original token JSON](ui/design-tokens.json). Component ownership remains in [assignments](assignments.md).
Foundation retains its real PHP/MySQL health check; its catalog/color/form fixtures are explicitly UI examples.
See [browser verification and screenshots](testing.md#browser-verification) for integration checks and evidence.
